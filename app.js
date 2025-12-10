const Eureka = require("eureka-js-client").Eureka;
const express = require("express");
const http = require("http");
var cors = require("cors");
const morgan = require("morgan");
const path = require("path");
const AWS = require("aws-sdk");
const axios = require("axios");
const uuid = require("uuid");
const fs = require("fs");
const { databaseManager } = require("./config/database");
const { initializeDatabase } = require("./models/index");
const { dbService } = require("./services/database.service");
const { riderDbService } = require("./services/rider-database.service");
const mongoDb = require("./Group Chat/models/index");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const { loadSecrets } = require("./config/loadSecrets");

// import { startProfiling } from './helpers/profiler.js';
const { startProfiling } = require("./helpers/profiler");
const dotenv = require("dotenv");
dotenv.config({ path: `./config/${process.env.NODE_ENV}.env` });

startProfiling();
const env = process.env.NODE_ENV || "dev";
// import config from "./config/index.js";

// Initialize database before starting the server
async function initializeApp() {
  try {
    console.log("Initializing database connections...");
    await initializeDatabase();

    console.log("Initializing rider database connections...");
    await riderDbService.initialize();

    console.log("All database connections initialized successfully");
  } catch (error) {
    console.error("Failed to initialize database:", error);
    process.exit(1);
  }
}

// Legacy database connections removed - now using singleton DatabaseManager
// All database operations now use the centralized database service

const corsOption = {
  methods: "GET,HEAD,PUT,PATCH,POST,DELETE",
  // credentials: true,
  exposedHeaders: ["x-access-token"],
};

const {
  eventLiveExitByHost,
  eventLeaveLiveSession,
  eventLikeLiveSession,
  eventProcessReel,
  eventProcessThumbnail,
  eventTransferConvertedJob,
} = require("./services/liveservice");

const app = express();
const { Server: socketIoServer } = require("socket.io");
const server = http.createServer(app);
const io = new socketIoServer(server, {
  cookie: false,
  cors: { origin: "*" },
});

mongoDb.initialize();

AWS.config.update({
  accessKeyId: "AKIAQLSIVLYX2FRBRWOZ",
  secretAccessKey: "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",
  region: "af-south-1",
});

app.use(cors(corsOption));
app.use(morgan("dev"));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static("public"));
app.use(express.static(path.join(__dirname, "public")));

const userGroupRoutes = require("./Group Chat/routes/users/group.route");
app.use("/v1/user/group", userGroupRoutes);

const PORT = 7300;
let socketRef;
const { sendNotification } = require("./helpers/firebase-admin");
const message = require("./services/chatservice");
const messageGroup = require("./Group Chat/services/chat/chat.services");
const videoService = require("./services/videoSercice");
const orderTrackSercice = require("./services/orderTrackSercice");
const Group = require("./Group Chat/models/chatGroup.model");
const sockets = {};

app.get("/api/hello", async (req, res) => {
  return res.json({ message: "Hello, World!" });
});
app.post("/api/process-reel", async (req, res) => {
  await videoProcessHandler(req.body);
  return res.json({ message: "Hello, World!" });
});
app.post("/api/order-place-message", async (req, res) => {
  await message.sendOrderPlaceOrderMessage(req.body, sockets);
  return res.json({ message: "Hello, World!" });
});
app.post("/api/bot-order-place-message", async (req, res) => {
  await message.sendBotOrderPlaceOrderMessage(req.body, sockets);
  return res.json({ message: "Hello, World!" });
});
app.post("/api/order-status-change", async (req, res) => {
  await message.sendOrderStatusChangeMessage(req.body, sockets);
  return res.json({ message: "Hello, World!" });
});

app.post("/api/batch-process-reel", async (req, res) => {
  await batchVideoProcessHandler(req.body);
  return res.json({ message: "Hello, World!" });
});
app.post("/api/process-thumbnail", async (req, res) => {
  await thumbnailProcessHandler(req.body);
  return res.json({ message: "Hello, World!" });
});

