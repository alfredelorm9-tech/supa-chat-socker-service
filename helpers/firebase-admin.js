var path = require("path");
const { GoogleAuth } = require('google-auth-library');
const axios = require('axios')
var admin = require("firebase-admin");
var serviceAccount = require(path.resolve(__dirname, "..", "configs", "firebase-admin-sdk"));
admin.initializeApp({
	credential: admin.credential.cert(serviceAccount),
});


async function generateBearerToken() {
	// Path to the service account key JSON file
	const serviceAccountPath = path.join(__dirname, "..", 'configs', 'firebase-admin-sdk.json'); // Adjust the path as needed

	// Initialize GoogleAuth with the service account key file
	const auth = new GoogleAuth({
		keyFile: serviceAccountPath,
		scopes: ['https://www.googleapis.com/auth/cloud-platform'], // Replace with your required scopes
	});

	// Obtain an Auth client
	const client = await auth.getClient();

	// Generate the Bearer token
	const accessToken = await client.getAccessToken();

	return accessToken.token; // Return the token value
}


const sendNotification = async (type, messages) => {

	if (messages.length) {
		try {
			generateBearerToken()
				.then(async (token) => {
					const headers = {
						Authorization: 'Bearer ' + token,
						'Content-Type': 'application/json',
					};
					const url = 'https://fcm.googleapis.com/v1/projects/supa-4a26a/messages:send';
					console.log(JSON.stringify(messages[0], null, 2))
					const response = await axios.post(url, messages[0], { headers });
					console.log('Notification sent successfully:');
				})
				.catch(err => {
					console.error('Error generating Bearer Token:', err);
				});
		} catch (e) {
			//console.log(e);
		}
	} else {
		//console.log(messages);
	}
};
const sendMulticast = async (messageTo) => {
	//console.log(messageTo);
	try {
		const sendNoti = await admin.messaging().sendMulticast(messageTo);
		if (sendNoti.failureCount) {
			console.log("Notification send failureCount: ", sendNoti.failureCount, JSON.stringify(sendNoti));
		} else {
			console.log("Notification send successCount: ", sendNoti.successCount, sendNoti);
		}
	} catch (e) {
		console.log(e);
	}
};
module.exports.sendNotification = sendNotification;
module.exports.sendMulticast = sendMulticast;
