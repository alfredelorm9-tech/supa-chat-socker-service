const mongoose = require('mongoose')
function imageURL(image) {
  if (image != null) {
    return process.env.AWS_MEDIA_URL + image
  } else {
    return null
  }
}

const GroupSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  image: {
    type: String,
    // get: imageURL
  },
  description: {
    type: String
  },
  userId: {
    type: Array,
    required: true
  },
  participants: {
    type: Array,
    required: true,
    default: []
  }
},
{
  timestamps: true,
  toObject: { getters: true, setters: true, virtuals: false },
  toJSON: { getters: true, setters: true, virtuals: false }
})


const Group = mongoose.model('groups', GroupSchema)

module.exports = Group
