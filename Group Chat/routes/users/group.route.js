const express = require('express')
const router = express.Router()
const { verifyToken } = require('../../middlewares/verifyToken')
const {
  editGroup, createGroup, groupList, groupDetail, changeOwner, leaveGroup, deleteGroup, addParticipants, removeParticipants, joinGroup,
  sendMessage} = require('../../controllers/users/group.controller')

router
  .get('/', [verifyToken], groupList)
  .post('/create-group', [verifyToken], createGroup)
  .get('/group-detail/:id', [verifyToken], groupDetail)
  .put('/change-owner', [verifyToken], changeOwner)
  .put('/leave-group', [verifyToken], leaveGroup)
  .delete('/delete-group/:groupId', [verifyToken], deleteGroup)
  .post('/add-participants', [verifyToken], addParticipants)
  .post('/remove-participants', [verifyToken], removeParticipants)
  .post('/join-group', [verifyToken], joinGroup)
  .put('/edit-group/:groupId', [verifyToken], editGroup)
  .post('/send-message', [verifyToken], sendMessage)
module.exports = router
