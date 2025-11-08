const Service = require('../../services/users/group.services')
const { responseData } = require('../../helpers/responseData')
const messageGroup = require("../../services/chat/chat.services");
module.exports = {
  createGroup: async (req, res) => {
    try {
      await Service.createGroup(req, res)
    } catch (err) {
      const msg = err.message || 'SOMETHING_WENT_WRONG'
      return res.status(422).json(responseData(msg, {}, req))
    }
  },
  groupList: async (req, res) => {
    try {
      await Service.groupList(req, res)
    } catch (err) {
      const msg = err.message || 'SOMETHING_WENT_WRONG'
      return res.status(422).json(responseData(msg, {}, req))
    }
  },
  groupDetail: async (req, res) => {
    try {
      await Service.groupDetail(req, res)
    } catch (err) {
      const msg = err.message || 'SOMETHING_WENT_WRONG'
      return res.status(422).json(responseData(msg, {}, req))
    }
  },
  changeOwner: async (req, res) => {
    try {
      await Service.changeOwner(req, res)
    } catch (err) {
      const msg = err.message || 'SOMETHING_WENT_WRONG'
      return res.status(422).json(responseData(msg, {}, req))
    }
  },
  leaveGroup: async (req, res) => {
    try {
      await Service.leaveGroup(req, res)
    } catch (err) {
      const msg = err.message || 'SOMETHING_WENT_WRONG'
      return res.status(422).json(responseData(msg, {}, req))
    }
  },
  deleteGroup: async (req, res) => {
    try {
      await Service.deleteGroup(req, res)
    } catch (err) {
      const msg = err.message || 'SOMETHING_WENT_WRONG'
      return res.status(422).json(responseData(msg, {}, req))
    }
  },
  addParticipants: async (req, res) => {
    try {
      await Service.addParticipants(req, res)
    } catch (err) {
      const msg = err.message || 'SOMETHING_WENT_WRONG'
      return res.status(422).json(responseData(msg, {}, req))
    }
  },
  removeParticipants: async (req, res) => {
    try {
      await Service.removeParticipants(req, res)
    } catch (err) {
      const msg = err.message || 'SOMETHING_WENT_WRONG'
      return res.status(422).json(responseData(msg, {}, req))
    }
  },
  joinGroup: async (req, res) => {
    try {
      await Service.joinGroup(req, res)
    } catch (err) {
      const msg = err.message || 'SOMETHING_WENT_WRONG'
      return res.status(422).json(responseData(msg, {}, req))
    }
  },
  editGroup: async (req, res) => {
    try {
      await Service.editGroup(req, res)
    } catch (err) {
      const msg = err.message || 'SOMETHING_WENT_WRONG'
      return res.status(422).json(responseData(msg, {}, req))
    }
  },
  sendMessage: async (req, res) => {
    const { groupId, message, type, userId } = req?.body;
    try {
      const response = await messageGroup.groupSendMessage(
        {
          groupId, message, type,
          userId
        }
      );
      if (response.status) {
        return res.status(200).json(responseData("Message Send Successfully.", {}, req))
      } else {
        return res.status(200).json(responseData(response?.message, {}, req))
      }
    } catch (e) {
      console.log("groupSendMessage event have error: >>>", e.message);
    }

  },
}
