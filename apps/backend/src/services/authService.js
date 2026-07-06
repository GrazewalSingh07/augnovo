const jwt = require('jsonwebtoken');
const { User, Plan, Subscription } = require('@augnovo/db');
const { JWT_SECRET } = require('../config');

const signToken = (id) => jwt.sign({ id }, JWT_SECRET, { expiresIn: '30d' });

const register = async ({ name, email, phone, password }) => {
  if (await User.findOne({ email })) {
    const err = new Error('Email already registered');
    err.status = 400;
    throw err;
  }
  const user = await User.create({ name, email, phone: phone || '', password });

  // Auto-assign free plan
  const freePlan = await Plan.findOne({ isFree: true, isActive: true });
  if (freePlan) {
    await Subscription.create({ user: user._id, plan: freePlan._id, status: 'active' });
  }

  return {
    token: signToken(user._id),
    user: { id: user._id, name: user.name, email: user.email, phone: user.phone },
  };
};

const login = async ({ email, password }) => {
  const user = await User.findOne({ email });
  if (!user || !(await user.matchPassword(password))) {
    const err = new Error('Invalid credentials');
    err.status = 401;
    throw err;
  }
  return {
    token: signToken(user._id),
    user: { id: user._id, name: user.name, email: user.email, phone: user.phone },
  };
};

const getMe = async (userId) => {
  const user = await User.findById(userId).select('-password');
  if (!user) {
    const err = new Error('User not found');
    err.status = 404;
    throw err;
  }
  return { id: user._id, name: user.name, email: user.email, phone: user.phone };
};

const updateProfile = async (userId, { name, phone }) => {
  const user = await User.findById(userId);
  if (!user) {
    const err = new Error('User not found');
    err.status = 404;
    throw err;
  }
  if (name !== undefined) user.name = name;
  if (phone !== undefined) user.phone = phone;
  await user.save();
  return { id: user._id, name: user.name, email: user.email, phone: user.phone };
};

const changePassword = async (userId, { currentPassword, newPassword }) => {
  const user = await User.findById(userId);
  if (!user) {
    const err = new Error('User not found');
    err.status = 404;
    throw err;
  }
  const isMatch = await user.matchPassword(currentPassword);
  if (!isMatch) {
    const err = new Error('Current password is incorrect');
    err.status = 400;
    throw err;
  }
  user.password = newPassword;
  await user.save();
  return { message: 'Password updated successfully' };
};

module.exports = { register, login, getMe, updateProfile, changePassword };
