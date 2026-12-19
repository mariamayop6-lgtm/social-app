const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const otpSchema = new mongoose.Schema(
  { code: String, expires: Date },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, select: false }, // not required: Google users have no password
    provider: { type: String, enum: ['local', 'google'], default: 'local' },
    googleId: { type: String },

    isVerified: { type: Boolean, default: false },
    emailOtp: { type: otpSchema, select: false },
    resetOtp: { type: otpSchema, select: false },
    passwordChangedAt: Date,

    // Profile
    bio: { type: String, default: '', maxlength: 200 },
    avatar: { type: String, default: '' },

    // Privacy: public profile or private profile
    isPrivate: { type: Boolean, default: false },

    // Social graph
    followers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    following: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    followRequests: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], // pending requests (private accounts)
  },
  { timestamps: true }
);

userSchema.index({ name: 'text', username: 'text' });

// Hash the password whenever it changes
userSchema.pre('save', async function (next) {
  if (!this.isModified('password') || !this.password) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

userSchema.methods.comparePassword = function (plain) {
  return bcrypt.compare(plain, this.password);
};

module.exports = mongoose.model('User', userSchema);
