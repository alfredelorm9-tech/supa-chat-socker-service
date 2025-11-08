require('dotenv').config();
const { Sequelize } = require('sequelize');
const mysql = require('mysql2/promise');
const mongoose = require('mongoose');
// import config from "./index.js";
const config = require('./index.js')

const dbConfig = config.db;

class DatabaseManager {
  constructor() {
    if (DatabaseManager.instance) {
      return DatabaseManager.instance;
    }

    this.sequelizeWrite = null;
    this.sequelizeRead = null;
    this.mysqlWritePool = null;
    this.mysqlReadPool = null;
    this.mongoConnection = null;
    this.isConnected = false;

    DatabaseManager.instance = this;
  }

  // Get singleton instance
  static getInstance() {
    if (!DatabaseManager.instance) {
      DatabaseManager.instance = new DatabaseManager();
    }
    return DatabaseManager.instance;
  }

  // Initialize all database connections
  async initialize() {
    try {
      console.log('🔄 Initializing database connections...');

      await this.initializeSequelize();
      await this.initializeMySQLPools();
      await this.initializeMongoDB();

      this.isConnected = true;
      console.log('✅ All database connections initialized successfully');

      // Set up connection monitoring  
      this.setupConnectionMonitoring();

    } catch (error) {
      console.error('❌ Database initialization failed:', error);
      throw error;
    }
  }

  // Initialize Sequelize for primary application usage
  async initializeSequelize() {
    try {
      // Write Database Configuration
      const writeConfig = {
        host: dbConfig.host,
        username: dbConfig.user,
        password: dbConfig.password,
        database: dbConfig.database,
        dialect: 'mysql',
        port: 3306,
        logging: process.env.NODE_ENV === 'dev' ? console.log : false,
        define: {
          charset: 'utf8mb4',
          collate: 'utf8mb4_unicode_ci'
        },
        pool: {
          max: 10,
          min: 2,
          idle: 30000,
          acquire: 100000,
          evict: 1000
        },
        dialectOptions: {
          charset: 'utf8mb4',
          supportBigNumbers: true,
          bigNumberStrings: true,
          dateStrings: true,
          typeCast: true
        },
        retry: {
          match: [
            /ETIMEDOUT/,
            /EHOSTUNREACH/,
            /ECONNRESET/,
            /ECONNREFUSED/,
            /ETIMEDOUT/,
            /ESOCKETTIMEDOUT/,
            /EHOSTUNREACH/,
            /EPIPE/,
            /EAI_AGAIN/,
            /ER_CON_COUNT_ERROR/,
            /ECONNREFUSED/
          ],
          max: 5
        }
      };

      // Read Database Configuration (can be same as write for now)
      const readConfig = {
        host: dbConfig.host,
        username: dbConfig.user,
        password: dbConfig.password,
        database: dbConfig.database,
        dialect: 'mysql',
        port: 3306,
        logging: process.env.NODE_ENV === 'dev' ? console.log : false,
        define: {
          charset: 'utf8mb4',
          collate: 'utf8mb4_unicode_ci'
        },
        pool: {
          max: 15,
          min: 5,
          idle: 30000,
          acquire: 100000,
          evict: 1000
        },
        dialectOptions: {
          charset: 'utf8mb4',
          supportBigNumbers: true,
          bigNumberStrings: true,
          dateStrings: true,
          typeCast: true
        },
        retry: {
          match: [
            /ETIMEDOUT/,
            /EHOSTUNREACH/,
            /ECONNRESET/,
            /ECONNREFUSED/,
            /ETIMEDOUT/,
            /ESOCKETTIMEDOUT/,
            /EHOSTUNREACH/,
            /EPIPE/,
            /EAI_AGAIN/,
            /ER_CON_COUNT_ERROR/,
            /ECONNREFUSED/
          ],
          max: 5
        }
      };

      // Create Sequelize instances
      this.sequelizeWrite = new Sequelize(
        writeConfig.database,
        writeConfig.username,
        writeConfig.password,
        writeConfig
      );

      this.sequelizeRead = new Sequelize(
        readConfig.database,
        readConfig.username,
        readConfig.password,
        readConfig
      );

      // Test connections
      await this.sequelizeWrite.authenticate();
      console.log('✅ Sequelize write connection established successfully');

      await this.sequelizeRead.authenticate();
      console.log('✅ Sequelize read connection established successfully');

    } catch (error) {
      console.error('❌ Sequelize connection failed:', error);
      throw error;
    }
  }

