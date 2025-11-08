const mongoose = require('mongoose')

const userSchema = new mongoose.Schema(
  {
    userId: { type: String },
    // type: { type: String, ENUM: ['company', 'employee'] },
    dateOfJoining: { type: Date, default: new Date() },
    dateOfLeaving: { type: Date, default: null },
    unReadMessageCount: { type: Number, default: 0 },
    record_id: { type: Number },
    status: { type: Boolean, default: true }
  },
  {
    _id: false,
    toObject: { getters: true, setters: true },
    toJSON: { getters: true, setters: true }
  }
)

const ChatGroupSchema = new mongoose.Schema(
  {
    groupUser: {
      type: [userSchema],
      required: true
    },
    name: {
      type: String,
      required: true
    },
    groupId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true
    },
    status: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true,
    toObject: { getters: true, setters: true },
    toJSON: { getters: true, setters: true }
  }
)

const ChatGroup = mongoose.model('chatgroups', ChatGroupSchema)

module.exports = ChatGroup
