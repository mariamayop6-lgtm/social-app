const crypto = require('crypto');

// 6-digit numeric OTP
const generateOtp = () => String(crypto.randomInt(100000, 1000000));

// We store only the hash of the OTP in the database
const hashOtp = (otp) => crypto.createHash('sha256').update(otp).digest('hex');

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes

module.exports = { generateOtp, hashOtp, OTP_TTL_MS };
