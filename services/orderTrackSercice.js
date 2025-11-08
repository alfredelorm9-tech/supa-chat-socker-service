const { v4: uuidv4 } = require('uuid')
const { dbService } = require('./database.service');
const { riderDbService } = require('./rider-database.service');
const { pool, readPool, userDatabaseReadPool } = require('./migration.helper');


module.exports = {
    trackingOrder: async (req, callback) => {
        const socketRef = req?.socketRef
        if (req?.orderNumber && req?.lat && req?.lng) {
            console.log(`Goind to trigger Order Number: ${req?.orderNumber} Lat: ${req?.lat}  Lng: ${req?.lng}`)
            socketRef.emit(`tracking-update-${req?.orderNumber}`, {
                lat: req?.lat,
                lng: req?.lng,
                orderNumber: req?.orderNumber
            })
            try {
                // Check if record exists in rider database
                const checkSql = 'SELECT * FROM order_rider_current_location_details WHERE order_number = ?'
                const [rows] = await riderDbService.riderRead(checkSql, [req?.orderNumber])

                if (rows.length === 0) {
                    // Insert new record in rider database
                    const insertSql = 'INSERT INTO order_rider_current_location_details (order_number, lat, lng) VALUES (?, ?, ?)'
                    await riderDbService.riderWrite(insertSql, [req?.orderNumber, req?.lat, req?.lng])
                } else {
                    // Update existing record in rider database
                    const updateSql = 'UPDATE order_rider_current_location_details SET lat = ?, lng = ? WHERE order_number = ?'
                    await riderDbService.riderWrite(updateSql, [req?.lat, req?.lng, req?.orderNumber])
                }
            } catch (err) {
                console.error('Error while Updating Location', err);
            }
            callback?.({
                status: true,
                message: 'Location Update Successfully'
            })
        } else {
            console.log(`Missing Data Order Number: ${req?.orderNumber} Lat: ${req?.lat}  Lng: ${req?.lng}`)
            callback?.({
                status: false,
                message: 'Order number, Lat, Lng is required.'
            })
        }
    },
    updatingRiderLocation: async (req, callback) => {
        if (req?.userId && req?.lat && req?.lng) {
            try {
                // Check if record exists in user database
                const userSql = 'SELECT * FROM users WHERE record_id = ?'
                const [userTableRecord] = await riderDbService.userRead(userSql, [req?.userId])
                
                if (userTableRecord && userTableRecord?.[0]) {
                    if (userTableRecord?.[0]?.rider) {
                        const riderId = userTableRecord?.[0]?.rider_id
                        
                        // Check if rider location record exists in rider database
                        const riderLocationSql = 'SELECT * FROM rider_current_location_details WHERE rider_id = ?'
                        const [rows] = await riderDbService.riderRead(riderLocationSql, [riderId])
                        
                        console.log('Rider Current Location Details:', rows);
                        
                        if (rows.length === 0) {
                            // Insert new record in rider database
                            const uuid = uuidv4();
                            const insertSql = 'INSERT INTO rider_current_location_details (_uuid, rider_id, lat, lng) VALUES (?, ?, ?, ?)'
                            await riderDbService.riderWrite(insertSql, [uuid, riderId, req?.lat, req?.lng])
                        } else {
                            // Update existing record in rider database
                            const updateSql = 'UPDATE rider_current_location_details SET lat = ?, lng = ? WHERE rider_id = ?'
                            await riderDbService.riderWrite(updateSql, [req?.lat, req?.lng, riderId])
                        }
                        
                        callback?.({
                            status: true,
                            message: 'Location Update Successfully.'
                        })
                    } else {
                        callback?.({
                            status: false,
                            message: 'Rider Not Online/You are not a rider.'
                        })
                    }
                } else {
                    callback?.({
                        status: false,
                        message: 'Rider Not Found.'
                    })
                }
            } catch (err) {
                console.error('Error while Updating Location', err);
            }
        } else {
            console.log(`Missing Data Order Number: ${req?.orderNumber} Lat: ${req?.lat}  Lng: ${req?.lng}`)
            callback?.({
                status: false,
                message: 'Order number, Lat, Lng is required.'
            })
        }
    },
}