const Chat = require("../../models/chat.model");
const Group = require("../../models/chatGroup.model");
const _ = require("lodash");
const mongoose = require("mongoose");
const {
  commonUserProjectDetail,
  chatDetails,
  getPaginationArray,
  groupList,
} = require("../../helpers/helper");
const { dbService } = require("../../../services/database.service");


module.exports = {
  checkId: async (sockets, socket) => {
    if (!sockets[socket.user]) {
      sockets[socket.user] = [];
    }
  },
  chatConnect: async (data) => {
    try {
      const userId = data.userId;
      const projectDetail = await commonUserProjectDetail();
      let user = await User.aggregate([
        {
          $match: {
            _id: mongoose.Types.ObjectId(userId),
          },
        },
        {
          $project: projectDetail,
        },
      ]);
      if (user.length > 0) {
        user = await User.findOneAndUpdate(
          { _id: userId },
          { $set: { online: true } },
          { fields: ["_id", "online"], new: true }
        );
        return { status: true, message: "success", data: user };
      }

      return { status: false, message: "ID not found.", data: user };
    } catch (e) {
      return { status: false, message: e.message, data: {} };
    }
  },
  commonBroadCastEmitFunction: async (response, message, socket) => {
    if (response.status) {
      socket.broadcast.emit(message, response);
    } else {
      console.log(`${message} event has error come: >>>`, response.message);
    }
  },
  checkToken: async (socket, callback) => {
    if (!socket.user || _.isEmpty(socket.user)) {
      callback({ status: false, message: "Token not found.", data: {} });
      return "";
    }
  },
  getGroupInbox: async (data) => {
    try {
      const { page, limit } = data;
      let condition = [];
      const userId = data.userId;
      if (Number(page) && Number(limit)) {
        condition = getPaginationArray(Number(page), Number(limit));
      }
      const group = await Group.findOne({ groupId: data?.groupId });
      const userDetail = group.groupUser.filter(
        (item) => item?.userId == userId
      );
      await Group.updateOne(
        { _id: group?._id, groupUser: { $elemMatch: { userId: userId } } },
        { $set: { "groupUser.$.unReadMessageCount": 0 } }
      );
      if (_.isEmpty(group)) {
        return {
          status: false,
          message: "Group not found.",
        };
      }
      const allGroupChatDetails = await Chat.aggregate([
        {
          $match: {
            $expr: {
              $and: [
                { $eq: ["$groupId", group?._id] },
                {
                  $cond: [
                    { $eq: [userDetail[0].status, true] },
                    {
                      $gte: ["$createdAt", userDetail[0].dateOfJoining],
                    },
                    {
                      $and: [
                        { $gte: ["$createdAt", userDetail[0].dateOfJoining] },
                        { $lte: ["$createdAt", userDetail[0].dateOfLeaving] },
                      ],
                    },
                  ],
                },
              ],
            },
          },
        },
        {
          $lookup: {
            from: "users",
            localField: "userId",
            foreignField: "_id",
            pipeline: [
              {
                $project: {
                  firstName: 1,
                  lastName: 1,
                  name: 1,
                },
              },
            ],
            as: "senderDetail",
          },
        },
        {
          $sort: { createdAt: -1 },
        },
        ...condition,
      ]);
      for (const chat of allGroupChatDetails) {
        const sql = `
            SELECT record_id, full_name, profile_picture_url, _uuid
            FROM users
            WHERE _uuid = ?
          `;
        try {
          const [results] = await dbService.rawRead(sql, [chat?.userId]);
          chat.senderDetail = results.length > 0 ? results[0] : {};
        } catch (err) {
          console.error('Error fetching user:', err);
        }
      }
      return {
        status: true,
        message: "All group messages here.",
        data: responseGenerate(allGroupChatDetails, page, limit),
      };
    } catch (e) {
      return { status: false, message: e.message, data: {} };
    }
  },
  readMessage: async (data) => {
    try {
      const userId = data.userId;
      const group = await Group.findOne({ groupId: data?.groupId });
      await Group.updateOne(
        { _id: group?._id, groupUser: { $elemMatch: { userId: userId } } },
        { $set: { "groupUser.$.unReadMessageCount": 0 } }
      );
      if (_.isEmpty(group)) {
        return {
          status: false,
          message: "Group not found.",
        };
      }
      return {
        status: true,
        message: "All group messages read done.",
        data: {},
      };
    } catch (e) {
      return { status: false, message: e.message, data: {} };
    }
  },
  commonResponseFunction: async (
    response,
    callback,
    message,
    sockets,
    data
  ) => {
    try {
      callback && callback(response);
      if (response?.status) {
        if (message === "get_inbox") {
          for (let index in sockets[data._id]) {
            sockets[data._id][index].emit("get_inbox", response);
          }
        }
      } else {
        console.log(`${message} event has error come: >>>11`, response.message);
      }
    } catch (e) {
      return { status: false, message: e.message, data: {} };
    }
  },
  groupSendMessage: async (data, sockets) => {
    try {
      const userId = data.userId;
      const groupId = data.groupId;
      const group = await Group.findOne({
        groupId,
        groupUser: { $elemMatch: { userId } },
      });
      if (_.isEmpty(group)) {
        module.exports.callbackEmitFunction(data?.callback, {
          status: false,
          message: "Group not found.",
          data: {},
        });
        return { status: false, message: "Group not found.", data: {} };
      }

      const yourStatus = group.groupUser.find(
        (item) => item.userId.toString() === userId
      );
      if (Object.keys(yourStatus || {}).length === 0) {
        module.exports.callbackEmitFunction(data?.callback, {
          status: false,
          message: "You can't message in this group.",
          data: {},
        });
        return {
          status: false,
          message: "You can't send message in this group.",
          data: {},
        };
      }
      if (yourStatus && !yourStatus.status) {
        module.exports.callbackEmitFunction(data?.callback, {
          status: false,
          message: "You left the group.",
          data: {},
        });
        return { status: false, message: "You left the group.", data: {} };
      }

      const sql = `
        SELECT record_id, full_name, profile_picture_url, _uuid
        FROM users
        WHERE _uuid = ?
      `;
      let senderDetail;
      try {
        const [results] = await dbService.rawRead(sql, [data?.userId]);
        senderDetail = results.length > 0 ? results[0] : {};
      } catch (err) {
        console.error('Error fetching user:', err);
      }


      senderDetail = senderDetail[0][0];

      const currentDate = new Date();
      currentDate.setHours(0, 0, 0, 0);

      const endOfDay = new Date(currentDate);
      endOfDay.setHours(23, 59, 59, 999);

      const chatPrevious = await Chat.findOne({
        groupId: group?._id,
        createdAt: {
          $gte: currentDate,
          $lt: endOfDay,
        },
      }).sort({ createdAt: -1 });

      let sendMessgeArr = [];

      if (_.isEmpty(chatPrevious)) {
        const resp = await Chat.create({
          userId: data?.userId,
          groupId: group?._id,
          type: "heading",
        });

        const response = {
          _id: resp._id,
          groupId: data?.groupId,
          createdAt: resp.createdAt,
          userDetail: senderDetail,
          // groupId: group?._id,
          message: "",
          userId,
          type: "heading",
        };
        if (data?.callback && sockets) {
          await module.exports.commonEmitFunction(
            {
              status: true,
              message: "Message send successfully.",
              data: response,
            },
            data?.callback,
            "groupReceiveMessage",
            sockets,
            { otherUserId: userId }
          );
        }
        sendMessgeArr.push(response);
      }

      const payload = {
        groupId: group?._id,
        userId,
        message: data?.message,
        type: data?.type,
      };

      const respChat = await Chat.create(payload);

      const responseChat = {
        _id: respChat._id,
        ...payload,
        groupId: data?.groupId,
        createdAt: respChat.createdAt,
        userDetail: senderDetail,
      };
      if (data?.callback) {
        module.exports.callbackEmitFunction(data.callback, {
          status: true,
          message: "Message send successfully.",
          data: responseChat,
        });
      }

      sendMessgeArr.push(responseChat);
      return {
        status: true,
        message: "Message send successfully.",
        data: responseChat,
        groupDetail: group,
        sendMessgeArr,
      };
    } catch (e) {
      if (data?.callback) {
        module.exports.callbackEmitFunction(data.callback, {
          status: false,
          message: e.message,
          data: {},
        });

      }

      return { status: false, message: e.message, data: {} };
    }
  },
  groupReceiveEmitFunction: async (sockets, socketIds, response) => {
    for (let socketId of socketIds) {
      sockets[socketId.user].emit("groupReceiveMessage", response);
    }
  },
  dynamicMessage: async (message, type) => {
    if (type === "image") return "Image";
    if (type === "video") return "Video";
    if (type === "sound") return "Audio";
    if (type === "gift") return "Gift";
    if (type === "text") return message;

    return "";
  },
  chatDisconnect: async (data) => {
    try {
      const userId = data.userId;
      let user = await User.findOne(
        { _id: userId },
        { _id: 1, fullName: 1, username: 1, email: 1, online: 1, profilePic: 1 }
      ).lean();
      if (user) {
        user = await User.findOneAndUpdate(
          { _id: userId },
          { $set: { online: false, lastSeenTime: new Date() } },
          { fields: ["_id", "online"], new: true }
        );

        const callingDetail = await Calling.findOne({
          $or: [{ hostId: userId }, { joinUserId: userId }],
          type: { $in: ["initiate", "joined"] },
        });
        if (callingDetail) {
          if (callingDetail.type === "initiate") {
            const res = await Chat.create({
              type:
                callingDetail.callType === "voiceCall"
                  ? "missedVoiceCall"
                  : "missedVideoCall",
              userId: callingDetail.hostId,
              otherUserId: callingDetail.joinUserId,
              coins: 0,
              message: "0m 0s",
            });
            await Calling.deleteOne({ _id: callingDetail._id });
            const chatDetail = await chatDetails(res._id);
            await module.exports.emitFunctionInCall(
              {
                status: true,
                message: "Message send successfully.",
                data: chatDetail[0],
              },
              "receive_message",
              data.sockets,
              { otherUserId: callingDetail.joinUserId }
            );
            await module.exports.emitFunctionInCall(
              {
                status: true,
                message: "Message send successfully.",
                data: chatDetail[0],
              },
              "receive_message",
              data.sockets,
              { otherUserId: callingDetail.hostId }
            );
          }
          if (callingDetail.type === "joined") {
            const duration = parseInt(
              (new Date().getTime() -
                new Date(callingDetail.startTime).getTime()) /
              1000
            );
            const timeDuration = await TimeDuration(duration);

            const res = await Chat.create({
              type: callingDetail.callType,
              userId: callingDetail.hostId,
              otherUserId: callingDetail.joinUserId,
              coins: 0,
              message: timeDuration?.duration,
            });
            await Calling.deleteOne({ _id: callingDetail._id });
            const chatDetail = await chatDetails(res._id);
            await module.exports.emitFunctionInCall(
              {
                status: true,
                message: "Message send successfully.",
                data: chatDetail[0],
              },
              "receive_message",
              data.sockets,
              { otherUserId: callingDetail.joinUserId }
            );
            await module.exports.emitFunctionInCall(
              {
                status: true,
                message: "Message send successfully.",
                data: {
                  ...chatDetail[0],
                  userId: callingDetail.joinUserId,
                  otherUserId: callingDetail.hostId,
                },
              },
              "receive_message",
              data.sockets,
              { otherUserId: callingDetail.hostId }
            );
          }
        }

        return { status: true, message: `success`, data: user };
      } else {
        return { status: false, message: `ID Not Found`, data: {} };
      }
    } catch (error) {
      return { status: false, message: error.message, data: {} };
    }
  },
  getSocketId: async (user, data) => {
    try {
      const userId = data.userId;
      const socketArr = [];
      if (data.groupUser) {
        for (let item of data.groupUser) {
          if (item.status && user[item.userId] && userId !== item.userId) {
            socketArr.push(user[item.userId]);
          }
        }
      }
      return socketArr;
    } catch (e) {
      return { status: false, message: e.message, data: {} };
    }
  },
  callbackEmitFunction: (callback, response) => {
    callback && callback(response);
  },
  commonEmitFunction: async (response, callback, message, sockets, data) => {
    if (response.status) {
      if (sockets[data.otherUserId]) {
        sockets[data.otherUserId].emit(message, response);
      }
    } else {
      console.log(`${message} event has error come: >>>`, response.message);
    }
  },
  getGroupList: async (data) => {
    try {
      const userId = data.userId;
      let groupListData = await groupList(userId);

      return { status: true, message: "All Group List.", data: groupListData };
    } catch (e) {
      return { status: false, message: e.message, data: {} };
    }
  },
};

async function TimeDuration(duration) {
  let dur = "",
    minute = 0,
    second = 0,
    hour = 0;

  hour = parseInt(duration / 3600);

  if (hour > 0) {
    minute = parseInt((duration - hour * 3600) / 60);
    second = parseInt(duration - hour * 3600 - minute * 60);
    dur = `${hour}h ${minute}m ${second}s`;
  } else {
    minute = parseInt(duration / 60);
    second = parseInt(duration - minute * 60);
    dur = `${minute}m ${second}s`;
  }
  return { status: true, duration: dur };
}

function responseGenerate(chatList, page, limit) {
  let result;

  if (chatList.length > 0) {
    result = page && limit ? chatList[0] : chatList;
  } else {
    result = [];
  }
  return result;
}

function checkConditionAccType(type, url) {
  if (type === "video" || type === "sound") {
    return url;
  } else {
    return "";
  }
}
