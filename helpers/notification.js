const User = require("../models/user.model");
const Notification = require("../models/notification.model");

var exportFuns = {};

exportFuns.create = async function (createPattern, isNotiAllowedKey = "", isScheduled = false) {
  let findPattern = { _id: createPattern.userId };
  let userData = await User.findOne(findPattern);

  if (userData) {
    let isNotificatonEnabled = false;

    if (userData.notificationSetting.receiveNotification && userData.notificationSetting[isNotiAllowedKey]) {
      isNotificatonEnabled = true;
    }
	
        
    if (isNotificatonEnabled === true) 
     await Notification.create(createPattern)

  }
};

exportFuns.sendForAndriodIos = (messagePattern) => {
  fcm.send(messagePattern, function (err, response) {
    if (err) {
      console.log("===============>", err);
    } else {
      console.log("Successfully sent with response:=========> ", response);
    }
  });
};


module.exports = exportFuns;