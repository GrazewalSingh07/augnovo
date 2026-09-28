const jwt = require('jsonwebtoken');
const { ClientAccount } = require('@augnovo/db');
const { CLIENT_JWT_SECRET } = require('../config');

// Resolve the client account from a Bearer token, or null if the request
// carries no valid client credentials. Never rejects — used both by
// clientProtect and by routes that serve a reduced payload to anonymous
// viewers (the portal login screen).
const tryClientAuth = async (req) => {
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) return null;
  try {
    const decoded = jwt.verify(auth.slice(7), CLIENT_JWT_SECRET, { algorithms: ['HS256'] });
    if (decoded.type !== 'client') return null;
    const client = await ClientAccount.findById(decoded.id).select('-password');
    if (!client || !client.isActive) return null;
    if (client.passwordChangedAt && decoded.iat && decoded.iat * 1000 < new Date(client.passwordChangedAt).getTime() - 1000) return null;
    return client;
  } catch {
    return null;
  }
};

const clientProtect = async (req, res, next) => {
  if (!req.headers.authorization?.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Client auth required' });
  }
  const client = await tryClientAuth(req);
  if (!client) return res.status(401).json({ message: 'Invalid or expired token' });
  req.client = client;
  next();
};

module.exports = { clientProtect, tryClientAuth };
