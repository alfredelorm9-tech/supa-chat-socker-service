const mysql = require('mysql2/promise');
const { dbService } = require('../../services/database.service');
exports.verifyToken = async (req, res, next) => {
  var token = req.headers.token
  let userData = ''

  if (!token) return next(new Error('Auth Token Required'))

  try {
    const sql = 'SELECT record_id, _uuid FROM users WHERE _uuid = ?';
    const [results] = await dbService.rawRead(sql, [token]);
    if (results?.length > 0) {
      record_id = results[0]?.record_id
      _uuid = results[0]?._uuid
      // req.user = user;
      next()
    } else {
      return next(new Error('Invalid User Id'))
    }
  } catch (e) {
    console.log('Error', e.message)
    return next(new Error(e.message))
  }
};