  // Initialize MySQL connection pools for legacy services
  async initializeMySQLPools() {
    try {
      // Write Pool Configuration
      const writePoolConfig = {
        host: dbConfig.host,
        user: dbConfig.user,
        password: dbConfig.password,
        database: dbConfig.database,
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0,
        acquireTimeout: 100000,
        timeout: 60000,
        enableKeepAlive: true,
        keepAliveInitialDelay: 0,
        charset: 'utf8mb4'
      };

      // Read Pool Configuration
      const readPoolConfig = {
        host: dbConfig.host,
        user: dbConfig.user,
        password: dbConfig.password,
        database: dbConfig.database,
        waitForConnections: true,
        connectionLimit: 15,
        queueLimit: 0,
        acquireTimeout: 100000,
        timeout: 60000,
        enableKeepAlive: true,
        keepAliveInitialDelay: 0,
        charset: 'utf8mb4'
      };

      // Create connection pools
      this.mysqlWritePool = mysql.createPool(writePoolConfig);
      this.mysqlReadPool = mysql.createPool(readPoolConfig);

      // Test connections
      const writeConnection = await this.mysqlWritePool.getConnection();
      await writeConnection.ping();
      writeConnection.release();
      console.log('✅ MySQL write pool connection established successfully');

      const readConnection = await this.mysqlReadPool.getConnection();
      await readConnection.ping();
      readConnection.release();
      console.log('✅ MySQL read pool connection established successfully');

    } catch (error) {
      console.error('❌ MySQL pool connection failed:', error);
      throw error;
    }
  }

  // Initialize MongoDB connection
  async initializeMongoDB() {
    try {
      const mongoUri = process.env.MONGODB_URI || 'mongodb://adminUser:StrongPassword123@43.205.206.146:27017/chat?authSource=admin';

      if (mongoose.connection.readyState === 0) {
        await mongoose.connect(mongoUri, {
          useNewUrlParser: true,
          useUnifiedTopology: true,
          maxPoolSize: 10,
          serverSelectionTimeoutMS: 5000,
          socketTimeoutMS: 45000,
          bufferCommands: false
        });
      }

      this.mongoConnection = mongoose.connection;
      console.log('✅ MongoDB connection established successfully');

    } catch (error) {
      console.error('❌ MongoDB connection failed:', error);
      throw error;
    }
  }

  // Setup connection monitoring and auto-reconnection
  setupConnectionMonitoring() {
    // Monitor Sequelize connections
    this.sequelizeWrite.beforeConnect((config) => {
      console.log('🔄 Sequelize write connecting...');
    });

    this.sequelizeRead.beforeConnect((config) => {
      console.log('🔄 Sequelize read connecting...');
    });

    // Monitor MongoDB connection
    this.mongoConnection.on('connected', () => {
      console.log('✅ MongoDB connected');
    });

    this.mongoConnection.on('error', (err) => {
      console.error('❌ MongoDB connection error:', err);
    });

    this.mongoConnection.on('disconnected', () => {
      console.log('⚠️ MongoDB disconnected');
    });

    // Setup keep-alive for MySQL pools
    setInterval(() => {
      this.keepAliveConnections();
    }, 300000); // 5 minutes
  }

  // Keep alive function to prevent connection timeouts
  async keepAliveConnections() {
    try {
      // Keep alive MySQL connections
      if (this.mysqlWritePool) {
        const connection = await this.mysqlWritePool.getConnection();
        await connection.ping();
        connection.release();
      }

      if (this.mysqlReadPool) {
        const connection = await this.mysqlReadPool.getConnection();
        await connection.ping();
        connection.release();
      }

      // Keep alive Sequelize connections
      if (this.sequelizeWrite) {
        await this.sequelizeWrite.query('SELECT 1');
      }

      if (this.sequelizeRead) {
        await this.sequelizeRead.query('SELECT 1');
      }

    } catch (error) {
      console.error('❌ Keep alive failed:', error);
    }
  }

  // Get write Sequelize instance
  getSequelizeWrite() {
    if (!this.sequelizeWrite) {
      throw new Error('Write Sequelize connection not initialized');
    }
    return this.sequelizeWrite;
  }

  // Get read Sequelize instance  
  getSequelizeRead() {
    if (!this.sequelizeRead) {
      throw new Error('Read Sequelize connection not initialized');
    }
    return this.sequelizeRead;
  }

  // Get write MySQL pool
  getMySQLWritePool() {
    if (!this.mysqlWritePool) {
      throw new Error('Write MySQL pool not initialized');
    }
    return this.mysqlWritePool;
  }

