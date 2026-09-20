const jwt = require('jsonwebtoken');
const { ClientAccount } = require('@augnovo/db');
const { CLIENT_JWT_SECRET } = require('../config');

const clientProtect = async (req, res, next) => {
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) return res.status(401).json({ message: 'Client auth required' });
  try {
    const decoded = jwt.verify(auth.slice(7), CLIENT_JWT_SECRET, { algorithms: ['HS256'] });
    if (decoded.type !== 'client') return res.status(403).json({ message: 'Not a client token' });
    const client = await ClientAccount.findById(decoded.id).select('-password');
    if (!client || !client.isActive) return res.status(401).json({ message: 'Client account inactive' });
    req.client = client;
    next();
  } catch {
    res.status(401).json({ message: 'Invalid or expired token' });
  }
};

module.exports = { clientProtect };
