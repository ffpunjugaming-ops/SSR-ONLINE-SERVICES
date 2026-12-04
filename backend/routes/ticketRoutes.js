const express = require('express');
const crypto = require('crypto');
const { Ticket } = require('../../database/models');
const { authMiddleware, adminOnly } = require('../middleware/auth');

const router = express.Router();

// Customer: Raise a Complaint / Support Ticket
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { subject, message, uniqueAppId } = req.body;
    if (!subject || !String(subject).trim() || !message || !String(message).trim()) {
      return res.status(400).json({ error: 'Subject and complaint message are required.' });
    }

    const ticketId = 'TKT-' + crypto.randomInt(100000, 999999);
    const ticket = await Ticket.create({
      ticketId,
      userId: req.user._id,
      userName: req.user.name,
      userPhone: req.user.phone,
      uniqueAppId: String(uniqueAppId || '').trim(),
      subject: String(subject).trim(),
      message: String(message).trim(),
      status: 'Open'
    });

    res.json({ message: `Ticket ${ticketId} raised successfully!`, ticket });
  } catch (err) {
    res.status(500).json({ error: 'Failed to raise ticket.' });
  }
});

// Customer: View Own Tickets
router.get('/my', authMiddleware, async (req, res) => {
  try {
    const tickets = await Ticket.find({ userId: req.user._id }).sort({ createdAt: -1 });
    res.json({ tickets });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load your tickets.' });
  }
});

// Admin: View All Customer Tickets
router.get('/admin', authMiddleware, adminOnly, async (req, res) => {
  try {
    const tickets = await Ticket.find().sort({ createdAt: -1 });
    res.json({ tickets });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load customer tickets.' });
  }
});

// Admin: Update Ticket Status (Open / In Process / Completed) + Custom Message
router.put('/admin/:id', authMiddleware, adminOnly, async (req, res) => {
  try {
    const { status, adminReply } = req.body;
    const ticket = await Ticket.findById(req.params.id);
    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found.' });
    }

    if (['Open', 'In Process', 'Completed'].includes(status)) {
      ticket.status = status;
    }
    if (typeof adminReply === 'string') {
      ticket.adminReply = adminReply.trim();
    }

    await ticket.save();
    res.json({ message: `Ticket ${ticket.ticketId} updated to ${ticket.status}.`, ticket });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update ticket.' });
  }
});

module.exports = router;