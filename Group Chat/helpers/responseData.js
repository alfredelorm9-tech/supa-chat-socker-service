const _ = require('multi-lang')('lang.json')
const jwt = require('jsonwebtoken')

module.exports = {
  responseData: (message, result, req, success) => {
    const language = req.headers['language'] ? req.headers['language'] : 'en'
    let response = {}
    response.success = success
    response.message =
      _(message, language) || _('SOMETHING_WENT_WRONG', language)
    response.results = result
    return response
  },
  setMessage: (message, language) => {
    return __(message, language)
  },
  generateAuthToken: userData => {
    const token = jwt.sign(userData, process.env.JWT_SECRET, {
      expiresIn: process.env.tokenLife
    })
    const refreshToken = jwt.sign(userData, process.env.JWT_SECRET, {
      expiresIn: process.env.refreshTokenLife
    })
    return { token, refreshToken }
  },
  generateUniqueUserId: () => {
    const randomUserId = Math.floor(Math.random() * 1000000)
    return randomUserId.toString()
  },
  handleSocialIdExist: (req, res) => {
    return res.json(responseData('SOCIAL_ID_EXIST', {}, req, false))
  },

  generateRandomAlphanumericId: async () => {
    const minLength = 7
    const maxLength = 9
    const charset =
      'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

    const length = Math.floor(Math.random() * (maxLength - minLength + 1)) + minLength
    let result = ''
    for (let i = 0; i < length; i++) {
      const randomIndex = Math.floor(Math.random() * charset.length)
      result += charset.charAt(randomIndex)
    }
    return result
  }
}

