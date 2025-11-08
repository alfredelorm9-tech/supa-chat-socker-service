const dotenv = require('dotenv');
dotenv.config();

const devConfig = require('./env/development.js');
const prodConfig = require('./env/production.js');

const env = process.env.NODE_ENV || "development";

const configs = {
  dev: devConfig,
  prod: prodConfig,
};

const envConfig = configs[env] || devConfig;

// Export using CommonJS syntax
module.exports = {
  ...envConfig,
};