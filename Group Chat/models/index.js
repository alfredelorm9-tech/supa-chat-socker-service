const { databaseManager } = require('../../config/database');

async function initialize(msg) {
  try {
    // Initialize all database connections through the singleton manager
    await databaseManager.initialize();
    console.log('+ All Database Connections initialized through DatabaseManager! +');
  } catch (error) {
    console.error('MongoDB/Database connection error:', error);
  }
}

module.exports.initialize = initialize
