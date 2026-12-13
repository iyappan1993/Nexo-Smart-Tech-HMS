// In-memory attempt limiter for the public auth routes. The app runs as a single
// instance, so counters need no shared store; they reset on restart.
//
// Two limits apply: `max` per account from one address, and `maxPerIp` across all
// accounts (higher, because a whole hospital can sit behind one public address).
// Attempts are counted on arrival so parallel requests cannot slip past.
function rateLimit({ windowMs = 15 * 60 * 1000, max, maxPerIp, countSuccess = false }) {
  const hits = new Map(); // key -> { count, resetAt }

  setInterval(() => {
    const now = Date.now();
    hits.forEach((entry, key) => entry.resetAt <= now && hits.delete(key));
  }, windowMs).unref();

  const hit = (key) => {
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= Date.now()) {
      entry = { count: 0, resetAt: Date.now() + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    return entry;
  };

  return (req, res, next) => {
    const accountKey = `${req.ip}|${String(req.body.username || '').toLowerCase()}`;
    const account = hit(accountKey);
    const address = hit(req.ip);

    if (account.count > max || address.count > maxPerIp) {
      const blocking = account.count > max ? account : address;
      const seconds = Math.ceil((blocking.resetAt - Date.now()) / 1000);
      res.set('Retry-After', String(seconds));
      return res.status(429).json({ message: `Too many attempts. Try again in ${Math.ceil(seconds / 60)} minute(s).` });
    }

    if (!countSuccess) {
      res.on('finish', () => {
        if (res.statusCode >= 400) return;
        hits.delete(accountKey);
        address.count -= 1;
      });
    }
    next();
  };
}

module.exports = rateLimit;
