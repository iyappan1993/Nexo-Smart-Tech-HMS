// Express 4 does not catch an error from an async route handler: the request is never answered and the screen
// keeps loading. This passes such errors to the app's error handler. Require it before any route.
const Layer = require('express/lib/router/layer');

const handle = Layer.prototype.handle_request;

Layer.prototype.handle_request = function handleAsync(req, res, next) {
  const fn = this.handle;
  if (fn.length > 3) return handle.call(this, req, res, next); // an error handler, leave it to Express
  try {
    const result = fn(req, res, next);
    if (result && typeof result.catch === 'function') result.catch((err) => next(err || new Error('Request failed')));
  } catch (err) {
    next(err);
  }
  return undefined;
};
