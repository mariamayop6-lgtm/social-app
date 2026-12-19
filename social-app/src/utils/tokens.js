const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const Token = require('../models/Token');

const signAccessToken = (userId) =>
  jwt.sign({ id: userId }, process.env.JWT_ACCESS_SECRET, {
    expiresIn: process.env.ACCESS_EXPIRES || '15m',
  });

// Refresh token = JWT with a unique id (jti) that is also saved in the DB.
const signRefreshToken = async (userId) => {
  const jti = crypto.randomUUID();
  const token = jwt.sign({ id: userId, jti }, process.env.JWT_REFRESH_SECRET, {
    expiresIn: process.env.REFRESH_EXPIRES || '7d',
  });
  const { exp } = jwt.decode(token);
  await Token.create({ user: userId, jti, expiresAt: new Date(exp * 1000) });
  return token;
};

// Access Token + Refresh Token pair
const issueTokens = async (userId) => ({
  accessToken: signAccessToken(userId),
  refreshToken: await signRefreshToken(userId),
});

module.exports = { signAccessToken, signRefreshToken, issueTokens };
