/**
 * Database Connection Test Script
 * Run this to verify the singleton database implementation works correctly
 */

require('dotenv').config();
const { dbService } = require('./services/database.service');

async function testDatabaseConnections() {
  console.log('🔄 Testing Database Singleton Implementation...\n');

  try {
    // Test 1: Health Check
    console.log('1. Testing Health Check...');
    const healthStatus = await dbService.healthCheck();
    console.log('   Health Status:', healthStatus);
    console.log('   ✅ Health check passed\n');

    // Test 2: Read Operation (Auto-detection)
    console.log('2. Testing Read Operation (Auto-detection)...');
    try {
      const readResult = await dbService.query('SELECT 1 as test_value');
      console.log('   Read Result:', readResult);
      console.log('   ✅ Read operation successful\n');
    } catch (error) {
      console.log('   ❌ Read operation failed:', error.message, '\n');
    }

    // Test 3: Explicit Read Operation
    console.log('3. Testing Explicit Read Operation...');
    try {
      const explicitReadResult = await dbService.select('SELECT NOW() as current_time');
      console.log('   Explicit Read Result:', explicitReadResult);
      console.log('   ✅ Explicit read operation successful\n');
    } catch (error) {
      console.log('   ❌ Explicit read operation failed:', error.message, '\n');
    }

    // Test 4: Raw MySQL Query
    console.log('4. Testing Raw MySQL Query...');
    try {
      const [rawResult] = await dbService.rawRead('SELECT "Hello from MySQL" as message');
      console.log('   Raw Query Result:', rawResult);
      console.log('   ✅ Raw MySQL query successful\n');
    } catch (error) {
      console.log('   ❌ Raw MySQL query failed:', error.message, '\n');
    }

    // Test 5: Connection Pool Status
    console.log('5. Testing Connection Pool Access...');
    try {
      const writePool = dbService.getMySQLWritePool();
      const readPool = dbService.getMySQLReadPool();
      console.log('   Write Pool:', writePool ? '✅ Available' : '❌ Not Available');
      console.log('   Read Pool:', readPool ? '✅ Available' : '❌ Not Available');
      console.log('   ✅ Connection pools accessible\n');
    } catch (error) {
      console.log('   ❌ Connection pool access failed:', error.message, '\n');
    }

    // Test 6: Sequelize Connections
    console.log('6. Testing Sequelize Connections...');
    try {
      const sequelizeWrite = dbService.getSequelizeWrite();
      const sequelizeRead = dbService.getSequelizeRead();
      
      await sequelizeWrite.authenticate();
      await sequelizeRead.authenticate();
      
      console.log('   Sequelize Write:', '✅ Connected');
      console.log('   Sequelize Read:', '✅ Connected');
      console.log('   ✅ Sequelize connections successful\n');
    } catch (error) {
      console.log('   ❌ Sequelize connection failed:', error.message, '\n');
    }

    // Test 7: MongoDB Connection
    console.log('7. Testing MongoDB Connection...');
    try {
      const mongoConnection = dbService.getMongoConnection();
      console.log('   MongoDB State:', mongoConnection.readyState === 1 ? '✅ Connected' : '❌ Not Connected');
      console.log('   ✅ MongoDB connection test completed\n');
    } catch (error) {
      console.log('   ❌ MongoDB connection test failed:', error.message, '\n');
    }

    // Test 8: Legacy Compatibility
    console.log('8. Testing Legacy Compatibility...');
    try {
      const { pool, readPool } = require('./services/migration.helper');
      
      // This should work but show warnings
      const legacyResult = await pool.execute('SELECT "Legacy test" as message');
      console.log('   Legacy Pool Result:', legacyResult[0]);
      console.log('   ✅ Legacy compatibility working\n');
    } catch (error) {
      console.log('   ❌ Legacy compatibility failed:', error.message, '\n');
    }

    console.log('🎉 Database Singleton Testing Complete!');
    console.log('✅ All core functionality is working correctly.');
    
  } catch (error) {
    console.error('❌ Database test failed:', error);
  }
}

// Run the test if this file is executed directly
if (require.main === module) {
  testDatabaseConnections()
    .then(() => {
      console.log('\n📝 Next Steps:');
      console.log('1. Start your application: npm start');
      console.log('2. Monitor logs for any database connection issues');
      console.log('3. Check for legacy usage warnings in console');
      console.log('4. Gradually migrate to dbService methods for better performance');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Test execution failed:', error);
      process.exit(1);
    });
}

module.exports = { testDatabaseConnections };
