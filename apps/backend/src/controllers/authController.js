const { wrapController, requireFields } = require('../utils/controllerWrapper');
const authService = require('../services/authService');

const register = wrapController('auth', async (req, res) => {
  if (!requireFields(req.body, ['name', 'email', 'password'], res)) return;
  const result = await authService.register(req.body);
  res.status(201).json(result);
});

const login = wrapController('auth', async (req, res) => {
  if (!requireFields(req.body, ['email', 'password'], res)) return;
  const result = await authService.login(req.body);
  res.json(result);
});

const getMe = wrapController('auth', async (req, res) => {
  const user = await authService.getMe(req.user._id);
  res.json(user);
});

module.exports = { register, login, getMe };
