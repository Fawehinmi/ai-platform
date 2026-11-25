export default () => ({
  appName: process.env.APP_NAME ?? 'AI-BBI',
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:3000',
  /** Shared with the Next.js server. Required for Google and GitHub sign-in. */
  internalApiSecret: process.env.INTERNAL_API_SECRET,
  /** Percentage of a referred learner's first purchase paid to the referrer */
  referralRewardPercent: Number(process.env.REFERRAL_REWARD_PERCENT ?? 10),
  database: {
    uri: process.env.MONGODB_URI,
  },
  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN,
  },
  openai: {
    apiKey: process.env.OPENAI_API_KEY,
  },
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  },
  paystack: {
    secretKey: process.env.PAYSTACK_SECRET_KEY,
  },
});
