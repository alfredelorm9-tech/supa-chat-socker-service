const User = require('../../models/user.model')
const Otp = require('../../models/otp.model')

const {
  generateOTP
} = require('../../helpers/helper')
const { isEmpty } = require('lodash')
const {
  responseData,
  generateAuthToken
} = require('../../helpers/responseData')
const moment = require('moment')
const { default: axios } = require('axios')

module.exports = {
  sendOtpLogin: async (req, res) => {
    try {
      const { countryCode, mobile } = req.body
      let isUserExist = await User.findOne({ countryCode, mobile })
      if (!isEmpty(isUserExist)) {
        if (isUserExist?.status == 'active') {
          const otp = await generateOTP()
          await Otp.deleteMany({ role: 'user', countryCode, mobile })
          const mobileOtpRecord = await Otp.create({
            role: 'user',
            countryCode,
            mobile,
            otp
          })
          return res.json(
            responseData(
              'OTP_SENT',
              { mobileOtpId: mobileOtpRecord?._id },
              req,
              true
            )
          )
        }
        return res.json(responseData('UNAUTHENTICATED', {}, req, false))
      }
      return res.json(responseData('USER_NOT_FOUND', {}, req, false))
    } catch (error) {
      console.log('error', error)
      return res.json(responseData('ERROR_OCCUR', error.message, req, false))
    }
  },
  verifyOtpLogin: async (req, res) => {
    try {
      const { mobileOtpId, otp, deviceId, deviceType, deviceToken } = req.body

      const OTP_EXPIRATION_SECONDS = process.env.OTP_EXPIRATION_SECONDS || 60

      const checkMobileOtp = await Otp.findOne({ _id: mobileOtpId, otp })

      if (isEmpty(checkMobileOtp)) {
        return res.json(responseData('OTP_NOT_VERIFIED', {}, req, false))
      }

      const currentTime = moment()
      const timeDifferenceMobile = currentTime.diff(
        checkMobileOtp?.createdAt,
        'seconds'
      )

      if (timeDifferenceMobile > parseInt(OTP_EXPIRATION_SECONDS)) {
        return res.json(responseData('MOBILE_OTP_EXPIRED', {}, req, false))
      }

      let isUserExist = await User.findOne({
        countryCode: checkMobileOtp?.countryCode,
        mobile: checkMobileOtp?.mobile
      })

      if (!isEmpty(isUserExist)) {
        await Otp.findOneAndRemove({
          _id: mobileOtpId
        })
        isUserExist = isUserExist.toJSON()

        let updatedInfo = {
          deviceId,
          deviceType,
          deviceToken
        }

        isUserExist = await User.findOneAndUpdate(
          { _id: isUserExist._id },
          updatedInfo,
          { new: true }
        )
        isUserExist = isUserExist.toJSON()
        isUserExist.role = 'user'
        const deviceTokenBoth = generateAuthToken(isUserExist)
        return res.json(
          responseData(
            'ACCOUNT_LOGIN',
            { ...isUserExist, ...deviceTokenBoth },
            req,
            true
          )
        )
      }
      return res.json(responseData('ERROR_OCCUR', {}, req, false))
    } catch (error) {
      console.log('error', error)
      return res.json(responseData('ERROR_OCCUR', error.message, req, false))
    }
  }
}