app.post("/supa-pay/payment/callback", async (req, res) => {
  var authToken = req.headers["username"];
  let response;
  if (authToken === "supa@gmail.com") {
    const { requestid, responseCode, responseMessage, txnId, amount } =
      req.body;
    let postJson = {};
    if (responseCode === "01") {
      postJson = {
        message: responseMessage,
        data: null,
        status: "200",
        httpStatus: "OK",
      };
    } else {
      postJson = {
        message: responseMessage,
        data: null,
        status: "101",
        httpStatus: "OK",
      };
    }
    io.emit(`event-payment-call-back-${txnId}`, postJson);
    response = {
      message: "Socket Success",
      status: 200,
      success: true,
    };
  } else {
    response = {
      message: "Unauthorized Access",
      status: 101,
      success: false,
    };
  }
  return res.json(response);
});

app.post("/api/new-live-viewer", async (req, res) => {
  var authToken = req.headers["username"];
  let response;
  if (authToken === "supa@gmail.com") {
    const { liveId, userName, profilePic, totalViewers } = req.body;
    let informHostToNewViewerJoin = {
      userName,
      profilePic,
    };
    io.emit(`event-live-total-viewers-${liveId}`, totalViewers + "");
    io.emit(`event-live-new-viewer-${liveId}`, informHostToNewViewerJoin);
    response = {
      message: "Socket Success",
      status: 200,
      success: true,
    };
  } else {
    response = {
      message: "Unauthorized Access",
      status: 101,
      success: false,
    };
  }
  return res.json(response);
});
app.post("/api/participant-token-refreshed", async (req, res) => {
  var authToken = req.headers["username"];
  let response;
  if (authToken === "supa@gmail.com") {
    const { participantToken, id, liveId, joinInviteSessionId, streamList } =
      req.body;
    let joinedSessionDetails = {
      participantToken,
      joinInviteSessionId,
      streamList,
    };
    io.emit(
      `event-live-participant-token-refreshed-${liveId}`,
      joinedSessionDetails
    );
    // io.emit(
    //   `event-live-participant-update-${liveId}`,
    //   streamList
    // )
    response = {
      message: "Socket Success",
      status: 200,
      success: true,
    };
  } else {
    response = {
      message: "Unauthorized Access",
      status: 101,
      success: false,
    };
  }
  return res.json(response);
});
app.get("/api/kick-participant-from-live", async (req, res) => {
  var authToken = req.headers["username"];
  let response;
  if (authToken === "supa@gmail.com") {
    const { liveStreamId } = req.query;
    let responseSocket = {
      success: true,
      Message: "Host Kick you from live Session",
    };
    io.emit(`event-kick-from-live-${liveStreamId}`, responseSocket);
    response = {
      message: "Socket Success",
      status: 200,
      success: true,
    };
  } else {
    response = {
      message: "Unauthorized Access",
      status: 101,
      success: false,
    };
  }
  return res.json(response);
});

app.post("/api/tip-live-stream", async (req, res) => {
  var authToken = req.headers["username"];
  let response;
  if (authToken === "supa@gmail.com") {
    const { liveId, userName, profilePic, tipAmount } = req.body;
    let informHostToNewViewerJoin = {
      userName,
      profilePic,
      tipAmount,
    };
    io.emit(`event-live-tip-received-${liveId}`, informHostToNewViewerJoin);
    response = {
      message: "Socket Success",
      status: 200,
      success: true,
    };
  } else {
    response = {
      message: "Unauthorized Access",
      status: 101,
      success: false,
    };
  }
  return res.json(response);
});

let user = {};

