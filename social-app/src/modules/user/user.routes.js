const router = require('express').Router();
const { protect } = require('../../middlewares/auth');
const validate = require('../../middlewares/validate');
const v = require('./user.validation');
const c = require('./user.controller');

router.use(protect); // every user route requires a logged-in user

// Order matters: fixed paths must come before "/:id"
router.get('/me', c.getMe);
router.patch('/me', validate(v.updateProfile), c.updateMe);
router.patch('/me/settings', validate(v.updateSettings), c.updateSettings);

router.get('/search', validate(v.search, 'query'), c.search);
router.get('/suggestions', c.suggestions);

router.get('/follow-requests', c.getFollowRequests);
router.post('/follow-requests/:id/accept', c.acceptFollowRequest);
router.delete('/follow-requests/:id', c.rejectFollowRequest);

router.get('/:id', c.getProfile);
router.get('/:id/followers', c.getFollowers);
router.get('/:id/following', c.getFollowing);
router.post('/:id/follow', c.follow);
router.delete('/:id/follow', c.unfollow);

module.exports = router;
