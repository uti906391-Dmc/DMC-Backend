require('dotenv').config();

const config = {
    PORT: process.env.PORT || 5000,
    BASE_URL: process.env.BASE_URL || '/api',
    JWT_SECRET: process.env.JWT_SECRET
};

module.exports = config;