io.use(async (socket, next) => {
  var token = socket.handshake.query.token
    ? socket.handshake.query.token
    : socket.handshake.headers.token;
  let userData = {};
  console.log("Socket Token => ", token);
  if (!token) return next(new Error("Auth Token Required"));

  try {
    const condition = "_uuid = ?";
    const conditionParams = [token];
    const sql = `SELECT record_id, _uuid FROM users WHERE ${condition}`;
    console.log("Executing SQL:", sql, "with params:", conditionParams);
    const results = await dbService.rawRead(sql, conditionParams);
    console.log("Query results:", results);

    if (results?.length > 0 && results[0].length > 0) {
      console.log("results[0]:", results[0][0]);
      const record_id = results[0][0]?.record_id;
      const user_uuid = results[0][0]?._uuid;

      if (record_id && user_uuid) {
        console.log("Setting socket.user_id to:", record_id);
        socket.user_id = record_id;
        socket.user = user_uuid;
        user[user_uuid] = socket.id;
        next();
      } else {
        console.log("Invalid user data structure for token:", token);
        return next(new Error("Invalid User Data"));
      }
    } else {
      console.log("No user found for token:", token);
      return next(new Error("Invalid User Id"));
    }
  } catch (e) {
    console.log("Error", e.message);
    return next(new Error(e.message));
  }
});

