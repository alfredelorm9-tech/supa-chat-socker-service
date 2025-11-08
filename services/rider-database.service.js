const mysql = require('mysql2/promise');
const { Sequelize } = require('sequelize');

const config = require('../config/index.js')

const dbConfig = config.db;
const riderDbConfig = config.riderDb;
class RiderDatabaseService {
  constructor() {
    if (RiderDatabaseService.instance) {
      return RiderDatabaseService.instance;
    }

    this.riderWritePool = null;
    this.riderReadPool = null;
    this.userReadPool = null;
    this.isInitialized = false;

    RiderDatabaseService.instance = this;
  }

  static getInstance() {
    if (!RiderDatabaseService.instance) {
      RiderDatabaseService.instance = new RiderDatabaseService();
    }
    return RiderDatabaseService.instance;
  }

  async initialize() {
    if (this.isInitialized) {
      return;
    }

    try {
      console.log('🔄 Initializing rider database connections...');
      // Rider Database Write Pool Configuration
      const riderWriteConfig = {
        host: riderDbConfig.host,
        user: riderDbConfig.user,
        password: riderDbConfig.password,
        database: riderDbConfig.database, // Force to use supa-rider database
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0,
        acquireTimeout: 100000,
        timeout: 60000,
        enableKeepAlive: true,
        keepAliveInitialDelay: 0,
        charset: 'utf8mb4'
      };

      // Rider Database Read Pool Configuration
      const riderReadConfig = {
        host: riderDbConfig.host,
        user: riderDbConfig.user,
        password: riderDbConfig.password,
        database: riderDbConfig.database, // Force to use supa-rider database
        waitForConnections: true,
        connectionLimit: 15,
        queueLimit: 0,
        acquireTimeout: 100000,
        timeout: 60000,
        enableKeepAlive: true,
        keepAliveInitialDelay: 0,
        charset: 'utf8mb4'
      };

      // User Database Read Pool Configuration (for user-related queries)
      const userReadConfig = {
        host: dbConfig.host,
        user: dbConfig.user,
        password: dbConfig.password,
        database: dbConfig.database, // Force to use supa-rider database
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0,
        acquireTimeout: 100000,
        timeout: 60000,
        enableKeepAlive: true,
        keepAliveInitialDelay: 0,
        charset: 'utf8mb4'
      };

      // Create connection pools
      this.riderWritePool = mysql.createPool(riderWriteConfig);
      this.riderReadPool = mysql.createPool(riderReadConfig);
      this.userReadPool = mysql.createPool(userReadConfig);

      // Test connections
      await this.testConnections();

      this.isInitialized = true;
      console.log('✅ Rider database connections initialized successfully');

    } catch (error) {
      console.error('❌ Rider database initialization failed:', error);
      throw error;
    }
  }

  async testConnections() {
    try {
      // Test rider write connection
      const riderWriteConnection = await this.riderWritePool.getConnection();
      await riderWriteConnection.ping();
      riderWriteConnection.release();
      console.log('✅ Rider write pool connection established successfully');

      // Test rider read connection
      const riderReadConnection = await this.riderReadPool.getConnection();
      await riderReadConnection.ping();
      riderReadConnection.release();
      console.log('✅ Rider read pool connection established successfully');

      // Test user read connection
      const userReadConnection = await this.userReadPool.getConnection();
      await userReadConnection.ping();
      userReadConnection.release();
      console.log('✅ User read pool connection established successfully');

    } catch (error) {
      console.error('❌ Connection test failed:', error);
      throw error;
    }
  }

  /**
   * Execute query on rider database (read)
   * @param {string} query - SQL query
   * @param {array} params - Query parameters
   * @returns {Promise} Query result
   */
  async riderRead(query, params = []) {
    if (!this.isInitialized) {
      await this.initialize();
    }
    return await this.riderReadPool.execute(query, params);
  }

  /**
   * Execute query on rider database (write)
   * @param {string} query - SQL query
   * @param {array} params - Query parameters
   * @returns {Promise} Query result
   */
  async riderWrite(query, params = []) {
    if (!this.isInitialized) {
      await this.initialize();
    }
    return await this.riderWritePool.execute(query, params);
  }

  /**
   * Execute query on user database (read)
   * @param {string} query - SQL query
   * @param {array} params - Query parameters
   * @returns {Promise} Query result
   */
  async userRead(query, params = []) {
    if (!this.isInitialized) {
      await this.initialize();
    }
    return await this.userReadPool.execute(query, params);
  }

  /**
   * Health check for all connections
   */
  async healthCheck() {
    const status = {
      riderWrite: false,
      riderRead: false,
      userRead: false
    };

    try {
      if (this.riderWritePool) {
        const connection = await this.riderWritePool.getConnection();
        await connection.ping();
        connection.release();
        status.riderWrite = true;
      }

      if (this.riderReadPool) {
        const connection = await this.riderReadPool.getConnection();
        await connection.ping();
        connection.release();
        status.riderRead = true;
      }

      if (this.userReadPool) {
        const connection = await this.userReadPool.getConnection();
        await connection.ping();
        connection.release();
        status.userRead = true;
      }

    } catch (error) {
      console.error('❌ Rider database health check failed:', error);
    }

    return status;
  }

  /**
   * Close all connections
   */
  async close() {
    try {
      if (this.riderWritePool) {
        await this.riderWritePool.end();
        console.log('✅ Rider write pool closed');
      }

      if (this.riderReadPool) {
        await this.riderReadPool.end();
        console.log('✅ Rider read pool closed');
      }

      if (this.userReadPool) {
        await this.userReadPool.end();
        console.log('✅ User read pool closed');
      }

      this.isInitialized = false;

    } catch (error) {
      console.error('❌ Error closing rider database connections:', error);
      throw error;
    }
  }
}

// Export singleton instance
const riderDbService = RiderDatabaseService.getInstance();

module.exports = {
  RiderDatabaseService,
  riderDbService
};
