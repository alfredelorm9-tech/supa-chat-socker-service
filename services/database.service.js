const { databaseManager } = require('../config/database');
const { QueryTypes } = require('sequelize');

/**
 * Database Service Helper
 * Provides convenient methods for database operations with automatic read/write routing
 */
class DatabaseService {
  constructor() {
    this.dbManager = databaseManager;
  }

  /**
   * Execute a query with automatic read/write detection
   * @param {string} query - SQL query
   * @param {object} replacements - Query parameters
   * @param {object} options - Additional options
   * @returns {Promise} Query result
   */
  async query(query, replacements = {}, options = {}) {
    return await this.dbManager.executeQuery(query, replacements, options);
  }

  /**
   * Execute a SELECT query (always uses read database)
   * @param {string} query - SQL query
   * @param {object} replacements - Query parameters
   * @param {object} options - Additional options
   * @returns {Promise} Query result
   */
  async select(query, replacements = {}, options = {}) {
    const sequelizeRead = this.dbManager.getSequelizeRead();
    return await sequelizeRead.query(query, {
      replacements,
      type: QueryTypes.SELECT,
      ...options
    });
  }

  /**
   * Execute an INSERT query (always uses write database)
   * @param {string} query - SQL query
   * @param {object} replacements - Query parameters
   * @param {object} options - Additional options
   * @returns {Promise} Query result
   */
  async insert(query, replacements = {}, options = {}) {
    const sequelizeWrite = this.dbManager.getSequelizeWrite();
    return await sequelizeWrite.query(query, {
      replacements,
      type: QueryTypes.INSERT,
      ...options
    });
  }

  /**
   * Execute an UPDATE query (always uses write database)
   * @param {string} query - SQL query
   * @param {object} replacements - Query parameters
   * @param {object} options - Additional options
   * @returns {Promise} Query result
   */
  async update(query, replacements = {}, options = {}) {
    const sequelizeWrite = this.dbManager.getSequelizeWrite();
    return await sequelizeWrite.query(query, {
      replacements,
      type: QueryTypes.UPDATE,
      ...options
    });
  }

  /**
   * Execute a DELETE query (always uses write database)
   * @param {string} query - SQL query
   * @param {object} replacements - Query parameters
   * @param {object} options - Additional options
   * @returns {Promise} Query result
   */
  async delete(query, replacements = {}, options = {}) {
    const sequelizeWrite = this.dbManager.getSequelizeWrite();
    return await sequelizeWrite.query(query, {
      replacements,
      type: QueryTypes.DELETE,
      ...options
    });
  }

  /**
   * Execute raw SQL with automatic read/write detection
   * @param {string} query - SQL query
   * @param {array} params - Query parameters
   * @returns {Promise} Query result
   */
  async raw(query, params = []) {
    return await this.dbManager.executeMySQLQuery(query, params);
  }

  /**
   * Execute raw SQL on read database
   * @param {string} query - SQL query
   * @param {array} params - Query parameters
   * @returns {Promise} Query result
   */
  async rawRead(query, params = []) {
    const readPool = this.dbManager.getMySQLReadPool();
    return await readPool.execute(query, params);
  }

  /**
   * Execute raw SQL on write database
   * @param {string} query - SQL query
   * @param {array} params - Query parameters
   * @returns {Promise} Query result
   */
  async rawWrite(query, params = []) {
    const writePool = this.dbManager.getMySQLWritePool();
    return await writePool.execute(query, params);
  }

  /**
   * Start a database transaction
   * @param {function} callback - Transaction callback function
   * @returns {Promise} Transaction result
   */
  async transaction(callback) {
    const sequelizeWrite = this.dbManager.getSequelizeWrite();
    return await sequelizeWrite.transaction(callback);
  }

  /**
   * Get direct access to Sequelize instances
   */
  getSequelizeWrite() {
    return this.dbManager.getSequelizeWrite();
  }

  getSequelizeRead() {
    return this.dbManager.getSequelizeRead();
  }

  /**
   * Get direct access to MySQL pools
   */
  getMySQLWritePool() {
    return this.dbManager.getMySQLWritePool();
  }

  getMySQLReadPool() {
    return this.dbManager.getMySQLReadPool();
  }

  /**
   * Get MongoDB connection
   */
  getMongoConnection() {
    return this.dbManager.getMongoConnection();
  }

  /**
   * Health check for all database connections
   */
  async healthCheck() {
    return await this.dbManager.healthCheck();
  }
}

// Export singleton instance
const dbService = new DatabaseService();

module.exports = {
  DatabaseService,
  dbService,
  // Legacy exports for backward compatibility - using getter to avoid early initialization
  get sequelize() {
    return dbService.getSequelizeWrite();
  },
  QueryTypes
};
