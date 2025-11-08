const { responseData } = require("./responseData");
const { validationResult } = require("express-validator");
const _ = require("lodash");
const dotenv = require("dotenv");
const { dbService } = require("../services/database.service");

const {
  IVSRealTimeClient,
  CreateStageCommand,
  CreateParticipantTokenCommand,
  DeleteStageCommand,
} = require("@aws-sdk/client-ivs-realtime");
const IVSRealTimeObj = new IVSRealTimeClient({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_KEY,
  },
});

const {
  Ivschat,
  CreateRoomCommand,
  CreateChatTokenCommand,
} = require("@aws-sdk/client-ivschat");
const IvsChatObj = new Ivschat({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_KEY,
  },
});

const Chance = require("chance");
dotenv.config();

module.exports = {
  validatorMiddleware: (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res
        .status(200)
        .json(responseData(errors.errors[0].msg, {}, req, false));
    } else {
      next();
    }
  },
  createChatToken: async (userId, roomIdentifier, nickName, profilePic) => {
    const params = {
      attributes: {
        displayName: nickName,
        profilePic,
      },
      capabilities: ["SEND_MESSAGE"],
      roomIdentifier: roomIdentifier,
      userId,
    };
    const createChatToken = new CreateChatTokenCommand(params);
    const createChatTokenResponse = await IvsChatObj.send(createChatToken);
    delete createChatTokenResponse["$metadata"];
    return createChatTokenResponse;
  },
  createStage: async (userId) => {
    const chance = new Chance();
    let name = chance.word({ length: 10 });
    name = `${name}-${userId}`;
    const stageParams = {
      name,
    };
    const createStageCommand = new CreateStageCommand(stageParams);
    const ivs = await IVSRealTimeObj.send(createStageCommand);
    if (ivs) {
      const participantTokenParams = {
        capabilities: ["PUBLISH", "SUBSCRIBE"],
        duration: 20160,
        stageArn: ivs?.stage?.arn,
        userId,
      };
      const createParticipantTokenCommand = new CreateParticipantTokenCommand(
        participantTokenParams
      );
      const participantToken = await IVSRealTimeObj.send(
        createParticipantTokenCommand
      );
      const createRoomCommand = new CreateRoomCommand(stageParams);
      const room = await IvsChatObj.send(createRoomCommand);
      return { ...ivs, ...participantToken, room };
    } else {
      console.error("Error creating stage:", err);
    }
  },
  joinStage: async (userId, arn) => {
    const participantTokenParams = {
      capabilities: ["SUBSCRIBE"],
      stageArn: arn,
      userId,
    };
    const createParticipantTokenCommand = new CreateParticipantTokenCommand(
      participantTokenParams
    );
    const participantToken = await IVSRealTimeObj.send(
      createParticipantTokenCommand
    );
    return participantToken;
  },
  deleteStage: async (arn) => {
    const stageParams = {
      arn,
    };
    const deleteStageCommand = new DeleteStageCommand(stageParams);
    await IVSRealTimeObj.send(deleteStageCommand);
  },
  getUserDetails: async (userId) => {
    const sql = `
        SELECT users.full_name AS fullName, user_photos.thumb AS thumb
        FROM users
        LEFT JOIN user_photos ON (users.id = user_photos.user_id AND user_photos.is_primary = 1)
        WHERE users.id = ?
      `;
    try {
      const [results] = await dbService.rawRead(sql, [userId]);

      if (results.length > 0) {
        results[0].imageUrl = `${process.env.SERVER_URL}/public/uploads/users/${userId}/${results[0].thumb}`;
        return results[0];
      } else {
        return {};
      }
    } catch (err) {
      console.error('Error fetching user details:', err);
      return {};
    }

  },
  getStages: async (stageId = 0, userId = 0, req = null) => {
    const page = (req && parseInt(req.query.page)) || 1;
    const limit = (req && parseInt(req.query.limit)) || 1;
    const offset = (page - 1) * limit;

    let where = "";
    let whereTotal = "";

    if (stageId > 0) {
      where += ` AND stages.id = '${stageId}'`;
    } else {
      whereTotal += ` AND stages.user_id != '${userId}' ORDER BY stages.created_at DESC`;
      where += ` AND stages.user_id != '${userId}' ORDER BY stages.created_at DESC LIMIT ${limit} OFFSET ${offset}`;
    }

    const sql = `
    SELECT 
      stages.id AS stageId,
      stages.arn AS arn,
      stages.name AS name,
      stages.title AS title,
      stages.roomIdentifier AS roomIdentifier,
      stages.roomId AS roomId,
      users.id AS userId,
      users.full_name AS fullName,
      user_photos.thumb AS thumb
    FROM stages
    LEFT JOIN users ON (stages.user_id = users.id)
    LEFT JOIN user_photos ON (users.id = user_photos.user_id AND user_photos.is_primary = 1)
    WHERE stages.status = 1 ${where}
  `;

    try {
      const [stageDetails] = await dbService.rawRead(sql, []); // Use dbService.rawRead here
      console.log(stageDetails); // Display fetched stage details

      if (stageId > 0) {
        if (stageDetails.length > 0) {
          stageDetails[0].imageUrl = `${process.env.SERVER_URL}/public/uploads/users/${stageDetails[0].userId}/${stageDetails[0].thumb}`;
          return stageDetails[0];
        } else {
          return {};
        }
      } else {
        const sqlCount = `
        SELECT count(*) AS total 
        FROM stages 
        WHERE stages.status = 1 ${whereTotal}
      `;

        const [countResult] = await dbService.rawRead(sqlCount, []);
        console.log(countResult);

        const reArrangedData = stageDetails.map(obj => ({
          ...obj,
          imageUrl: `${process.env.SERVER_URL}/public/uploads/users/${obj.userId}/${obj.thumb}`
        }));

        const total = countResult[0]?.total || 0;
        const totalPages = Math.ceil(total / limit);
        const prevPage = page > 1 ? page - 1 : null;
        const nextPage = page < totalPages ? page + 1 : null;

        return {
          docs: reArrangedData,
          totalDocs: total,
          limit,
          page,
          totalPages,
          prevPage,
          nextPage,
        };
      }
    } catch (err) {
      console.error('Error fetching stage details:', err);
      return stageId > 0 ? {} : { docs: [], totalDocs: 0, limit, page, totalPages: 0 };
    }
  },
  getPaginationArray: function (page, limit) {
    page = Number(page) || 1;
    limit = Number(limit) || 10;
    return [
      {
        $facet: {
          paginatedResults: [{ $skip: (page - 1) * limit }, { $limit: limit }],
          totalCount: [
            {
              $count: "value",
            },
          ],
        },
      },
      {
        $unwind: "$totalCount",
      },
      {
        $addFields: {
          docs: "$paginatedResults",
          totalDocs: "$totalCount.value",
          limit: limit,
          page: page,
          totalPages: {
            $ceil: {
              $divide: ["$totalCount.value", limit],
            },
          },
          pagingCounter: page,
          hasPrevPage: {
            $cond: {
              if: { $gt: [page, 1] },
              then: true,
              else: false,
            },
          },
          hasNextPage: {
            $cond: {
              if: {
                $lt: [
                  page,
                  { $ceil: { $divide: ["$totalCount.value", limit] } },
                ],
              },
              then: true,
              else: false,
            },
          },
          prevPage: {
            $cond: {
              if: { $gt: [page, 1] },
              then: page - 1,
              else: null,
            },
          },
          nextPage: {
            $cond: {
              if: {
                $lt: [
                  page,
                  { $ceil: { $divide: ["$totalCount.value", limit] } },
                ],
              },
              then: page + 1,
              else: null,
            },
          },
        },
      },
      {
        $project: {
          paginatedResults: 0,
          totalCount: 0,
        },
      },
    ];
  },
};
