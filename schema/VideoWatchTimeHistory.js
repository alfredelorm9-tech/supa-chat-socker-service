const mongoose = require('mongoose');
const { Schema } = mongoose;
const { v4: uuidv4 } = require('uuid');

// Define schema
const videoWatchTimeHistory = new Schema({
    _id: {
        type: Schema.Types.ObjectId,
        default: () => new mongoose.Types.ObjectId(), // Properly initializing ObjectId
    },
    recordId: {
        type: Number,
        index: true, // Equivalent to @Field("record_id")
    },
    uuid: {
        type: String,
        default: uuidv4, // Automatically assign UUID
    },
    isActive: {
        type: Boolean,
        default: true,
    },
    createdAt: {
        type: Date,
        default: () => new Date(),
    },
    updatedAt: {
        type: Date,
        default: () => new Date(),
    },
    deleted: {
        type: Boolean,
        default: false,
    },
    userId: {
        type: String,
        index: true, // Field name can be mapped via 'name'
    },
    watchSec: {
        type: Number,
        required: true, // Equivalent to @NotNull
    },
    capturedAt: {
        type: Date,
        default: () => new Date(),
    },
}, {
    timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' } // Automatically handles createdAt and updatedAt
});

// Define model
const VideoWatchTimeHistory = mongoose.model('video_watch_time_history', videoWatchTimeHistory);

module.exports = VideoWatchTimeHistory;