io.on("connection", function (socket) {
  console.log("Connection");
  // if (process.env.DBHostNameMysql) {
  console.log("Connect => ", socket?.user_id);
  // }

  if (!socketRef) {
    socketRef = io;
  }

  // Only proceed if user_id is valid
  if (
    !socket?.user_id ||
    socket.user_id === undefined ||
    socket.user_id === null
  ) {
    console.warn(
      "Socket connection rejected: Invalid user_id",
      socket?.user_id
    );
    socket.disconnect();
    return;
  }

  if (!sockets[socket.user_id]) {
    sockets[socket.user_id] = [];
  }

  sockets[socket.user_id].push(socket);
  sockets[socket.user] = socket;

  // Only emit unread message count if user_id is valid
  if (socket.user_id) {
    emitUnreadMessageCount(socket.user_id);
  }

  const obj = {
    id: socket?.user_id,
    uuid: socket?.uuid,
  };

  message.chatConnect(obj).then(function (response) {
    let arr = [];
    for (const key in sockets) {
      arr.push(parseInt(key));
    }
    socket.broadcast.emit("user_joined", arr);
  });

  const sendResponse = async (data, callback) => {
    callback?.({
      data: "response acknowledged",
    });
  };

  const setMessagesAsRead = async (data, callback) => {
    const obj = {
      id: socket?.user_id,
      data: data,
    };

    const response = await message.setMessagesAsRead(obj);

    callback?.({
      data: response,
    });
    if (response.status) {
      if (sockets[response?.data?.to_id]) {
        for (let index in sockets[response?.data?.to_id]) {
          sockets[response?.data?.to_id][index].emit(
            "setMessagesAsReadResponse",
            response
          );
        }
        // Emit unread count to the user whose messages were read
        if (response?.data?.to_id) {
          emitUnreadMessageCount(response?.data?.to_id);
        }
      }
      // Emit unread count to the reader as well
      if (socket.user_id) {
        emitUnreadMessageCount(socket.user_id);
      }
    }
  };

  // ...existing code...

  // Function to emit unread message count to a user

  // ...existing code...

  const invitationList = async (data, callback) => {
    console.log("Invitation List API called : App.js");
    const obj = {
      id: socket?.user_id,
      data: data,
      searchTerm: data?.searchTerm,
      page: data?.page,
      limit: data?.limit,
    };
    let { data: dataInvite } = await message.invitationList(obj);

    // if (dataInvite?.list?.results?.length > 0) {
    //   dataInvite?.list?.results?.map(function (e) {
    //     e.online = false;
    //     if (
    //       (e?.user_id_1 == socket?.user_id &&
    //         sockets[e?.user_id_2] !== undefined) ||
    //       (e.user_id_2 == socket?.user_id &&
    //         sockets[e?.user_id_1] !== undefined)
    //     ) {
    //       e.online = true;
    //     }
    //     return e;
    //   });
    // }
    callback?.({
      data: dataInvite,
    });
  };

  const sendMessage = async (data, callback) => {
    console.log("Send Message API called : App.js", data);
    const request = {
      userId: data?.user_id,
      invitationId: data?.invitation_id,
      otherUserId: data?.other_user_id,
      message: data?.message,
      type: data?.type,
      merchantChat: data?.merchantChat,
      callback: callback,
      sockets: sockets,
    };
    try {
      await message.sendMessage(request, callback);
      // Emit unread count to the recipient
      if (data?.other_user_id) {
        emitUnreadMessageCount(data?.other_user_id);
      }
    } catch (error) {
      console.error("Error:", error);
    }
  };
  const sendOrderPlaceOrderMessage = async (data, callback) => {
    const request = {
      userId: data?.user_id,
      invitationId: data?.invitation_id,
      otherUserId: data?.other_user_id,
      message: data?.message,
      type: data?.type,
      merchantChat: data?.merchantChat,
      callback: callback,
      sockets: sockets,
    };
    try {
      await message.sendOrderPlaceOrderMessage(request, callback);
    } catch (error) {
      console.error("Error:", error);
    }
  };

  const pingChat = async (data, callback) => {
    const request = {
      invitation_id: data?.invitation_id,
      login_user_id: socket?.user_id,
      ping_type: data?.ping_type,
      callback: callback,
      sockets: sockets,
    };
    try {
      await message.pingChat(request, callback);
    } catch (error) {
      console.error("Error:", error);
    }
  };

  const muteUnmuteChat = async (data, callback) => {
    const request = {
      invitation_id: data?.invitation_id,
      login_user_id: socket?.user_id,
      type: data?.type,
      user_id: data?.user_id,
      callback: callback,
      sockets: sockets,
    };
    try {
      await message.muteUnmuteChat(request, callback);
    } catch (error) {
      console.error("Error:", error);
    }
  };
  const videoWatchTime = async (data, callback) => {
    const request = {
      sec: data?.sec,
      userId: data?.userId,
      callback: callback,
      sockets: sockets,
    };
    try {
      await videoService.videoWatchTime(request, callback);
    } catch (error) {
      console.error("Error:", error);
    }
  };
  const trackingOrder = async (data, callback) => {
    const request = {
      orderNumber: data?.orderNumber,
      lat: data?.lat,
      lng: data?.lng,
      userId: socket?.user_id,
      callback: callback,
      socketRef: socketRef,
    };
    try {
      await orderTrackSercice.trackingOrder(request, callback);
    } catch (error) {
      console.error("Error:", error);
    }
  };
  const updatingRiderLocation = async (data, callback) => {
    const request = {
      lat: data?.lat,
      lng: data?.lng,
      userId: socket?.user_id,
      callback: callback,
      socketRef: socketRef,
    };
    try {
      await orderTrackSercice.updatingRiderLocation(request, callback);
    } catch (error) {
      console.error("Error:", error);
    }
  };

  const getInbox = async (data, callback) => {
    try {
      data.user_id = socket?.user_id;
      data.searchWord = data?.searchWord;
      data.page = data?.page;
      data.limit = data?.limit;
      data.type = data?.type;
      const response = await message.getInbox(data);

      for (let index in sockets[data._id]) {
        sockets[data?._id][index].emit("get_inbox", response);
      }
      callback?.(response);
    } catch (error) {
      console.error("Error:", error);
    }
  };

  const deleteChat = async (data, callback) => {
    try {
      data.userId = socket?.user_id;
      const response = await message.deleteChat(data);
      callback?.(response);
    } catch (error) {
      console.error("Error:", error);
    }
  };

  const disconnect = async (data) => {
    try {
      console.log("Disconnect => ", socket?.user_id);
      delete sockets[socket?.user_id];

      let arr = [];
      for (const key in sockets) {
        arr.push(parseInt(key));
      }
      socket.broadcast.emit("user_joined", arr);
      const obj = {
        id: socket?.user_id,
      };
      await message.chatDisconnect(obj);
    } catch (error) {
      console.error("Error:", error);
    }
  };

  socket.on("event-like-live-session", handleEventLikeLiveSession);
  socket.on("event-live-exit-by-host", handleEventExitLiveSession);
  socket.on("event-leave-live-session", handleEventLeaveLiveSession);

  socket.on("sendMessage", sendMessage);
  socket.on("sendOrderPlaceOrderMessage", sendOrderPlaceOrderMessage);
  socket.on("invitationList", invitationList);
  socket.on("getInbox", getInbox);
  socket.on("disconnect", disconnect);
  socket.on("sendResponse", sendResponse);
  socket.on("deleteChat", deleteChat);
  socket.on("setMessagesAsReadRequest", setMessagesAsRead);
  socket.on("pingChat", pingChat);
  socket.on("muteUnmuteChat", muteUnmuteChat);
  socket.on("watch-time", videoWatchTime);
  socket.on("tracking-order", trackingOrder);
  socket.on("updating-rider-location", updatingRiderLocation);

  socket.on("getGroupInbox", async (data, callback) => {
    try {
      await messageGroup.checkToken(socket, callback);
      const response = await messageGroup.getGroupInbox({
        ...data,
        userId: socket.user,
      });
      await messageGroup.commonResponseFunction(
        response,
        callback,
        "getGroupInbox"
      );
    } catch (e) {
      console.log("get_group_inbox event has error come: >>>", e.message);
    }
  });

  socket.on("readMessage", async (data, callback) => {
    try {
      await messageGroup.checkToken(socket, callback);
      await messageGroup.readMessage({
        ...data,
        userId: socket.user,
      });
    } catch (e) {
      console.log("readMessage event have error: >>>", e.message);
    }
  });

  socket.on("groupList", async (data, callback) => {
    try {
      await messageGroup.checkToken(socket, callback);
      const response = await messageGroup.getGroupList({
        ...data,
        userId: socket.user,
      });
      await messageGroup.commonResponseFunction(
        response,
        callback,
        "group_list"
      );
    } catch (e) {
      console.log("groupList event have error: >>>", e.message);
    }
  });

  socket.on("groupSendMessage", async (data, callback) => {
    try {
      const response = await messageGroup.groupSendMessage(
        {
          ...data,
          userId: socket.user,
          role: socket.role,
          callback,
        },
        sockets
      );
      const groupDetail = response.groupDetail;
      const userId = socket.uuid;
      delete response.groupDetail;
      if (response.status) {
        const socketIds = await messageGroup.getSocketId(sockets, {
          ...data,
          userId: socket.user,
          groupUser: groupDetail?.groupUser,
        });

        for (const messageData of response.sendMessgeArr) {
          await messageGroup.groupReceiveEmitFunction(sockets, socketIds, {
            status: response.status,
            message: response.message,
            data: messageData,
          });
        }

        const userArr = [];
        groupDetail.groupUser.map(
          (item) =>
            item.status && item.userId !== userId && userArr.push(item.userId)
        );
        for (const user of userArr) {
          await Group.updateOne(
            {
              groupId: data.groupId,
              groupUser: { $elemMatch: { userId: user } },
            },
            { $inc: { "groupUser.$.unReadMessageCount": 1 } }
          );
        }
      }
    } catch (e) {
      console.log("groupSendMessage event have error: >>>", e.message);
    }
  });
});

