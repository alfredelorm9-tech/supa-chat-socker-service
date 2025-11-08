# Database Singleton Architecture Implementation

## Overview

This document describes the implementation of a singleton database connection pattern for the supa-chat-socket-service. The new architecture centralizes database connection management, provides read/write database separation, and ensures proper connection pooling and monitoring.

## Architecture Components

### 1. DatabaseManager (config/database.js)

The core singleton class that manages all database connections:

#### Features:
- **Singleton Pattern**: Only one instance exists throughout the application lifecycle
- **Read/Write Separation**: Separate connections for read and write operations
- **Multiple Database Support**: MySQL (via Sequelize and raw connections) + MongoDB
- **Connection Monitoring**: Health checks and automatic reconnection
- **Environment Configuration**: Uses environment variables for database credentials

#### Connection Types:
- `sequelizeWrite`: Sequelize instance for write operations
- `sequelizeRead`: Sequelize instance for read operations  
- `mysqlWritePool`: Raw MySQL pool for write operations
- `mysqlReadPool`: Raw MySQL pool for read operations
- `mongoConnection`: MongoDB connection via Mongoose

### 2. DatabaseService (services/database.service.js)

Service layer wrapper that provides convenient methods for database operations:

#### Methods:
- `query(sql, replacements, options)`: Auto-detects read/write operations
- `select(sql, replacements, options)`: Forces read database usage
- `insert/update/delete(sql, replacements, options)`: Forces write database usage
- `raw(sql, params)`: Raw SQL with auto-detection
- `rawRead/rawWrite(sql, params)`: Forced read/write raw SQL
- `transaction(callback)`: Database transactions
- `healthCheck()`: Connection health status

### 3. Migration Helper (services/migration.helper.js)

Backward compatibility layer that allows existing code to work without changes:

#### Features:
- **Legacy Pool Objects**: Mock `pool` and `readPool` objects
- **Legacy Sequelize Object**: Mock `sequelize` object
- **Warning System**: Logs warnings for legacy usage
- **Gradual Migration**: Allows incremental transition to new pattern

## Configuration

### Environment Variables

Update your `.env` file with the following variables:

```env
# Primary Database (Write Operations)
PRIMARY_DB_URL=your-write-db-host
PRIMARY_DB_USERNAME=your-write-db-user
PRIMARY_DB_PASSWORD=your-write-db-password
PRIMARY_DB_NAME=your-write-db-name

# Read Database (Read Operations)
READ_DB_URL=your-read-db-host
READ_DB_USERNAME=your-read-db-user
READ_DB_PASSWORD=your-read-db-password
READ_DB_NAME=your-read-db-name

# MongoDB Connection
MONGODB_URI=mongodb://user:password@host:port/database?authSource=admin
```

### Database Connection Details

The system currently uses these default configurations:

- **MySQL Write/Read**: `testing-rds.c70i0uecwex7.af-south-1.rds.amazonaws.com`
- **MongoDB**: `43.205.206.146:27017`

## Implementation Status

### ✅ Completed

1. **DatabaseManager Singleton**: Core singleton implementation
2. **DatabaseService**: Service layer wrapper
3. **Migration Helper**: Backward compatibility layer
4. **Updated Files**:
   - `config/database.js` - New singleton manager
   - `services/database.service.js` - Service wrapper
   - `services/migration.helper.js` - Compatibility layer
   - `models/index.js` - Updated to use singleton
   - `Group Chat/models/index.js` - Updated initialization
   - `services/chatservice.js` - Updated imports
   - `services/liveservice.js` - Updated imports
   - `services/orderTrackSercice.js` - Updated imports
   - `Group Chat/services/users/group.services.js` - Updated imports
   - `Group Chat/services/chat/chat.services.js` - Updated imports
   - `helpers/helper.js` - Updated imports
   - `app.js` - Added database service import

### 🔄 In Progress

1. **Pool Usage Migration**: Replace direct pool.execute() calls with dbService methods
2. **Query Optimization**: Implement proper read/write separation in queries
3. **Error Handling**: Enhanced error handling and retry logic

