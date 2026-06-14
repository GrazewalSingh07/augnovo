const wrapController = (serviceName, handler) => async (req, res, next) => {
  try {
    await handler(req, res, next);
  } catch (error) {
    console.error(`[${serviceName}] Error:`, error.message);
    const status = error.status || 500;
    res.status(status).json({ message: error.message || 'Internal server error' });
  }
};

const requireFields = (body, fields, res) => {
  const missing = fields.filter(f => body[f] === undefined || body[f] === null || body[f] === '');
  if (missing.length > 0) {
    res.status(400).json({ message: `${missing.join(', ')} required` });
    return false;
  }
  return true;
};

module.exports = { wrapController, requireFields };
