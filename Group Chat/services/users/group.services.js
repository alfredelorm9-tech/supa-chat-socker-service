const { isEmpty } = require("lodash");
const { responseData } = require("../../helpers/responseData");
const Group = require("../../models/group.model");
const ChatGroup = require("../../models/chatGroup.model");
const { default: mongoose } = require("mongoose");
const { getPaginationArray } = require("../../helpers/helper");
const { dbService } = require("../../../services/database.service");

const mysql = require('mysql2/promise');
module.exports = {
  createGroup: async (req, res) => {
    try {
      let { name, description, participants, image } = req.body;
      if (name?.length > 25) {
        return res.json(
          responseData("NAME_LESS_THAN_EQUAL_25", {}, req, false)
        );
      }
      if (description?.length > 150) {
        return res.json(
          responseData("DESC_LESS_THAN_EQUAL_150", {}, req, false)
        );
      }
      if (isEmpty(participants)) {
        return res.json(responseData("PARTICIPANT_EMPTY", {}, req, false));
      }
      if (participants?.length > 50) {
        return res.json(
          responseData("PARTICIPANTS_LESS_THAN_EQUAL_50", {}, req, false)
        );
      }
      const token = req.headers?.token;
      const sql = 'SELECT * FROM users WHERE _uuid = ?';
      let userData;
      try {
        const [results] = await dbService.rawRead(sql, [token]);
        userData = results.length > 0 ? results[0] : {};
      } catch (err) {
        console.error('Error fetching user data:', err);
      }

      let payload = {
        name: name,
        // groupId: group?._id,
        groupUser: [
          {
            userId: req.headers?.token,
            dateOfJoining: new Date(),
            record_id: userData[0]?.record_id
          },
        ],
      };
      for (let userId of participants) {
        if (userId == req.headers?.token) {
          return res.json(responseData("CANT_ADD_OWNER", {}, req, false));
        }
        const sql = 'SELECT * FROM users WHERE _uuid = ?';
        try {
          const [results] = await dbService.rawRead(sql, [userId]);
          const userData = results.length > 0 ? results[0] : {};
        } catch (err) {
          console.error('Error querying user:', err);
        }

        if (userData.length < 1) {
          return res.json(
            responseData("PARTICIPANTS_USER_NOT_FOUND", {}, req, false)
          );
        }
        payload.groupUser.push({ userId: userId, record_id: userData[0]?.record_id, dateOfJoining: new Date() });
      }
      const data = {
        name,
        description,
        participants,
        userId: [req.headers?.token],
        image,
      };
      const group = await Group.create(data);
      if (!isEmpty(group)) {
        payload.groupId = group?._id;
        await ChatGroup.create(payload);
        return res.json(responseData("GROUP_CREATED", group, req, true));
      }
      return res.json(responseData("ERROR_OCCUR", {}, req, false));
    } catch (error) {
      console.log("error", error);
      return res.json(responseData("ERROR_OCCUR", error.message, req, false));
    }
  },
  groupList: async (req, res) => {
    try {
      let { page, pageSize } = req.query;
      page = parseInt(page) || 1;
      const limit = parseInt(pageSize) || 10;
      const sortPattern = { createdAt: -1 };
      const aggregationPipeline = [
        {
          $match: {
            $or: [
              { userId: req.headers?.token },
              { participants: req.headers?.token },
            ],
          },
        },
        { $sort: sortPattern },
        ...getPaginationArray(parseInt(page), limit),
      ];

      let queryResult = await Group.aggregate(aggregationPipeline);
      return res.json(
        responseData(
          "GET_LIST",
          queryResult.length > 0 ? queryResult[0] : { docs: [] },
          req,
          true
        )
      );
    } catch (error) {
      console.log("error", error);
      return res.json(responseData("ERROR_OCCUR", error.message, req, false));
    }
  },
  groupDetail: async (req, res) => {
    try {
      let groupData = await Group.aggregate([
        {
          $match: {
            _id: new mongoose.Types.ObjectId(req?.params?.id),
          },
        },
      ]);
      if (isEmpty(groupData)) {
        return res.json(responseData("NO_GROUP_FOUND", {}, req, false));
      }
      groupData = groupData[0];

      let participants = [];
      for (const participant of groupData?.participants) {
        const sql = `
        SELECT record_id, full_name, profile_picture_url, _uuid 
        FROM users 
        WHERE _uuid = ?
      `;
        let groupParticipants;
        try {
          const [results] = await dbService.rawRead(sql, [participant]);
          console.log(results); // array of matched users
          groupParticipants = results;
        } catch (err) {
          console.error('Error fetching group participants:', err);
        }

        participants.push(groupParticipants.length > 0 ? groupParticipants[0] : {});

      }
      groupData.participants = participants;

      let owners = [];
      console.log("owner", groupData?.userId)
      for (const owner of groupData?.userId) {
        const sql = `
          SELECT record_id, full_name, profile_picture_url, _uuid
          FROM users
          WHERE _uuid = ?
        `;
        let groupOwners;
        try {
          const [results] = await dbService.rawRead(sql, [owner]);
          console.log(results); // list of owners
          groupOwners = results;
        } catch (err) {
          console.error('Error fetching group owners:', err);
        }

        owners.push(groupOwners.length > 0 ? groupOwners[0] : {});

      }
      groupData.groupOwner = owners;
      return res.json(responseData("GET_LIST", groupData, req, true));
    } catch (error) {
      console.log("error", error);
      return res.json(responseData("ERROR_OCCUR", error.message, req, false));
    }
  },
  changeOwner: async (req, res) => {
    try {
      const { groupId, participantId } = req.body;
      if (
        groupId == "" ||
        participantId == "" ||
        typeof groupId == typeof undefined ||
        typeof participantId == typeof undefined
      ) {
        return res.json(responseData("ERROR_OCCUR", {}, req, false));
      }
      const groupData = await Group.findOne({
        _id: groupId,
        participants: { $in: [participantId] },
      });
      if (isEmpty(groupData)) {
        return res.json(responseData("NO_GROUP_FOUND", {}, req, false));
      }
      const sql = 'SELECT * FROM users WHERE _uuid = ?';
      try {
        const [results] = await dbService.rawRead(sql, [participantId]);
        console.log(results); // Array of user records

        if (results.length < 1) {
          return res.json(responseData("USER_NOT_FOUND", [], req, false));
        }
        const userData = results[0];
        // You can use userData below as needed
      } catch (error) {
        console.error('Error fetching user data:', error);
      }

      let participantArr = [];
      let participants = [...groupData?.participants];
      participants?.map((groupUserId) => {
        if (participantId != groupUserId) {
          participantArr.push(groupUserId);
        }
      });
      let updateData = {
        userId: [...groupData?.userId, participantId],
        participants: participantArr,
      };
      await Group.findOneAndUpdate(
        { _id: groupId },
        { $set: updateData },
        { new: true }
      );
      return res.json(responseData("OWNER_CHANGED", {}, req, true));
    } catch (error) {
      console.log("error", error);
      return res.json(responseData("ERROR_OCCUR", error.message, req, false));
    }
  },
  leaveGroup: async (req, res) => {
    try {
      const { groupId } = req.body;
      if (
        groupId == "" ||
        typeof groupId == typeof undefined
      ) {
        return res.json(responseData("ERROR_OCCUR", {}, req, false));
      }
      const groupData = await Group.findOne({
        _id: groupId,
        $or: [
          { participants: { $in: [req.headers.token] } },
          { userId: { $in: [req.headers.token] } }
        ]
      });
      if (isEmpty(groupData)) {
        return res.json(responseData("NO_GROUP_FOUND", {}, req, false));
      }
      const sql = 'SELECT * FROM users WHERE _uuid = ?';
      const token = req.headers?.token;
      try {
        const [results] = await dbService.rawRead(sql, [token]);
        console.log(results); // result from DB

        if (results.length < 1) {
          return res.json(responseData("USER_NOT_FOUND", [], req, false));
        }

        const userData = results[0];
        // You can use userData below as needed

      } catch (err) {
        console.error('Error fetching user data:', err);
      }


      let participantArr = [];
      let participants = groupData?.participants;
      participants?.map((groupUserIds) => {
        if (req.headers.token != groupUserIds) {
          participantArr.push(groupUserIds);
        }
      });

      let ownerArr = [];
      let owners = groupData?.userId;
      owners?.map((groupUserIds) => {
        if (req.headers.token != groupUserIds) {
          ownerArr.push(groupUserIds);
        }
      });

      let updateData = {
        userId: ownerArr,
        participants: participantArr,
      };

      let updatedGroup = await Group.findOneAndUpdate(
        { _id: groupId },
        { $set: updateData },
        { new: true }
      );

      let payload = {
        "groupUser.$.status": false,
        "groupUser.$.dateOfLeaving": new Date(),
      };
      await ChatGroup.findOneAndUpdate(
        { groupId: groupId, "groupUser.userId": req.headers.token },
        { $set: payload }
      );
      return res.json(responseData("GROUP_LEAVE", updatedGroup, req, true));
    } catch (error) {
      console.log("error", error);
      return res.json(responseData("ERROR_OCCUR", error.message, req, false));
    }
  },
  deleteGroup: async (req, res) => {
    try {
      const { groupId } = req.params;
      if (groupId == "" || typeof groupId == typeof undefined) {
        return res.json(responseData("ERROR_OCCUR", {}, req, false));
      }
      const groupData = await Group.findOne({ _id: groupId, userId: req.headers?.token });
      if (isEmpty(groupData)) {
        return res.json(responseData("NO_GROUP_FOUND", {}, req, false));
      }
      await Group.deleteOne({ _id: groupId });
      await ChatGroup.findOneAndDelete({ groupId: groupId });
      return res.json(
        responseData("GROUP_DELETED_SUCCESSFULLY", {}, req, true)
      );
    } catch (error) {
      console.log("error", error);
      return res.json(responseData("ERROR_OCCUR", error.message, req, false));
    }
  },
  addParticipants: async (req, res) => {
    try {
      let { groupId, participants } = req.body;

      let checkGroup = await Group.findOne({
        _id: groupId,
        $or: [
          { userId: req.headers?.token },
          { participants: req.headers?.token },
        ],
      });

      if (isEmpty(checkGroup)) {
        return res.json(responseData("NO_GROUP_FOUND", {}, req, false));
      }

      let chatGroupPayload = [];
      for (const participant of participants) {
        let check = await ChatGroup.findOne({
          groupId,
          "groupUser.userId": participant,
          "groupUser.status": false,
        });
        if (!isEmpty(check)) {
          await ChatGroup.findOneAndUpdate(
            { groupId: groupId },
            { $pull: { groupUser: { userId: participant } } }
          );
        }
        chatGroupPayload.push({
          userId: participant,
          dateOfJoining: new Date(),
        });
      }
      participants = [...checkGroup?.participants, ...participants];
      // if (participants?.length > 50) {
      //   return res.json(
      //     responseData("PARTICIPANTS_LESS_THAN_EQUAL_50", {}, req, false)
      //   );
      // }
      const userId = req.headers.userId; // Assuming userId is coming from request headers
      for (let userId of participants) {
        const checkOwner = await Group.findOne({ _id: groupId, userId: userId })
        if (!isEmpty(checkOwner)) {
          return res.json(responseData("CANT_ADD_OWNER", {}, req, false));
        }
        const sql = 'SELECT * FROM users WHERE _uuid = ?';
        try {
          const [results] = await dbService.rawRead(sql, [userId]);
          console.log(results); // Array of matched user records

          if (results.length < 1) {
            return res.json(responseData("PARTICIPANTS_USER_NOT_FOUND", [], req, false));
          }

          const userData = results[0];
          // Use userData as needed below

        } catch (err) {
          console.error('Error fetching user data:', err);
        }
      }
      const addParticipants = await Group.findOneAndUpdate(
        { _id: groupId },
        { participants },
        { new: true }
      );
      if (addParticipants) {
        await ChatGroup.findOneAndUpdate(
          { groupId: groupId },
          { $push: { groupUser: chatGroupPayload } }
        );
        return res.json(responseData("PARTICPANT_ADDED", {}, req, true));
      }
      return res.json(responseData("ERROR_OCCUR", {}, req, false));
    } catch (error) {
      console.log("error", error);
      return res.json(responseData("ERROR_OCCUR", error.message, req, false));
    }
  },
  removeParticipants: async (req, res) => {
    try {
      let { groupId, participants } = req.body;

      let checkGroup = await Group.findOne({
        _id: groupId,
        userId: req.headers?.token,
      });

      if (isEmpty(checkGroup)) {
        return res.json(responseData("NO_GROUP_FOUND", {}, req, false));
      }

      if (isEmpty(participants)) {
        return res.json(responseData("PARTICIPANT_EMPTY", {}, req, false));
      }
      let payload = {
        "groupUser.$.status": false,
        "groupUser.$.dateOfLeaving": new Date(),
      };
      await ChatGroup.findOneAndUpdate(
        { groupId: groupId, "groupUser.userId": { $in: participants } },
        { $set: payload }
      );
      participants = checkGroup?.participants?.filter(
        (item) => !participants.includes(item.toString())
      );

      const updateGroup = await Group.findOneAndUpdate(
        { _id: groupId },
        { participants },
        { new: true }
      );

      if (updateGroup) {
        return res.json(responseData("PARTICPANT_REMOVED", {}, req, true));
      }
      return res.json(responseData("ERROR_OCCUR", {}, req, false));
    } catch (error) {
      console.log("error", error);
      return res.json(responseData("ERROR_OCCUR", error.message, req, false));
    }
  },
  joinGroup: async (req, res) => {
    try {
      let { groupId } = req.body;

      let checkGroup = await Group.findOne({
        _id: groupId,
      });

      if (isEmpty(checkGroup)) {
        return res.json(responseData("NO_GROUP_FOUND", {}, req, false));
      }

      let checkOwner = await Group.findOne({
        _id: groupId,
        userId: req.headers?.token
      });

      if (!isEmpty(checkOwner)) {
        return res.json(responseData("YOU_ARE_OWNER", {}, req, false));
      }
      // if (checkGroup?.participants?.length >= 50) {
      //   return res.json(
      //     responseData("PARTICIPANT_LIMIT_REACHED", {}, req, false)
      //   );
      // }
      const addParticipant = await Group.findOneAndUpdate(
        { _id: groupId },
        { $push: { participants: req.headers?.token } },
        { new: true }
      );
      if (addParticipant) {
        let checkChatGroup = await ChatGroup.findOne({
          groupId,
          "groupUser.userId": req.headers?.token,
          "groupUser.status": false,
        });
        if (!isEmpty(checkChatGroup)) {
          await ChatGroup.findOneAndUpdate(
            { groupId: groupId },
            { $pull: { groupUser: { userId: req.headers?.token } } }
          );
        }
        await ChatGroup.findOneAndUpdate(
          { groupId: groupId },
          {
            $push: {
              groupUser: { userId: req.headers?.token, dateOfJoining: new Date() },
            },
          }
        );
        return res.json(
          responseData("GROUP_JOINED", addParticipant, req, true)
        );
      }
      return res.json(responseData("ERROR_OCCUR", {}, req, false));
    } catch (error) {
      console.log("error", error);
      return res.json(responseData("ERROR_OCCUR", error.message, req, false));
    }
  },
  editGroup: async (req, res) => {
    try {
      let { groupId } = req.params;
      let { type, image, name, description } = req.body;
      groupId = groupId.trim();

      let updateData = {};
      if (!isEmpty(image) || !isEmpty(type)) {
        if (type === "add") {
          updateData.image = image
        } else {
          updateData.image = null;
        }
      }
      if (name) updateData.name = name
      if (description) updateData.description = description

      const groupData = await Group.findOneAndUpdate(
        { _id: groupId },
        { $set: updateData },
        { new: true }
      );
      await ChatGroup.findOneAndUpdate({ groupId }, { name })

      return res.json(
        responseData("GROUP_UPDATED", groupData, req, true)
      );
    } catch (error) {
      console.log("error", error);
      return res.json(responseData("ERROR_OCCUR", error.message, req, false));
    }
  },
};
