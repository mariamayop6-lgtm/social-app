const mongoose = require('mongoose');
const User = require('../../models/User');
const AppError = require('../../utils/AppError');
const catchAsync = require('../../utils/catchAsync');

const PUBLIC_FIELDS = 'name username avatar bio isPrivate';

// ---- helpers ---------------------------------------------------------------
const checkId = (id) => {
  if (!mongoose.isValidObjectId(id)) throw new AppError('Invalid user id', 400);
};

const includes = (list, id) => list.some((x) => x.equals(id));

// Short version of a user (safe to show to anyone)
const toCard = (u) => ({
  id: u._id,
  name: u.name,
  username: u.username,
  avatar: u.avatar,
  isPrivate: u.isPrivate,
});

// Can `viewer` see the full profile / followers of `target`?
const canView = (viewer, target) =>
  !target.isPrivate || target._id.equals(viewer._id) || includes(target.followers, viewer._id);

const toProfile = (u, viewer) => {
  const profile = {
    ...toCard(u),
    bio: u.bio,
    followersCount: u.followers.length,
    followingCount: u.following.length,
    isFollowing: includes(u.followers, viewer._id),
    hasRequested: includes(u.followRequests, viewer._id),
    isMe: u._id.equals(viewer._id),
  };
  profile.canViewContent = canView(viewer, u);
  return profile;
};

// ---------------------------------------------------------------------------
// 1) Profile retrieval & updates
// ---------------------------------------------------------------------------
exports.getMe = catchAsync(async (req, res) => {
  const u = req.user;
  res.json({
    status: 'success',
    user: { ...toProfile(u, u), email: u.email, followRequestsCount: u.followRequests.length },
  });
});

exports.updateMe = catchAsync(async (req, res) => {
  const updates = req.body;
  if (updates.username) {
    const taken = await User.findOne({ username: updates.username.toLowerCase(), _id: { $ne: req.user._id } });
    if (taken) throw new AppError('Username already taken', 409);
  }
  Object.assign(req.user, updates);
  await req.user.save();
  res.json({ status: 'success', user: toProfile(req.user, req.user) });
});

exports.getProfile = catchAsync(async (req, res) => {
  checkId(req.params.id);
  const target = await User.findOne({ _id: req.params.id, isVerified: true });
  if (!target) throw new AppError('User not found', 404);

  res.json({ status: 'success', user: toProfile(target, req.user) });
});

// ---------------------------------------------------------------------------
// 2) Follow / Unfollow system
// Public account  -> follow immediately
// Private account -> sends a follow request that the owner must accept
// ---------------------------------------------------------------------------
exports.follow = catchAsync(async (req, res) => {
  const { id } = req.params;
  checkId(id);
  if (req.user._id.equals(id)) throw new AppError('You cannot follow yourself', 400);

  const target = await User.findOne({ _id: id, isVerified: true });
  if (!target) throw new AppError('User not found', 404);
  if (includes(target.followers, req.user._id)) throw new AppError('You already follow this user', 400);

  if (target.isPrivate) {
    if (includes(target.followRequests, req.user._id)) throw new AppError('Follow request already sent', 400);
    await User.updateOne({ _id: id }, { $addToSet: { followRequests: req.user._id } });
    return res.json({ status: 'success', message: 'Follow request sent' });
  }

  await Promise.all([
    User.updateOne({ _id: id }, { $addToSet: { followers: req.user._id } }),
    User.updateOne({ _id: req.user._id }, { $addToSet: { following: id } }),
  ]);
  res.json({ status: 'success', message: 'You are now following this user' });
});

// Unfollow (or cancel a pending follow request)
exports.unfollow = catchAsync(async (req, res) => {
  const { id } = req.params;
  checkId(id);

  await Promise.all([
    User.updateOne({ _id: id }, { $pull: { followers: req.user._id, followRequests: req.user._id } }),
    User.updateOne({ _id: req.user._id }, { $pull: { following: id } }),
  ]);
  res.json({ status: 'success', message: 'Unfollowed' });
});

exports.getFollowRequests = catchAsync(async (req, res) => {
  const me = await User.findById(req.user._id).populate('followRequests', PUBLIC_FIELDS);
  res.json({ status: 'success', requests: me.followRequests.map(toCard) });
});

