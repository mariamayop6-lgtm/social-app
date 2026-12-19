const Joi = require('joi');

exports.updateProfile = Joi.object({
  name: Joi.string().min(2).max(50),
  username: Joi.string().alphanum().min(3).max(20),
  bio: Joi.string().allow('').max(200),
  avatar: Joi.string().uri().allow(''),
}).min(1);

exports.updateSettings = Joi.object({
  isPrivate: Joi.boolean().required(),
});

exports.search = Joi.object({
  q: Joi.string().trim().min(1).max(50).required(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(50).default(10),
});
