const { PlanLimitError } = require('../utils/errors');

const errorHandler = (err, req, res, next) => {
  if (err instanceof PlanLimitError) {
    return res.status(402).json(err.toResponse());
  }
  console.error(err.stack);
  res.status(err.status || 500).json({ message: err.message || 'Internal server error' });
};

module.exports = errorHandler;