### 📋 Next Steps

1. **Test the Implementation**:
   ```bash
   npm start
   ```

2. **Monitor Connection Health**:
   ```javascript
   const { dbService } = require('./services/database.service');
   const status = await dbService.healthCheck();
   console.log('Database Status:', status);
   ```

3. **Gradual Migration**: Replace legacy patterns with new service methods

## Usage Examples

### Current Usage (Legacy - Still Works)

```javascript
// Old way - still works but shows warnings
const result = await pool.execute('SELECT * FROM users WHERE id = ?', [userId]);
const readResult = await readPool.execute('SELECT * FROM messages', []);
```

### New Recommended Usage

```javascript
const { dbService } = require('./services/database.service');

// Automatic read/write detection
const result = await dbService.query('SELECT * FROM users WHERE id = :userId', { userId });

// Explicit read operation
const messages = await dbService.select('SELECT * FROM messages');

// Explicit write operation
await dbService.insert('INSERT INTO users (name, email) VALUES (:name, :email)', { name, email });

// Raw SQL with auto-detection
const [rows] = await dbService.raw('SELECT COUNT(*) as count FROM users');

// Transaction
await dbService.transaction(async (t) => {
  await dbService.insert('INSERT INTO ...', {}, { transaction: t });
  await dbService.update('UPDATE ...', {}, { transaction: t });
});
```

## Benefits

### 1. **Connection Management**
- Single source of truth for all database connections
- Proper connection pooling and reuse
- Automatic connection monitoring and health checks

### 2. **Read/Write Separation**
- Improved performance through read replica usage
- Automatic query routing based on operation type
- Scalability for high-traffic applications

### 3. **Reliability**
- Connection retry logic and error handling
- Keep-alive mechanisms to prevent timeouts
- Graceful shutdown procedures

### 4. **Maintainability**
- Centralized configuration management
- Consistent connection patterns across the application
- Easy to modify connection settings

### 5. **Backward Compatibility**
- Existing code continues to work without changes
- Gradual migration path
- Warning system for legacy usage tracking

## Monitoring and Health Checks

### Health Check Endpoint

You can add a health check endpoint to monitor database connectivity:

```javascript
app.get('/health/database', async (req, res) => {
  try {
    const status = await dbService.healthCheck();
    res.json({
      status: 'healthy',
      connections: status,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      status: 'unhealthy',
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});
```

### Connection Monitoring

The DatabaseManager automatically:
- Runs keep-alive queries every 5 minutes
- Monitors connection events
- Logs connection status changes
- Provides health check methods

## Troubleshooting

### Common Issues

1. **Connection Refused**: Check database server availability and credentials
2. **Pool Timeout**: Adjust connection pool settings in DatabaseManager
3. **Memory Leaks**: Ensure proper connection release (handled automatically by singleton)

### Debug Mode

Enable debug logging by setting:
```env
NODE_ENV=development
```

This will show SQL queries and connection events in the console.

## Performance Considerations

### Connection Pooling

The system uses optimized connection pool settings:

- **Write Pool**: 10 max connections, 2 min connections
- **Read Pool**: 15 max connections, 5 min connections
- **Acquire Timeout**: 100 seconds
- **Idle Timeout**: 30 seconds

### Query Optimization

- Read queries automatically use read replicas
- Write queries use the primary database
- Connection reuse minimizes overhead
- Prepared statements prevent SQL injection

## Security

### Connection Security

- Environment variable based configuration
- No hardcoded credentials
- SSL/TLS support for database connections
- Connection string encryption capabilities

### Query Security

- Parameterized queries prevent SQL injection
- Input validation at service layer
- Transaction support for data consistency

## Conclusion

The singleton database architecture provides a robust, scalable, and maintainable foundation for database operations. The implementation maintains backward compatibility while providing a clear migration path to more efficient database usage patterns.

All existing functionality should continue to work without changes, while new development can take advantage of the improved architecture.
