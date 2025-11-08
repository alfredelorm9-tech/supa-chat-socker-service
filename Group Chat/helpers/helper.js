const { responseData } = require('./responseData')
const crypto = require('crypto')
const _ = require('lodash')
const dotenv = require('dotenv')
dotenv.config()
const moment = require('moment')
const fs = require('fs')
const { default: mongoose } = require('mongoose')
const { isEmpty } = require('lodash')
const { v4: uuidv4 } = require("uuid");
const Group = require("../models/chatGroup.model");
const GroupModel = require('../models/group.model')


module.exports = {

  generatePutPresignedUrl: async (bucketName, objectKey, ContentType, expiresIn = 60) => {
    const command = new PutObjectCommand({
      Bucket: bucketName,
      Key: objectKey,
      ContentType // Specify the content type if needed
    });
    try {
      return getSignedUrl(s3Client, command, { expiresIn });
    } catch (err) {
      console.error('Error generating presigned URL:', err);
    }
  },
  filterByLearningTopic: function (whereStatement, topic) {
    if (topic) {
      topic = topic?.trim()

      whereStatement.topic = { $regex: topic, $options: 'i' }
    }
  },

  async deleteImageFromS3(objectKey) {
    const params = {
      Bucket: process.env.AWS_BUCKET_NAME,
      Key: objectKey,
    };

    try {
      const command = new DeleteObjectCommand(params);
      const response = await s3Client.send(command);
      console.log('Image deleted successfully:', response);
    } catch (error) {
      console.error('Error deleting image:', error);
    }
  },

  generateSecureReferralCode(length) {
    const characters =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
    const charactersLength = characters.length
    let referralCode = ''

    for (let i = 0; i < length; i++) {
      const randomIndex = crypto.randomInt(0, charactersLength)
      referralCode += characters.charAt(randomIndex)
    }

    return referralCode
  },
  handlePaymentRequestDebit: async function (
    user,
    amount,
    newPaymentRequestId
  ) {
    await User.updateOne({ _id: user._id }, { $inc: { walletAmount: -amount } })

    let commonTransactionObjectData = {
      transactionId: 'txn-' + Date.now(),
      transactionAmount: amount,
      senderId: user._id,
      senderType: user.userType,
      receiverId: null,
      receiverType: null,
      transactionType: 'paymentRequestAmountDebit',
      userType: user.userType
    }

    let transactionObjectForReceiverData =
      module.exports.createTransactionObject(
        constant.type.debit,
        commonTransactionObjectData
      )
    transactionObjectForReceiverData.requestId = newPaymentRequestId

    await TransactionModel.create(transactionObjectForReceiverData)
  },
  sendNotificationAndroidIos: async function (
    receiverUser,
    title,
    description
  ) {
    console.log('receiverUser', receiverUser, title, description)
    await Notification.create({ userId: receiverUser?._id, userType: 'user', title, description })
    if (receiverUser?.deviceType === 'android' && receiverUser?.notifications) {
      if (!_.isEmpty(receiverUser?.deviceToken)) {
        const messages = [
          {
            data: {
              title: title,
              body: description
              // type: type,
              // data: JSON.stringify(payload)
            },
            token: receiverUser?.deviceToken,
            android: { ttl: 10, priority: 'high' }
          }
        ]
        await sendNotification.sendNotifications(messages)
      }
    }
    if (receiverUser?.deviceType === 'ios' && receiverUser?.notifications) {
      if (!_.isEmpty(receiverUser?.deviceToken)) {
        const messages = [
          {
            notification: {
              title: title,
              body: description
            },
            // data: {
            //   type: type,
            //   ...obj,
            //   ...payload
            // },
            apns: {
              payload: {
                aps: {
                  sound: 'default'
                }
              }
            },
            token: receiverUser?.deviceToken,
            android: { ttl: 10, priority: 'high' }
          }
        ]
        console.log('messages', messages)
        await sendNotification.sendNotifications(messages)
      }
    }
  },
  handleListRequest: async function (data) {
    let {
      page,
      pageSize,
      keyword,
      status,
      startDate,
      endDate,
      sortKey,
      sortType
    } = data
    let whereStatement = {}
    let condition = {}

    page = parseInt(page) || 1
    const limit = parseInt(pageSize) || 10
    module.exports.filterByKeyword(whereStatement, keyword)
    module.exports.filterByStatus(whereStatement, status)
    module.exports.filterByDateRange(condition, startDate, endDate)
    const finalCondition = {
      ...whereStatement,
      ...condition
    }
    const sortPattern = { createdAt: -1 }
    module.exports.sortData(sortPattern, sortKey, sortType)
    return [
      { $match: finalCondition },
      { $sort: sortPattern },
      ...module.exports.getPaginationArray(parseInt(page), limit)
    ]
  },

  buildAggregationPipeline: async function (
    sortPattern,
    finalCondition,
    page,
    limit
  ) {
    return [
      { $sort: sortPattern },
      {
        $addFields: {
          paymentProof: {
            $cond: {
              if: { $ne: ['$paymentProof', null] },
              then: {
                $concat: [process.env.AWS_MEDIA_URL, '$paymentProof']
              },
              else: ''
            }
          }
        }
      },
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: '_id',
          as: 'tourist',
          pipeline: constant.staticProjectionQueryForUser
        }
      },
      {
        $unwind: {
          path: '$tourist',
          preserveNullAndEmptyArrays: true
        }
      },
      {
        $lookup: {
          from: 'users',
          localField: 'acceptedBy',
          foreignField: '_id',
          as: 'local',
          pipeline: constant.staticProjectionQueryForUser
        }
      },
      {
        $unwind: {
          path: '$local',
          preserveNullAndEmptyArrays: true
        }
      },
      { $match: finalCondition },

      ...module.exports.getPaginationArray(parseInt(page), limit)
    ]
  },

  buildScratchCardAggregationPipeline: async function (
    finalCondition,
    sortPattern,
    page,
    limit
  ) {
    return [
      { $match: finalCondition },
      { $sort: sortPattern },
      {
        $lookup: {
          from: 'scratchcardhistories',
          let: { scratchCardId: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ['$scratchCardId', '$$scratchCardId'] }
              }
            },
            {
              $lookup: {
                from: 'users',
                localField: 'userId',
                foreignField: '_id',
                as: 'userDetail',
                pipeline: [...constant.staticProjectionQueryForUser]
              }
            },
            {
              $unwind: {
                path: '$userDetail',
                preserveNullAndEmptyArrays: true
              }
            }
          ],
          as: 'scratchCardUsageDetail'
        }
      },
      {
        $addFields: {
          scratchCardUsedHistory: {
            $cond: {
              if: { $eq: [{ $size: '$scratchCardUsageDetail' }, 0] },
              then: {}, // Empty object
              else: { $arrayElemAt: ['$scratchCardUsageDetail', 0] } // Take the first element
            }
          }
        }
      },
      {
        $project: {
          scratchCardUsageDetail: 0
        }
      },
      ...module.exports.getPaginationArray(parseInt(page), limit)
    ]
  },
  buildCommonTransactionAggregationPipeline: async function (
    sortPattern,
    finalCondition,
    page,
    limit,
    userId,
    requestDetailsPipeline
  ) {
    return [
      { $match: finalCondition },
      { $sort: sortPattern },
      {
        $lookup: {
          from: 'users',
          localField: userId,
          foreignField: '_id',
          as: 'user',
          pipeline: constant.staticProjectionQueryForUser
        }
      },
      {
        $unwind: {
          path: '$user',
          preserveNullAndEmptyArrays: true
        }
      },

      ...requestDetailsPipeline,

      {
        $project: {
          transactionId: 1,
          transactionAmount: 1,
          transactionType: 1,
          type: 1,
          senderId: 1,
          senderType: 1,
          receiverId: 1,
          receiverType: 1,
          createdAt: 1,
          status: 1,
          requestId: 1,
          modeOfPayment: 1,
          user: 1,
          rewardRequestDetails: 1,
          paymentRequestDetails: 1,
          scratchCardDetails: 1
        }
      },

      ...module.exports.getPaginationArray(parseInt(page), limit)
    ]
  },
  createLookupForUserDetail: async function (pipelineArray) {
    return [
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: '_id',
          as: 'userDetail',
          pipeline: pipelineArray
        }
      },
      {
        $unwind: {
          path: '$userDetail',
          preserveNullAndEmptyArrays: true
        }
      }
    ]
  },
  processEarningManagerGraph: async function (req, res, fetchFunction) {
    try {
      let { startDate, endDate, type } = req.query
      if (!startDate || !endDate) {
        return res.json(responseData('DATE_REQUIRED', {}, req, false))
      } else {
        startDate = new Date(startDate)
        endDate = new Date(endDate)
      }
      const dates = module.exports.getDatesByType(type, startDate, endDate)

      if (!dates.success) {
        return res.json(responseData(dates.message, {}, req, false))
      }
      let paymentRequests = await fetchFunction(
        startDate,
        endDate,
        req.user._id
      )
      let result = module.exports.processPaymentRequests(
        paymentRequests,
        type,
        dates.data
      )

      result.xAxis = module.exports.formatXAxisByType(type, result.xAxis)

      if (isEmpty(result?.xAxis) || isEmpty(result?.yAxis)) {
        return res.json(
          responseData('PAYMENT_REQUEST_DATE_NOT_FOUND', {}, req, false)
        )
      }
      //for dynamic just remove line below this (result.yAxis)
      result.yAxis = [
        10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 10, 25, 36, 5, 5, 58, 58, 69, 5,
        28, 85, 96, 36, 78, 85, 96, 12, 25, 25, 23, 12
      ]
      return res.json(responseData('PAYMENT_REQUEST_DETAIL', result, req, true))
    } catch (error) {
      return res.json(responseData('ERROR_OCCUR', error.message, req, false))
    }
  },

  processPaymentRequest: async function (_id, paymentRequestId, req, res) {
    try {
      const user = await User.findOne({ _id, userType: constant.type.local })
      if (isEmpty(user)) {
        return res.json(responseData('USER_NOT_FOUND', {}, req, false))
      }
      let paymentReqRecord = await paymentRequest.findOne({
        _id: paymentRequestId,
        status: constant.status.pending
      })
      if (isEmpty(paymentReqRecord)) {
        return res.json(
          responseData('PAYMENT_REQUEST_NOT_EXIST', {}, req, false)
        )
      }
      return
    } catch (error) {
      console.log(error)
      return res.json(responseData('ERROR_OCCUR', error.message, req, false))
    }
  },
  getModelByType: (type) => {
    const typeToModelMapping = {
      [constant.type.admin]: Admin,
      [constant.type.subAdmin]: Admin,
      [constant.type.user]: User,
      [constant.type.faq]: Faq,
      [constant.type.country]: Country,
      [constant.staticKeywords.email]: EmailTemplate,
      [constant.staticKeywords.staticContent]: StaticContent,
      [constant.staticKeywords.banner]: Banner,
      [constant.staticKeywords.learningManager]: learningManagerModel,
      [constant.staticKeywords.adManager]: adManagerModel

    }

    return type in typeToModelMapping ? typeToModelMapping[type] : null
  },
  generateUniquePersonalCode(length) {
    const characters = '0123456789'
    const charactersLength = characters.length
    let personalCode = ''

    // Generate the desired length of the code
    for (let i = 0; i < length; i++) {
      const randomIndex = Math.floor(Math.random() * charactersLength)
      personalCode += characters.charAt(randomIndex)
    }

    return personalCode
  },
  generateRandomAlphanumeric(length) {
    const passwordLength = length
    let numberChars = '0123456789'
    let upperChars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
    let lowerChars = 'abcdefghijklmnopqrstuvwxyz'
    let specialChars = '#?@$%&'
    let allChars = numberChars + upperChars + lowerChars + specialChars
    let randPasswordArray = Array(passwordLength)
    randPasswordArray[0] = numberChars
    randPasswordArray[1] = upperChars
    randPasswordArray[2] = lowerChars
    randPasswordArray[3] = specialChars
    randPasswordArray = randPasswordArray.fill(allChars, 4)
    return shuffleArray(
      randPasswordArray.map((x) => x[Math.floor(Math.random() * x.length)])
    ).join('')
  },

  async calculateRewardAmount(amount) {
    const globalSetting = await module.exports.getAdminSetting()
    const globalSettingPercentage = globalSetting?.rewardAmountPercentage || 0
    return module.exports.generatePercentage(amount, globalSettingPercentage)
  },
  buildPaymentRequestObject(
    id,
    userId,
    amount,
    qrCodeString,
    referenceNumber,
    rewardAmount
  ) {
    return {
      _id: id,
      userId: userId,
      amount: amount,
      qrCodeString: qrCodeString,
      status: constant.status.pending,
      referenceNumber: referenceNumber,
      // createdAt: new Date(),
      rewardAmount: rewardAmount
    }
  },
  generateRandomPassword: async () => {
    const length = 10
    async function generateRandomBytes(byteLength) {
      const array = new Uint8Array(byteLength)
      crypto.getRandomValues(array)
      return array
    }

    const randomBytes = await generateRandomBytes(length)
    const charset =
      'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
    let password = ''
    for (let i = 0; i < length; i++) {
      const randomIndex = randomBytes[i] % charset.length
      password += charset.charAt(randomIndex)
    }
    return password
  },
  getAllLocalUsers: async () => {
    return User.find(
      { userType: constant.type.local },
      {
        _id: 1,
        firstName: 1,
        lastName: 1,
        email: 1,
        mobile: 1,
        country: 1,
        countryCode: 1,
        deviceId: 1,
        deviceToken: 1,
        deviceType: 1,
        notifications: 1,
        isBusy: 1
      }
    )
  },

  createNotificationsForLocalUsers: async (
    localUsers,
    requestObject,
    generatedSymbolAmount
  ) => {
    localUsers?.map(async (data) => {
      const theLocalUserId = data._id
      const paymentDetails = await paymentRequest
        .findOne({ acceptedBy: theLocalUserId })
        .sort({ createdAt: -1 })

      const notificationObject = {
        title: 'New payment request ',
        description: `A new payment request for ${generatedSymbolAmount} is created by tourist.`,
        userId: data?._id,
        type: 'paymentRequest',
        requestId: requestObject?._id,
        requestStatus: constant.status.pending
      }
      const currentDate = dayjs()
      const acceptedAtDateTime = dayjs(paymentDetails?.acceptedAt)

      const secondsDifference = currentDate.diff(acceptedAtDateTime, 'second')

      if (secondsDifference > 90) {
        await UserNotificationModel.create(notificationObject)
        if (data?.notifications) {
          await module.exports.sendNotificationAndroidIos(
            data,
            notificationObject?.title,
            notificationObject?.description,
            'newPaymentRequest'
          )
        }
      } else {
        if (!data.isBusy) {
          await UserNotificationModel.create(notificationObject)
          if (data?.notifications) {
            await module.exports.sendNotificationAndroidIos(
              data,
              notificationObject?.title,
              notificationObject?.description,
              'newPaymentRequest'
            )
          }
        }
      }
    })
  },
  generateRandomNumber(length) {
    const minLength = Math.pow(10, length - 1)
    const maxLength = Math.pow(10, length) - 1
    return Math.floor(Math.random() * (maxLength - minLength + 1)) + minLength
  },
  generateOTP: async (length) => {
    return 1234
  },
  capitalizeFirstLetter: (string) => {
    return string.charAt(0).toUpperCase() + string.slice(1).toLowerCase()
  },
  imageFilter: function (req, file, cb) {
    const fileName = file?.originalname.toLowerCase()
    let ext_list = ['jpg', 'jpeg', 'png', 'gif', 'GIF', 'svg', 'txt']

    let ext = fileName.split('.').pop()
    if (!ext_list.includes(ext)) {
      const error = new Error(`Only ${ext_list.join(',')} files are allowed.`)
      error.status = 422
      error.type = 'fileValidation'
      return cb(error, false)
    }
    if (_.isEmpty(fileName)) {
      const error = new Error('Please upload a valid file.')
      error.status = 422
      return cb(error, false)
    }
    return cb(null, true)
  },
  jsonFilter: function (req, file, cb) {
    const fileName = file?.originalname.toLowerCase()
    let ext_list = ['json', 'JSON']

    let ext = fileName.split('.').pop()
    if (!ext_list.includes(ext)) {
      const error = new Error(`Only ${ext_list.join(',')} files are allowed.`)
      error.status = 422
      error.type = 'fileValidation'
      return cb(error, false)
    }
    if (_.isEmpty(fileName)) {
      const error = new Error('Please upload a valid file.')
      error.status = 422
      return cb(error, false)
    }
    return cb(null, true)
  },
  filterByStatus: function (whereStatement, status) {
    if (status) {
      whereStatement.status = status
    }
  },
  filterByKYCStatus: function (whereStatement, kycStatus) {
    if (kycStatus) {
      whereStatement.kycStatus = kycStatus
    }
  },

  filterByCount: function (whereStatement, key, from, to) {
    if (key && from && to) {
      whereStatement[key] = {
        $gte: parseInt(from), $lte: parseInt(to)
      }
    }
  },
  filterBySlug: function (whereStatement, slug) {
    if (slug) {
      whereStatement.slug = slug
    }
  },
  filterByAddedBy: function (whereStatement, addedBy) {
    if (addedBy) {
      whereStatement.addedBy = addedBy
    }
  },
  filterByReferralCodeOrUpcCode: function (
    referralCodeUpcCodeStatement,
    referralCodeUpcCode
  ) {
    if (referralCodeUpcCode) {
      referralCodeUpcCodeStatement.$or = ['referralCode', 'upcCode'].map(
        (field) => ({
          [field]: { $regex: userType, $options: 'i' }
        })
      )
    }
  },
  filterByKeyword: function (whereStatement, keyword) {
    if (keyword) {
      keyword = keyword.trim()
      whereStatement.$or = [
        'firstName',
        'lastName',
        'email',
        'mobile',
        'name',
        'title',
        'idApi',
        'teamName',
        'teamShortName',
        'playerName',
        'user.fullName'
      ].map((field) =>
        (field == 'walletAmount' || field == "idApi")
          ? {
            [field]: { $eq: parseInt(keyword) || 0 }
          }
          : {
            [field]: { $regex: keyword, $options: 'i' }
          }
      )
    }
  },
  filterByAdType: function (whereStatement, keyword) {
    if (keyword) {
      keyword = keyword.trim()
      whereStatement.$or = [
        'adType'
      ].map((field) =>
        (field == 'walletAmount' || field == "idApi")
          ? {
            [field]: { $eq: parseInt(keyword) || 0 }
          }
          : {
            [field]: { $regex: keyword, $options: 'i' }
          }
      )
    }
  },
  filterByContestName: function (whereStatement, keyword) {
    if (keyword) {
      keyword = keyword?.trim()
      whereStatement.name = { $regex: keyword, $options: 'i' }
    }
  },
  filterByKeywordForTransactionList: function (whereStatement, keyword) {
    if (keyword) {
      keyword = keyword.trim()
      whereStatement.$or = [

        "transactionId",
        'senderDetails.firstName',
        'senderDetails.lastName',
        'senderDetails.fullName',
        'senderDetails.email',

        'receiverDetails.firstName',
        'receiverDetails.lastName',
        'receiverDetails.fullName',
        'receiverDetails.email'
      ].map((data) =>
        data == 'walletAmount'
          ? {
            [data]: { $eq: parseFloat(keyword) || 0 }
          }
          : {
            [data]: { $regex: keyword, $options: 'i' }
          }
      )
    }
  },
  filterBySeriesID: function (whereStatement, keyword) {
    if (keyword) {
      keyword = parseInt(keyword.trim())
      whereStatement.seriesId = keyword
    }

  },
  filterBySeriesIDMongo: function (whereStatement, keyword) {
    if (keyword) {
      keyword = keyword.trim()
      whereStatement._id = keyword
    }

  },
  filterByMatchId: function (whereStatement, keyword) {
    if (keyword) {
      keyword = parseInt(keyword.trim())
      whereStatement.matchId = keyword
    }

  },
  filterByMatchIdMongo: function (whereStatement, keyword) {
    if (keyword) {
      keyword = keyword.trim()
      whereStatement.matchId = keyword
    }

  },
  filterByContestIdMongo: function (whereStatement, keyword) {
    if (keyword) {
      keyword = keyword.trim()
      whereStatement._id = new mongoose.Types.ObjectId(keyword)
    }

  },
  filterByCreatedBy: function (whereStatement, keyword) {
    if (keyword) {
      keyword = keyword.trim()
      whereStatement.createdBy = keyword
    }
  },


  filterByCategory: function (whereStatement, keyword) {
    if (keyword) {
      keyword = keyword.trim()
      whereStatement.$or = ['category'].map((field) =>
        field !== 'walletAmount'
          ? {
            [field]: { $regex: keyword, $options: 'i' }
          }
          : {
            [field]: { $eq: parseFloat(keyword) || 0 }
          }
      )
    }
  },
  filterByUserType: function (userTypeStatement, userType) {
    if (userType) {
      userTypeStatement.userType = { $regex: userType, $options: 'i' }
    }
  },
  filterByKYC: function (kycCondition, isKYCVerified) {
    if (isKYCVerified) {
      if (isKYCVerified === 'KYCNotUploadedYet') {
        kycCondition.kycRecord = { $exists: false }
      } else if (
        isKYCVerified === 'approved' ||
        isKYCVerified === 'pending' ||
        isKYCVerified === 'rejected'
      ) {
        kycCondition.$or = [
          { 'kycRecord.isApproved': { $regex: isKYCVerified, $options: 'i' } }
        ]
      } else {
        return null
      }
    }
  },
  filterByIsReplied: function (isRepliedStatement, isReplied) {
    const boolValue = isReplied === 'true'
    if (isReplied) {
      isRepliedStatement.replied = boolValue
    }
  },
  filterByTitle: function (whereStatement, keyword) {
    if (keyword) {
      whereStatement.$or = ['title'].map((field) => ({
        [field]: { $regex: keyword, $options: 'i' }
      }))
    }
  },
  filterByKeywordEmail: function (whereStatementForEmail, keyword) {
    if (keyword) {
      whereStatementForEmail.$or = [
        { 'user.email': { $regex: keyword, $options: 'i' } }
      ]
    }
  },
  filterByDateRange: function (condition, startDate, endDate) {
    if (startDate && endDate) {
      const enddate = moment(endDate).endOf('day')
      condition.createdAt = {
        $gte: new Date(startDate),
        $lte: new Date(enddate)
      }
    } else if (startDate && !endDate) {
      condition.createdAt = {
        $gte: new Date(startDate),
        $lte: new Date(Date.now())
      }
    } else if (!startDate && endDate) {
      const enddate = moment(endDate).endOf('day')
      condition.createdAt = {
        $lte: new Date(enddate)
      }
    }
  },
  filterByDateRangeForStartEndDate: function (condition, startDate, endDate) {
    let initialDate = new Date(startDate)
    let finalDate = new Date(endDate)

    if (startDate && endDate) {
      condition.startDate = { $gte: initialDate }
      condition.endDate = { $lte: finalDate }
    } else if (startDate && !endDate) {
      condition.startDate = { $gte: initialDate }
    } else if (!startDate && endDate) {
      condition.endDate = { $lte: finalDate }
    }
  },

  filterByDateRangeForDateCount: function (startDate, endDate) {
    const dateArray = []
    let currentDate = moment(startDate)
    const lastDate = moment(endDate)

    while (currentDate <= lastDate) {
      dateArray.push(moment(currentDate).format('YYYY-MM-DD'))
      currentDate = moment(currentDate).add(1, 'days')
    }

    return dateArray
  },
  sortData: function (sortPattern, sortBy, sortType) {
    if (sortBy && sortType) {
      if (sortBy === "winning") {
        delete sortPattern.createdAt
        sortPattern["player1WinningAmount"] = module.exports.ternaryCondition(sortType === 'asc', 1, -1)
        sortPattern["player2WinningAmount"] = module.exports.ternaryCondition(sortType === 'asc', 1, -1)
        sortPattern["teamAWinningAmount"] = module.exports.ternaryCondition(sortType === 'asc', 1, -1)
        sortPattern["teamBWinningAmount"] = module.exports.ternaryCondition(sortType === 'asc', 1, -1)

      } else {
        delete sortPattern.createdAt
        sortPattern[sortBy] = module.exports.ternaryCondition(sortType === 'asc', 1, -1)
      }
    }
  },
  filterByCountForSpecificKey: function (object, key, from, to) {
    if (key && from && to) {
      object[key] = {
        $gte: parseInt(from), $lte: parseInt(to)
      }
    }
  },

  createArrayFilterForEntryFee: function (object, array) {
    if (array.length > 0) {
      let orArray = array?.map(({ min, max }) => ({
        entryFee: { $gte: min, $lte: max }
      }))
      object["$or"] = orArray
    }
  },
  createArrayFilterForWinnings: function (object, array) {
    if (array.length > 0) {
      let orArray = array?.map(({ min, max }) => ({
        winningAmount: { $gte: min, $lte: max }
      }))
      object["$or"] = orArray
    }
  },
  createArrayFilterForSpotsRange: function (object, array) {
    if (array.length > 0) {
      let orArray = array?.map(({ min, max }) => ({
        spots: { $gte: min, $lte: max }
      }))
      object["$or"] = orArray
    }
  },

  createArrayFilterForWinningRange: function (object, array) {
    if (array.length > 0) {
      let orArray = array.map(({ min, max }) => ({
        $or: [
          { player1WinningAmount: { $gte: min, $lte: max } },
          { player2WinningAmount: { $gte: min, $lte: max } },
          { teamAWinningAmount: { $gte: min, $lte: max } },
          { teamBWinningAmount: { $gte: min, $lte: max } },
        ]
      }));
      object["$or"] = orArray;
    }

  },
  getPaginationArray: function (page, limit) {
    return [
      {
        $facet: {
          paginatedResults: [{ $skip: (page - 1) * limit }, { $limit: limit }],
          totalCount: [
            {
              $count: 'value'
            }
          ]
        }
      },
      {
        $unwind: '$totalCount'
      },
      {
        $addFields: {
          docs: '$paginatedResults',
          totalDocs: '$totalCount.value',
          limit: limit,
          page: page,
          totalPages: {
            $ceil: {
              $divide: ['$totalCount.value', limit]
            }
          },
          pagingCounter: page,
          hasPrevPage: {
            $cond: {
              if: { $gt: [page, 1] },
              then: true,
              else: false
            }
          },
          hasNextPage: {
            $cond: {
              if: {
                $lt: [
                  page,
                  { $ceil: { $divide: ['$totalCount.value', limit] } }
                ]
              },
              then: true,
              else: false
            }
          },
          prevPage: {
            $cond: {
              if: { $gt: [page, 1] },
              then: page - 1,
              else: null
            }
          },
          nextPage: {
            $cond: {
              if: {
                $lt: [
                  page,
                  { $ceil: { $divide: ['$totalCount.value', limit] } }
                ]
              },
              then: page + 1,
              else: null
            }
          }
        }
      },
      {
        $project: {
          paginatedResults: 0,
          totalCount: 0
        }
      }
    ]
  },
  getEmailTemplateDynamically: async (emailSlug) => {
    const emailTemplateRecord = await EmailTemplate.find({ slug: emailSlug })
    return emailTemplateRecord[0]
  },
  genSalt: async (saltRounds) => {
    return bcrypt.genSalt(saltRounds)
  },
  genHash: async (password, salt) => {
    return bcrypt.hash(password, salt)
  },
  filterByTransactionType: function (transactionStatement, type) {
    if (!isEmpty(type)) {
      transactionStatement.transactionType = type
    }
  },
  filterByTransactionTypes: function (transactionStatement, userTransactionType) {
    if (!isEmpty(userTransactionType)) {
      transactionStatement.userTransactionType = userTransactionType
    }
  },
  filterByTransactionStatus: function (transactionStatement, status) {
    if (!isEmpty(status)) {
      transactionStatement.status = status
    }
  },



  getAllMonthsRecord(allMonths, finalArr, result) {
    for (const month of allMonths) {
      const foundItem = result.find((i) => {
        return i?.month === month
      })
      if (foundItem) {
        finalArr.push(foundItem)
      } else {
        finalArr.push({
          month: month,
          count: 0
        })
      }
    }
    return finalArr
  },
  filterUserRecord: (array, type) => {
    let result
    if (!array || array.length === 0) {
      return result
    }
    switch (type) {
      case constant.status.active: {
        result = array.filter((data) => data.status == constant.status.active)
        return result
      }
      case constant.status.inactive: {
        result = array.filter((data) => data.status == constant.status.active)
        return result.length || 0
      }
      case constant.accountType.paid: {
        result = array.filter(
          (data) => data.accountType === constant.accountType.paid
        )
        return result.length || 0
      }
      case constant.accountType.trial: {
        result = array.filter(
          (data) => data.accountType == constant.accountType.trial
        )
        return result.length
      }
      case 'cancelled': {
        result = array.filter((data) => data.isPlanCancelled === true)
        return result.length
      }

      case 30: {
        result = array.filter((data) => data?.createdDaysBefore <= 30)
        return result.length
      }
    }
  },
  createObjectFromParameter: function (req, array) {
    let object = {}
    array.map((data) => {
      if (
        req.body &&
        (req.body[data] || req.body[data] === '') &&
        req.body[data] !== undefined &&
        req.body[data] !== null
      ) {
        object[data] = req.body[data]
      } else {
        // parameter condition here fail hence do nothing with object
      }
    })
    return object
  },
  findRecordByType: async (table, type, value) => {
    let filter = {}
    if (type === constant.staticKeywords.email) {
      filter.email = value
    } else if (type === constant.staticKeywords.id) {
      filter._id = value
    }
    return table.findOne(filter)
  },
  generatePassword: async (length) => {
    const passwordLength = length
    const numberChars = '0123456789'
    const upperChars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
    const lowerChars = 'abcdefghijklmnopqrstuvwxyz'
    const specialChars = '#?!@$%^&*-'
    const allChars = numberChars + upperChars + lowerChars + specialChars
    const randPasswordArray = Array(passwordLength)
    randPasswordArray[0] = numberChars
    randPasswordArray[1] = upperChars
    randPasswordArray[2] = lowerChars
    randPasswordArray[3] = specialChars
    randPasswordArray.fill(allChars, 4)

    const randomBytes = crypto.randomBytes(passwordLength) // Generate all random bytes at once
    let randomBytesIndex = 0 // Track the current position in randomBytes
    return shuffleArray(
      randPasswordArray.map(function (x) {
        const randomIndex = randomBytes.readUInt8(randomBytesIndex) % x.length
        randomBytesIndex = (randomBytesIndex + 1) % passwordLength
        return x[randomIndex]
      })
    ).join('')
  },
  sendOtp: (countryCode, mobile, otp) => {
    const accountSid = process.env.TWILIO_ACCOUNT_SID
    const authToken = process.env.TWILIO_AUTH_TOKEN
    const client = require('twilio')(accountSid, authToken)
    const message =
      'Use ' +
      otp +
      ' as the One Time Password (OTP) to sign in to your Jam Jang Account. Do not share this OTP with anyone.'
    if (countryCode.toString()[0] === '+') countryCode = countryCode.slice(1)
    client.messages
      .create({
        body: message,
        messagingServiceSid: process.env.TWILIO_MESSAGING_SERVICE_SID,
        to: `+${countryCode}${mobile}`
      })
      .then((resp) => {
        console.log('SMS Sent Successfully. ' + `+${countryCode}${mobile}`)
        return `SMS Sent Successfully. +${countryCode}${mobile}`
      })
      .catch((err) => {
        console.log('SMS Fails err', err)
        return 'SMS Fails Successfully.' + ' ' + err.toString()
      })
  },
  getArrayMaxMinCount: (array) => {
    let maxCount = -Infinity
    let minCount = Infinity
    let result = {}
    array.forEach((item) => {
      if (item.count > maxCount) {
        maxCount = item.count
        result.topUsedSubscriptionName = item
      }
    })
    array.forEach((item) => {
      if (item.count < minCount) {
        minCount = item.count
        result.leastUsedSubscriptionName = item
      }
    })
    return result
  },
  getCompleteMonthDetails(year, allMonths) {
    let arrayOfMonths = []
    for (let months of allMonths) {
      let monthObject = {}
      monthObject.monthNumber = JSON.parse(moment().month(months).format('M'))
      monthObject.monthName = months
      let yearMonth = `${year}-${months}`
      monthObject.startDate = moment(yearMonth, 'YYYY-MMM')
        .startOf('month')
        .format('YYYY-MM-DD')
      monthObject.endDate = moment(yearMonth, 'YYYY-MMM')
        .endOf('month')
        .format('YYYY-MM-DD')
      arrayOfMonths.push(monthObject)
    }
    return arrayOfMonths
  },
  groupDatesIntoDayIntervals(startDate, endDate, numberForInterval, number) {
    const dateRanges = []
    let currentDate = new Date(startDate)

    while (currentDate <= endDate) {
      const rangeStart = new Date(currentDate)
      const rangeEnd = new Date(currentDate)
      rangeEnd.setDate(currentDate.getDate() + numberForInterval)
      dateRanges.push({
        startDate: moment(rangeStart).format('YYYY-MM-DD'),
        endDate: moment(rangeEnd).format('YYYY-MM-DD'),
        label:
          moment(rangeStart).format('DD/MM') +
          '-' +
          moment(rangeEnd).format('DD/MM'),
        count: 0
      })
      currentDate = new Date(
        currentDate.setDate(currentDate.getDate() + number)
      )
    }
    return dateRanges
  },
  getAdminSetting: async () => {
    return adminSetting.findOne()
  },
  createTransactionObject: function (type, object) {
    return {
      transactionId: object?.transactionId,
      transactionAmount: object?.transactionAmount,
      transactionType: object?.transactionType,
      userType: object?.userType,
      type: type,
      senderId: object?.senderId,
      senderType: object?.senderType,
      receiverId: object?.receiverId,
      receiverType: object?.receiverType
    }
  },
  calculateMonths(startDate, endDate) {
    startDate = moment(startDate)
    endDate = moment(endDate)
    const months = []
    const currentMonth = startDate.clone()

    while (
      currentMonth.isBefore(endDate) ||
      currentMonth.isSame(endDate, 'month')
    ) {
      months.push({
        monthName: currentMonth.format('MMMM'),
        monthNumber: currentMonth.month() + 1
      })
      currentMonth.add(1, 'month')
    }
    return { success: true, message: '', data: months }
  },
  calculateYears(startDate, endDate) {
    startDate = moment(startDate)
    endDate = moment(endDate)

    const years = []
    const currentYear = startDate.clone()

    while (
      currentYear.isBefore(endDate) ||
      currentYear.isSame(endDate, 'year')
    ) {
      years.push(currentYear.year().toString())
      currentYear.add(1, 'year')
    }
    return { success: true, message: '', data: years }
  },
  calculateWeeks(startDate, endDate) {
    startDate = moment(startDate)
    endDate = moment(endDate)

    const weeks = []
    let currentWeek = startDate.clone().startOf('isoWeek')

    while (
      currentWeek.isBefore(endDate) ||
      currentWeek.isSame(endDate, 'isoWeek')
    ) {
      const startOfWeek = currentWeek.format('YYYY-MM-DD')
      const endOfWeek = currentWeek
        .clone()
        .endOf('isoWeek')
        .format('YYYY-MM-DD')

      weeks.push({ startOfWeek, endOfWeek })
      currentWeek.add(1, 'week')
    }

    return { success: true, message: '', data: weeks }
  },
  formatDate(date) {
    return date.toISOString().split('T')[0]
  },

  incrementDateByOneDay(date) {
    return new Date(date.setDate(date.getDate() + 1))
  },
  getAllDatesBetween(startDate, endDate) {
    const dates = []
    let currentDate = new Date(startDate)
    let lastDate = new Date(endDate)

    while (currentDate <= lastDate) {
      dates.push(module.exports.formatDate(currentDate))
      currentDate = module.exports.incrementDateByOneDay(currentDate)
    }

    return { success: true, message: '', data: dates }
  },
  getDatesByType(type, startDate, endDate) {
    switch (type) {
      case 'month':
        return module.exports.calculateMonths(startDate, endDate)
      case 'year':
        return module.exports.calculateYears(startDate, endDate)
      case 'week':
        return module.exports.calculateWeeks(startDate, endDate)
      default:
        return module.exports.getAllDatesBetween(startDate, endDate)
    }
  },
  fetchAndProcessPaymentRequestsForAdmin: async (
    startDate,
    endDate,
    userId
  ) => {
    let dateGroupFormat = '%Y-%m-%d'
    return PaymentRequest.aggregate([
      {
        $match: {
          status: constant.status.completed,
          createdAt: {
            $gte: startDate,
            $lt: dayjs(endDate).add(1, 'day').toDate()
          }
        }
      },
      {
        $addFields: {
          createdAtFormatted: {
            $dateToString: {
              date: '$createdAt',
              format: dateGroupFormat
            }
          }
        }
      },
      {
        $project: {
          _id: 1,
          rewardAmount: 1,
          amount: 1,
          createdAt: 1,
          createdAtFormatted: 1
        }
      },
      {
        $group: {
          _id: '$createdAtFormatted',
          totalAmount: { $sum: '$rewardAmount' },
          count: { $sum: 1 }
        }
      }
    ])
  },
  fetchAndProcessPaymentRequests: async (startDate, endDate, userId) => {
    let dateGroupFormat = '%Y-%m-%d'
    return PaymentRequest.aggregate([
      {
        $match: {
          acceptedBy: mongoose.Types.ObjectId(userId),
          status: constant.status.completed,
          createdAt: {
            $gte: startDate,
            $lt: dayjs(endDate).add(1, 'day').toDate()
          }
        }
      },
      {
        $addFields: {
          createdAtFormatted: {
            $dateToString: {
              date: '$createdAt',
              format: dateGroupFormat
            }
          }
        }
      },
      {
        $project: {
          _id: 1,
          rewardAmount: 1,
          amount: 1,
          createdAt: 1,
          createdAtFormatted: 1
        }
      },
      {
        $group: {
          _id: '$createdAtFormatted',
          totalAmount: { $sum: '$rewardAmount' },
          count: { $sum: 1 }
        }
      }
    ])
  },
  processPaymentRequests(paymentRequests, type, xAxis) {
    const result = {
      xAxis,
      yAxis: Array(xAxis.length).fill(0)
    }

    if (!isEmpty(paymentRequests)) {
      paymentRequests.forEach((payment) => {
        const index = module.exports.mapIndexForType(
          type,
          result.xAxis,
          payment._id
        )
        if (index !== -1) {
          result.yAxis[index] += payment.totalAmount
        }
      })
    }

    return result
  },
  formatXAxisByType(type, xAxis) {
    if (type === 'month') {
      return xAxis.map(({ monthName }) => monthName)
    }
    if (type === 'week') {
      return xAxis.map((week, index) => {
        const weekNumber = index + 1
        const startDate = moment(week.startOfWeek)
        const endDate = moment(week.endOfWeek)

        const startDay = startDate.date() // Get the day of the month
        const endDay = endDate.date() // Get the day of the month

        return `W${weekNumber}(${startDay}-${endDay})`
      })
    }

    return xAxis
  },
  mapIndexForType(type, xAxis, paymentId) {
    switch (type) {
      case 'month':
        return xAxis.findIndex(
          (item) =>
            parseInt(item.monthNumber) === parseInt(paymentId.split('-')[1])
        )

      case 'year':
        return xAxis.findIndex(
          (item) => parseInt(item) === parseInt(paymentId.split('-')[0])
        )

      case 'week':
        return xAxis.findIndex((item) => {
          const startDate = item.startOfWeek
          const endDate = item.endOfWeek
          return startDate <= paymentId && endDate >= paymentId
        })

      default:
        return xAxis.indexOf(paymentId)
    }
  },
  checkUserRecord: async (userId, condition) => {
    const userRecord = await User.findOne({ _id: userId })
    let responseObject = {}
    if (_.isEmpty(userRecord)) {
      responseObject.message = 'USER_NOT_FOUND'
      responseObject.error = true
      responseObject.data = null
    } else if (userRecord?.status === constant.status.inactive) {
      responseObject.message = 'USER_INACTIVE'
      responseObject.error = true
      responseObject.data = null
    } else {
      responseObject.message = 'SUCCESS'
      responseObject.error = false
      responseObject.data = userRecord
    }
    return responseObject
  },
  checkUpcCode: async (registrationType, code) => {
    let condition =
      registrationType === constant.type.upcCode
        ? { upcCode: code }
        : { referralCode: code }
    return User.findOne(condition)
  },
  getDynamicRecord: async (collectionName, condition, req, res) => {
    return collectionName.findOne(condition)
  },
  getRecordExist: async (collectionName, condition) => {
    const result = await collectionName.findOne(condition).countDocuments()
    return !_.isEmpty(result)
  },
  generatePercentage(amount, percentage) {
    return (amount * percentage) / 100
  },
  generateCurrencySymbol(amount, currency) {
    return amount.toLocaleString('th-TH', {
      style: 'currency',
      currency: currency,
      currencyDisplay: 'symbol'
    })
  },
  filterByType: function (whereStatement, type) {
    if (type) {
      whereStatement.type = type
    }
  },
  filterByDeviceType: function (whereStatement, deviceType) {
    if (deviceType) {
      whereStatement.deviceType = deviceType
    }
  },
  filterBySort: function (sortPattern, sort_key, sort_type) {
    if (sort_key && sort_type) {
      delete sortPattern['createdAt']
      sortPattern[sort_key] = sort_type == 'asc' ? 1 : -1
    }
  },
  generateUniqueAdminId: async () => {
    let uniqueCode
    do {
      uniqueCode = await generateRandomAlphanumericId() // Generate a code of length 7-9
    } while (await Admin.findOne({ userId: uniqueCode }))
    return uniqueCode
  },
  downloadImage: async (url, ImagePath, awsPath) => {
    let imgUrl = url
    let imageArray = imgUrl.split('/')
    let imageName = imageArray.pop()
    const pathName = path.resolve('public', 'images', `${ImagePath}`, imageName)
    const writer = fs.createWriteStream(pathName)

    const response = await axios({
      url,
      method: 'GET',
      responseType: 'stream'
    })

    response.data.pipe(writer)

    return new Promise((resolve, reject) => {
      writer.on('finish', async () => {
        const fileStream = fs.createReadStream(pathName);
        const upload = await module.exports.uploadImageToS3(fileStream, awsPath)
        resolve(upload?.key);
      });
      writer.on('error', reject)
    })
  },
  filterBySpots: function (whereStatement, spots) {
    if (spots) {
      whereStatement.spots = parseInt(spots)
    }
  },
  filterByCategoryId: function (whereStatement, categoryId) {
    if (categoryId) {
      whereStatement.categoryId = mongoose.Types.ObjectId(categoryId)
    }
  },
  filterByContestType: function (whereStatement, contestTypeArray) {
    if (contestTypeArray) {
      contestTypeArray = JSON.parse(contestTypeArray)
      whereStatement.contestType = { $in: contestTypeArray }

    }
  },
  filterByContestTypeWithoutArray: function (whereStatement, contestType) {
    if (contestType) {
      contestType = contestType.trim()
      whereStatement.contestType = contestType
    }
  },
  filterByEntryFeeRange: function (condition, minEntryFee, maxEntryFee) {
    if (minEntryFee && maxEntryFee) {
      condition.entryFee = {
        $gte: parseInt(minEntryFee),
        $lte: parseInt(maxEntryFee)
      }
    } else if (minEntryFee && !maxEntryFee) {
      condition.entryFee = {
        $gte: parseInt(minEntryFee)
      }
    } else if (!minEntryFee && maxEntryFee) {
      condition.entryFee = {
        $lte: parseInt(maxEntryFee)
      }
    }
  },
  filterByStatusBoolean: function (whereStatement, status) {
    if (!isEmpty(status)) {
      if (status == 'inactive') {
        whereStatement.status = 0
      } else {
        whereStatement.status = 1
      }
    }
  },
  uploadImageToS3: async (imagePath, pathName) => {
    AWS.config.update({
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_KEY
    })

    const s3 = new AWS.S3()
    const bucketName = process.env.AWS_BUCKET_NAME
    const key = `${pathName}${Date.now()}-${uuidv4()}.png`

    const params = {
      Bucket: bucketName,
      Key: key,
      Body: imagePath,
      ContentType: 'image/png',
      acl: 'public-read'
    }

    try {
      return s3.upload(params).promise()
    } catch (error) {
      console.error('Error uploading location to S3:', error)
      throw error
    }
  },
  filterBySeriesId: function (whereStatement, seriesId) {
    if (seriesId) {
      whereStatement.seriesId = parseInt(seriesId)
    }
  },
  filterByTeamId: function (whereStatement, teamId) {
    if (teamId) {
      whereStatement.teamId = parseInt(teamId)
    }
  },
  ternaryCondition: (condition, first, second) => {
    return condition ? first : second
  },

  levelOneSeries: [
    { name: 'Premier League', country: 'England' },
    { name: 'LaLiga', country: 'Spain' },
    { name: 'Bundesliga', country: 'Germany' },
    { name: 'Ligue 1', country: 'France' },
    { name: 'Serie A', country: 'Italy' },
    { name: 'FIFA World Cup', country: 'International' },
    { name: 'UEFA Champions League', country: 'International Clubs' },
    { name: 'UEFA Europa League', country: 'International Clubs' },
    { name: 'Indian Super League', country: 'India' },
    // { name: 'A-League', country: 'Australia' },
    // { name: 'Bundesliga', country: 'Austria' },
    // { name: 'Superliga', country: 'Argentina' },
    // { name: 'Primera Division', country: 'Chile' },
    // { name: 'Primera A, Apertura', country: 'Colombia' },
    // { name: 'Primera Division, Clausura', country: 'Mexico' },
    // { name: 'Primera Division, Apertura', country: 'Mexico' },
    // { name: 'Eredivisie', country: 'Netherlands' },
    // { name: 'Primeira Liga', country: 'Portugal' },
    // { name: 'Premier League', country: 'Russia' },
    // { name: 'Allsvenskan', country: 'Sweden' },
    // { name: 'Super Lig', country: 'Turkey' },
    // { name: 'Major League Soccer', country: 'USA' },
    // { name: 'J.League', country: 'Japan' },
    // { name: 'Eliteserien', country: 'Norway' },
    // { name: 'Primera Division', country: 'Peru' },
    // { name: 'Saudi Prof. League', country: 'Saudi Arabia' },
    // { name: 'LaLiga 2', country: 'Spain' }
  ],
  chatDetails: async function (chatId) {
    const projectDetail = await module.exports.commonUserProjectDetail()
    return Chat.aggregate([
      {
        $match: {
          _id: chatId
        }
      },
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: '_id',
          pipeline: [
            {
              $project: projectDetail
            }
          ],
          as: 'userDetail'
        }
      },
      {
        $unwind: { path: '$userDetail', preserveNullAndEmptyArrays: true }
      },
      {
        $addFields: {
          url: {
            $cond: [
              { $eq: ['$url', ''] },
              '',
              { $concat: [process.env.AWS_MEDIA_URL, '$url'] }
            ]
          }
        }
      },
      {
        $project: {
          updatedAt: 0,
          __v: 0
        }
      },
      {
        $sort: { createdAt: -1 }
      }
    ])
  },
  commonUserProjectDetail: async function () {
    return {
      name: { $cond: [{ $and: [{ $eq: ['$firstName', ''] }, { $eq: ['$lastName', ''] }] }, '', { $concat: ['$firstName', ' ', '$lastName'] }] },
      nickName: 1,
      gender: 1,
      country: 1,
      countryCode: 1,
      verificationStatus: 1,
      age: {
        $convert: {
          input: {
            $divide: [
              { $subtract: [new Date(), "$dob"] },
              (365 * 24 * 60 * 60 * 1000)
            ]
          },
          to: "int"
        }

      },
      lastSeenTime: 1,
      online: 1,
      profilePic: {
        $cond: [
          { $or: [{ $eq: ['$profilePic', ''] }, { $eq: ['$profilePic', null] }] },
          { $concat: [process.env.IMAGE_PATH + 'no_image.png'] },
          { $concat: [process.env.AWS_MEDIA_URL, '$profilePic'] }
        ]
      }
    }
  },
  groupList: async function (userId) {
    return Group.aggregate([
      {
        $match: {
          $expr: {
            $gt: [
              {
                $size: {
                  $filter: {
                    input: '$groupUser',
                    cond: {
                      $eq: [
                        { $toString: '$$this.userId' },
                        { $toString: userId }
                      ]
                    }
                  }
                }
              },
              0
            ]
          }
        }
      },
      {
        $sort: { createdAt: -1 }
      },
      {
        $addFields: {
          userDetail: {
            $arrayElemAt: [{
              $filter: {
                input: '$groupUser',
                cond: {
                  $eq: [
                    { $toString: '$$this.userId' },
                    { $toString: userId }
                  ]
                }
              }
            }, 0]
          }
        }
      },
      {
        $lookup: {
          from: 'chats',
          let: { groupId: '$_id', userDetail: '$userDetail' },
          // localField: '_id',
          // foreignField: 'groupId',
          pipeline: [
            {
              $match: {
                $expr: {
                  $cond: [
                    {
                      $eq: ['$$userDetail.dateOfLeaving', null]
                    },
                    { $eq: ['$groupId', '$$groupId'] },
                    {
                      $and: [
                        { $eq: ['$groupId', '$$groupId'] },
                        { $lte: ['$createdAt', '$$userDetail.dateOfLeaving'] }
                      ]
                    }
                  ]
                }
              }
            },
            {
              $sort: { createdAt: -1 }
            },
            {
              $limit: 1
            },
            {
              $project: {
                updatedAt: 0,
                __v: 0
              }
            },
            {
              $lookup: {
                from: 'users',
                localField: 'userId',
                foreignField: '_id',
                as: 'sender',
                pipeline: [
                  {
                    $project: {
                      firstName: 1,
                      lastName: 1,
                    }
                  }
                ]
              }
            },
            {
              $unwind: {
                path: '$sender',
                preserveNullAndEmptyArrays: true
              }
            }
          ],
          as: 'chat'
        }
      },
      {
        $unwind: { path: '$chat', preserveNullAndEmptyArrays: true }
      },
      {
        $lookup: {
          from: 'groups',
          localField: 'groupId',
          foreignField: '_id',
          as: 'groupData',
        }
      },
      {
        $unwind: { path: '$groupData', preserveNullAndEmptyArrays: true }
      },
      {
        $addFields: {
          image: '$groupData.image',
          message: { $ifNull: ['$chat.message', ''] },
          type: { $ifNull: ['$chat.type', ''] },
          sender: '$chat.sender',
          createdAt: { $ifNull: ['$chat.createdAt', '$createdAt'] },
          groupUser: {
            $filter: {
              input: '$groupUser',
              cond: {
                $eq: ['$$this.status', true]
              }
            }
          },
          isGroupLeave: {
            $cond: [
              {
                $gt: [
                  {
                    $size: {
                      $filter: {
                        input: '$groupUser',
                        cond: {
                          $and: [
                            {
                              $eq: [
                                { $toString: '$$this.userId' },
                                { $toString: userId }
                              ]
                            },
                            {
                              $eq: ['$$this.status', false]
                            }
                          ]
                        }
                      }
                    }
                  },
                  0
                ]
              },
              true,
              false
            ]
          },
          ownerId: '$groupData.userId'
        }
      },
      {
        $addFields: {
          unSeenCount: { $ifNull: ['$userDetail.unReadMessageCount', 0] }
        }
      },
      {
        $project: {
          groupData: 0,
          isDeleted: 0,
          status: 0,
          updatedAt: 0,
          chat: 0,
          __v: 0,
          userDetail: 0
        }
      },
      {
        $sort: { createdAt: -1 }
      }
    ])
  },
  // check group owner
  checkGroupOwner: async function (userContestType, groupId, userId) {
    if (userContestType !== 'normal') {
      const query = {
        _id: new mongoose.Types.ObjectId(groupId),
        $or: [
          { userId: new mongoose.Types.ObjectId(userId), },
          { participants: new mongoose.Types.ObjectId(userId) }
        ]
      }

      let checkUser = await GroupModel.findOne(query)
      //   {
      //   _id: new mongoose.Types.ObjectId(groupId), userId: new mongoose.Types.ObjectId(userId),
      //   participants: new mongoose.Types.ObjectId(userId) // check participants also as any user in the group can create contest check 11-04-2024
      // }
      // );
      return !isEmpty(checkUser);
    }
    return true
  },
  // check group participants
  checkGroupOwnership: async function (userId, contestDetails) {
    if (contestDetails?.userContestType !== "normal") {
      const checkUser = await GroupModel.findOne({ _id: new mongoose.Types.ObjectId(contestDetails?.groupId), participants: new mongoose.Types.ObjectId(userId) })
      if (isEmpty(checkUser)) {
        return !isEmpty(checkUser)
      }
      return true
    }
  },
  findPlayerRecords: async function (playerId1, playerId2, contestType, req, res) {
    let player1Record;
    let player2Record;
    if (contestType !== 'teamVsTeam') {
      player1Record = await SeriesPlayer.findOne({ _id: playerId1 });
      if (isEmpty(player1Record)) {
        return res.json(responseData('PLAYER_NOT_FOUND', {}, req, false));
      }
      player2Record = await SeriesPlayer.findOne({ _id: playerId2 });
      if (isEmpty(player2Record)) {
        return res.json(responseData('PLAYER_NOT_FOUND', {}, req, false));
      }
    }
    return { player1Record, player2Record };
  },
  setContestData: function (data, contestType, match, player1, player1Record, player2, player2Record) {
    if (contestType === 'teamVsTeam') {
      data.teamA = match?.localteamId;
      data.teamB = match?.visitorteamId;
    } else {
      data.player1 = player1;
      data.player1Id = player1Record?.playerId;
      data.player2 = player2;
      data.player2Id = player2Record?.playerId;
    }
  },
  checkParameterNotEmpty: function (paramName, errorMessage, req, res, next) {
    return new Promise((resolve, reject) => {
      if (isEmpty(paramName)) {
        return res.json(responseData(`${errorMessage}`, {}, req, false));
      } else {
        resolve()
      }
    });
  },
  checkParameterNotEmptyName(paramName, errorMessage, req, res, next) {
    if (isEmpty(paramName)) {
      return res.json(responseData(errorMessage, {}, req, false));
    } else {
      next();
    }
  },
  sendResMessageOnCondition: function (condition, message, req, res, next) {
    return new Promise((resolve, reject) => {
      if (condition) {
        return res.json(responseData(`${message}`, {}, req, false));
      } else {
        resolve()
      }
    });
  },
  getRandomAPIKey: function (value) {
    let valueArray = value.split(",")
    const randomIndex = Math.floor(Math.random() * valueArray.length)
    return valueArray[randomIndex];
  },
  createUnwindObject: function (pathIn) {
    return {
      $unwind: {
        path: `${"$" + pathIn}`,
        preserveNullAndEmptyArrays: true
      }
    };
  },
  filterByContestTypeEarning: function (whereStatement, contestType) {
    if (contestType) {
      whereStatement.contestType = contestType
    }
  },
  filterByContestid: function (whereStatement, contestId) {
    if (contestId) {
      whereStatement.contestId = new mongoose.Types.ObjectId(contestId)
    }
  },
  uploadFileToS3: async (buffer, fileName) => {

    AWS.config.update({
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_KEY,
    });

    const s3 = new AWS.S3();
    const bucketName = process.env.AWS_BUCKET_NAME;

    const params = {
      Bucket: bucketName,
      Key: fileName,
      Body: buffer,
      ContentType: 'application/pdf',
      acl: "public-read",
    };

    try {
      return s3.upload(params).promise()
    } catch (error) {
      console.error('Error uploading location to S3:', error);
      throw error;
    }
  },

  timeToSeconds: (time) => {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 3600 + minutes;
  },

  
  isOverlapping: (newStart, newEnd, existingSlots) => {
    const newStartSeconds = module.exports.timeToSeconds(newStart);
    const newEndSeconds = module.exports.timeToSeconds(newEnd);

    for (const slot of existingSlots) {
      const existingStartSeconds = module.exports.timeToSeconds(slot.startTime);
      const existingEndSeconds = module.exports.timeToSeconds(slot.endTime);

      // Check if the new time slot overlaps with the existing time slot
      if (
        (newStartSeconds >= existingStartSeconds && newStartSeconds < existingEndSeconds) ||
        (newEndSeconds > existingStartSeconds && newEndSeconds <= existingEndSeconds) ||
        (newStartSeconds <= existingStartSeconds && newEndSeconds >= existingEndSeconds)
      ) {
        return true;
      }
    }

    return false;
  },
  convertTimeToMinutes: (time) => {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes;
  },
  filterByAdDateRange: function (condition, startDate, endDate, req) {
    if (!isEmpty(startDate) && !isEmpty(endDate)) {
      startDate = moment(startDate).startOf('D')
      endDate = moment(endDate).endOf('D')
      if (req?.headers?.offset) {
        if (req?.headers?.offset > 0) {
          startDate = moment(startDate).subtract(req?.headers?.offset, 'minute')
          endDate = moment(endDate).subtract(req?.headers?.offset, 'minute')
        } else {
          startDate = moment(startDate).add(req?.headers?.offset, 'minute')
          endDate = moment(endDate).add(req?.headers?.offset, 'minute')
        }
      }
      condition['$or'] = [
        { startDate: { $gte: new Date(startDate), $lte: new Date(endDate) } },
        { endDate: { $gte: new Date(startDate), $lte: new Date(endDate) } },
        { startDate: { $lte: new Date(startDate) }, endDate: { $gte: new Date(endDate) } }
      ]
    }
  },
  generateDateTime: async (date, time) => {
    try {
      let newDate = moment(date)
      const [hours, minutes] = time.split(':');
      newDate.set({ hour: hours, minute: minutes });
      return newDate.utc().format()
    } catch (error) {
      return { data: null }
    }
  },
}

async function generateRandomAlphanumericId() {
  const minLength = 7
  const maxLength = 9
  const charset =
    'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

  const length =
    Math.floor(Math.random() * (maxLength - minLength + 1)) + minLength

  let result = ''

  for (let i = 0; i < length; i++) {
    const randomIndex = Math.floor(Math.random() * charset.length)
    result += charset.charAt(randomIndex)
  }
  return result
}
