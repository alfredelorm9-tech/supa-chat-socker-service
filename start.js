/**
 * Application Startup Script with Database Initialization
 * This script ensures database connections are established before starting the main application
 */

require('dotenv').config();

async function initializeApplication() {
  console.log('🚀 Starting Supa Chat Socket Service...\n');

  try {
    // Initialize Database Connections
    console.log('🔄 Initializing database connections...456');
    const { databaseManager } = require('./config/database');
    
    // The database manager auto-initializes, but we can verify it's ready
    await databaseManager.initialize();
    console.log('✅ Database connections initialized successfully\n');

    // Verify Health Status
    console.log('🔍 Verifying database health...');
    const { dbService } = require('./services/database.service');
    const healthStatus = await dbService.healthCheck();
    
    const healthyConnections = Object.values(healthStatus).filter(status => status === true).length;
    const totalConnections = Object.keys(healthStatus).length;
    
    console.log(`✅ Database health check: ${healthyConnections}/${totalConnections} connections healthy`);
    
    if (healthyConnections === 0) {
      throw new Error('No database connections are healthy');
    }
    
    if (healthyConnections < totalConnections) {
      console.log('⚠️  Warning: Some database connections are not healthy');
      console.log('   Health Status:', healthStatus);
    }

    console.log('\n🔄 Starting main application...');
    
    // Start the main application
    require('./app.js');
    
  } catch (error) {
    console.error('❌ Application startup failed:', error);
    console.error('\n💡 Troubleshooting tips:');
    console.error('1. Check your database connection details in .env file');
    console.error('2. Ensure database servers are running and accessible');
    console.error('3. Verify network connectivity to database hosts');
    console.error('4. Check database user permissions');
    
    process.exit(1);
  }
}

// Handle graceful shutdown
process.on('SIGTERM', async () => {
  console.log('\n🔄 Received SIGTERM, shutting down gracefully...');
  try {
    const { databaseManager } = require('./config/database');
    await databaseManager.close();
    console.log('✅ Database connections closed successfully');
  } catch (error) {
    console.error('❌ Error closing database connections:', error);
  }
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('\n🔄 Received SIGINT, shutting down gracefully...');
  try {
    const { databaseManager } = require('./config/database');
    await databaseManager.close();
    console.log('✅ Database connections closed successfully');
  } catch (error) {
    console.error('❌ Error closing database connections:', error);
  }
  process.exit(0);
});

// Handle uncaught exceptions
process.on('uncaughtException', async (error) => {
  console.error('❌ Uncaught Exception:', error);
  try {
    const { databaseManager } = require('./config/database');
    await databaseManager.close();
  } catch (closeError) {
    console.error('❌ Error closing database connections during exception:', closeError);
  }
  process.exit(1);
});

process.on('unhandledRejection', async (reason, promise) => {
  console.error('❌ Unhandled Rejection at:', promise, 'reason:', reason);
  try {
    const { databaseManager } = require('./config/database');
    await databaseManager.close();
  } catch (closeError) {
    console.error('❌ Error closing database connections during rejection:', closeError);
  }
  process.exit(1);
});

// Start the application
initializeApplication();
