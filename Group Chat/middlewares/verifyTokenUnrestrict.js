const jwt = require('jsonwebtoken');
const { responseData } = require("../helpers/responseData");
const { isEmpty } = require('lodash')
const Admin = require("../models/admin.model");
const User = require('../models/user.model');

exports.verifyTokenUnRestrict = async (req, res, next) => {
  try {
    const token = getTokenFromHeaders(req);

    if (!token) {
      return next();
    }

    const user = await verifyJwtToken(token);

    if (!user) {
      return res.status(401).json({ success: false, message: "Token is expired", data: {} });
    }

    req.user = user

    if (user.role === "admin" || user.role === "subadmin") {
      const adminAuthorized = await checkAdminAuthorization(user);
      if (!adminAuthorized) {
        return res.status(409).json(responseData("UNAUTHENTICATED", {}, req, false));
      }
    } else if (user.role === "user") {
      const userAuthorized = await checkUserAuthorization(user);
      if (!userAuthorized) {
        return res.status(409).json(responseData("UNAUTHENTICATED", {}, req, false));
      }
    }

    next();
  } catch (error) {
    return res.json(responseData("NOT_AUTHORIZED", {}, req, false));
  }
};

const getTokenFromHeaders = (req) => {
  if (req.headers["authorization"] && req.headers["authorization"].startsWith("Bearer")) {
    return req.headers["authorization"].split(" ")[1];
  }
  return null;
};

const verifyJwtToken = (token) => {
  return new Promise((resolve, reject) => {
    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
      if (err) {
        resolve(null);
      } else {
        resolve(user);
      }
    });
  });
};

const checkAdminAuthorization = async (user) => {
  const admin_data = await Admin.findOne({ _id: user._id, status: 'active' });
  return !isEmpty(admin_data);
};

const checkUserAuthorization = async (user) => {
  const user_data = await User.findOne({ _id: user._id, status: 'active', forceLogout: false });
  return !isEmpty(user_data);
};