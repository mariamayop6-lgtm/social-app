const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');

// Protects routes: requires "Authorization: Bearer <accessToken>"
const protect = catchAsync(async (req, res, next) => {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) throw new AppError('You are not logged in', 401);

  let decoded;
  try {
    decoded = jwt.verify(header.split(' ')[1], process.env.JWT_ACCESS_SECRET);
  } catch (err) {
    throw new AppError('Invalid or expired access token', 401);
  }

  const user = await User.findById(decoded.id);
  if (!user) throw new AppError('User no longer exists', 401);

  // Reject tokens issued before the last password change
  if (user.passwordChangedAt && decoded.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
    throw new AppError('Password was changed, please log in again', 401);
  }

  req.user = user;
  next();
});

module.exports = { protect };
