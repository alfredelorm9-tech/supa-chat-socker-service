const { dbService } = require('./database.service');

/**
 * Migration Helper for Database Connection Patterns
 * This file helps transition from individual pool/sequelize instances to the singleton pattern
 */

// Legacy Pool Replacement Functions
// These functions provide backward compatibility while using the new singleton database manager

/**
 * Replace pool.execute with dbService.rawWrite
 * @param {string} query - SQL query
 * @param {array} params - Query parameters
 * @returns {Promise} Query result
 */
const poolExecute = async (query, params = []) => {
  console.warn('⚠️  Using legacy pool.execute - Consider migrating to dbService.rawWrite()');
  return await dbService.rawWrite(query, params);
};

/**
 * Replace readPool.execute with dbService.rawRead
 * @param {string} query - SQL query
 * @param {array} params - Query parameters
 * @returns {Promise} Query result
 */
const readPoolExecute = async (query, params = []) => {
  console.warn('⚠️  Using legacy readPool.execute - Consider migrating to dbService.rawRead()');
  return await dbService.rawRead(query, params);
};

/**
 * Replace pool.query with dbService.rawWrite
 * @param {string} query - SQL query
 * @param {array} params - Query parameters
 * @param {function} callback - Callback function
 */
const poolQuery = (query, params = [], callback) => {
  console.warn('⚠️  Using legacy pool.query - Consider migrating to dbService.rawWrite()');
  
  if (typeof params === 'function') {
    callback = params;
    params = [];
  }

  dbService.rawWrite(query, params)
    .then(result => {
      if (callback) callback(null, result[0], result[1]);
    })
    .catch(error => {
      if (callback) callback(error);
    });
};

/**
 * Replace readPool.query with dbService.rawRead
 * @param {string} query - SQL query
 * @param {array} params - Query parameters
 * @param {function} callback - Callback function
 */
const readPoolQuery = (query, params = [], callback) => {
  console.warn('⚠️  Using legacy readPool.query - Consider migrating to dbService.rawRead()');
  
  if (typeof params === 'function') {
    callback = params;
    params = [];
  }

  dbService.rawRead(query, params)
    .then(result => {
      if (callback) callback(null, result[0], result[1]);
    })
    .catch(error => {
      if (callback) callback(error);
    });
};

/**
 * Replace sequelize.query with dbService.query
 * @param {string} query - SQL query
 * @param {object} options - Query options
 * @returns {Promise} Query result
 */
const sequelizeQuery = async (query, options = {}) => {
  console.warn('⚠️  Using legacy sequelize.query - Consider using dbService.query() directly');
  return await dbService.query(query, options.replacements || {}, options);
};

// Legacy connection objects that can be used to replace old imports
const legacyConnections = {
  // Mock pool object with singleton methods
  pool: {
    execute: poolExecute,
    query: poolQuery,
    getConnection: async () => {
      console.warn('⚠️  Using legacy pool.getConnection - Consider using dbService methods directly');
      const writePool = dbService.getMySQLWritePool();
      return await writePool.getConnection();
    },
    end: () => {
      console.warn('⚠️  Legacy pool.end() called - Connection managed by singleton');
      // Don't actually close the connection as it's managed by the singleton
    }
  },

  // Mock readPool object with singleton methods
  readPool: {
    execute: readPoolExecute,
    query: readPoolQuery,
    getConnection: async () => {
      console.warn('⚠️  Using legacy readPool.getConnection - Consider using dbService methods directly');
      const readPool = dbService.getMySQLReadPool();
      return await readPool.getConnection();
    },
    end: () => {
      console.warn('⚠️  Legacy readPool.end() called - Connection managed by singleton');
      // Don't actually close the connection as it's managed by the singleton
    }
  },

  // Mock sequelize object with singleton methods
  sequelize: {
    query: sequelizeQuery,
    authenticate: async () => {
      console.warn('⚠️  Using legacy sequelize.authenticate - Connection managed by singleton');
      const sequelizeWrite = dbService.getSequelizeWrite();
      return await sequelizeWrite.authenticate();
    },
    close: () => {
      console.warn('⚠️  Legacy sequelize.close() called - Connection managed by singleton');
      // Don't actually close the connection as it's managed by the singleton
    },
    QueryTypes: require('sequelize').QueryTypes
  }
};

// Database-specific legacy connections
const userDatabaseConnections = {
  // User database specific pools
  userDatabaseReadPool: {
    execute: readPoolExecute, // User database reads also go through our read pool
    query: readPoolQuery,
    getConnection: async () => {
      console.warn('⚠️  Using legacy userDatabaseReadPool.getConnection');
      const readPool = dbService.getMySQLReadPool();
      return await readPool.getConnection();
    }
  }
};

// Utility functions for migration
const migrationUtils = {
  /**
   * Replace old MySQL createPool calls with singleton references
   * Use this in files that create their own pools
   */
  replacePool: () => {
    console.warn('⚠️  Replacing legacy pool creation with singleton reference');
    return legacyConnections.pool;
  },

  replaceReadPool: () => {
    console.warn('⚠️  Replacing legacy read pool creation with singleton reference');
    return legacyConnections.readPool;
  },

  replaceSequelize: () => {
    console.warn('⚠️  Replacing legacy sequelize creation with singleton reference');
    return legacyConnections.sequelize;
  },

  /**
   * Health check for all connections
   */
  healthCheck: async () => {
    return await dbService.healthCheck();
  },

  /**
   * Get connection status
   */
  getConnectionStatus: () => {
    return {
      isConnected: true, // Always true if singleton is working
      provider: 'Database Singleton Manager'
    };
  }
};

module.exports = {
  // Legacy connection objects for backward compatibility
  pool: legacyConnections.pool,
  readPool: legacyConnections.readPool,
  sequelize: legacyConnections.sequelize,
  userDatabaseReadPool: userDatabaseConnections.userDatabaseReadPool,

  // Migration utilities
  migrationUtils,

  // Direct access to the singleton service
  dbService,

  // Utility functions
  poolExecute,
  readPoolExecute,
  poolQuery,
  readPoolQuery,
  sequelizeQuery
};
