const jwt = require('jsonwebtoken');
const { User } = require('@augnovo/db');
const { JWT_SECRET } = require('../config');

const protect = async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return res.status(401).json({ message: 'Not authorized' });
  try {
    const token = header.split(' ')[1];
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    req.user = await User.findById(decoded.id).select('-password');
    if (!req.user || req.user.deletedAt) return res.status(401).json({ message: 'User not found' });
    // Deactivated owners get nothing from the API until they log in again,
    // which is what reactivates the account (authService.login).
    if (req.user.deactivatedAt) return res.status(401).json({ message: 'This account is deactivated. Log in again to reactivate it.' });
    // Tokens issued before the last password change are revoked
    if (req.user.passwordChangedAt && decoded.iat
        && decoded.iat * 1000 < new Date(req.user.passwordChangedAt).getTime()) {
      return res.status(401).json({ message: 'Session expired — please log in again' });
    }
    next();
  } catch {
    res.status(401).json({ message: 'Invalid token' });
  }
};

module.exports = { protect };
