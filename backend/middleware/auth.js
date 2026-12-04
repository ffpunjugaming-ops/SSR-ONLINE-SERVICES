const jwt = require('jsonwebtoken');
const { User } = require('../../database/models');

async function authMiddleware(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized. Please login.' });
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    return res.status(500).json({ error: 'Server JWT_SECRET is not configured.' });
  }

  try {
    const token = header.split(' ')[1].trim();
    const decoded = jwt.verify(token, secret);
    const userId = decoded.userId || decoded.id;
    const user = await User.findById(userId);

    if (!user) {
      return res.status(401).json({ error: 'Account not found. Please login again.' });
    }

    const status = String(user.accountStatus || 'active').toLowerCase();
    if (status === 'blocked' || status === 'suspended') {
      return res.status(403).json({ error: 'Your account is blocked or suspended.' });
    }

    const dbTokenVersion = Number(user.tokenVersion || 0);
    const jwtTokenVersion = Number(decoded.tokenVersion || 0);
    if (dbTokenVersion !== jwtTokenVersion) {
      return res.status(401).json({ error: 'Session expired. Please login again.' });
    }

    req.user = user;
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Session expired (30 mins). Please login again.' });
  }
}

function adminOnly(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  return next();
}

module.exports = { authMiddleware, adminOnly };