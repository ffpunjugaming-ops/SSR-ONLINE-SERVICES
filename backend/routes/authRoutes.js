const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { User } = require('../../database/models');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

function signSessionToken(user) {
  return jwt.sign(
    {
      userId: user._id,
      id: user._id,
      role: user.role,
      tokenVersion: Number(user.tokenVersion || 0)
    },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}

// Customer Sign Up
router.post('/signup', async (req, res) => {
  try {
    const { name, phone, email, password } = req.body;
    if (!name || !phone || !password) {
      return res.status(400).json({ error: 'Name, phone number, and password are required.' });
    }
    const cleanPhone = String(phone).trim();
    const existing = await User.findOne({ phone: cleanPhone });
    if (existing) {
      return res.status(409).json({ error: 'Phone number already registered. Please login.' });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name: name.trim(),
      phone: cleanPhone,
      email: (email || '').trim().toLowerCase(),
      passwordHash,
      role: 'customer',
      tokenVersion: 0
    });
    const token = signSessionToken(user);
    return res.json({
      token,
      user: { id: user._id, name: user.name, phone: user.phone, email: user.email, role: user.role }
    });
  } catch (err) {
    return res.status(500).json({ error: 'Signup failed.' });
  }
});

// Unified Login (Customer & Admin)
router.post('/login', async (req, res) => {
  try {
    const { identifier, phone, password } = req.body;
    const loginId = String(identifier || phone || '').trim();
    if (!loginId || !password) {
      return res.status(400).json({ error: 'Phone/Email and password are required.' });
    }
    const user = await User.findOne({
      $or: [{ phone: loginId }, { email: loginId.toLowerCase() }]
    });
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }
    const status = String(user.accountStatus || 'active').toLowerCase();
    if (status === 'blocked' || status === 'suspended') {
      return res.status(403).json({ error: 'Account is blocked. Contact support.' });
    }
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }
    const token = signSessionToken(user);
    return res.json({
      token,
      user: { id: user._id, name: user.name, phone: user.phone, email: user.email, role: user.role }
    });
  } catch (err) {
    return res.status(500).json({ error: 'Login failed.' });
  }
});

// Get Own Profile (Customer & Admin)
router.get('/profile', authMiddleware, async (req, res) => {
  return res.json({
    id: req.user._id,
    name: req.user.name,
    phone: req.user.phone,
    email: req.user.email || '',
    role: req.user.role,
    createdAt: req.user.createdAt
  });
});

// Update Own Profile (Name & Email)
router.put('/profile', authMiddleware, async (req, res) => {
  const { name, email } = req.body;
  if (name && name.trim()) req.user.name = name.trim();
  req.user.email = (email || '').trim().toLowerCase();
  await req.user.save();
  return res.json({
    message: 'Profile updated successfully!',
    user: {
      id: req.user._id,
      name: req.user.name,
      phone: req.user.phone,
      email: req.user.email,
      role: req.user.role
    }
  });
});

// Change Password (Customer & Admin)
router.put('/change-password', authMiddleware, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword || newPassword.length < 6) {
      return res.status(400).json({ error: 'Current password and a new password (min 6 chars) are required.' });
    }
    const ok = await bcrypt.compare(currentPassword, req.user.passwordHash);
    if (!ok) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }
    req.user.passwordHash = await bcrypt.hash(newPassword, 10);
    req.user.tokenVersion = Number(req.user.tokenVersion || 0) + 1;
    await req.user.save();
    return res.json({ message: 'Password updated successfully!' });
  } catch {
    return res.status(500).json({ error: 'Failed to update password.' });
  }
});

module.exports = router;