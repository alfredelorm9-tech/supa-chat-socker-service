const mongoose = require('mongoose')

const ChatSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['text', 'heading', 'image', 'audio', 'video', 'document', 'reel', 'gif', 'location', 'tracking', 'voiceCall', 'videoCall', 'missedVoiceCall', 'missedVideoCall'],
      default: 'text'
    },
    groupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      default: null
    },
    userId: {
      type: String,
      required: true
    },
    message: {
      type: String,
      default: ''
    }
  },
  {
    timestamps: true,
    toObject: { getters: true, setters: true },
    toJSON: { getters: true, setters: true }
  }
)

const Chat = mongoose.model('chats', ChatSchema)

module.exports = Chat
