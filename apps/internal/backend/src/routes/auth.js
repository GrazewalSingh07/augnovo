const express = require('express');
const jwt = require('jsonwebtoken');
const { JWT_SECRET, ADMINS } = require('../config');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.post('/login', (req, res) => {
  const { username, password } = req.body;
  const admin = ADMINS.find(a => a.username === username && a.password === password);
  if (!admin) return res.status(401).json({ message: 'Invalid credentials' });

  const token = jwt.sign({ id: admin.id, username: admin.username, name: admin.name }, JWT_SECRET, { expiresIn: '24h' });
  res.json({ token, admin: { id: admin.id, name: admin.name, username: admin.username } });
});

router.get('/me', protect, (req, res) => {
  res.json(req.admin);
});

module.exports = router;