  // Get read MySQL pool
  getMySQLReadPool() {
    if (!this.mysqlReadPool) {
      throw new Error('Read MySQL pool not initialized');
    }
    return this.mysqlReadPool;
  }

  // Get MongoDB connection
  getMongoConnection() {
    if (!this.mongoConnection) {
      throw new Error('MongoDB connection not initialized');
    }
    return this.mongoConnection;
  }

  // Execute query with automatic read/write detection
  async executeQuery(query, replacements = {}, options = {}) {
    const queryLower = query.toLowerCase().trim();
    const isWriteOperation = queryLower.startsWith('insert') ||
      queryLower.startsWith('update') ||
      queryLower.startsWith('delete') ||
      queryLower.startsWith('create') ||
      queryLower.startsWith('drop') ||
      queryLower.startsWith('alter');

    const sequelize = isWriteOperation ? this.getSequelizeWrite() : this.getSequelizeRead();

    return await sequelize.query(query, {
      replacements,
      type: options.type || (isWriteOperation ? Sequelize.QueryTypes.UPDATE : Sequelize.QueryTypes.SELECT),
      ...options
    });
  }

  // Execute raw MySQL query with automatic read/write detection
  async executeMySQLQuery(query, params = []) {
    const queryLower = query.toLowerCase().trim();
    const isWriteOperation = queryLower.startsWith('insert') ||
      queryLower.startsWith('update') ||
      queryLower.startsWith('delete') ||
      queryLower.startsWith('create') ||
      queryLower.startsWith('drop') ||
      queryLower.startsWith('alter');

    const pool = isWriteOperation ? this.getMySQLWritePool() : this.getMySQLReadPool();

    return await pool.execute(query, params);
  }

  // Graceful shutdown
  async close() {
    try {
      console.log('🔄 Closing database connections...');

      if (this.sequelizeWrite) {
        await this.sequelizeWrite.close();
        console.log('✅ Sequelize write connection closed');
      }

      if (this.sequelizeRead) {
        await this.sequelizeRead.close();
        console.log('✅ Sequelize read connection closed');
      }

      if (this.mysqlWritePool) {
        await this.mysqlWritePool.end();
        console.log('✅ MySQL write pool closed');
      }

      if (this.mysqlReadPool) {
        await this.mysqlReadPool.end();
        console.log('✅ MySQL read pool closed');
      }

      if (this.mongoConnection) {
        await mongoose.connection.close();
        console.log('✅ MongoDB connection closed');
      }

      this.isConnected = false;
      console.log('✅ All database connections closed successfully');

    } catch (error) {
      console.error('❌ Error closing database connections:', error);
      throw error;
    }
  }

  // Health check
  async healthCheck() {
    const status = {
      sequelizeWrite: false,
      sequelizeRead: false,
      mysqlWrite: false,
      mysqlRead: false,
      mongodb: false
    };

    try {
      // Check Sequelize connections
      if (this.sequelizeWrite) {
        await this.sequelizeWrite.authenticate();
        status.sequelizeWrite = true;
      }

      if (this.sequelizeRead) {
        await this.sequelizeRead.authenticate();
        status.sequelizeRead = true;
      }

      // Check MySQL pools
      if (this.mysqlWritePool) {
        const connection = await this.mysqlWritePool.getConnection();
        await connection.ping();
        connection.release();
        status.mysqlWrite = true;
      }

      if (this.mysqlReadPool) {
        const connection = await this.mysqlReadPool.getConnection();
        await connection.ping();
        connection.release();
        status.mysqlRead = true;
      }

      // Check MongoDB
      if (this.mongoConnection && this.mongoConnection.readyState === 1) {
        status.mongodb = true;
      }

    } catch (error) {
      console.error('❌ Health check failed:', error);
    }

    return status;
  }
}

// Export singleton instance
const databaseManager = DatabaseManager.getInstance();

// Backward compatibility exports
module.exports = {
  DatabaseManager,
  databaseManager,
  // Legacy exports for backward compatibility
  sequelize: () => databaseManager.getSequelizeWrite(), // Default to write for backward compatibility
  sequelizeWrite: () => databaseManager.getSequelizeWrite(),
  sequelizeRead: () => databaseManager.getSequelizeRead(),
  mysqlWritePool: () => databaseManager.getMySQLWritePool(),
  mysqlReadPool: () => databaseManager.getMySQLReadPool(),
  mongoConnection: () => databaseManager.getMongoConnection()
};