const handleEventExitLiveSession = async (data, callback) => {
  const request = {
    liveId: data.liveId,
    callback: callback,
    socketRef: socketRef,
  };
  try {
    await eventLiveExitByHost(request);
  } catch (error) {
    // Handle any errors here
    console.error("Error:", error);
  }
};
const handleEventLikeLiveSession = async (data, callback) => {
  const request = {
    liveId: data?.liveId,
    userId: data?.userId,
    callback: callback,
    socketRef: socketRef,
  };
  try {
    await eventLikeLiveSession(request);
  } catch (error) {
    // Handle any errors here
    console.error("Error:", error);
  }
};

const handleEventLeaveLiveSession = async (data, callback) => {
  try {
    const request = { data: data, callback: callback, socketRef: socketRef };
    await eventLeaveLiveSession(request);
  } catch (err) {
    console.error("Error", err);
  }
  // Broadcast the message to all connected clients
  // io.emit('chat message', message)
};

const batchVideoProcessHandler = async (event) => {
  for (let i = 0; i < event?.length; i++) {
    // 10 Jobs
    try {
      await videoProcessHandler(event[i]);
      await sleep(5000); // 500ms delay to avoid rate limits
    } catch (error) {
      console.error(`Error submitting job ${i + 1}:`, error);
    }
  }
};

