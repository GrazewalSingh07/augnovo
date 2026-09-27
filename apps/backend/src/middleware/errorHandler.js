const multer = require('multer');
const { PlanLimitError } = require('../utils/errors');

// Human-readable messages for multer's built-in error codes. Multer's own
// messages ("Unexpected field") aren't useful for end users.
const MULTER_MESSAGES = {
  LIMIT_FILE_SIZE: 'File is too large. Maximum 50MB.',
  LIMIT_FILE_COUNT: 'Too many files uploaded.',
  LIMIT_UNEXPECTED_FILE: 'Unexpected file field. Use the upload button.',
  LIMIT_PART_COUNT: 'Too many form fields.',
  LIMIT_FIELD_KEY: 'Field name is too long.',
  LIMIT_FIELD_VALUE: 'Field value is too long.',
  LIMIT_FIELD_COUNT: 'Too many fields.',
};

const errorHandler = (err, req, res, next) => {
  // Entitlement / plan-limit errors surface as 402 with a structured body.
  if (err instanceof PlanLimitError) {
    return res.status(402).json(err.toResponse());
  }

  // Multer built-in errors (file too big, wrong field, etc.)
  if (err instanceof multer.MulterError) {
    return res.status(400).json({
      message: MULTER_MESSAGES[err.code] || err.message,
      code: err.code,
    });
  }

  // Multer fileFilter errors (thrown by cb(new Error(...))) — no MulterError
  // wrapper, just a plain Error. These are validation errors → 400 not 500.
  if (err.message && /supported|invalid|allowed/i.test(err.message) && !err.status) {
    return res.status(400).json({ message: err.message });
  }

  // Mongoose validation errors → 400 with the field messages joined
  if (err.name === 'ValidationError' && err.errors) {
    const msg = Object.values(err.errors).map((e) => e.message).join(', ');
    return res.status(400).json({ message: msg });
  }

  // Duplicate-key errors (unique index violation)
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    return res.status(409).json({ message: `${field} already exists` });
  }

  // Log 500s server-side (with stack) but never leak internals to the client —
  // unexpected errors carry provider/library messages (SMTP logins, driver
  // errors) that mean nothing to users and can reveal infrastructure details.
  const status = err.status || 500;
  if (status >= 500) {
    console.error(err.stack);
    return res.status(status).json({ message: 'Something went wrong. Please try again.' });
  }
  res.status(status).json({
    message: err.message || 'Something went wrong. Please try again.',
    // Machine-readable reason for the dashboard (e.g. PAID_PLAN_REQUIRED)
    ...(typeof err.code === 'string' ? { code: err.code } : {}),
    ...(typeof err.requiredPlan === 'string' ? { requiredPlan: err.requiredPlan } : {}),
    ...(typeof err.setupUrl === 'string' ? { setupUrl: err.setupUrl } : {}),
  });
};

module.exports = errorHandler;
