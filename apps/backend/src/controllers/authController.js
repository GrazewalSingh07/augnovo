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

const updateProfile = wrapController('auth', async (req, res) => {
  const result = await authService.updateProfile(req.user._id, req.body);
  res.json(result);
});

const changePassword = wrapController('auth', async (req, res) => {
  if (!requireFields(req.body, ['currentPassword', 'newPassword'], res)) return;
  const result = await authService.changePassword(req.user._id, req.body);
  res.json(result);
});

module.exports = { register, login, getMe, updateProfile, changePassword };
