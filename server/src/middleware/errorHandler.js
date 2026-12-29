const logger = require('../config/logger');
const { ZodError } = require('zod');
const { AppError } = require('../utils/errors');

function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `Cannot ${req.method} ${req.originalUrl}`,
    },
    requestId: req.requestId,
  });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || 500;
  let code = err.code || 'INTERNAL_ERROR';
  let message = err.message || 'An unexpected error occurred';
  let details = err.details || null;

  if (err instanceof ZodError) {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = 'Invalid request data';
    details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
  } else if (err.name === 'SequelizeUniqueConstraintError') {
    statusCode = 409;
    code = 'DUPLICATE_RESOURCE';
    message = 'A resource with this unique identifier already exists';
  } else if (err.name === 'SequelizeValidationError') {
    statusCode = 400;
    code = 'DB_VALIDATION_ERROR';
    message = err.errors.map((e) => e.message).join('; ');
  } else if (err.code === 'SANDBOX_COMMAND_REJECTED') {
    statusCode = 403;
    code = 'SANDBOX_COMMAND_REJECTED';
  } else if (!(err instanceof AppError) && statusCode >= 500) {
    logger.error('Unhandled server error', {
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl,
      error: err.message,
      stack: err.stack,
    });
    if (process.env.NODE_ENV === 'production') {
      message = 'Internal server error';
    }
  }

  res.status(statusCode).json({
    success: false,
    error: { code, message, ...(details ? { details } : {}) },
    requestId: req.requestId,
  });
}

module.exports = { notFoundHandler, errorHandler };
