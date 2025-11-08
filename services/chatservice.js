const { logger } = require("./logger");
const { sendNotification } = require("./../helpers/firebase-admin");
const { dbService } = require('./database.service');

module.exports = {
  setMessagesAsRead_30062025: async (req) => {
    try {
      let data = req?.data;
      let invitationId = data?.invitationId;
      let to = data?.to;
      // SQL query with placeholders for parameters
      let sql = `
          UPDATE messages
          SET read_status = 1
          WHERE block_id = ''
          AND messages.invitation_id = ?
          AND messages.user_id = ?`;

      try {
        // Execute the query with parameterized input
        const [result] = await dbService.rawWrite(sql, [invitationId, to]);

        logger(sql); // Log the query
        // Optionally, handle result (e.g., check if any rows were affected)
        if (result.affectedRows > 0) {
          console.log("Messages updated successfully");
        } else {
          console.log("No messages were updated");
        }
      } catch (err) {
        console.error("Error executing the update query:", err);
      }

      // SQL query with placeholders for parameters
      sql = `
        UPDATE invitations
        SET read_status = 1
        WHERE invitations.record_id = ?
        AND last_message_from = ?`;

      try {
        // Execute the query with parameterized input
        const [result] = await dbService.rawWrite(sql, [invitationId, to]);

        logger(sql); // Log the query

        // Optionally, handle result (e.g., check if any rows were affected)
        if (result.affectedRows > 0) {
          console.log("Invitation updated successfully");
        } else {
          console.log("No invitations were updated");
        }
      } catch (err) {
        console.error("Error executing the update query:", err);
      }

      sql = `
        SELECT *
        FROM invitations
        WHERE invitations.record_id = ?`;
      let result;
      try {
        // Execute the query with the parameterized input
        [result] = await dbService.rawWrite(sql, [invitationId]);
      } catch (err) {
        console.error("Error executing the select query:", err);
        return []; // Return an empty array in case of an error
      }
      return {
        status: true,
        message: `success`,
        data: { from_id: result[0]?.from_id, to_id: to },
      };
    } catch (error) {
      console.log(error);
      return { status: false, message: error?.message, data: {} };
    }
  },
  setMessagesAsRead: async (req) => {
    try {
      const data = req?.data;
      const invitationId = data?.invitationId;
      const to = data?.to;

      const updateMessagesSql = `
      UPDATE messages
      SET read_status = 1
      WHERE block_id = ''
        AND invitation_id = ?
        AND user_id = ?
    `;

      const updateInvitationsSql = `
      UPDATE invitations
      SET read_status = 1
      WHERE record_id = ?
        AND last_message_from = ?
    `;

      const selectInvitationSql = `
      SELECT user_id_1 AS from_id
      FROM invitations
      WHERE record_id = ?
    `;

      // Run updates in parallel
      const [updateMessagesResult, updateInvitationsResult] = await Promise.all(
        [
          dbService.rawWrite(updateMessagesSql, [invitationId, to]),
          dbService.rawWrite(updateInvitationsSql, [invitationId, to]),
        ]
      );

      logger(updateMessagesSql);
      logger(updateInvitationsSql);

      if (updateMessagesResult[0].affectedRows > 0) {
        console.log("Messages updated successfully");
      } else {
        console.log("No messages were updated");
      }

      if (updateInvitationsResult[0].affectedRows > 0) {
        console.log("Invitation updated successfully");
      } else {
        console.log("No invitations were updated");
      }

      // Fetch final invitation data
      const [selectResult] = await dbService.rawWrite(selectInvitationSql, [
        invitationId,
      ]);

      return {
        status: true,
        message: `success`,
        data: {
          from_id: selectResult[0]?.from_id || null,
          to_id: to,
        },
      };
    } catch (error) {
      console.error("Error in setMessagesAsRead:", error);
      return {
        status: false,
        message: error?.message || "Unknown error",
        data: {},
      };
    }
  },

  invitationList_30062025: async (req) => {
    try {
      let loggedInUserMerchantProfileActive = false;
      let user_id = req?.id;
      let sql = "";
      let tempUserId = await getMerchantBusinessIdOnly(user_id);
      if (tempUserId) {
        user_id = tempUserId;
        loggedInUserMerchantProfileActive = true;
      }

      let chat_pinned = "";
      const page = Number(req?.page) || 1;
      const limit = Number(req?.limit) || 10;
      const searchTerm = req?.searchTerm ? req.searchTerm.trim() : null;

      // Define the SQL query with placeholders for parameters
      const totalCountQuery = `
          SELECT
            COUNT(*) AS totalRecords
          FROM
            invitations AS i
          LEFT JOIN
            users AS f ON f.record_id = i.user_id_1
          LEFT JOIN
            users AS t ON t.record_id = i.user_id_2
          WHERE
            (
              (user_id_1 = ? OR user_id_2 = ?) OR
              (
                (user_id_1 = ? AND ping_user_id_1 IS NOT NULL) OR
                (user_id_2 = ? AND ping_user_id_2 IS NOT NULL)
              )
            )
            ${searchTerm
          ? `AND ((f.user_name LIKE ? OR t.user_name LIKE ?) OR (f.full_name LIKE ? OR t.full_name LIKE ?))`
          : ""
        }`;

      let params = [
        user_id, // user_id_1
        user_id, // user_id_2
        user_id, // user_id_1 (ping condition)
        user_id, // user_id_2 (ping condition)
        ...(searchTerm
          ? [
            `%${searchTerm}%`,
            `%${searchTerm}%`,
            `%${searchTerm}%`,
            `%${searchTerm}%`,
          ]
          : []), // Search term, if any
      ];
      let totalCountResults;
      try {
        // Execute the query with the parameters
        [totalCountResults] = await dbService.rawWrite(totalCountQuery, params);
      } catch (err) {
        console.error("Error executing the total count query:", err);
      }
      if (totalCountResults) {
        totalRecords = totalCountResults?.[0]?.[0]?.totalRecords || 0;
      } else {
        totalRecords = 0;
      }
      const totalPages = Math.ceil(totalRecords / limit);
      if (loggedInUserMerchantProfileActive) {
        sql = `
        SELECT
          (
            SELECT COUNT(*)
            FROM messages
            WHERE messages.invitation_id = i.record_id
              AND block_id = ''
              AND read_status = 0
              AND other_user_id = ${user_id}
          ) AS totalUnreadMessages,
          i.read_status,
          i.merchant_connection,
          i.deleted_id,
          i.business_id,
          i.last_message_from,
          i.last_message_to,
          i.record_id,
          i.mute_ids,
          i.user_id_1       AS user1Id,
          CASE
              WHEN i.merchant_connection = true THEN f.business_name
          ELSE f.user_name
              END AS user2UserName,
          CASE
              WHEN i.merchant_connection = true THEN f.business_name
          ELSE f.user_name
              END AS user2FullName,
          CASE
            WHEN i.merchant_connection = true THEN f.business_logo
          ELSE f.profile_picture_url
            END AS user2Image,
          f._uuid           AS user1Uuid,
          i.user_id_2       AS user2Id,
          t.user_name       AS user1UserName,
          t.user_name       AS user1FullName,
          t._uuid           AS user2Uuid,
          t.profile_picture_url AS user1Image,
          i.last_message,
          i.last_message_time,
          i.last_message_type,
          i.record_id       AS invitation_id,
          f.is_online       AS user1Online,
          t.is_online       AS user2Online,
          (
            CASE
              WHEN (i.user_id_1 = ${user_id} AND i.ping_user_id_1 IS NOT NULL) THEN 'yes'
              WHEN (i.user_id_2 = ${user_id} AND i.ping_user_id_2 IS NOT NULL) THEN 'yes'
              ELSE 'no'
            END
          ) AS is_pin
      FROM invitations AS i
      LEFT JOIN users AS f
        ON CASE
            WHEN i.merchant_connection = true THEN f.merchant_user_id = i.user_id_1
          ELSE f.record_id = i.user_id_1
            END
      LEFT JOIN users AS t
        ON t.record_id = i.user_id_2
      WHERE
          (
            (i.user_id_1 = ${user_id} OR i.user_id_2 = ${user_id})
            OR
            (
              (i.user_id_1 = ${user_id} AND i.ping_user_id_1 IS NOT NULL)
              OR
              (i.user_id_2 = ${user_id} AND i.ping_user_id_2 IS NOT NULL)
            )
          )`;

        if (searchTerm) {
          sql += ` AND (
            (f.user_name LIKE '%${searchTerm}%' OR t.user_name LIKE '%${searchTerm}%')
            OR
            (f.full_name LIKE '%${searchTerm}%' OR t.full_name LIKE '%${searchTerm}%')
          )`;
        }
        sql += ` AND i.merchant_connection = true`;
        sql += ` ORDER BY
          CASE
            WHEN i.user_id_1 = ${user_id} THEN i.ping_user_id_1
            WHEN i.user_id_2 = ${user_id} THEN i.ping_user_id_2
            ELSE i.updated_at
          END DESC,
          i.updated_at DESC
      LIMIT ${limit} OFFSET ${(page - 1) * limit};
      `;
      } else {
        sql = `
        SELECT
          (
            SELECT COUNT(*)
            FROM messages
            WHERE messages.invitation_id = i.record_id
              AND block_id = ''
              AND read_status = 0
              AND other_user_id = ${user_id}
          ) AS totalUnreadMessages,
          i.read_status,
          i.merchant_connection,
          i.deleted_id,
          i.business_id,
          i.last_message_from,
          i.last_message_to,
          i.record_id,
          i.mute_ids,
          i.user_id_1       AS user1Id,
          CASE
              WHEN i.merchant_connection = true THEN f.business_name
          ELSE f.user_name
              END AS user2UserName,
          CASE
              WHEN i.merchant_connection = true THEN f.business_name
          ELSE f.user_name
              END AS user2FullName,
          CASE
            WHEN i.merchant_connection = true THEN f.business_logo
          ELSE f.profile_picture_url
            END AS user2Image,
          f._uuid           AS user1Uuid,
          i.user_id_2       AS user2Id,
          t.user_name       AS user1UserName,
          t.user_name       AS user1FullName,
          t._uuid           AS user2Uuid,
          t.profile_picture_url AS user1Image,
          i.last_message,
          i.last_message_time,
          i.last_message_type,
          i.record_id       AS invitation_id,
          f.is_online       AS user1Online,
          t.is_online       AS user2Online,
          (
            CASE
              WHEN (i.user_id_1 = ${user_id} AND i.ping_user_id_1 IS NOT NULL) THEN 'yes'
              WHEN (i.user_id_2 = ${user_id} AND i.ping_user_id_2 IS NOT NULL) THEN 'yes'
              ELSE 'no'
            END
          ) AS is_pin
      FROM invitations AS i
      LEFT JOIN users AS f
        ON CASE
            WHEN i.merchant_connection = true THEN f.merchant_user_id = i.user_id_1
          ELSE f.record_id = i.user_id_1
            END
      LEFT JOIN users AS t
        ON t.record_id = i.user_id_2
      WHERE
          (
            (i.user_id_1 = ${user_id} OR i.user_id_2 = ${user_id})
            OR
            (
              (i.user_id_1 = ${user_id} AND i.ping_user_id_1 IS NOT NULL)
              OR
              (i.user_id_2 = ${user_id} AND i.ping_user_id_2 IS NOT NULL)
            )
          )`;

        if (searchTerm) {
          sql += ` AND (
            (f.user_name LIKE '%${searchTerm}%' OR t.user_name LIKE '%${searchTerm}%')
            OR
            (f.full_name LIKE '%${searchTerm}%' OR t.full_name LIKE '%${searchTerm}%')
          )`;
        }
        if (loggedInUserMerchantProfileActive) {
          sql += ` AND i.merchant_connection = true`;
        } else {
          // sql += ` AND i.merchant_connection IS NULL`
        }
        sql += ` ORDER BY
          CASE
            WHEN i.user_id_1 = ${user_id} THEN i.ping_user_id_1
            WHEN i.user_id_2 = ${user_id} THEN i.ping_user_id_2
            ELSE i.updated_at
          END DESC,
          i.updated_at DESC
      LIMIT ${limit} OFFSET ${(page - 1) * limit};
      `;
      }
      let results;
      try {
        [results] = await dbService.rawWrite(sql);
      } catch (err) {
        console.error("Error executing the query:", err);
      }
      // Assuming `readPool` is already configured
      const chatCountSql = `
        SELECT COUNT(*) AS total
        FROM invitations
        WHERE last_message_to = ? AND read_status = 0
        `;

      const [chatCount] = await dbService.rawWrite(chatCountSql, [user_id]);

      // Process chat_pinned_results as needed

      const paginationInfo = {
        currentPage: page,
        totalPages: totalPages,
        totalRecords: totalRecords,
      };
      // Combine results with pagination info
      let sas = results?.[0];
      for (let i = 0; i < sas?.length; i++) {
        if (sas?.[i]?.merchant_connection) {
          const booleanValue = sas?.[i]?.merchant_connection?.[0] !== 0;
          if (booleanValue) {
            if (sas?.[i]?.business_id) {
              let BusinessUser = await getMerchantRecordId(sas?.[i]?.business_id);
              if (BusinessUser) {
                sas[i].user2Id = sas?.[i]?.business_id;
                sas[i].user2Uuid = BusinessUser?._uuid;
                sas[i].user2Image = BusinessUser?.business_logo;
                sas[i].user2UserName = BusinessUser?.business_name;
                sas[i].user2FullName = BusinessUser?.business_name;

                sas[i].merchant = true;
                sas[i].merchantBusinessUuid =
                  BusinessUser?.merchant_business_uuid;
                sas[i].merchantDetails = {
                  uuid: BusinessUser?.merchant_business_uuid,
                };
              }
              let normalUserId;
              if (sas?.[i]?.user1Id !== sas?.[i]?.business_id) {
                normalUserId = sas?.[i]?.user1Id;
              } else if (sas?.[i]?.user2Id !== sas?.[i]?.business_id) {
                normalUserId = sas?.[i]?.user2Id;
              }
              let NormalUser = await getUserDetailsByUserRecordId(normalUserId);
              if (NormalUser) {
                sas[i].user1Id = NormalUser?.record_id;
                sas[i].user1Uuid = NormalUser?._uuid;
                sas[i].user1Image = NormalUser?.profile_picture_url;
                sas[i].user1UserName = NormalUser?.user_name;
                sas[i].user1FullName = NormalUser?.user_name;
              }
            }
          }
        } else {
          //One On One User to User
        }
        // if (loggedInUserMerchantProfileActive) {
        //   let user1Id = sas[i]?.user1Id;
        //   let user2Id = sas[i]?.user2Id;
        //   if (user_id === user1Id) {
        //     let CheckifOtherUserMerchantProfileIsActive = await getMerchantRecordId(user1Id);
        //     if (CheckifOtherUserMerchantProfileIsActive) {
        //       sas[i].user2Uuid = CheckifOtherUserMerchantProfileIsActive?._uuid
        //       sas[i].user2Image = CheckifOtherUserMerchantProfileIsActive?.business_logo
        //       sas[i].user2UserName = CheckifOtherUserMerchantProfileIsActive?.business_name
        //       sas[i].user2FullName = CheckifOtherUserMerchantProfileIsActive?.business_name
        //     }
        //   } else {
        //     let userDetailsObject = await getUserDetailsByUserRecordId(user1Id)
        //     sas[i].user1Id = sas[i]?.user1Id;
        //     sas[i].user1Uuid = userDetailsObject?._uuid
        //     sas[i].user1Image = userDetailsObject?.profile_picture_url
        //     sas[i].user1UserName = userDetailsObject?.user_name
        //     sas[i].user1FullName = userDetailsObject?.user_name
        //   }
        // } else {
        //   let CheckifOtherUserMerchantProfileIsActive = await getMerchantRecordId(sas[i]?.user2Id);
        //   if (CheckifOtherUserMerchantProfileIsActive && CheckifOtherUserMerchantProfileIsActive?.merchant_chat_profile_active) {
        //     sas[i].merchant = true;
        //     sas[i].merchantBusinessUuid = CheckifOtherUserMerchantProfileIsActive?.merchant_business_uuid
        //     sas[i].merchantDetails = {
        //       uuid: CheckifOtherUserMerchantProfileIsActive?.merchant_business_uuid
        //     }
        //     // sas[i].
        //   } else {
        //     let userDetailsObject = await getUserDetailsByUserRecordId(user_id)
        //     sas[i].user1Id = user_id;
        //     sas[i].user1Uuid = userDetailsObject?._uuid;
        //     sas[i].user1UserName = userDetailsObject?.user_name
        //     sas[i].user1FullName = userDetailsObject?.user_name
        //     sas[i].user1Image = userDetailsObject?.profile_picture_url
        //   }
        // }
        sas[i].merchant_connection = null;
      }
      const response = {
        results: sas,
        pagination: paginationInfo,
      };
      return {
        status: true,
        message: `success`,
        data: {
          list: response,
          totalUnreadChat: chatCount?.[0]?.["total"] || 0,
          //chat_pinned: chat_pinned_results,
        },
      };
    } catch (error) {
      console.log(error);
      return { status: false, message: error?.message, data: {} };
    }
  },

  invitationList_today: async (req) => {
    try {
      let loggedInUserMerchantProfileActive = false;
      let user_id = req?.id;
      const tempUserId = await getMerchantBusinessIdOnly(user_id);
      if (tempUserId) {
        user_id = tempUserId;
        loggedInUserMerchantProfileActive = true;
      }

      const page = Number(req?.page) || 1;
      const limit = Number(req?.limit) || 10;
      const searchTerm = req?.searchTerm?.trim() || null;

      const baseWhereClause = `
      (
        (i.user_id_1 = ? OR i.user_id_2 = ?)
        OR
        (
          (i.user_id_1 = ? AND i.ping_user_id_1 IS NOT NULL)
          OR
          (i.user_id_2 = ? AND i.ping_user_id_2 IS NOT NULL)
        )
      )
    `;

      const searchFilter = searchTerm
        ? `AND (
          (f.user_name LIKE ? OR t.user_name LIKE ?)
          OR
          (f.full_name LIKE ? OR t.full_name LIKE ?)
        )`
        : "";

      const totalCountQuery = `
      SELECT COUNT(*) AS totalRecords
      FROM invitations AS i
      LEFT JOIN users AS f ON f.record_id = i.user_id_1
      LEFT JOIN users AS t ON t.record_id = i.user_id_2
      WHERE ${baseWhereClause}
      ${searchFilter}
    `;

      const countParams = [
        user_id,
        user_id,
        user_id,
        user_id,
        ...(searchTerm ? Array(4).fill(`%${searchTerm}%`) : []),
      ];

      const [[{ totalRecords = 0 } = {}]] = await dbService.rawWrite(
        totalCountQuery,
        countParams
      );
      const totalPages = Math.ceil(totalRecords / limit);

      let invitationQuery = `
      SELECT
        i.read_status,
        i.merchant_connection,
        i.deleted_id,
        i.business_id,
        i.last_message_from,
        i.last_message_to,
        i.record_id,
        i.mute_ids,
        i.user_id_1 AS user1Id,
        CASE WHEN i.merchant_connection = true THEN f.business_name ELSE f.user_name END AS user2UserName,
        CASE WHEN i.merchant_connection = true THEN f.business_name ELSE f.user_name END AS user2FullName,
        CASE WHEN i.merchant_connection = true THEN f.business_logo ELSE f.profile_picture_url END AS user2Image,
        f._uuid AS user1Uuid,
        i.user_id_2 AS user2Id,
        t.user_name AS user1UserName,
        t.user_name AS user1FullName,
        t._uuid AS user2Uuid,
        t.profile_picture_url AS user1Image,
        i.last_message,
        i.last_message_time,
        i.last_message_type,
        i.record_id AS invitation_id,
        f.is_online AS user1Online,
        t.is_online AS user2Online,
        CASE
          WHEN (i.user_id_1 = ? AND i.ping_user_id_1 IS NOT NULL) THEN 'yes'
          WHEN (i.user_id_2 = ? AND i.ping_user_id_2 IS NOT NULL) THEN 'yes'
          ELSE 'no'
        END AS is_pin
      FROM invitations AS i
      LEFT JOIN users AS f
        ON CASE
            WHEN i.merchant_connection = true THEN f.merchant_user_id = i.user_id_1
            ELSE f.record_id = i.user_id_1
        END
      LEFT JOIN users AS t ON t.record_id = i.user_id_2
      WHERE ${baseWhereClause}
      ${searchFilter}
    `;

      const queryParams = [
        user_id,
        user_id,
        user_id,
        user_id,
        ...(searchTerm ? Array(4).fill(`%${searchTerm}%`) : []),
        user_id,
        user_id,
      ];

      if (loggedInUserMerchantProfileActive) {
        invitationQuery += ` AND i.merchant_connection = true`;
      }

      invitationQuery += `
      ORDER BY
        CASE
          WHEN i.user_id_1 = ${user_id} THEN i.ping_user_id_1
          WHEN i.user_id_2 = ${user_id} THEN i.ping_user_id_2
          ELSE i.updated_at
        END DESC,
        i.updated_at DESC
      LIMIT ${limit} OFFSET ${(page - 1) * limit};
    `;

      const [results] = await dbService.rawWrite(invitationQuery, queryParams);

      // ✅ Optimized unread message count
      const [unreadResults] = await dbService.rawWrite(
        `
      SELECT invitation_id, COUNT(*) AS unread
      FROM messages
      WHERE other_user_id = ? AND block_id = '' AND read_status = 0
      GROUP BY invitation_id
    `,
        [user_id]
      );

      const unreadMap = new Map(
        unreadResults.map((r) => [r.invitation_id, r.unread])
      );

      // Apply unread counts
      results.forEach((row) => {
        row.totalUnreadMessages = unreadMap.get(row.invitation_id) || 0;
      });

      // ✅ Keep your exact merchant logic (no change)
      for (let i = 0; i < results.length; i++) {
        const row = results[i];

        if (row?.merchant_connection) {
          const booleanValue = row?.merchant_connection?.[0] !== 0;
          if (booleanValue && row?.business_id) {
            const BusinessUser = await getMerchantRecordId(row?.business_id);
            if (BusinessUser) {
              row.user2Id = row?.business_id;
              row.user2Uuid = BusinessUser?._uuid;
              row.user2Image = BusinessUser?.business_logo;
              row.user2UserName = BusinessUser?.business_name;
              row.user2FullName = BusinessUser?.business_name;
              row.merchant = true;
              row.merchantBusinessUuid = BusinessUser?.merchant_business_uuid;
              row.merchantDetails = {
                uuid: BusinessUser?.merchant_business_uuid,
              };
            }

            let normalUserId =
              row?.user1Id !== row?.business_id ? row?.user1Id : row?.user2Id;

            const NormalUser = await getUserDetailsByUserRecordId(normalUserId);
            if (NormalUser) {
              row.user1Id = NormalUser?.record_id;
              row.user1Uuid = NormalUser?._uuid;
              row.user1Image = NormalUser?.profile_picture_url;
              row.user1UserName = NormalUser?.user_name;
              row.user1FullName = NormalUser?.user_name;
            }
          }
        }

        row.merchant_connection = null;
      }

      return {
        status: true,
        message: "success",
        data: {
          list: {
            results,
            pagination: {
              currentPage: page,
              totalPages,
              totalRecords,
            },
          },
          totalUnreadChat: unreadResults.reduce((sum, r) => sum + r.unread, 0),
        },
      };
    } catch (error) {
      console.error(error);
      return { status: false, message: error?.message, data: {} };
    }
  },

  invitationList_final: async (req) => {
    try {
      let loggedInUserMerchantProfileActive = false;
      let user_id = req?.id;
      const tempUserId = await getMerchantBusinessIdOnly(user_id);
      if (tempUserId) {
        user_id = tempUserId;
        loggedInUserMerchantProfileActive = true;
      }

      const page = Number(req?.page) || 1;
      const limit = Number(req?.limit) || 10;
      const searchTerm = req?.searchTerm?.trim() || null;
      const offset = (page - 1) * limit;

      const baseWhereClause = `
      (
        (i.user_id_1 = ? OR i.user_id_2 = ?)
        OR
        (
          (i.user_id_1 = ? AND i.ping_user_id_1 IS NOT NULL)
          OR
          (i.user_id_2 = ? AND i.ping_user_id_2 IS NOT NULL)
        )
      )
    `;

      const searchFilter = searchTerm
        ? `AND (
            f.user_name LIKE ? OR t.user_name LIKE ?
            OR f.full_name LIKE ? OR t.full_name LIKE ?
        )`
        : "";

      const countParams = [user_id, user_id, user_id, user_id];
      if (searchTerm) countParams.push(...Array(4).fill(`%${searchTerm}%`));

      const totalCountQuery = `
      SELECT COUNT(*) AS totalRecords
      FROM invitations AS i
      LEFT JOIN users AS f ON f.record_id = i.user_id_1
      LEFT JOIN users AS t ON t.record_id = i.user_id_2
      WHERE ${baseWhereClause} ${searchFilter}
    `;

      const [[{ totalRecords = 0 } = {}]] = await dbService.rawWrite(
        totalCountQuery,
        countParams
      );
      const totalPages = Math.ceil(totalRecords / limit);

      const queryParams = [...countParams, user_id, user_id];

      let invitationQuery = `
      SELECT
        i.read_status,
        i.merchant_connection,
        i.deleted_id,
        i.business_id,
        i.last_message_from,
        i.last_message_to,
        i.record_id,
        i.mute_ids,
        i.user_id_1 AS user1Id,
        CASE WHEN i.merchant_connection THEN f.business_name ELSE f.user_name END AS user2UserName,
        CASE WHEN i.merchant_connection THEN f.business_name ELSE f.user_name END AS user2FullName,
        CASE WHEN i.merchant_connection THEN f.business_logo ELSE f.profile_picture_url END AS user2Image,
        f._uuid AS user1Uuid,
        i.user_id_2 AS user2Id,
        t.user_name AS user1UserName,
        t.user_name AS user1FullName,
        t._uuid AS user2Uuid,
        t.profile_picture_url AS user1Image,
        i.last_message,
        i.last_message_time,
        i.last_message_type,
        i.record_id AS invitation_id,
        f.is_online AS user1Online,
        t.is_online AS user2Online,
        CASE
          WHEN (i.user_id_1 = ? AND i.ping_user_id_1 IS NOT NULL) THEN 'yes'
          WHEN (i.user_id_2 = ? AND i.ping_user_id_2 IS NOT NULL) THEN 'yes'
          ELSE 'no'
        END AS is_pin
      FROM invitations AS i
      LEFT JOIN users AS f ON f.record_id = i.user_id_1
      LEFT JOIN users AS t ON t.record_id = i.user_id_2
      WHERE ${baseWhereClause} ${searchFilter}
    `;

      if (loggedInUserMerchantProfileActive) {
        invitationQuery += ` AND i.merchant_connection = true`;
      }

      invitationQuery += `
      ORDER BY
        CASE
          WHEN i.user_id_1 = ${user_id} THEN i.ping_user_id_1
          WHEN i.user_id_2 = ${user_id} THEN i.ping_user_id_2
          ELSE i.updated_at
        END DESC,
        i.updated_at DESC
      LIMIT ${limit} OFFSET ${offset};
    `;

      const [results] = await dbService.rawWrite(invitationQuery, queryParams);

      const [unreadResults] = await dbService.rawWrite(
        `
      SELECT invitation_id, COUNT(*) AS unread
      FROM messages
      WHERE other_user_id = ? AND block_id = '' AND read_status = 0
      GROUP BY invitation_id
    `,
        [user_id]
      );

      const unreadMap = new Map(
        unreadResults.map((r) => [r.invitation_id, r.unread])
      );

      const merchantIds = new Set();
      const userIds = new Set();

      for (const row of results) {
        row.totalUnreadMessages = unreadMap.get(row.invitation_id) || 0;

        if (row.merchant_connection && row.business_id) {
          merchantIds.add(row.business_id);
          const normalUserId =
            row.user1Id !== row.business_id ? row.user1Id : row.user2Id;
          if (normalUserId) userIds.add(normalUserId);
        }
      }

      // ✅ Parallel merchant/user fetches
      const [merchantResults, userResults] = await Promise.all([
        Promise.all([...merchantIds].map((id) => getMerchantRecordId(id))),
        Promise.all([...userIds].map((id) => getUserDetailsByUserRecordId(id))),
      ]);

      const merchantDataMap = new Map(
        [...merchantIds].map((id, i) => [id, merchantResults[i]])
      );

      const userDataMap = new Map(
        [...userIds].map((id, i) => [id, userResults[i]])
      );

      for (const row of results) {
        if (row.merchant_connection && merchantDataMap.has(row.business_id)) {
          const merchant = merchantDataMap.get(row.business_id);
          row.user2Id = row.business_id;
          row.user2Uuid = merchant?._uuid;
          row.user2Image = merchant?.business_logo;
          row.user2UserName = merchant?.business_name;
          row.user2FullName = merchant?.business_name;
          row.merchant = true;
          row.merchantBusinessUuid = merchant?.merchant_business_uuid;
          row.merchantDetails = { uuid: merchant?.merchant_business_uuid };

          const normalUserId =
            row.user1Id !== row.business_id ? row.user1Id : row.user2Id;
          const user = userDataMap.get(normalUserId);
          if (user) {
            row.user1Id = user.record_id;
            row.user1Uuid = user._uuid;
            row.user1Image = user.profile_picture_url;
            row.user1UserName = user.user_name;
            row.user1FullName = user.user_name;
          }
        }

        row.merchant_connection = null;
      }

      return {
        status: true,
        message: "success",
        data: {
          list: {
            results,
            pagination: {
              currentPage: page,
              totalPages,
              totalRecords,
            },
          },
          totalUnreadChat: unreadResults.reduce((sum, r) => sum + r.unread, 0),
        },
      };
    } catch (error) {
      console.error(error);
      return { status: false, message: error?.message, data: {} };
    }
  },

  invitationList: async (req) => {
    try {
      const originalUserId = req?.id;
      let user_id = req?.id;
      let loggedInUserMerchantProfileActive = false;

      // Input validation
      if (!user_id) {
        return { status: false, message: "User ID is required", data: {} };
      }

      const page = Number(req?.page) || 1;
      const limit = Math.min(Number(req?.limit) || 10, 100); // Cap limit to prevent abuse
      const searchTerm = req?.searchTerm?.trim() || null;
      const offset = (page - 1) * limit;

      // Check merchant profile, get unread counts, and fetch original user merchant info in parallel
      const [tempUserId, totalUnreadChat, originalUserInfo] = await Promise.all([
        getMerchantBusinessIdOnly(user_id),
        dbService.rawRead(
          `SELECT COUNT(*) AS total FROM messages WHERE other_user_id = ? AND block_id = '' AND read_status = 0`,
          [user_id]
        ),
        dbService.rawRead(
          `SELECT merchant_user_id FROM users WHERE record_id = ?`,
          [originalUserId]
        )
      ]);

      if (tempUserId) {
        user_id = tempUserId;
        loggedInUserMerchantProfileActive = true;
      }

      // Extract merchant_user_id for originalUserId (null if not found)
      const originalUserMerchantId = originalUserInfo[0]?.[0]?.merchant_user_id || null;

      // Build optimized query with single execution
      const baseWhereClause = `
        (i.user_id_1 = ? OR i.user_id_2 = ? OR 
         (i.user_id_1 = ? AND i.ping_user_id_1 IS NOT NULL) OR 
         (i.user_id_2 = ? AND i.ping_user_id_2 IS NOT NULL))
      `;

      const searchFilter = searchTerm ? `
        AND (u1.user_name LIKE ? OR u1.business_name LIKE ? OR 
             u2.user_name LIKE ? OR u2.business_name LIKE ?)
      ` : "";

      const merchantFilter = loggedInUserMerchantProfileActive ? " AND i.merchant_connection = true" : "";

      const queryParams = [user_id, user_id, user_id, user_id];
      if (searchTerm) queryParams.push(...Array(4).fill(`%${searchTerm}%`));
      queryParams.push(user_id, user_id); // For is_pin CASE

      // Combined query for count and data with CTE for better performance  
      const combinedQuery = `
        WITH invitation_base AS (
          SELECT 
            i.read_status, i.deleted_id, i.business_id, i.last_message_from, i.last_message_to,
            i.record_id, i.mute_ids, i.user_id_1, i.user_id_2, i.last_message, 
            i.last_message_time, i.last_message_type, i.merchant_connection,
            i.record_id AS invitation_id,
            u1._uuid AS u1_uuid, u1.user_name AS u1_user_name, u1.full_name AS u1_full_name,
            u1.profile_picture_url AS u1_profile_picture, u1.business_name AS u1_business_name,
            u1.business_logo AS u1_business_logo, u1.merchant_business_uuid AS u1_merchant_uuid,
            u1.is_online AS u1_online,
            u2._uuid AS u2_uuid, u2.user_name AS u2_user_name, u2.full_name AS u2_full_name,
            u2.profile_picture_url AS u2_profile_picture, u2.business_name AS u2_business_name,
            u2.business_logo AS u2_business_logo, u2.merchant_business_uuid AS u2_merchant_uuid,
            u2.is_online AS u2_online,
            m._uuid AS merchant_uuid, m.user_name AS merchant_user_name,
            m.full_name AS merchant_full_name, m.profile_picture_url AS merchant_profile_picture,
            m.business_name AS merchant_business_name, m.business_logo AS merchant_business_logo,
            m.merchant_business_uuid AS merchant_business_uuid, m.is_online AS merchant_online,
            CASE 
              WHEN (i.user_id_1 = ? AND i.ping_user_id_1 IS NOT NULL) THEN 'yes'
              WHEN (i.user_id_2 = ? AND i.ping_user_id_2 IS NOT NULL) THEN 'yes'
              ELSE 'no'
            END AS is_pin,
            ROW_NUMBER() OVER (
              ORDER BY 
                CASE 
                  WHEN i.user_id_1 = ${user_id} THEN i.ping_user_id_1
                  WHEN i.user_id_2 = ${user_id} THEN i.ping_user_id_2
                  ELSE i.updated_at
                END DESC, i.updated_at DESC
            ) as row_num
          FROM invitations i
          LEFT JOIN users u1 ON u1.record_id = i.user_id_1
          LEFT JOIN users u2 ON u2.record_id = i.user_id_2
          LEFT JOIN users m ON m.merchant_user_id = i.business_id
          WHERE ${baseWhereClause} ${searchFilter} ${merchantFilter}
        ),
        unread_counts AS (
          SELECT invitation_id, COUNT(*) AS unread
          FROM messages
          WHERE other_user_id = ${user_id} AND block_id = '' AND read_status = 0
          GROUP BY invitation_id
        )
        SELECT 
          ib.*, 
          COALESCE(uc.unread, 0) AS totalUnreadMessages,
          COUNT(*) OVER() AS totalRecords
        FROM invitation_base ib
        LEFT JOIN unread_counts uc ON uc.invitation_id = ib.invitation_id
        WHERE ib.row_num <= ${limit}
        AND ib.row_num > ${offset}
        ORDER BY ib.row_num
      `;

      const [results] = await dbService.rawRead(combinedQuery, queryParams);

      if (!results || results.length === 0) {
        return {
          status: true,
          message: "success",
          data: {
            list: {
              results: [],
              pagination: { currentPage: page, totalPages: 0, totalRecords: 0 }
            },
            totalUnreadChat: totalUnreadChat[0]?.[0]?.total || 0
          }
        };
      }

      const totalRecords = results[0]?.totalRecords || 0;
      const totalPages = Math.ceil(totalRecords / limit);

      // Process results efficiently
      const processedResults = results.map(row => {
        const isLoggedInUserUser1 = row.user_id_1 === user_id;

        const processedRow = {
          totalUnreadMessages: row.totalUnreadMessages,
          read_status: row.read_status,
          deleted_id: row.deleted_id,
          business_id: row.business_id,
          last_message_from: row.last_message_from,
          last_message_to: row.last_message_to,
          record_id: row.record_id,
          mute_ids: row.mute_ids,
          last_message: row.last_message,
          last_message_time: row.last_message_time,
          last_message_type: row.last_message_type,
          invitation_id: row.invitation_id,
          is_pin: row.is_pin,
          user1Id: originalUserId,
          merchant_connection: null
        };

        if (isLoggedInUserUser1) {
          // Logged-in user is user_id_1
          processedRow.user1Uuid = row.u1_uuid;
          processedRow.user1UserName = (loggedInUserMerchantProfileActive && row.merchant_connection)
            ? row.u1_business_name : row.u1_user_name;
          processedRow.user1FullName = (loggedInUserMerchantProfileActive && row.merchant_connection)
            ? row.u1_business_name : row.u1_full_name;
          processedRow.user1Image = (loggedInUserMerchantProfileActive && row.merchant_connection)
            ? row.u1_business_logo : row.u1_profile_picture;
          processedRow.user1Online = row.u1_online;

          if (loggedInUserMerchantProfileActive) {
            processedRow.user2Id = row.user_id_2;
            processedRow.user2Uuid = row.u2_uuid;
            processedRow.user2UserName = row.u2_user_name;
            processedRow.user2FullName = row.u2_full_name;
            processedRow.user2Image = row.u2_profile_picture;
            processedRow.user2Online = row.u2_online;
          } else if (row.merchant_connection && row.business_id) {
            processedRow.user2Id = row.business_id;
            processedRow.user2Uuid = row.merchant_uuid;
            processedRow.user2UserName = row.merchant_business_name;
            processedRow.user2FullName = row.merchant_business_name;
            processedRow.user2Image = row.merchant_business_logo;
            processedRow.user2Online = row.merchant_online;
          } else {
            processedRow.user2Id = row.user_id_2;
            processedRow.user2Uuid = row.u2_uuid;
            processedRow.user2UserName = row.u2_user_name;
            processedRow.user2FullName = row.u2_full_name;
            processedRow.user2Image = row.u2_profile_picture;
            processedRow.user2Online = row.u2_online;
          }
        } else {
          // Logged-in user is user_id_2
          processedRow.user1Uuid = row.u2_uuid;
          processedRow.user1UserName = (loggedInUserMerchantProfileActive && row.merchant_connection)
            ? row.u2_business_name : row.u2_user_name;
          processedRow.user1FullName = (loggedInUserMerchantProfileActive && row.merchant_connection)
            ? row.u2_business_name : row.u2_full_name;
          processedRow.user1Image = (loggedInUserMerchantProfileActive && row.merchant_connection)
            ? row.u2_business_logo : row.u2_profile_picture;
          processedRow.user1Online = row.u2_online;

          if (loggedInUserMerchantProfileActive) {
            processedRow.user2Id = row.user_id_1;
            processedRow.user2Uuid = row.u1_uuid;
            processedRow.user2UserName = row.u1_user_name;
            processedRow.user2FullName = row.u1_full_name;
            processedRow.user2Image = row.u1_profile_picture;
            processedRow.user2Online = row.u1_online;
          } else if (row.merchant_connection && row.business_id) {
            processedRow.user2Id = row.business_id;
            processedRow.user2Uuid = row.merchant_uuid;
            processedRow.user2UserName = row.merchant_business_name;
            processedRow.user2FullName = row.merchant_business_name;
            processedRow.user2Image = row.merchant_business_logo;
            processedRow.user2Online = row.merchant_online;
          } else {
            processedRow.user2Id = row.user_id_1;
            processedRow.user2Uuid = row.u1_uuid;
            processedRow.user2UserName = row.u1_user_name;
            processedRow.user2FullName = row.u1_full_name;
            processedRow.user2Image = row.u1_profile_picture;
            processedRow.user2Online = row.u1_online;
          }
        }

        // Add merchant fields if it's a merchant connection
        if (row.merchant_connection && row.business_id) {
          // Determine merchant status based on originalUserId merchant_user_id comparison
          let merchantStatus = false;
          if (originalUserMerchantId) {
            // If originalUser has merchant_user_id and it matches business_id, then merchant = false
            // Otherwise merchant = true
            merchantStatus = originalUserMerchantId !== row.business_id;
          } else {
            // If no merchant_user_id found for originalUser, then merchant = false
            merchantStatus = false;
          }

          processedRow.merchant = merchantStatus;
          processedRow.merchantBusinessUuid = row.merchant_business_uuid;
          processedRow.business_logo = row.merchant_business_logo;
          processedRow.business_name = row.merchant_business_name;
          processedRow.merchantDetails = { uuid: row.merchant_business_uuid };
        }

        return processedRow;
      });
      return {
        status: true,
        message: "success",
        data: {
          list: {
            results: processedResults,
            pagination: {
              currentPage: page,
              totalPages,
              totalRecords,
            },
          },
          totalUnreadChat: totalUnreadChat[0]?.[0]?.total || 0,
        },
      };
    } catch (error) {
      console.error("Error in invitationList:", error);
      return { status: false, message: error?.message, data: {} };
    }
  },

  chatConnect: async (req) => {
    try {
      const user_id = req?.id;

      // Validate user_id
      if (!user_id || user_id === undefined || user_id === null) {
        console.warn('chatConnect called with invalid user_id:', user_id);
        return { status: false, message: 'Invalid user ID', data: {} };
      }

      const sql = `
          UPDATE users
          SET is_online = 1
          WHERE record_id = ?
        `;

      await dbService.rawWrite(sql, [user_id]);
      return { status: true, message: `success`, data: {} };
    } catch (error) {
      console.log(error);
      return { status: false, message: error?.message || 'Connection error', data: {} };
    }
  },

  chatDisconnect: async (req) => {
    try {
      const user_id = req?.id;

      // Validate user_id
      if (!user_id || user_id === undefined || user_id === null) {
        console.warn('chatDisconnect called with invalid user_id:', user_id);
        return { status: false, message: 'Invalid user ID', data: {} };
      }

      const sql = `
          UPDATE users
          SET is_online = 0
          WHERE record_id = ?
        `;

      await dbService.rawWrite(sql, [user_id]);
      return { status: true, message: `success`, data: {} };
    } catch (error) {
      console.log(error);
      return { status: false, message: error?.message || 'Disconnection error', data: {} };
    }
  },

  getInbox: async (req) => {
    try {
      console.log("getInbox API called");
      const userId = req?.user_id;
      const page = Number(req?.page) || 1;
      const limit = Math.min(Number(req?.limit) || 10, 100); // Cap limit
      const searchTerm = req?.searchTerm?.trim() || null;
      const type = req?.type || "Mobile";
      const invitationId = req?.invitationId;

      // Input validation
      if (!userId || !invitationId) {
        return { status: false, message: "Missing required parameters", data: {} };
      }

      const offset = (page - 1) * limit;

      // Get logged-in merchant ID and invitation details in parallel
      const [loggedInMerchantId, invitationDetails] = await Promise.all([
        getMerchantBusinessIdOnly(userId),
        dbService.rawRead(`
          SELECT mute_ids, user_id_1, user_id_2,
            CASE
              WHEN (user_id_1 = ? AND ping_user_id_1 IS NOT NULL) THEN 'yes'
              WHEN (user_id_2 = ? AND ping_user_id_2 IS NOT NULL) THEN 'yes'
              ELSE 'no'
            END AS is_pin
          FROM invitations WHERE record_id = ?`,
          [userId, userId, invitationId]
        )
      ]);

      const invitation = invitationDetails?.[0]?.[0];
      if (!invitation) {
        return { status: false, message: "Invitation not found", data: {} };
      }

      // Determine sender ID for online status
      const senderId = userId === invitation.user_id_1 ? invitation.user_id_2 : invitation.user_id_1;

      // Build optimized single query with all joins and conditions
      // const searchCondition = searchTerm ? "AND m.message LIKE ?" : "";

      const baseQuery = `
        SELECT 
          m.*, m.message AS last_message, m.user_id AS from_id, m.other_user_id AS to_id,
          '${invitation.mute_ids || ''}' AS mute_ids,
          '${invitation.is_pin}' AS is_pin,
          COUNT(*) OVER() as totalRecords,
          receiver.user_name AS receiverUserName,
          receiver.full_name AS receiverFullName,
          receiver._uuid AS receiverUuid,
          receiver.profile_picture_url AS receiverProfilePicture,
          receiver.is_online AS receiverOnline,
          receiver.business_name AS receiverBusinessName,
          receiver.business_logo AS receiverBusinessLogo,
          sender.user_name AS senderUserName,
          sender.full_name AS senderFullName,
          sender._uuid AS senderUuid,
          sender.profile_picture_url AS senderProfilePicture,
          sender.is_online AS senderOnline,
          sender.business_name AS senderBusinessName,
          sender.business_logo AS senderBusinessLogo,
          merchant_sender.business_name AS merchantSenderBusinessName,
          merchant_sender.business_logo AS merchantSenderBusinessLogo,
          sender_online.is_online as otherUserOnline
        FROM messages m
        LEFT JOIN users receiver ON receiver.record_id = m.other_user_id
        LEFT JOIN users sender ON sender.record_id = m.user_id
        LEFT JOIN users merchant_sender ON merchant_sender.merchant_user_id = m.user_id
        LEFT JOIN users sender_online ON sender_online.record_id = ${senderId}
        LEFT JOIN invitations i ON i.record_id = m.invitation_id
        WHERE m.invitation_id = ${invitationId}
          AND NOT FIND_IN_SET(${userId}, m.deleted_id)
          AND m.block_id != ${userId}
        ORDER BY m.record_id ${type === "Mobile" ? "DESC" : "ASC"}
        LIMIT ${limit} OFFSET ${offset}
      `;

      const queryParams = [
        senderId, // for sender_online join
        invitationId,
        userId,
        userId
      ];

      if (searchTerm) queryParams.push(`%${searchTerm}%`);
      queryParams.push(limit, offset);

      const [inboxResults] = await dbService.rawRead(baseQuery);

      if (!inboxResults || inboxResults.length === 0) {
        return {
          status: true,
          message: "All Messages here.",
          data: {
            results: [],
            pagination: {
              currentPage: page,
              totalPages: 0,
              totalRecords: 0,
              mute_ids: invitation.mute_ids || "",
              is_pin: invitation.is_pin,
              is_online: 0,
            },
          },
          from_id: 0,
          to_id: 0,
        };
      }

      const totalRecords = inboxResults[0]?.totalRecords || 0;
      const totalPages = Math.ceil(totalRecords / limit);
      const otherUserOnline = inboxResults[0]?.otherUserOnline || 0;

      // Process results efficiently 
      const processedResults = inboxResults.map(msg => {
        const processedMsg = { ...msg };

        // Handle merchant user ID replacement
        if (loggedInMerchantId) {
          if (processedMsg.user_id === loggedInMerchantId) {
            processedMsg.user_id = userId;
            processedMsg.from_id = userId;
          }
          if (processedMsg.other_user_id === loggedInMerchantId) {
            processedMsg.other_user_id = userId;
            processedMsg.to_id = userId;
          }
        }

        // Handle merchant connection display logic
        if (type === "Mobile") {
          // Use business names/logos for mobile if available
          if (processedMsg.receiverBusinessName) {
            processedMsg.receiverUserName = processedMsg.receiverBusinessName;
            processedMsg.receiverFullName = processedMsg.receiverBusinessName;
          }
          if (processedMsg.receiverBusinessLogo) {
            processedMsg.receiverProfilePicture = processedMsg.receiverBusinessLogo;
          }
          if (processedMsg.merchantSenderBusinessName) {
            processedMsg.senderUserName = processedMsg.merchantSenderBusinessName;
            processedMsg.senderFullName = processedMsg.merchantSenderBusinessName;
          }
          if (processedMsg.merchantSenderBusinessLogo) {
            processedMsg.senderProfilePicture = processedMsg.merchantSenderBusinessLogo;
          }
        }

        // Clean up merchant_connection
        if (processedMsg?.merchant_connection && processedMsg?.merchant_connection?.[0] !== 0) {
          processedMsg.merchant_connection = null;
        }

        // Remove temporary fields
        delete processedMsg.totalRecords;
        delete processedMsg.receiverBusinessName;
        delete processedMsg.receiverBusinessLogo;
        delete processedMsg.senderBusinessName;
        delete processedMsg.senderBusinessLogo;
        delete processedMsg.merchantSenderBusinessName;
        delete processedMsg.merchantSenderBusinessLogo;
        delete processedMsg.otherUserOnline;

        return processedMsg;
      });

      return {
        status: true,
        message: "All Messages here.",
        data: {
          results: processedResults,
          pagination: {
            currentPage: page,
            totalPages,
            totalRecords,
            mute_ids: invitation.mute_ids || "",
            is_pin: invitation.is_pin,
            is_online: otherUserOnline,
          },
        },
        from_id: 0,
        to_id: 0,
      };
    } catch (error) {
      console.error("Error in getInbox:", error);
      return { status: false, message: error?.message, data: {} };
    }
  },

  deleteChat: async (req) => {
    try {
      const userId = req?.userId;
      const invitationId = req?.invitationId;

      // Build the UPDATE using ? placeholders
      let sql = `
          UPDATE invitations
          SET deleted_id = TRIM(BOTH ',' FROM REPLACE(deleted_id, ?, ''))
          WHERE record_id = ?
        AND FIND_IN_SET(?, deleted_id) > 0;
      `;

      // The string we want to replace is `, userId`
      const replaceSegment = "," + userId;

      // Log the raw SQL (with placeholders for clarity)
      logger(sql);

      // Execute with bound params
      await dbService.rawWrite(sql, [replaceSegment, invitationId, userId]);

      // Build the UPDATE with placeholders
      const sqlAdd = `
        UPDATE invitations
        SET deleted_id = TRIM(BOTH ',' FROM CONCAT(deleted_id, ?))
        WHERE record_id = ?
        AND FIND_IN_SET(?, deleted_id) = 0;
      `;

      // The segment to append is `, userId`
      let appendSegment = "," + userId;

      // Log for debugging
      logger(sqlAdd);

      // Execute with bound parameters
      await dbService.rawWrite(sqlAdd, [appendSegment, invitationId, userId]);

      // Build the UPDATE with placeholders
      sql = `
        UPDATE messages
        SET deleted_id = TRIM(BOTH ',' FROM REPLACE(deleted_id, ?, ''))
        WHERE invitation_id = ?
        AND FIND_IN_SET(?, deleted_id) > 0;
      `;

      // The segment to remove: ',userId'
      const removeSegment = "," + userId;

      // Log the SQL for debugging
      logger(sql);

      // Execute with bound params
      await dbService.rawWrite(sql, [removeSegment, invitationId, userId]);

      // Build the UPDATE with placeholders
      sql = `
        UPDATE messages
        SET deleted_id = TRIM(BOTH ',' FROM CONCAT(deleted_id, ?))
        WHERE invitation_id = ?
        AND FIND_IN_SET(?, deleted_id) = 0;
      `;

      // The segment to append is ',userId'
      appendSegment = "," + userId;

      // Log the SQL
      logger(sql);

      // Execute with bound parameters
      await dbService.rawWrite(sql, [appendSegment, invitationId, userId]);

      return { status: true, message: "Chat deleted.", data: {} };
    } catch (error) {
      console.log(error);
      return { status: false, message: error?.massage, data: {} };
    }
  },

  // Fully Optimized sendMessage Function (Complete)
  sendMessage: async (data, callback) => {
    try {
      console.log("sendMessage API called with data:", data);
      // Input validation and parsing
      if (!data?.userId || !data?.otherUserId) {
        return callback?.({
          status: false,
          message: "Missing required user IDs",
          data: {},
        });
      }

      const userId = parseInt(data.userId);
      const otherUserId = parseInt(data.otherUserId);
      const merchantUserId = await getMerchantBusinessIdOnly(userId);
      let invitationId = data?.invitationId ? parseInt(data.invitationId) : 0;
      const merchantChat = data?.merchantChat || false;
      const message = data?.message || "";
      const messageType = data?.type || 1;

      let isNewInvitation = false;

      // Handle invitation creation/retrieval
      if (!invitationId) {
        const user_id_1 = Math.min(userId, otherUserId);
        const user_id_2 = Math.max(userId, otherUserId);

        const checkInvitationQuery = `
          SELECT record_id FROM invitations
          WHERE user_id_1 = ? AND user_id_2 = ?
          ${merchantChat ? "AND merchant_connection = TRUE" : ""}
        `;

        const existingInvitations = await dbService.rawRead(checkInvitationQuery, [
          user_id_1,
          user_id_2,
        ]);

        if (existingInvitations?.[0]?.length === 0) {
          isNewInvitation = true;
          const insertInvitationQuery = `
            INSERT INTO invitations
            (user_id_1, user_id_2, last_message, last_message_type,
            last_message_time, last_message_from, last_message_to, block_id
            ${merchantChat ? ", merchant_connection, business_id" : ""})
            VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, ?, ?, ''
            ${merchantChat ? ", TRUE, ?" : ""})
          `;

          const insertParams = merchantChat
            ? [user_id_1, user_id_2, message, messageType, userId, otherUserId, otherUserId]
            : [user_id_1, user_id_2, message, messageType, userId, otherUserId];

          const [insertResult] = await dbService.rawWrite(insertInvitationQuery, insertParams);
          invitationId = insertResult.insertId;
        } else {
          invitationId = existingInvitations?.[0]?.[0]?.record_id;
        }
      }

      // Get invitation details with user information in one query
      let invitationResults;
      try {
        console.log("invitationId", invitationId)
        const queryResult = await dbService.rawRead(
          `
          SELECT 
            i.*,
            u1.record_id as user1_record_id, u1._uuid as user1_uuid, u1.user_name as user1_name,
            u1.business_name as user1_business_name, u1.business_logo as user1_business_logo,
            u2.record_id as user2_record_id, u2._uuid as user2_uuid, u2.user_name as user2_name,
            u2.business_name as user2_business_name, u2.business_logo as user2_business_logo,
            m.record_id as merchant_record_id, m._uuid as merchant_uuid, m.business_name as merchant_business_name,
            m.business_logo as merchant_business_logo
          FROM invitations i
          LEFT JOIN users u1 ON u1.record_id = i.user_id_1
          LEFT JOIN users u2 ON u2.record_id = i.user_id_2
          LEFT JOIN users m ON m.merchant_user_id = i.business_id
          WHERE i.record_id = ?
          `,
          [invitationId]
        );

        if (!Array.isArray(queryResult)) {
          console.error('Query result is not an array:', queryResult);
          return callback?.({
            status: false,
            message: "Database query error",
            data: {},
          });
        }

        invitationResults = queryResult;
      } catch (queryError) {
        console.error('Error in invitation query:', queryError);
        return callback?.({
          status: false,
          message: "Failed to fetch invitation details",
          data: {},
        });
      }

      const invitationDetails = invitationResults?.[0];

      if (!invitationDetails) {
        return callback?.({
          status: false,
          message: "Invitation not found or you have been blocked.",
          data: {},
        });
      }

      // Insert message
      const insertMessageQuery = `
        INSERT INTO messages
        (user_id, invitation_id, message, type, created_at, other_user_id, block_id)
        VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, ?, '')
      `;

      await dbService.rawWrite(insertMessageQuery, [
        merchantUserId || userId,
        invitationId,
        message,
        messageType,
        otherUserId,
      ]);

      // Update invitation if not new
      if (!isNewInvitation) {
        const updateInvitationQuery = `
          UPDATE invitations SET
            deleted_id = '',
            read_status = 0,
            last_message = ?,
            last_message_type = ?,
            last_message_time = CURRENT_TIMESTAMP,
            last_message_from = ?,
            last_message_to = ?,
            updated_at = CURRENT_TIMESTAMP
          WHERE record_id = ?
        `;

        await dbService.rawWrite(updateInvitationQuery, [
          message,
          messageType,
          userId,
          otherUserId,
          invitationId,
        ]);
      }

      // Get the latest message with user details for response
      const messageResults = await dbService.rawRead(
        `
        SELECT
          m.*, m.message as last_message, m.user_id as from_id,
          m.other_user_id as to_id,
          receiver.user_name as receiverUserName,
          receiver.full_name as receiverFullName,
          receiver.profile_picture_url as receiverProfilePicture,
          CASE 
            WHEN ? IS NOT NULL THEN sender_merchant.business_name 
            ELSE sender.user_name 
          END as senderUserName,
          CASE 
            WHEN ? IS NOT NULL THEN sender_merchant.business_name 
            ELSE sender.full_name 
          END as senderFullName,
          CASE 
            WHEN ? IS NOT NULL THEN sender_merchant.business_logo 
            ELSE sender.profile_picture_url 
          END as senderProfilePicture,
          receiver_device.device_token as receiverDeviceToken,
          receiver_device.device_type as receiverDeviceType
        FROM messages m
        LEFT JOIN users receiver ON receiver.record_id = m.other_user_id
        LEFT JOIN users sender ON sender.record_id = m.user_id
        LEFT JOIN users sender_merchant ON sender_merchant.merchant_user_id = m.user_id
        LEFT JOIN user_device_details receiver_device ON receiver_device.user_id = m.other_user_id
        WHERE m.invitation_id = ?
        ORDER BY m.record_id DESC
        LIMIT 1
        `,
        [merchantUserId || null, merchantUserId || null, merchantUserId || null, invitationId]
      );

      const latestMessage = messageResults?.[0];
      if (!latestMessage) {
        return callback?.({
          status: false,
          message: "Failed to retrieve message",
          data: {},
        });
      }

      // Normalize from_id for response (always show original user ID)
      if (latestMessage?.[0]?.from_id === merchantUserId) {
        latestMessage[0].from_id = userId;
      }

      const response = {
        status: true,
        message: "success",
        messages: messageResults?.[0],
      };
      // Call callback immediately for sender acknowledgment
      callback?.(response);

      // ========== SOCKET HANDLING - OPTIMIZED ==========
      const sockets = data?.sockets;
      if (!sockets) {
        console.warn("No sockets provided for message broadcasting");
        return response;
      }

      // Check if otherUserId is a merchant_user_id and get actual user ID for broadcasting
      let actualOtherUserId = otherUserId;
      try {
        const [merchantUserCheck] = await dbService.rawRead(
          `SELECT record_id FROM users WHERE merchant_user_id = ?`,
          [otherUserId]
        );

        if (merchantUserCheck?.length > 0) {
          actualOtherUserId = merchantUserCheck?.[0]?.record_id;
          console.log(`Found actual user ID ${actualOtherUserId} for merchant_user_id ${otherUserId}`);
        }
      } catch (merchantCheckError) {
        console.error("Error checking merchant user ID:", merchantCheckError);
        // Continue with original otherUserId if query fails
      }

      // Determine correct socket user IDs for broadcasting
      let senderSocketUserId, receiverSocketUserId;
      // Case 1: If it’s a 1-byte value (0 or 1)
      // const bool = buffer[0] !== 0;
      // console.log("Merchant Connection Boolean Value:", bool);
      // // Case 2: If it’s a string like 'true' or 'false'
      // const bool = buffer.toString().toLowerCase() === 'true';

      // // Case 3: If it's just non-empty and should mean "true"
      // const bool = buffer.length > 0;
      if (invitationDetails?.[0]?.merchant_connection) {
        const isMerchantConnection = invitationDetails?.[0]?.merchant_connection?.[0] !== 0;

        if (isMerchantConnection && invitationDetails?.[0]?.business_id) {
          // For merchant connections, determine who is merchant and who is regular user
          const merchantRecordId = invitationDetails?.[0]?.merchant_record_id;
          const regularUserId = invitationDetails?.[0]?.user_id_1 === invitationDetails?.[0]?.business_id
            ? invitationDetails?.[0]?.user_id_2
            : invitationDetails?.[0]?.user_id_1;

          if (merchantUserId) {
            // Logged-in user is merchant
            senderSocketUserId = userId; // Use original user ID for merchant
            receiverSocketUserId = regularUserId;
          } else {
            // Other user is merchant
            senderSocketUserId = userId;
            receiverSocketUserId = merchantRecordId;
          }
        } else {
          // Normal connection
          senderSocketUserId = userId;
          receiverSocketUserId = otherUserId; // Use actual user ID
        }
      } else {
        // Regular user-to-user connection
        senderSocketUserId = userId;
        receiverSocketUserId = otherUserId; // Use actual user ID
      }
      console.log("Sender Socket User ID:", senderSocketUserId);
      console.log("Receiver Socket User ID:", receiverSocketUserId);
      // Broadcast to connected sockets with error handling
      const broadcastToSockets = (socketUserId, eventData, isReceiver = false) => {
        const userSockets = sockets[socketUserId];
        if (!userSockets) {
          console.log(`No active sockets found for user ${socketUserId}`);
          return;
        }

        if (Array.isArray(userSockets)) {
          userSockets.forEach((socket, index) => {
            try {
              if (socket && typeof socket.emit === 'function') {
                socket.emit("getLatestData", response);
                socket.emit("getSendMessageResponse", response.messages);

                if (isReceiver) {
                  socket.emit(`getSendMessageResponse-new-message-${invitationId}`, response.messages);
                }
              }
            } catch (socketError) {
              console.error(`Error emitting to socket ${index} for user ${socketUserId}:`, socketError);
            }
          });
        } else if (typeof userSockets === 'object') {
          // Handle socket object format
          Object.values(userSockets).forEach((socket, index) => {
            try {
              if (socket && typeof socket.emit === 'function') {
                socket.emit("getLatestData", response);
                socket.emit("getSendMessageResponse", response.messages);

                if (isReceiver) {
                  socket.emit(`getSendMessageResponse-new-message-${invitationId}`, response.messages);
                }
              }
            } catch (socketError) {
              console.error(`Error emitting to socket ${index} for user ${socketUserId}:`, socketError);
            }
          });
        }
      };

      // Check if users are not blocked before broadcasting
      if (senderSocketUserId !== latestMessage?.[0]?.block_id &&
        receiverSocketUserId !== latestMessage?.[0]?.block_id) {

        // Broadcast to sender
        broadcastToSockets(senderSocketUserId, response, false);

        // Broadcast to receiver  
        broadcastToSockets(receiverSocketUserId, response, true);
      }

      // ========== NOTIFICATION HANDLING - OPTIMIZED ==========
      try {
        // Check if notifications should be sent
        const [muteCheck] = await dbService.rawRead(
          `SELECT mute_ids FROM invitations
           WHERE record_id = ? AND JSON_CONTAINS(mute_ids, JSON_ARRAY(?))`,
          [invitationId, userId]
        );

        if (muteCheck.length === 0 &&
          latestMessage?.[0]?.to_id !== latestMessage?.[0]?.block_id &&
          latestMessage?.[0]?.receiverDeviceToken) {

          // Check if users have blocked each other (skip for merchant connections)
          let blockCheck = [];
          if (!invitationDetails?.merchant_connection) {
            [blockCheck] = await dbService.rawRead(
              `SELECT 1 FROM block_user bu1
               INNER JOIN users u1 ON u1._uuid = bu1.from_user_id
               INNER JOIN users u2 ON u2._uuid = bu1.to_user_id
               WHERE u1.record_id = ? AND u2.record_id = ?`,
              [otherUserId, userId]
            );
          }

          if (blockCheck.length === 0) {
            // Send notification
            const senderName = latestMessage?.[0]?.senderFullName || latestMessage?.[0]?.senderUserName || "Someone";
            let notificationMessage = message;
            let imageURL = "";
            let mediaUrl = "";
            console.log("Sending notification for message type:", String(messageType));
            // Format message based on type
            switch (String(messageType)) {
              case "2":
                notificationMessage = "Sent a GIF";
                break;
              case "7":
                notificationMessage = "Sent a photo";
                imageURL = mediaUrl = message;
                break;
              case "8":
                notificationMessage = "Sent a video";
                imageURL = mediaUrl = message;
                break;
              case "9":
                notificationMessage = "Sent a voice note";
                imageURL = "https://example.com/voice-note-icon.png";
                mediaUrl = message;
                break;
              case "10":
                notificationMessage = "Sent a document";
                imageURL = mediaUrl = message;
                break;
              case "40":
                notificationMessage = "You have a new product enquiry.";
                break;
              case "43":
                notificationMessage = "You have a new service enquiry.";
                break;
              case "45":
                notificationMessage = "A user has sent you profile.";
                break;
              case "46":
                notificationMessage = "Someone enquired about your product reel.";
                break;
              case "44":
              case "11":
                try {
                  const obj = JSON.parse(message);
                  notificationMessage = `Sent a reel by ${obj?.user?.userName || "someone"}`;
                  imageURL = mediaUrl = obj?.link || "";
                } catch (e) {
                  notificationMessage = "Sent a reel";
                }
                break;
              case "12":
                try {
                  const loc = JSON.parse(message);
                  notificationMessage = `${senderName || "Someone"} shared location`;
                } catch (e) {
                  notificationMessage = "Shared location";
                }
                break;
              default:
                notificationMessage = message;
                break;
            }

            const payloadData = {
              type: "CHAT",
              typeId: JSON.stringify({
                senderId: latestMessage?.[0]?.user_id?.toString(),
                senderName: latestMessage?.[0]?.senderFullName,
                senderImage: latestMessage?.[0]?.receiverProfilePicture,
                invitationId: latestMessage?.[0]?.invitation_id?.toString(),
                category: "customCategory"
              }) || "",
              senderId: latestMessage?.[0]?.user_id?.toString(),
              senderName: senderName,
              senderImage: latestMessage?.[0]?.senderProfilePicture || "",
              invitationId: invitationId.toString(),
              category: "customCategory",
            };

            const notificationPayload = [{
              message: {
                notification: {
                  title: senderName,
                  body: notificationMessage,
                  ...(imageURL && { image: imageURL }),
                },
                data: payloadData,
                token: latestMessage?.[0]?.receiverDeviceToken,
                ...(latestMessage?.[0]?.receiverDeviceType?.toLowerCase() === "ios" ? {
                  apns: {
                    payload: {
                      aps: {
                        alert: { title: senderName, body: notificationMessage },
                        sound: "default",
                        "mutable-content": 1,
                      },
                      ...(mediaUrl && { "media-url": mediaUrl }),
                    },
                    fcm_options: { ...(imageURL && { image: imageURL }) },
                  },
                } : {}),
              },
            }];

            // Send notification (assuming sendNotification function exists)
            if (typeof sendNotification === 'function') {
              sendNotification(messageType, notificationPayload);
            }
          }
        }
      } catch (notificationError) {
        console.error("Error sending notification:", notificationError);
        // Don't fail the entire operation due to notification error
      }

      return response;

    } catch (error) {
      console.error("Error in sendMessage:", error);
      const errorResponse = {
        status: false,
        message: error?.message || "Failed to send message",
        data: {},
      };

      callback?.(errorResponse);
      return errorResponse;
    }
  },

  pingChat: async (req, callback) => {
    try {
      const invitation_id = req?.invitation_id;
      const login_user_id = req?.login_user_id;
      const ping_type = req?.ping_type;

      let invitationDataSql = `
          SELECT user_id_1, user_id_2
          FROM invitations
          WHERE record_id = ?
        `;

      logger(invitationDataSql);

      // Execute the query using parameterized values
      const [invitationData] = await dbService.rawRead(invitationDataSql, [
        invitation_id,
      ]);

      const user_id_1 = invitationData[0]?.user_id_1;
      const user_id_2 = invitationData[0]?.user_id_2;

      if (login_user_id == user_id_1) {
        var ping_column = "ping_user_id_1";
      } else if (login_user_id == user_id_2) {
        var ping_column = "ping_user_id_2";
      }

      if (ping_type == "pin") {
        if (ping_column === "ping_user_id_1") {
          let updateInvitationSql = `
            UPDATE invitations
            SET ping_user_id_1 = CURRENT_TIMESTAMP
            WHERE record_id = ?
        `;

          logger(updateInvitationSql);

          // Execute the query using parameterized values
          await dbService.rawWrite(updateInvitationSql, [invitation_id]);
        }

        if (ping_column == "ping_user_id_2") {
          let updateInvitationSql = `
              UPDATE invitations
              SET ping_user_id_2 = CURRENT_TIMESTAMP
              WHERE record_id = ?
        `;

          logger(updateInvitationSql);

          // Execute the query using parameterized values
          await dbService.rawWrite(updateInvitationSql, [invitation_id]);
        }

        callback?.({
          status: true,
          message: "Pin User Successfully.",
          data: {},
        });
      }

      if (ping_type == "unpin") {
        if (ping_column === "ping_user_id_1") {
          let updateInvitationSql = `
              UPDATE invitations
              SET ping_user_id_1 = NULL
              WHERE record_id = ?
        `;

          logger(updateInvitationSql);

          // Execute the query using parameterized values
          await dbService.rawWrite(updateInvitationSql, [invitation_id]);
        }

        if (ping_column == "ping_user_id_2") {
          let updateInvitationSql = `
                UPDATE invitations
                SET ping_user_id_2 = NULL
                WHERE record_id = ?
        `;

          logger(updateInvitationSql);

          // Execute the query using parameterized values
          await dbService.rawWrite(updateInvitationSql, [invitation_id]);
        }

        callback?.({
          status: true,
          message: "Unpin User Successfully.",
          data: {},
        });
      }
    } catch (error) {
      console.log(error);
      return { status: false, message: error?.massage, data: {} };
    }
  },

  muteUnmuteChat: async (req, callback) => {
    const invitation_id = req?.invitation_id;
    const login_user_id = req?.login_user_id;
    const type = req?.type;
    const user_id = req?.user_id;

    try {
      if (type == "mute") {
        let selectQuery = `
            SELECT mute_ids
            FROM invitations
            WHERE record_id = ?
        AND JSON_CONTAINS(mute_ids, JSON_ARRAY(?))
          `;

        logger(selectQuery);

        // Execute the query using parameterized values
        const [results] = await dbService.rawRead(selectQuery, [
          invitation_id,
          user_id,
        ]);

        if (results) {
          callback?.({
            status: false,
            message: "User is already muted.",
            data: {},
          });
        } else {
          let updateQuery = `
          UPDATE invitations
          SET mute_ids = JSON_ARRAY_APPEND(
            COALESCE(mute_ids, '[]'),
            '$',
                              ?
      )
          WHERE record_id = ?
        `;

          logger(updateQuery);

          // Execute the query using parameterized values
          await dbService.rawWrite(updateQuery, [user_id, invitation_id]);

          let muteUpdatedData = `
              SELECT mute_ids
              FROM invitations
              WHERE record_id = ?
        `;

          logger(muteUpdatedData);

          // Execute the query using parameterized values
          const [muteUpdatedResults] = await dbService.rawRead(muteUpdatedData, [
            invitation_id,
          ]);

          callback?.({
            status: true,
            message: "Mute User Successfully.",
            data: muteupdatedresults,
          });
        }
      }

      if (type == "unmute") {
        let selectQuery = `
            SELECT mute_ids
            FROM invitations
            WHERE record_id = ?
        `;

        logger(selectQuery);

        // Execute the query using parameterized values
        const [results] = await dbService.rawRead(selectQuery, [invitation_id]);

        const mute_ids = JSON.parse(results?.mute_ids);

        if (Array.isArray(mute_ids)) {
          // Remove user_id from mute_ids array
          var updated_mute_ids = mute_ids.filter((id) => id !== user_id);

          let updateQuery = `
              UPDATE invitations
              SET mute_ids = ?
        WHERE record_id = ?
          `;

          logger(updateQuery);

          // Execute the query using parameterized values
          await dbService.rawWrite(updateQuery, [
            JSON.stringify(updated_mute_ids),
            invitation_id,
          ]);

          let unmuteUpdatedData = `
              SELECT mute_ids
              FROM invitations
              WHERE record_id = ?
        `;

          logger(unmuteUpdatedData);

          // Execute the query using parameterized values
          const [unmuteUpdatedResults] = await dbService.rawRead(
            unmuteUpdatedData,
            [invitation_id]
          );

          callback?.({
            status: true,
            message: "Unmute User Successfully.",
            data: unmuteupdatedresults,
          });
        }
      }
    } catch (error) {
      console.log(error);
      return { status: false, message: error?.massage, data: {} };
    }
  },
  sendOrderPlaceOrderMessage: async (data, sockets) => {
    try {
      let block_id = "";
      let read_status = 0;
      let invitation_id = data?.invitationId || 0;
      let insert_invitation_check = "no";
      const { userId, otherUserId } = data;

      if (invitation_id === 0) {
        const [exist_results] = await checkForInvitationAlreadyExits(
          data,
          otherUserId
        );

        if (exist_results.length === 0) {
          const [user_id_1, user_id_2] =
            userId < otherUserId
              ? [userId, otherUserId]
              : [otherUserId, userId];
          insert_invitation_check = "yes";

          await dbService.rawWrite(
            `INSERT INTO invitations
            (user_id_1, user_id_2, last_message, last_message_type, last_message_time, last_message_from,
            last_message_to, block_id, merchant_connection, business_id)
            VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, ?, ?, ?, TRUE, ?)`,
            [
              user_id_1,
              user_id_2,
              data?.message,
              data?.type,
              otherUserId,
              userId,
              block_id,
              otherUserId,
            ]
          );

          const [new_invite] = await checkForInvitationAlreadyExits(
            data,
            otherUserId
          );
          invitation_id = new_invite[0]?.record_id;
        } else {
          invitation_id = exist_results[0].record_id;
        }
      }

      if (invitation_id > 0) {
        await dbService.rawWrite(
          `INSERT INTO messages
          (user_id, invitation_id, message, type, created_at, other_user_id, block_id, merchant_connection)
          VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, ?, ?, TRUE)`,
          [
            userId,
            invitation_id,
            data?.message,
            data?.type,
            otherUserId,
            block_id,
          ]
        );

        if (insert_invitation_check === "no") {
          await dbService.rawWrite(
            `UPDATE invitations SET
            deleted_id = '',
            read_status = ?,
            last_message = ?,
            last_message_type = ?,
            last_message_time = CURRENT_TIMESTAMP,
            last_message_from = ?,
            last_message_to = ?,
            updated_at = CURRENT_TIMESTAMP
            WHERE record_id = ?`,
            [
              read_status,
              data?.message,
              data?.type,
              userId,
              otherUserId,
              invitation_id,
            ]
          );
        }
      }

      const [results] = await dbService.rawRead(
        `SELECT m.*, m.message AS last_message, m.merchant_connection, m.user_id AS from_id,
              m.other_user_id AS to_id,
              CASE WHEN m.merchant_connection = TRUE THEN receiver.business_name ELSE receiver.user_name END AS receiverFullName,
              CASE WHEN m.merchant_connection = TRUE THEN receiver.business_logo ELSE receiver.profile_picture_url END AS receiverProfilePicture,
              receiver.record_id as otherRecordId,
              sender.user_name AS senderFullName,
              sender.profile_picture_url AS senderProfilePicture,
              receiver_device_details.device_token AS receiverDeviceToken,
              receiver_device_details.device_type AS receiverDeviceType
        FROM messages m
        LEFT JOIN users receiver ON receiver.merchant_user_id = m.other_user_id
        LEFT JOIN users sender ON sender.record_id = m.user_id
        LEFT JOIN user_device_details AS receiver_device_details ON receiver_device_details.user_id = m.other_user_id
        WHERE invitation_id = ?
        ORDER BY m.record_id DESC
        LIMIT 1`,
        [invitation_id]
      );

      if (!results.length) return;

      const msg = results[0];
      if (msg.merchant_connection[0] !== 0) msg.merchant_connection = null;

      const response = {
        status: true,
        message: "success",
        messages: results,
      };

      data?.callback?.(response);

      const merchantUserId = await getMerchantBusinessIdOnly(userId);
      let fromIdForAck = sockets[merchantUserId ? userId : msg.from_id] || [];
      let toIdForAck = sockets[msg.to_id] || [];

      if (response.status) {
        const emitToSockets = (socketGroup, events) => {
          for (const socket of Object.values(socketGroup || {})) {
            events.forEach((evt) => socket.emit(evt.name, evt.data));
          }
        };

        if (msg.from_id !== msg.block_id) {
          emitToSockets(fromIdForAck, [
            { name: "getLatestData", data: response },
            { name: "getSendMessageResponse", data: results },
          ]);
        }

        if (msg.to_id !== msg.block_id) {
          emitToSockets(toIdForAck, [
            { name: "getLatestData", data: response },
            { name: "getSendMessageResponse", data: results },
            {
              name: `getSendMessageResponse - new- message - ${msg.invitation_id}`,
              data: results,
            },
          ]);
        }
      }

      const [muteResults] = await dbService.rawRead(
        `SELECT mute_ids FROM invitations WHERE record_id = ? AND JSON_CONTAINS(mute_ids, JSON_ARRAY(?))`,
        [invitation_id, userId]
      );

      if (muteResults.length) return;

      const [[otherUser], [loggedInUser]] = await Promise.all([
        dbService.rawRead(`SELECT * FROM users WHERE record_id = ?`, [
          otherUserId,
        ]),
        dbService.rawRead(`SELECT * FROM users WHERE record_id = ?`, [userId]),
      ]);

      const [blockedResults] = await dbService.rawRead(
        `SELECT * FROM block_user WHERE from_user_id = ? AND to_user_id = ?`,
        [otherUser?._uuid, loggedInUser?._uuid]
      );

      if (blockedResults.length) return;

      const type = String(data?.type);
      const messageMap = {
        1: data?.message,
        7: "Sent a photo",
        8: "Sent a video",
        9: "Sent a voice note.",
        10: "Sent a document",
        11: () => `Sent a reel by ${JSON.parse(data?.message)?.user?.userName}`,
        12: () =>
          `${JSON.parse(data?.message)?.user?.userName} Shared Location.`,
      };

      const message =
        typeof messageMap[type] === "function"
          ? messageMap[type]()
          : messageMap[type] || "GIF";
      const mediaObj =
        type === "11" || type === "12" ? JSON.parse(data?.message) : {};
      const imageURL =
        type === "9"
          ? "https://dhwdwg726vpm7.cloudfront.net/icons/voice-note-icon-removebg-preview.png"
          : mediaObj?.link || data?.message;

      const payloadData = {
        type: "CHAT",
        senderId: msg.user_id.toString(),
        senderName: msg.senderFullName,
        senderImage: msg.receiverProfilePicture,
        invitationId: invitation_id?.toString(),
        category: "customCategory",
      };

      const notification = {
        message: {
          notification: {
            title: msg.senderFullName,
            body: message,
            image: imageURL,
          },
          data: payloadData,
          token: msg.receiverDeviceToken,
          ...(msg?.receiverDeviceType?.toLowerCase() !== "android" && {
            apns: {
              payload: {
                aps: {
                  alert: { title: msg.senderFullName, body: message },
                  sound: "default",
                  "mutable-content": 1,
                },
                "media-url": imageURL,
              },
              fcm_options: { image: imageURL },
            },
          }),
        },
      };

      if (msg.receiverDeviceToken) sendNotification(type, [notification]);
    } catch (error) {
      console.error(error);
      return { status: false, message: error?.message, data: {} };
    }
  },
  sendBotOrderPlaceOrderMessage: async (data, sockets) => {
    try {
      let block_id = "";
      let read_status = 0;
      let invitation_id = data?.invitationId || 0;
      let insert_invitation_check = "no";
      const { userId, otherUserId, messageList = [], type } = data;

      if (!Array.isArray(messageList) || messageList.length === 0) return;

      if (invitation_id === 0) {
        const [exist_results] = await checkForInvitationAlreadyExits(data, otherUserId);
        if (exist_results.length === 0) {
          const [user_id_1, user_id_2] =
            userId < otherUserId ? [userId, otherUserId] : [otherUserId, userId];
          insert_invitation_check = "yes";

          await dbService.rawWrite(
            `INSERT INTO invitations
          (user_id_1, user_id_2, last_message, last_message_type, last_message_time, last_message_from,
          last_message_to, block_id, merchant_connection, business_id)
          VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, ?, ?, ?, TRUE, ?)`,
            [
              user_id_1,
              user_id_2,
              messageList[messageList.length - 1], // Last message in list
              type,
              otherUserId,
              userId,
              block_id,
              otherUserId,
            ]
          );

          const [new_invite] = await checkForInvitationAlreadyExits(data, otherUserId);
          invitation_id = new_invite[0]?.record_id;
        } else {
          invitation_id = exist_results[0].record_id;
        }
      }

      for (let i = 0; i < messageList.length; i++) {
        const message = messageList[i];

        await dbService.rawWrite(
          `INSERT INTO messages
        (user_id, invitation_id, message, type, created_at, other_user_id, block_id, merchant_connection)
        VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, ?, ?, TRUE)`,
          [userId, invitation_id, message, type, otherUserId, block_id]
        );

        if (insert_invitation_check === "no" && i === messageList.length - 1) {
          await dbService.rawWrite(
            `UPDATE invitations SET
          deleted_id = '',
          read_status = ?,
          last_message = ?,
          last_message_type = ?,
          last_message_time = CURRENT_TIMESTAMP,
          last_message_from = ?,
          last_message_to = ?,
          updated_at = CURRENT_TIMESTAMP
          WHERE record_id = ?`,
            [read_status, message, type, userId, otherUserId, invitation_id]
          );
        }

        const [results] = await dbService.rawRead(
          `SELECT m.*, m.message AS last_message, m.merchant_connection, m.user_id AS from_id,
                m.other_user_id AS to_id,
                CASE WHEN m.merchant_connection = TRUE THEN receiver.business_name ELSE receiver.user_name END AS receiverFullName,
                CASE WHEN m.merchant_connection = TRUE THEN receiver.business_logo ELSE receiver.profile_picture_url END AS receiverProfilePicture,
                receiver.record_id as otherRecordId,
                sender.user_name AS senderFullName,
                sender.profile_picture_url AS senderProfilePicture,
                receiver_device_details.device_token AS receiverDeviceToken,
                receiver_device_details.device_type AS receiverDeviceType
        FROM messages m
        LEFT JOIN users receiver ON receiver.merchant_user_id = m.other_user_id
        LEFT JOIN users sender ON sender.record_id = m.user_id
        LEFT JOIN user_device_details AS receiver_device_details ON receiver_device_details.user_id = m.other_user_id
        WHERE invitation_id = ?
        ORDER BY m.record_id DESC
        LIMIT 1`,
          [invitation_id]
        );

        if (!results.length) continue;

        const msg = results[0];
        if (msg.merchant_connection[0] !== 0) msg.merchant_connection = null;

        const response = {
          status: true,
          message: "success",
          messages: results,
        };

        data?.callback?.(response);

        const merchantUserId = await getMerchantBusinessIdOnly(userId);
        const fromIdForAck = sockets[merchantUserId ? userId : msg.from_id] || [];
        const toIdForAck = sockets[msg.to_id] || [];

        const emitToSockets = (socketGroup, events) => {
          for (const socket of Object.values(socketGroup || {})) {
            events.forEach((evt) => socket.emit(evt.name, evt.data));
          }
        };

        if (response.status) {
          if (msg.from_id !== msg.block_id) {
            emitToSockets(fromIdForAck, [
              { name: "getLatestData", data: response },
              { name: "getSendMessageResponse", data: results },
            ]);
          }

          if (msg.to_id !== msg.block_id) {
            emitToSockets(toIdForAck, [
              { name: "getLatestData", data: response },
              { name: "getSendMessageResponse", data: results },
              {
                name: `getSendMessageResponse - new- message - ${msg.invitation_id}`,
                data: results,
              },
            ]);
          }
        }

        const [muteResults] = await dbService.rawRead(
          `SELECT mute_ids FROM invitations WHERE record_id = ? AND JSON_CONTAINS(mute_ids, JSON_ARRAY(?))`,
          [invitation_id, userId]
        );

        if (muteResults.length) continue;

        const [[otherUser], [loggedInUser]] = await Promise.all([
          dbService.rawRead(`SELECT * FROM users WHERE record_id = ?`, [otherUserId]),
          dbService.rawRead(`SELECT * FROM users WHERE record_id = ?`, [userId]),
        ]);

        const [blockedResults] = await dbService.rawRead(
          `SELECT * FROM block_user WHERE from_user_id = ? AND to_user_id = ?`,
          [otherUser?._uuid, loggedInUser?._uuid]
        );

        if (blockedResults.length) continue;

        const messageMap = {
          1: message,
          7: "Sent a photo",
          8: "Sent a video",
          9: "Sent a voice note.",
          10: "Sent a document",
          11: () => `Sent a reel by ${JSON.parse(message)?.user?.userName}`,
          12: () => `${JSON.parse(message)?.user?.userName} Shared Location.`,
        };

        const previewMessage =
          typeof messageMap[type] === "function"
            ? messageMap[type]()
            : messageMap[type] || "GIF";

        const mediaObj =
          type === "11" || type === "12" ? JSON.parse(message) : {};
        const imageURL =
          type === "9"
            ? "https://dhwdwg726vpm7.cloudfront.net/icons/voice-note-icon-removebg-preview.png"
            : mediaObj?.link || message;

        const payloadData = {
          type: "CHAT",
          senderId: msg.user_id.toString(),
          senderName: msg.senderFullName,
          senderImage: msg.receiverProfilePicture,
          invitationId: invitation_id.toString(),
          category: "customCategory",
        };

        const notification = {
          message: {
            notification: {
              title: msg.senderFullName,
              body: previewMessage,
              image: imageURL,
            },
            data: payloadData,
            token: msg.receiverDeviceToken,
            ...(msg?.receiverDeviceType?.toLowerCase() !== "android" && {
              apns: {
                payload: {
                  aps: {
                    alert: { title: msg.senderFullName, body: previewMessage },
                    sound: "default",
                    "mutable-content": 1,
                  },
                  "media-url": imageURL,
                },
                fcm_options: { image: imageURL },
              },
            }),
          },
        };

        // if (msg.receiverDeviceToken) sendNotification(type, [notification]);
      }
    } catch (error) {
      console.error(error);
      return { status: false, message: error?.message, data: {} };
    }
  },

  sendOrderStatusChangeMessage: async (data, sockets) => {
    try {
      let block_id = "";
      let read_status = 0;
      let invitation_id = data?.invitationId || 0;
      let insert_invitation_check = "no";
      const { userId, otherUserId } = data;

      if (invitation_id == 0) {
        let [existing] = await checkForInvitationAlreadyExits(
          data,
          otherUserId
        );

        if (existing.length == 0) {
          const [user_id_1, user_id_2] =
            userId < otherUserId
              ? [userId, otherUserId]
              : [otherUserId, userId];

          insert_invitation_check = "yes";

          await dbService.rawWrite(
            `INSERT INTO invitations
           (user_id_1, user_id_2, last_message, last_message_type,
           last_message_time, last_message_from, last_message_to, block_id, merchant_connection, business_id)
           VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, ?, ?, ?, TRUE, ?)`,
            [
              user_id_1,
              user_id_2,
              data?.message,
              data?.type,
              otherUserId,
              userId,
              block_id,
              otherUserId,
            ]
          );

          const [inserted] = await checkForInvitationAlreadyExits(
            data,
            otherUserId
          );
          invitation_id = inserted[0]?.record_id;
        } else {
          invitation_id = existing[0].record_id;
        }
      }

      // Proceed if valid invitation ID
      if (invitation_id > 0) {
        await dbService.rawWrite(
          `INSERT INTO messages
         (user_id, invitation_id, message, type, created_at, other_user_id, block_id, merchant_connection)
         VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, ?, ?, TRUE)`,
          [
            userId,
            invitation_id,
            data?.message,
            data?.type,
            otherUserId,
            block_id,
          ]
        );

        if (insert_invitation_check === "no") {
          await dbService.rawWrite(
            `UPDATE invitations SET
           deleted_id = '', read_status = ?, last_message = ?, last_message_type = ?,
           last_message_time = CURRENT_TIMESTAMP, last_message_from = ?, last_message_to = ?,
           updated_at = CURRENT_TIMESTAMP
           WHERE record_id = ?`,
            [
              read_status,
              data?.message,
              data?.type,
              userId,
              otherUserId,
              invitation_id,
            ]
          );
        }
      }

      // Fetch latest message with necessary joins
      const [results] = await dbService.rawRead(
        `SELECT m.*, m.message AS last_message, m.user_id AS from_id, m.other_user_id AS to_id,
              m.merchant_connection,
              CASE WHEN m.merchant_connection = TRUE THEN receiver.business_name ELSE receiver.user_name END AS receiverFullName,
              CASE WHEN m.merchant_connection = TRUE THEN receiver.business_logo ELSE receiver.profile_picture_url END AS receiverProfilePicture,
              sender.user_name AS senderFullName,
              sender.profile_picture_url AS senderProfilePicture,
              receiver_device_details.device_token AS receiverDeviceToken,
              receiver_device_details.device_type AS receiverDeviceType
       FROM messages m
       LEFT JOIN users receiver ON receiver.merchant_user_id = m.other_user_id
       LEFT JOIN users sender ON sender.record_id = m.user_id
       LEFT JOIN user_device_details receiver_device_details ON receiver_device_details.user_id = m.other_user_id
       WHERE invitation_id = ?
       ORDER BY m.record_id DESC
       LIMIT 1`,
        [invitation_id]
      );

      const messageData = results[0];
      if (!messageData) return;
      results[0].merchant_connection = null;
      const response = {
        status: true,
        message: "success",
        messages: results,
      };

      data?.callback?.(response);

      // Emit response to sockets
      const userObject = await getMerchantRecordId(userId);
      let merchantUserId = userObject?.record_id;

      let fromIdForAck = sockets[merchantUserId || messageData?.from_id] || [];
      let toIdForAck = sockets[messageData?.to_id] || [];

      const shouldEmit = (socketGroup, event, payload) => {
        if (socketGroup) {
          for (const key in socketGroup) {
            socketGroup[key].emit(event, payload);
          }
        }
      };

      if (response?.status) {
        if (messageData?.from_id !== messageData?.block_id) {
          shouldEmit(fromIdForAck, "getLatestData", response);
          shouldEmit(fromIdForAck, "getSendMessageResponse", results);
        }

        if (messageData?.to_id !== messageData?.block_id) {
          shouldEmit(toIdForAck, "getLatestData", response);
          shouldEmit(toIdForAck, "getSendMessageResponse", results);
          shouldEmit(
            toIdForAck,
            `getSendMessageResponse - new- message - ${invitation_id} `,
            results
          );
        }
      }

      // Notification logic if not muted
      const [muteResults] = await dbService.rawRead(
        `SELECT mute_ids FROM invitations WHERE record_id = ? AND JSON_CONTAINS(mute_ids, JSON_ARRAY(?))`,
        [invitation_id, userId]
      );

      if (
        muteResults.length === 0 &&
        messageData?.to_id !== messageData?.block_id
      ) {
        const [[otherUser], [loggedInUser]] = await Promise.all([
          dbService.rawRead(`SELECT * FROM users WHERE record_id = ?`, [
            otherUserId,
          ]),
          dbService.rawRead(`SELECT * FROM users WHERE record_id = ?`, [userId]),
        ]);

        const [blocked] = await dbService.rawRead(
          `SELECT * FROM block_user WHERE from_user_id = ? AND to_user_id = ?`,
          [otherUser?._uuid, loggedInUser?._uuid]
        );

        if (!blocked?.length) {
          // Compose notification
          const title = `${messageData?.senderFullName}`;
          const type = String(data?.type);
          let message = data?.message;
          let imageURL = "";
          let mediaUrl = "";

          if (type !== "1") {
            switch (type) {
              case "2":
                message = "Sent a GIF";
                break;
              case "7":
                message = "Sent a photo";
                break;
              case "8":
                message = "Sent a video";
                break;
              case "9":
                message = "Sent a voice note.";
                imageURL =
                  "https://dhwdwg726vpm7.cloudfront.net/icons/voice-note-icon-removebg-preview.png";
                break;
              case "10":
                message = "Sent a document";
                break;
              case "44":
              case "11":
                const reel = JSON.parse(data?.message);
                message = "Sent a reel by " + reel?.user?.userName;
                imageURL = reel?.link;
                mediaUrl = reel?.link;
                break;
              case "12":
                const loc = JSON.parse(data?.message);
                message = `${loc?.user?.userName} Shared Location.`;
                break;
              case "40":
                message = "You have a new product enquiry.";
                break;
              case "43":
                message = "You have a new service enquiry.";
                break;
              case "45":
                message = "A user has sent you profile.";
                break;
              case "46":
                message = "Someone enquired about your product reel.";
                break;
              default:
                message = "GIF";
            }
            imageURL = imageURL || data?.message;
            mediaUrl = mediaUrl || data?.message;
          }

          const payloadData = {
            type: "CHAT",
            senderId: String(userId),
            senderName: messageData?.senderFullName,
            senderImage: messageData?.receiverProfilePicture,
            invitationId: String(invitation_id),
            category: "customCategory",
          };

          const isAndroid =
            messageData?.receiverDeviceType?.toLowerCase() === "android";
          const notificationMessage = [
            {
              message: {
                notification: {
                  title,
                  body: message,
                  image: imageURL,
                },
                data: payloadData,
                token: messageData?.receiverDeviceToken,
                ...(isAndroid
                  ? {}
                  : {
                    apns: {
                      payload: {
                        aps: {
                          alert: { title, body: message },
                          sound: "default",
                          "mutable-content": 1,
                        },
                        "media-url": mediaUrl,
                      },
                      fcm_options: { image: imageURL },
                    },
                  }),
              },
            },
          ];

          if (messageData?.receiverDeviceToken) {
            sendNotification(data?.type, notificationMessage);
          }
        }
      }
    } catch (error) {
      console.error(error);
      return {
        status: false,
        message: error?.message || "Something went wrong",
        data: {},
      };
    }
  },
  // In services/chatservice.js
  getUnreadMessageCount: async ({ userId }) => {
    if (!userId) {
      console.warn('getUnreadMessageCount called with undefined userId');
      return 0;
    }

    const sql = `
    SELECT COUNT(*) AS unreadCount
    FROM messages
    WHERE block_id = '' AND read_status = 0 AND other_user_id = ?
  `;
    logger(sql);
    const [rows] = await dbService.rawRead(sql, [userId]);
    return rows[0]?.unreadCount || 0;
  }
};

