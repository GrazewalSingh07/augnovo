const jwt = require('jsonwebtoken');
const { JWT_SECRET, ADMINS } = require('../config');

const protect = (req, res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return res.status(401).json({ message: 'Unauthorized' });

  try {
    const decoded = jwt.verify(header.split(' ')[1], JWT_SECRET, { algorithms: ['HS256'] });
    // The token must correspond to a currently configured admin — a stale or
    // forged payload with an unknown id is rejected even if the signature holds.
    const admin = ADMINS.find((a) => a.id === decoded.id && a.username === decoded.username);
    if (!admin) return res.status(401).json({ message: 'Unauthorized' });
    req.admin = { id: admin.id, username: admin.username, name: admin.name };
    next();
  } catch {
    res.status(401).json({ message: 'Invalid token' });
  }
};

module.exports = { protect };
