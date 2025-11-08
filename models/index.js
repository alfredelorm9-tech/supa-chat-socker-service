// Import the centralized database manager
const { databaseManager } = require('../config/database');

// Track initialization state
let isInitialized = false;

// Initialize database connections
async function initializeDatabase() {
  if (isInitialized) return;
  
  try {
    await databaseManager.initialize();
    isInitialized = true;
    console.log('Database initialized successfully from models/index.js');
  } catch (error) {
    console.error('Failed to initialize database:', error);
    process.exit(1);
  }
}

// Backward compatibility - export the write sequelize instance as default
// This ensures existing code continues to work without changes
module.exports = {
  // Lazy getter for sequelize to avoid initialization issues
  get sequelize() {
    if (!isInitialized) {
      console.warn('Sequelize accessed before initialization. Initializing now...');
    }
    return databaseManager.getSequelizeWrite();
  },
  
  // Export initialization function for manual control
  initializeDatabase,
  
  // Lazy getters for all database connections
  get sequelizeWrite() {
    if (!isInitialized) {
      console.warn('SequelizeWrite accessed before initialization.');
    }
    return databaseManager.getSequelizeWrite();
  },
  
  get sequelizeRead() {
    if (!isInitialized) {
      console.warn('SequelizeRead accessed before initialization.');
    }
    return databaseManager.getSequelizeRead();
  },
  
  databaseManager: databaseManager
}
