const mongoose = require('mongoose');
const VideoWatchTimeHistory = require('../schema/VideoWatchTimeHistory');

// MongoDB connection URI
// const uri = 'mongodb://192.168.1.125:27017/video-service';

// mongoose.connect(uri, { useNewUrlParser: true, useUnifiedTopology: true })
//     .then(() => {
//         console.log('Connected to MongoDB');
//     })
//     .catch((error) => {
//         console.error('Error connecting to MongoDB', error);
//     });

module.exports = {
    videoWatchTime: async (req, callback) => { },

   
}