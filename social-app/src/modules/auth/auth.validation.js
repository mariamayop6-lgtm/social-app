const Joi = require('joi');

const email = Joi.string().email().required();
const password = Joi.string().min(8).max(64).required();
const otp = Joi.string().length(6).required();

exports.register = Joi.object({
  name: Joi.string().min(2).max(50).required(),
  username: Joi.string().alphanum().min(3).max(20).required(),
  email,
  password,
});

exports.verifyEmail = Joi.object({ email, otp });
exports.resendVerification = Joi.object({ email });
exports.login = Joi.object({ email, password: Joi.string().required() });
exports.refresh = Joi.object({ refreshToken: Joi.string().required() });
exports.forgotPassword = Joi.object({ email });
exports.resetPassword = Joi.object({ email, otp, newPassword: password });
exports.google = Joi.object({ idToken: Joi.string().required() });
