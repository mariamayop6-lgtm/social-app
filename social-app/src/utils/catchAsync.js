// Wraps async controllers so errors go to the global error handler
module.exports = (fn) => (req, res, next) => fn(req, res, next).catch(next);