const videoProcessHandler = async (event) => {
  let folderNameForTransferJob = "";
  let assetIdForTransferJob = "";
  const assetID = uuid.v4();
  const sourceS3Bucket = "supa-dev-bucket";
  const sourceS3Key = event.fileName;
  const sourceS3 = `s3://${sourceS3Bucket}/video/${sourceS3Key}`;
  const sourceS3Basename = path.basename(sourceS3, path.extname(sourceS3));
  const destinationS3 = `s3://supa-dev-bucket/content`;
  const destinationS3basename = path.basename(
    destinationS3,
    path.extname(destinationS3)
  );
  const mediaConvertRole =
    "arn:aws:iam::024848457263:role/MediaConvertCustomRole";
  const region = "af-south-1";
  let statusCode = 200;

  const jobMetadata = { assetID };

  let S3KeyThumbnails = "";
  let S3KeyHLS = "";
  try {
    // const jobSettings = JSON.parse(
    //   fs.readFileSync("./configs/videoProcessJob.json", "utf8")
    // );

    const jobTemplate = JSON.parse(
      fs.readFileSync("./configs/aws-mediaconvert-template-video-converter.json", "utf8")
    );

    const mcClient = new AWS.MediaConvert({ region });
    const endpoints = await mcClient.describeEndpoints().promise();

    const client = new AWS.MediaConvert({
      region,
      endpoint: endpoints.Endpoints[0].Url,
      sslEnabled: false,
    });

    // Extract Settings from the template
    const jobSettings = jobTemplate.Settings;

    jobSettings.Inputs[0].FileInput = sourceS3;

    // CMAF H264 (primary adaptive streaming output)
    S3KeyHLS = `assets/${assetID}/videos/h264/${sourceS3Basename}`;
    jobSettings.OutputGroups[0].OutputGroupSettings.CmafGroupSettings.Destination = `${destinationS3}/${S3KeyHLS}`;

    // CMAF H265 (secondary adaptive streaming output)
    const S3KeyH265 = `assets/${assetID}/videos/h265/${sourceS3Basename}`;
    jobSettings.OutputGroups[1].OutputGroupSettings.CmafGroupSettings.Destination = `${destinationS3}/${S3KeyH265}`;

    // CMAF AV1 (tertiary adaptive streaming output)
    const S3KeyAV1 = `assets/${assetID}/videos/av1/${sourceS3Basename}`;
    jobSettings.OutputGroups[2].OutputGroupSettings.CmafGroupSettings.Destination = `${destinationS3}/${S3KeyAV1}`;

    // Thumbnails
    S3KeyThumbnails = `assets/${assetID}/thumbnails/${sourceS3Basename}`;
    jobSettings.OutputGroups[3].OutputGroupSettings.FileGroupSettings.Destination = `${destinationS3}/${S3KeyThumbnails}`;

    // Audio (MP3)
    const S3KeyAudio = `assets/${assetID}/audio/${sourceS3Basename}`;
    jobSettings.OutputGroups[4].OutputGroupSettings.FileGroupSettings.Destination = `${destinationS3}/${S3KeyAudio}`;

    const job = await client
      .createJob({
        Role: mediaConvertRole,
        UserMetadata: jobMetadata,
        Settings: jobSettings,
      })
      .promise();

    await sleep(5000); // 500ms delay to avoid rate limits
    folderNameForTransferJob = `content/assets/${assetID}`;
    assetIdForTransferJob = assetID;
  } catch (error) {
    console.error("Exception:", error);
    statusCode = 500;
    throw error;
  } finally {
    // CMAF outputs with different resolutions (240p, 360p, 480p)
    const fileNames = [
      `https://d2up68x544gew2.cloudfront.net/content/${S3KeyHLS}_240.cmfv`,
      `https://d2up68x544gew2.cloudfront.net/content/${S3KeyHLS}_360.cmfv`,
      `https://d2up68x544gew2.cloudfront.net/content/${S3KeyHLS}_480.cmfv`,
    ];
    
    // CMAF manifest for adaptive streaming
    const u8Key = `https://d2up68x544gew2.cloudfront.net/content/${S3KeyHLS}.m3u8`;
    
    // Thumbnail with new naming convention
    const thumbnailUrl = `https://d2up68x544gew2.cloudfront.net/content/${S3KeyThumbnails}_thumb.0000001.jpg`;
    
    let data = {
      fileNames,
      u8Key,
      thumbnailUrl,
      videoId: event.videoId,
    };
    eventProcessReel(data);
    if (folderNameForTransferJob && assetIdForTransferJob) {
      console.log("Transfering Converted Job Into Remote Server");
      eventTransferConvertedJob({
        folderName: folderNameForTransferJob,
        assetId: assetIdForTransferJob,
      });
    }
  }
};

