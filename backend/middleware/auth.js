const jwt = require('jsonwebtoken');
const { User } = require('../../database/models');

async function authMiddleware(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized. Please login.' });
  }
  try {
    const token = header.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id);
    if (!user || user.accountStatus === 'blocked' || user.tokenVersion !== decoded.tokenVersion) {
      return res.status(401).json({ error: 'Session expired or account blocked.' });
    }
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Session expired (30 mins). Please login again.' });
  }
}

function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required.' });
  next();
}

module.exports = { authMiddleware, adminOnly };