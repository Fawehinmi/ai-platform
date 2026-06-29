export default () => ({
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
});