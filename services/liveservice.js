const { v4: uuidv4 } = require('uuid')
const { dbService } = require('./database.service');
const axios = require('axios');
const https = require('https');

const apiPath = 'http://localhost:8765/api/admin-service/globalAds/process-thumbnail-call-back';
// const apiPath = 'http://3.110.209.178:8765/api/admin-service/globalAds/process-thumbnail-call-back';

// const apiPath = 'https://uat.api.supareels.net/api/admin-service/globalAds/process-thumbnail-call-back';

const mediaConverterJobTransferServiceEndpint = 'http://43.205.206.146:6300/api/sync-media-converter';
const config = {
  httpsAgent: new https.Agent({
    rejectUnauthorized: false
  })
};


module.exports = {
  eventLiveExitByHost: async data => {
    try {
      const sql = 'UPDATE aws_ivs_stage SET is_active_session = ? WHERE live_id = ?'
      const [result] = await dbService.rawWrite(sql, [false, data?.liveId])
      
      const socket = data.socketRef
      data.callback &&
        data.callback({ Message: 'Success Ack', success: true })
      socket.emit(`event-live-ended-${data?.liveId}`, {})
    } catch (error) {
      console.log(error)
      return { status: false, message: 'All Messages here.', data: {} }
    }
  },
  eventLikeLiveSession: async data => {
    try {
      const sql = 'SELECT * FROM live_session_like_history WHERE user_id = ? AND live_id = ?'
      const [results] = await dbService.rawRead(sql, [data?.userId, data?.liveId])
      
      if (results?.length > 0) {
        const newIsLike = !results[0]?.is_like
        const updateSql = 'UPDATE live_session_like_history SET is_like = ? WHERE live_id = ? AND user_id = ?'
        await dbService.rawWrite(updateSql, [newIsLike, data?.liveId, data?.userId])
        
        // Get total likes count
        const countSql = 'SELECT COUNT(*) AS total FROM live_session_like_history WHERE live_id = ? AND is_like = TRUE'
        const [countResults] = await dbService.rawRead(countSql, [data?.liveId])
        
        const socket = data.socketRef
        data.callback &&
          data.callback({ Message: 'Success Ack', success: true })
        socket.emit(`event-live-total-likes-${data?.liveId}`, {
          likes: countResults[0].total
        })
      } else {
        const uuid = uuidv4()
        const currentData = new Date()
        const insertSql = `INSERT INTO live_session_like_history 
          (_uuid, is_active, created_at, updated_at, live_id, user_id, is_like) 
          VALUES (?, ?, ?, ?, ?, ?, ?)`
        await dbService.rawWrite(insertSql, [
          uuid, true, currentData, currentData, data?.liveId, data?.userId, true
        ])
        
        // Get total likes count
        const countSql = 'SELECT COUNT(*) AS total FROM live_session_like_history WHERE live_id = ? AND is_like = TRUE'
        const [countResults] = await dbService.rawRead(countSql, [data?.liveId])
        
        const socket = data.socketRef
        data.callback &&
          data.callback({ Message: 'Success Ack', success: true })
        socket.emit(`event-live-total-likes-${data?.liveId}`, {
          likes: countResults[0].total
        })
      }
    } catch (error) {
      console.log(error)
      return { status: false, message: 'All Messages here.', data: {} }
    }
  },
  eventLeaveLiveSession: async ({ data, callback, socketRef }) => {
    try {
      const { viewId, liveSessionId, joinInviteSessionId, liveId, userName, userId } = data
      if (userId) {
        const updateParticipantSql = 'UPDATE on_going_live_session_camera_participant_history SET participant_active = ? WHERE from_user_id = ?'
        await dbService.rawWrite(updateParticipantSql, [false, userId])

        const liveDetailsSql = 'SELECT * FROM lives WHERE _uuid = ?'
        const [results] = await dbService.rawRead(liveDetailsSql, [liveId])
        const liveRecordId = results[0]?.record_id;

        //Check if leave user is camera user or not.
        const streamListSql = 'SELECT * FROM on_going_live_session_camera_participant_history WHERE live_id = ? AND participant_active = true AND from_user_id != ?'
        const [streamList] = await dbService.rawRead(streamListSql, [liveRecordId, userId])
        
        let finalStreamList = []
        for (let i = 0; i < streamList?.length; i++) {
          const userDetailsSql = 'SELECT * FROM users WHERE record_id = ?'
          const [userDetails] = await dbService.rawRead(userDetailsSql, [streamList[i]?.from_user_id])
          
          let stream = {
            id: userDetails[0]?._uuid,
            userName: userDetails[0]?.user_name,
            profilePicture: userDetails[0]?.profile_picture_url,
            joinHlsUrl: streamList[i]?.join_hls,
            joinRtmlUrl: streamList[i]?.join_rtmp,
            self: false,
            server: streamList[i]?.host,
            secretKey: streamList[i]?.secret_key
          }
          finalStreamList.push(stream)
        }
        
        let joinedSessionDetails = {
          joinInviteSessionId,
          "streamList": finalStreamList,
        };
        
        socketRef.emit(
          `event-live-participant-token-refreshed-${liveId}`,
          joinedSessionDetails
        )
        
        if (joinInviteSessionId) {
          const updateJoinSessionSql = 'UPDATE joined_live_session_entry SET live_status = ? WHERE _uuid = ?'
          await dbService.rawWrite(updateJoinSessionSql, [false, joinInviteSessionId])
        }
      }
      
      if (viewId) {
        const updateViewerSql = 'UPDATE live_viewers SET is_streaming = ? WHERE _uuid = ?'
        await dbService.rawWrite(updateViewerSql, [false, viewId])
        
        const countViewersSql = 'SELECT COUNT(*) AS total FROM live_viewers WHERE live_id = ? AND is_streaming = TRUE'
        const [countResults] = await dbService.rawRead(countViewersSql, [liveSessionId])
        
        callback && callback({ Message: 'Success Ack', success: true })
        let informHostToNewViewerJoin = {
          userName,
          profilePic: 'www.google.com'
        }
        socketRef.emit(
          `event-live-total-viewers-${liveId}`,
          countResults[0].total + ''
        )
        socketRef.emit(
          `event-live-left-viewer-${liveId}`,
          informHostToNewViewerJoin
        )
      }
    } catch (error) {
      console.log(error)
      return { status: false, message: 'All Messages here.', data: {} }
    }
  },


  eventProcessReel: async (data) => {
    try {
      const sql = 'UPDATE videos SET play_back_urls = ?, playback_url_m3u8 = ?, image = ? WHERE _uuid = ?'
      await dbService.rawWrite(sql, [
        JSON.stringify(data?.fileNames), 
        data?.u8Key, 
        data?.thumbnailUrl, 
        data?.videoId
      ])
    } catch (error) {
      console.log(error)
      return { status: false, message: 'All Messages here.', data: {} }
    }
  },
  eventTransferConvertedJob: async (data) => {
    try {
      let { folderNameForTransferJob, assetIdForTransferJob } = data;
      const response = await axios.post(mediaConverterJobTransferServiceEndpint, data, config);
    } catch (error) {
      console.log(error)
    }
  },
  eventProcessThumbnail: async (data) => {
    try {
      const response = await axios.post(apiPath, data, config);
      res.json(response.data);
    } catch (error) {
      console.log(error)
      return { status: false, message: 'All Messages here.', data: {} }
    }
  }
}
