const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const User = require('../../models/User');
const Token = require('../../models/Token');
const AppError = require('../../utils/AppError');
const catchAsync = require('../../utils/catchAsync');
const sendEmail = require('../../utils/sendEmail');
const { generateOtp, hashOtp, OTP_TTL_MS } = require('../../utils/otp');
const { issueTokens } = require('../../utils/tokens');

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const sendOtpEmail = (user, otp, purpose) =>
  sendEmail({
    to: user.email,
    subject: purpose === 'verify' ? 'Verify your email' : 'Reset your password',
    text:
      purpose === 'verify'
        ? `Hi ${user.name}, your verification code is ${otp}. It expires in 10 minutes.`
        : `Hi ${user.name}, your password reset code is ${otp}. It expires in 10 minutes.`,
  });

const isOtpValid = (stored, otp) =>
  stored && stored.code && stored.expires > Date.now() && stored.code === hashOtp(otp);

// ---------------------------------------------------------------------------
// 1) Registration + Email verification
// ---------------------------------------------------------------------------
exports.register = catchAsync(async (req, res) => {
  const { name, username, email, password } = req.body;

  const exists = await User.findOne({ $or: [{ email }, { username: username.toLowerCase() }] });
  if (exists) {
    throw new AppError(exists.email === email.toLowerCase() ? 'Email already in use' : 'Username already taken', 409);
  }

  const otp = generateOtp();
  const user = await User.create({
    name,
    username,
    email,
    password,
    emailOtp: { code: hashOtp(otp), expires: Date.now() + OTP_TTL_MS },
  });

  await sendOtpEmail(user, otp, 'verify');

  res.status(201).json({
    status: 'success',
    message: 'Registered successfully. Check your email for the verification code.',
  });
});

exports.verifyEmail = catchAsync(async (req, res) => {
  const { email, otp } = req.body;
  const user = await User.findOne({ email }).select('+emailOtp');

  if (!user || !isOtpValid(user.emailOtp, otp)) throw new AppError('Invalid or expired code', 400);

  user.isVerified = true;
  user.emailOtp = undefined;
  await user.save();

  res.json({ status: 'success', message: 'Email verified. You can log in now.' });
});

exports.resendVerification = catchAsync(async (req, res) => {
  const user = await User.findOne({ email: req.body.email });

  if (user && !user.isVerified) {
    const otp = generateOtp();
    user.emailOtp = { code: hashOtp(otp), expires: Date.now() + OTP_TTL_MS };
    await user.save();
    await sendOtpEmail(user, otp, 'verify');
  }

  // Same response whether the user exists or not (prevents email enumeration)
  res.json({ status: 'success', message: 'If the account exists, a new code was sent.' });
});

// ---------------------------------------------------------------------------
// 2) Login + Session generation (Access Token + Refresh Token)
// ---------------------------------------------------------------------------
exports.login = catchAsync(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+password');

  if (!user || !user.password || !(await user.comparePassword(password))) {
    throw new AppError('Invalid email or password', 401);
  }
  if (!user.isVerified) throw new AppError('Please verify your email first', 403);

  const tokens = await issueTokens(user._id);
  res.json({ status: 'success', ...tokens });
});

// ---------------------------------------------------------------------------
// 3) Token refreshing + Revocation
// ---------------------------------------------------------------------------
// Refresh token rotation: every refresh token can be used only once.
exports.refresh = catchAsync(async (req, res) => {
  let decoded;
  try {
    decoded = jwt.verify(req.body.refreshToken, process.env.JWT_REFRESH_SECRET);
  } catch (err) {
    throw new AppError('Invalid or expired refresh token', 401);
  }

  const stored = await Token.findOneAndDelete({ jti: decoded.jti });
  if (!stored) {
    // A valid JWT that is not in the DB was already used or revoked -> possible theft.
    // Revoke every session of this user to be safe.
    await Token.deleteMany({ user: decoded.id });
    throw new AppError('Refresh token reuse detected. Please log in again.', 401);
  }

  const tokens = await issueTokens(decoded.id);
  res.json({ status: 'success', ...tokens });
});

// Revoke the current session (one refresh token)
exports.logout = catchAsync(async (req, res) => {
  try {
    const decoded = jwt.verify(req.body.refreshToken, process.env.JWT_REFRESH_SECRET);
    await Token.deleteOne({ jti: decoded.jti });
  } catch (err) {
    // token already invalid: nothing to revoke
  }
  res.json({ status: 'success', message: 'Logged out' });
});

// Revoke all sessions of the logged-in user (all devices)
exports.logoutAll = catchAsync(async (req, res) => {
  await Token.deleteMany({ user: req.user._id });
  res.json({ status: 'success', message: 'Logged out from all devices' });
});

// ---------------------------------------------------------------------------
// 4) Password reset flow (OTP)
// ---------------------------------------------------------------------------
exports.forgotPassword = catchAsync(async (req, res) => {
  const user = await User.findOne({ email: req.body.email });

  if (user && user.isVerified) {
    const otp = generateOtp();
    user.resetOtp = { code: hashOtp(otp), expires: Date.now() + OTP_TTL_MS };
    await user.save();
    await sendOtpEmail(user, otp, 'reset');
  }

  res.json({ status: 'success', message: 'If the account exists, a reset code was sent.' });
});

exports.resetPassword = catchAsync(async (req, res) => {
  const { email, otp, newPassword } = req.body;
  const user = await User.findOne({ email }).select('+resetOtp');

  if (!user || !isOtpValid(user.resetOtp, otp)) throw new AppError('Invalid or expired code', 400);

  user.password = newPassword; // hashed by the pre-save hook
  user.passwordChangedAt = new Date(Date.now() - 1000);
  user.resetOtp = undefined;
  await user.save();

  // Password changed -> revoke all existing sessions
  await Token.deleteMany({ user: user._id });

  res.json({ status: 'success', message: 'Password reset. Please log in with your new password.' });
});

// ---------------------------------------------------------------------------
// 5) OAuth 2.0 - Google sign-in
// The client (web/mobile) gets an ID token from Google and sends it here.
// ---------------------------------------------------------------------------
const generateUsername = async (name) => {
  const base = name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14) || 'user';
  let username = base;
  while (await User.exists({ username })) {
    username = `${base}${Math.floor(1000 + Math.random() * 9000)}`;
  }
  return username;
};

exports.googleLogin = catchAsync(async (req, res) => {
  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: req.body.idToken,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    payload = ticket.getPayload();
  } catch (err) {
    throw new AppError('Invalid Google token', 401);
  }

  if (!payload.email_verified) throw new AppError('Google email is not verified', 403);

  let user = await User.findOne({ email: payload.email.toLowerCase() });

  if (!user) {
    user = await User.create({
      name: payload.name,
      username: await generateUsername(payload.name),
      email: payload.email,
      avatar: payload.picture,
      provider: 'google',
      googleId: payload.sub,
      isVerified: true,
    });
  } else if (!user.googleId) {
    // Existing local account with the same email -> link it with Google
    user.googleId = payload.sub;
    user.isVerified = true;
    await user.save();
  }

  const tokens = await issueTokens(user._id);
  res.json({ status: 'success', ...tokens });
});
