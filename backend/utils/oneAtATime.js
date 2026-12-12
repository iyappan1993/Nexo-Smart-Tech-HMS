// Requests that change the same record run one after another, so a second click sees what the first one did
// instead of billing or dispensing again. Held in memory: this app runs as a single server.
const queues = new Map();

const oneAtATime = (keyOf = (req) => req.params.id) => (req, res, next) => {
  const key = String(keyOf(req) || '');
  if (!key) return next();

  const run = (queues.get(key) || Promise.resolve()).then(() => new Promise((done) => {
    if (res.destroyed || res.writableEnded) return done(); // the caller gave up while waiting
    res.on('close', done);
    next();
  })).catch((err) => console.error('[Queue] request failed:', err.message))
    .finally(() => { if (queues.get(key) === run) queues.delete(key); });
  queues.set(key, run);
};

module.exports = { oneAtATime };