const emitUnreadMessageCount = async (userId) => {
  try {
    console.log("emitUnreadMessageCount", userId);

    // Check if userId is valid
    if (!userId || userId === undefined || userId === null) {
      console.warn(
        "emitUnreadMessageCount called with invalid userId:",
        userId
      );
      return;
    }

    // You should implement getUnreadMessageCount in your message service
    const count = await message.getUnreadMessageCount({ userId });
    console.log("Count : ", count);
    if (sockets[userId]) {
      for (let index in sockets[userId]) {
        console.log("Index", index);
        sockets[userId][index].emit("unreadMessageCount", { count });
      }
    }
  } catch (error) {
    console.error("Error emitting unread message count:", error);
  }
};
const thumbnailProcessHandler = async (event) => {
  const assetID = uuid.v4();
  const sourceS3Bucket = "supa-dev-bucket";
  const sourceS3Key = event.fileName;
  const sourceS3 = `s3://${sourceS3Bucket}/video/${sourceS3Key}`;
  const sourceS3Basename = path.basename(sourceS3, path.extname(sourceS3));
  const destinationS3 = `s3://supa-dev-bucket/content`;
  const destinationS3basename = path.basename(
    destinationS3,
    path.extname(destinationS3)
  );
  const mediaConvertRole =
    "arn:aws:iam::024848457263:role/MediaConvertCustomRole";
  const region = "af-south-1";
  let statusCode = 200;

  const jobMetadata = { assetID };

  let S3KeyMP4 = "";
  let S3KeyThumbnails = "";
  try {
    const jobSettings = JSON.parse(
      fs.readFileSync("./configs/thumbnailProcessJob.json", "utf8")
    );

    const mcClient = new AWS.MediaConvert({ region });
    const endpoints = await mcClient.describeEndpoints().promise();

    const client = new AWS.MediaConvert({
      region,
      endpoint: endpoints.Endpoints[0].Url,
      sslEnabled: false,
    });

    jobSettings.Inputs[0].FileInput = sourceS3;

    S3KeyThumbnails = `assets/${assetID}/Thumbnails/${sourceS3Basename}`;
    jobSettings.OutputGroups[0].OutputGroupSettings.FileGroupSettings.Destination = `${destinationS3}/${S3KeyThumbnails}`;

    const Mp3URL = `assets/${assetID}/Thumbnails/${sourceS3Basename}`;
    jobSettings.OutputGroups[1].OutputGroupSettings.FileGroupSettings.Destination = `${destinationS3}/${Mp3URL}`;

    const job = await client
      .createJob({
        Role: mediaConvertRole,
        UserMetadata: jobMetadata,
        Settings: jobSettings,
      })
      .promise();
  } catch (error) {
    console.error("Exception:", error);
    statusCode = 500;
    throw error;
  } finally {
    let data = {
      thumbnail:
        `https://d2up68x544gew2.cloudfront.net/content/assets/${assetID}/Thumbnails/${sourceS3Basename}` +
        "_thumbs.0000000.jpeg",
      uuid: event.uuid,
    };
    eventProcessThumbnail(data);
  }
};

