const router = require('express').Router();
const validate = require('../../middlewares/validate');
const { protect } = require('../../middlewares/auth');
const v = require('./auth.validation');
const c = require('./auth.controller');

router.post('/register', validate(v.register), c.register);
router.post('/verify-email', validate(v.verifyEmail), c.verifyEmail);
router.post('/resend-verification', validate(v.resendVerification), c.resendVerification);

router.post('/login', validate(v.login), c.login);
router.post('/refresh', validate(v.refresh), c.refresh);
router.post('/logout', validate(v.refresh), c.logout);
router.post('/logout-all', protect, c.logoutAll);

router.post('/forgot-password', validate(v.forgotPassword), c.forgotPassword);
router.post('/reset-password', validate(v.resetPassword), c.resetPassword);

router.post('/google', validate(v.google), c.googleLogin);

module.exports = router;