exports.acceptFollowRequest = catchAsync(async (req, res) => {
  const { id } = req.params;
  checkId(id);
  if (!includes(req.user.followRequests, id)) throw new AppError('No follow request from this user', 404);

  await Promise.all([
    User.updateOne({ _id: req.user._id }, { $pull: { followRequests: id }, $addToSet: { followers: id } }),
    User.updateOne({ _id: id }, { $addToSet: { following: req.user._id } }),
  ]);
  res.json({ status: 'success', message: 'Follow request accepted' });
});

exports.rejectFollowRequest = catchAsync(async (req, res) => {
  const { id } = req.params;
  checkId(id);
  await User.updateOne({ _id: req.user._id }, { $pull: { followRequests: id } });
  res.json({ status: 'success', message: 'Follow request rejected' });
});

const getList = (field) =>
  catchAsync(async (req, res) => {
    checkId(req.params.id);
    const target = await User.findOne({ _id: req.params.id, isVerified: true });
    if (!target) throw new AppError('User not found', 404);
    if (!canView(req.user, target)) throw new AppError('This account is private', 403);

    await target.populate(field, PUBLIC_FIELDS);
    res.json({ status: 'success', users: target[field].map(toCard) });
  });

exports.getFollowers = getList('followers');
exports.getFollowing = getList('following');

// ---------------------------------------------------------------------------
// 3) User search & suggestions
// ---------------------------------------------------------------------------
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

exports.search = catchAsync(async (req, res) => {
  const { q, page, limit } = req.query;
  const regex = new RegExp(escapeRegex(q), 'i');

  const filter = {
    isVerified: true,
    _id: { $ne: req.user._id },
    $or: [{ name: regex }, { username: regex }],
  };

  const [users, total] = await Promise.all([
    User.find(filter).select(PUBLIC_FIELDS).skip((page - 1) * limit).limit(limit),
    User.countDocuments(filter),
  ]);

  res.json({ status: 'success', page, total, users: users.map(toCard) });
});

// Suggestions: people followed by the people I follow (mutual connections),
// then fill with the most followed users.
exports.suggestions = catchAsync(async (req, res) => {
  const LIMIT = 10;
  const exclude = [...req.user.following, req.user._id];

  const mutual = await User.aggregate([
    { $match: { _id: { $nin: exclude }, isVerified: true, followers: { $in: req.user.following } } },
    { $addFields: { mutualCount: { $size: { $setIntersection: ['$followers', req.user.following] } } } },
    { $sort: { mutualCount: -1 } },
    { $limit: LIMIT },
    { $project: { name: 1, username: 1, avatar: 1, isPrivate: 1, mutualCount: 1 } },
  ]);

  let suggestions = mutual.map((u) => ({ ...toCard(u), mutualCount: u.mutualCount }));

  if (suggestions.length < LIMIT) {
    const taken = [...exclude, ...mutual.map((u) => u._id)];
    const popular = await User.aggregate([
      { $match: { _id: { $nin: taken }, isVerified: true } },
      { $addFields: { followersCount: { $size: '$followers' } } },
      { $sort: { followersCount: -1 } },
      { $limit: LIMIT - suggestions.length },
      { $project: { name: 1, username: 1, avatar: 1, isPrivate: 1 } },
    ]);
    suggestions = suggestions.concat(popular.map((u) => ({ ...toCard(u), mutualCount: 0 })));
  }

  res.json({ status: 'success', suggestions });
});

// ---------------------------------------------------------------------------
// 4) Account settings & privacy control (Public vs Private)
// ---------------------------------------------------------------------------
exports.updateSettings = catchAsync(async (req, res) => {
  const { isPrivate } = req.body;
  const me = await User.findById(req.user._id);

  // Switching to public -> automatically accept all pending follow requests
  if (me.isPrivate && !isPrivate && me.followRequests.length) {
    const requesters = me.followRequests;
    await User.updateMany({ _id: { $in: requesters } }, { $addToSet: { following: me._id } });
    me.followers.addToSet(...requesters);
    me.followRequests = [];
  }

  me.isPrivate = isPrivate;
  await me.save();

  res.json({
    status: 'success',
    message: `Your account is now ${isPrivate ? 'private' : 'public'}`,
    isPrivate: me.isPrivate,
  });
});
