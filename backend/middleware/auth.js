const jwt = require('jsonwebtoken');
const asyncHandler = require('express-async-handler');
const User = require('../models/User');

// პაროლის შეცვლის შემდეგ მანამდე გაცემული ტოკენები უქმდება
const loadTokenUser = async (token) => {
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  const user = await User.findById(decoded.id).select('-__v');
  if (!user || !user.isActive) return null;
  if (user.passwordChangedAt && decoded.iat * 1000 < user.passwordChangedAt.getTime() - 1000) return null;
  return user;
};

// იცავს route-ებს - მოითხოვს ვალიდურ JWT ტოკენს
const protect = asyncHandler(async (req, res, next) => {
  let token;

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  }

  if (!token) {
    res.status(401);
    throw new Error('არაავტორიზებული წვდომა - ტოკენი არ მოიძებნა');
  }

  try {
    const user = await loadTokenUser(token);

    if (!user) {
      res.status(401);
      throw new Error('მომხმარებელი ვერ მოიძებნა ან დეაქტივირებულია');
    }

    req.user = user;
    next();
  } catch (error) {
    res.status(401);
    throw new Error('არაავტორიზებული წვდომა - ტოკენი არავალიდურია');
  }
});

// არ მოითხოვს ტოკენს: თუ ვალიდური ტოკენი არსებობს, ავსებს req.user-ს, წინააღმდეგ შემთხვევაში აგრძელებს ანონიმურად
const optionalAuth = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const user = await loadTokenUser(authHeader.split(' ')[1]);
      if (user) req.user = user;
    } catch (error) {
      // არავალიდური ტოკენი — ვაგრძელებთ როგორც ანონიმური მომხმარებელი
    }
  }
  next();
});

module.exports = { protect, optionalAuth };