const checkForInvitationAlreadyExits = async (data, otherUserId) => {
  const sql = `
    SELECT record_id
    FROM invitations
    WHERE merchant_connection = TRUE
      AND (
        (user_id_1 = ? AND user_id_2 = ?)
        OR
        (user_id_1 = ? AND user_id_2 = ?)
      )
    LIMIT 1
  `;

  const params = [data?.userId, otherUserId, otherUserId, data?.userId];

  logger(sql);
  return await dbService.rawRead(sql, params);
};

const getMerchantBusinessIdOnly = async (userId) => {
  try {
    const sender_online_details = `
        SELECT
        merchant_user_id
    FROM users
    WHERE record_id = ? and merchant_chat_profile_active = true
          `;

    const results = await dbService.rawRead(sender_online_details, [userId]);
    // Proper null checking and error handling
    if (results && Array.isArray(results) && results.length > 0) {
      return results[0][0]?.merchant_user_id;
    }

    return null;
  } catch (error) {
    console.error('Error in getMerchantBusinessIdOnly:', error);
    return null;
  }
};
const getMerchantRecordId = async (businessId) => {
  try {
    const sender_online_details = `
        SELECT
        _uuid,business_logo,business_name,merchant_business_uuid,record_id
    FROM users
    WHERE merchant_user_id = ?
          `;

    const results = await dbService.rawRead(sender_online_details, [businessId]);
    return results && results.length > 0 ? results[0] : null;
  } catch (error) {
    console.error('Error in getMerchantRecordId:', error);
    return null;
  }
};
const getUserDetailsByUserRecordId = async (userId) => {
  try {
    const sender_online_details = `
        SELECT
        record_id,_uuid,profile_picture_url,user_name
    FROM users
    WHERE record_id = ?
          `;

    const results = await dbService.rawRead(sender_online_details, [userId]);
    return results && results.length > 0 ? results[0] : null;
  } catch (error) {
    console.error('Error in getUserDetailsByUserRecordId:', error);
    return null;
  }
};
const getInvitationRecord = async (userId) => {
  try {
    const sender_online_details = `
        SELECT
        user_id_1,user_id_2,business_id,merchant_connection
    FROM invitations
    WHERE record_id = ?
          `;

    const results = await dbService.rawRead(sender_online_details, [userId]);
    return results && results.length > 0 ? results[0] : null;
  } catch (error) {
    console.error('Error in getInvitationRecord:', error);
    return null;
  }
};
