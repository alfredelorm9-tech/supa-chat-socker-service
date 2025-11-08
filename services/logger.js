const fs = require('graceful-fs');
const util = require('util');


const logger = (e) => {
	return;
	try {

		const date 			= 		new Date();
		let day 			= 		date.getDate();
		let month 			= 		date.getMonth() + 1;
		let year 			= 		date.getFullYear();
		let currentDate 	= 		`${year}_${month}_${day}`;

		const hours = String(date.getHours()).padStart(2, '0');
		const minutes = String(date.getMinutes()).padStart(2, '0');
		const seconds = String(date.getSeconds()).padStart(2, '0');

		const ErrorLog 		= 		fs.createWriteStream('./logs/' + currentDate+'.log', {flags : 'a'});

		ErrorLog.write(util.format(e) + " "+currentDate + "_"+ hours + "_"+ minutes + "_"+ seconds + ' \n');
		ErrorLog.write('\n \n \n');
		ErrorLog.end();
	} catch (error) {

		//console.log(error);
	}
}

module.exports = {logger}