class AppError extends Error {
  constructor(statusCode, message, code = 'APP_ERROR', details = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

const badRequest = (msg, details = null, code = 'BAD_REQUEST') =>
  new AppError(400, msg, code, details);
const unauthorized = (msg = 'Authentication required', code = 'UNAUTHORIZED') =>
  new AppError(401, msg, code);
const forbidden = (msg = 'Access denied', code = 'FORBIDDEN', details = null) =>
  new AppError(403, msg, code, details);
const notFound = (msg = 'Resource not found', code = 'NOT_FOUND') =>
  new AppError(404, msg, code);
const conflict = (msg = 'Resource conflict', code = 'CONFLICT') =>
  new AppError(409, msg, code);
const serviceUnavailable = (msg = 'Service unavailable', code = 'SERVICE_UNAVAILABLE') =>
  new AppError(503, msg, code);

module.exports = {
  AppError,
  badRequest,
  unauthorized,
  forbidden,
  notFound,
  conflict,
  serviceUnavailable,
};
