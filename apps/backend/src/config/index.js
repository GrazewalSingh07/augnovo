module.exports = {
  PORT: process.env.PORT || 4000,
  JWT_SECRET: process.env.JWT_SECRET,
  AI_SERVICE_URL: process.env.AI_SERVICE_URL || 'http://localhost:8000',
  DASHBOARD_URL: process.env.DASHBOARD_URL || 'http://localhost:3000',
};
