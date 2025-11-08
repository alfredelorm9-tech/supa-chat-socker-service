module.exports = {
  responseData: (message = "", result = {}, req, success, msg) => {
    const language = req.headers["language"] ? req.headers["language"] : "en";
    var response = {};
    response.success = success;
    response.message = message;
    response.results = result;
    if(msg) {
      response.message = message
    }
    return response;
  }
};