// Initialize database and start server
initializeApp()
  .then(() => {
    server.listen(PORT, async () => {
      console.log("Server is running at PORT", PORT);
    });
  })
  .catch((error) => {
    console.error("Failed to start server:", error);
    process.exit(1);
  });

// Read environment variables (set CodeBuild and ECS Task Definition)
const eurekaServerUrl =
  process.env.EUREKA_SERVER_URL || "http://localhost:8761/eureka/apps";
console.log(`EUREKA_SERVER_URL: ${eurekaServerUrl}`);
// ========================
// Function to get public IP
async function getPublicIP() {
  try {
    const response = await axios.get("https://api.ipify.org?format=json");
    if (env && env === "dev") {
      return "localhost";
    } else {
      return response.data.ip;
    }
  } catch (err) {
    console.error("Failed to get public IP:", err);
    return "127.0.0.1";
  }
}
let eurekaClient;
(async () => {
  const publicIP = await getPublicIP();
  const port = parseInt(process.env.PORT || 6001);
  const serviceName = "chat-socket-service";

  process.env.EUREKA_INSTANCE_IP = publicIP;
  console.log(`EUREKA_INSTANCE_IP: ${publicIP}`);

  eurekaClient = new Eureka({
    instance: {
      app: serviceName,
      instanceId: `${publicIP}:${serviceName}:${port}`,
      hostName: publicIP,
      ipAddr: publicIP,
      statusPageUrl: `http://${publicIP}:${port}/hello`,
      port: {
        $: port,
        "@enabled": true,
      },
      vipAddress: serviceName,
      preferIpAddress: true,
      dataCenterInfo: {
        "@class": "com.netflix.appinfo.InstanceInfo$DefaultDataCenterInfo",
        name: "MyOwn",
      },
    },
    eureka: {
      serviceUrls: {
        default: [eurekaServerUrl],
      },
      fetchRegistry: true,
      registerWithEureka: true,
    },
  });

  // Start Eureka client
  eurekaClient.start((error) => {
    if (error) {
      console.error("Error starting the Eureka Client", error);
    } else {
      console.log("Eureka Client registered successfully!");
    }
  });
})();

// Graceful Shutdown
const shutdown = () => {
  console.log("Shutting down... Deregistering from Eureka.");
  eurekaClient?.stop((error) => {
    if (error) {
      console.error("Error deregistering from Eureka:", error);
    } else {
      console.log("Deregistered from Eureka successfully.");
    }
    server.close(() => {
      console.log("Server closed.");
      process.exit(0);
    });
  });
};

// Handle signals
process.on("SIGINT", shutdown); // Ctrl+C
process.on("SIGTERM", shutdown); // kill command or Kubernetes

// Optional: Handle uncaught exceptions
process.on("uncaughtException", (err) => {
  console.error("Uncaught Exception:", err);
  shutdown();
});

app.use(function (req, res) {
  res.status(404).json({
    status: 404,
    message: "Sorry can't find that!",
    data: {},
  });
});
