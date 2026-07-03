module.exports = (err, _req, res, _next) => {
  console.error(err.stack || err.message);
  res.status(err.status || 500).json({ message: err.message || 'Internal server error' });
};
