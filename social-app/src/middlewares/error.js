const notFound = (req, res) => {
  res.status(404).json({ status: 'fail', message: `Route not found: ${req.method} ${req.originalUrl}` });
};

// Global error handler
const errorHandler = (err, req, res, next) => {
  let status = err.statusCode || 500;
  let message = err.message;

  if (err.code === 11000) {
    status = 409;
    message = `${Object.keys(err.keyValue)[0]} already exists`;
  }
  if (err.name === 'CastError') {
    status = 400;
    message = 'Invalid id';
  }

  if (status === 500) console.error(err);
  res.status(status).json({
    status: status >= 500 ? 'error' : 'fail',
    message: status === 500 && !err.isOperational ? 'Something went wrong' : message,
  });
};

module.exports = { notFound, errorHandler };
