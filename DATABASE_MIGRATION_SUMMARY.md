# Database Migration Summary - Order Tracking Service

## Problem
The `orderTrackSercice.js` file was using the default database service which connects to the `supa-user` database, but order tracking related tables (`order_rider_current_location_details` and `rider_current_location_details`) should be in the `supa-rider` database.

## Solution
Created a specialized database service for handling multi-database operations in the order tracking context.

## Changes Made

### 1. Created New Service: `rider-database.service.js`
- **Location**: `services/rider-database.service.js`
- **Purpose**: Handles connections to both `supa-rider` and `supa-user` databases
- **Features**:
  - Separate connection pools for rider database (read/write)
  - Connection pool for user database (read-only)
  - Automatic connection management and health checks
  - Environment variable support for flexible configuration

### 2. Updated `orderTrackSercice.js`
- **Import**: Added `riderDbService` import
- **trackingOrder function**: 
  - Now uses `riderDbService.riderRead()` and `riderDbService.riderWrite()` for order tracking tables
  - Queries `order_rider_current_location_details` table in `supa-rider` database
- **updatingRiderLocation function**:
  - Uses `riderDbService.userRead()` for user table queries (`supa-user` database)
  - Uses `riderDbService.riderRead()` and `riderDbService.riderWrite()` for rider location tables (`supa-rider` database)

### 3. Updated `app.js`
- **Import**: Added `riderDbService` import
- **Initialization**: Added rider database service initialization in the `initializeApp()` function

## Database Routing

| Operation | Database | Method |
|-----------|----------|--------|
| User table queries | `supa-user` | `riderDbService.userRead()` |
| Order tracking tables | `supa-rider` | `riderDbService.riderRead()`/`riderDbService.riderWrite()` |
| Rider location tables | `supa-rider` | `riderDbService.riderRead()`/`riderDbService.riderWrite()` |

## Environment Variables (Optional)
The service supports the following environment variables for fine-grained database configuration:

### Rider Database
- `RIDER_DB_URL` - Host for rider database
- `RIDER_DB_USERNAME` - Username for rider database  
- `RIDER_DB_PASSWORD` - Password for rider database
- `RIDER_READ_DB_URL` - Host for rider read database (optional)
- `RIDER_READ_DB_USERNAME` - Username for rider read database (optional)
- `RIDER_READ_DB_PASSWORD` - Password for rider read database (optional)

### User Database
- `USER_READ_DB_URL` - Host for user read database (optional)
- `USER_READ_DB_USERNAME` - Username for user read database (optional)
- `USER_READ_DB_PASSWORD` - Password for user read database (optional)

**Note**: If these variables are not set, the service will fall back to using the `PRIMARY_DB_*` environment variables.

## Benefits

1. **Correct Database Routing**: Order and rider tracking data now goes to `supa-rider` database
2. **User Data Integrity**: User-related queries still access `supa-user` database
3. **Performance**: Separate connection pools for different database operations
4. **Flexibility**: Environment variable support for different deployment scenarios
5. **Backward Compatibility**: Existing database service remains unchanged
6. **Health Monitoring**: Built-in health checks for all database connections

## Testing
All files were checked for syntax errors and passed validation.

## Files Modified
1. `services/rider-database.service.js` (new file)
2. `services/orderTrackSercice.js` (updated imports and database calls)
3. `app.js` (added rider database initialization)

The order tracking service now correctly uses the `supa-rider` database for rider and order tracking operations while maintaining access to the `supa-user` database for user-related queries.
