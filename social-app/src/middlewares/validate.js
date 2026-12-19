const AppError = require('../utils/AppError');

// Validates req.body (or another part of the request) with a Joi schema
const validate = (schema, source = 'body') => (req, res, next) => {
  const { error, value } = schema.validate(req[source], { abortEarly: false, stripUnknown: true });
  if (error) {
    return next(new AppError(error.details.map((d) => d.message).join(', '), 400));
  }
  req[source] = value;
  next();
};

module.exports = validate;
