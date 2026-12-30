const notFound = (req, res, next) => {
  res.status(404);
  next(new Error(`ბილიკი ვერ მოიძებნა - ${req.originalUrl}`));
};

const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || (res.statusCode === 200 ? 500 : res.statusCode);
  let message = err.message;

  // Mongoose bad ObjectId
  if (err.name === 'CastError' && err.kind === 'ObjectId') {
    statusCode = 404;
    message = 'რესურსი ვერ მოიძებნა';
  }

  if (err.name === 'ValidationError' || (err.name === 'CastError' && err.kind !== 'ObjectId')) {
    statusCode = 400;
    if (err.errors) message = Object.values(err.errors)[0]?.message || message;
  }

  // Mongoose duplicate key
  if (err.code === 11000) {
    statusCode = 400;
    const field = Object.keys(err.keyValue || {})[0];
    message = `მსგავსი მნიშვნელობა უკვე არსებობს${field ? ` ველისთვის: ${field}` : ''}`;
  }

  // შიდა შეცდომის დეტალები production-ში მხოლოდ ლოგში
  if (statusCode >= 500) {
    const { code } = err.details || {};
    if (code !== 'MAINTENANCE') console.error(err);
    // კოდიანი შეცდომის ტექსტი მომხმარებლისთვისაა დაწერილი
    if (process.env.NODE_ENV === 'production' && !code) message = 'სერვერის შეცდომა. სცადეთ მოგვიანებით.';
  }

  res.status(statusCode).json({
    message,
    // მანქანურად წასაკითხი დეტალები (მაგ. { code: 'RESEND_COOLDOWN', resendAvailableInSeconds })
    ...(err.details || {}),
    stack: process.env.NODE_ENV === 'production' ? undefined : err.stack,
  });
};

module.exports = { notFound, errorHandler };
