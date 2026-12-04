const express = require('express');
const { User, DiscountVoucher } = require('../../database/models');
const { authMiddleware, adminOnly } = require('../middleware/auth');

const router = express.Router();
router.use(authMiddleware, adminOnly);

// List All Customers + Their Discount Vouchers
router.get('/customers', async (req, res) => {
  try {
    const search = String(req.query.search || '').trim().toLowerCase();
    let customers = await User.find({ role: 'customer' }, '-passwordHash').sort({ createdAt: -1 });

    if (search) {
      customers = customers.filter(
        (c) =>
          (c.name || '').toLowerCase().includes(search) ||
          (c.phone || '').toLowerCase().includes(search) ||
          (c.email || '').toLowerCase().includes(search)
      );
    }

    const vouchers = await DiscountVoucher.find().populate('userId', 'name phone').sort({ createdAt: -1 });

    res.json({ customers, vouchers });
  } catch {
    res.status(500).json({ error: 'Failed to load customers.' });
  }
});

// Suspend or Unsuspend Customer Account
router.put('/customers/:id/status', async (req, res) => {
  try {
    const { action, accountStatus } = req.body;
    const targetStatus =
      accountStatus === 'blocked' || accountStatus === 'active'
        ? accountStatus
        : action === 'suspend'
          ? 'blocked'
          : 'active';

    const customer = await User.findOne({ _id: req.params.id, role: 'customer' });
    if (!customer) return res.status(404).json({ error: 'Customer not found.' });

    customer.accountStatus = targetStatus;
    if (targetStatus === 'blocked') {
      customer.tokenVersion = (customer.tokenVersion || 0) + 1;
    }
    await customer.save();

    res.json({
      message: targetStatus === 'blocked'
        ? `${customer.name} (${customer.phone}) has been suspended.`
        : `${customer.name} (${customer.phone}) has been unsuspended.`,
      customer
    });
  } catch {
    res.status(500).json({ error: 'Failed to update customer status.' });
  }
});

// Update Customer Profile Details (Name, Email, Mobile Number)
router.put('/customers/:id/profile', async (req, res) => {
  try {
    const { name, phone, email } = req.body;
    const customer = await User.findOne({ _id: req.params.id, role: 'customer' });
    if (!customer) return res.status(404).json({ error: 'Customer not found.' });

    if (name && name.trim()) customer.name = name.trim();
    if (email !== undefined) customer.email = String(email || '').trim().toLowerCase();

    if (phone && String(phone).trim() !== customer.phone) {
      const cleanPhone = String(phone).trim();
      const duplicate = await User.findOne({ phone: cleanPhone, _id: { $ne: customer._id } });
      if (duplicate) {
        return res.status(409).json({ error: 'Mobile number is already registered with another account.' });
      }
      customer.phone = cleanPhone;
    }

    await customer.save();
    res.json({
      message: 'Customer profile and mobile number updated!',
      customer: {
        _id: customer._id,
        name: customer.name,
        phone: customer.phone,
        email: customer.email,
        accountStatus: customer.accountStatus
      }
    });
  } catch {
    res.status(500).json({ error: 'Failed to update customer profile.' });
  }
});

// Create Customer- & Service-Specific Discount Voucher
router.post('/vouchers', async (req, res) => {
  try {
    const { code, userId, serviceSlug, discountType, discountValue } = req.body;
    if (!code || !userId || !discountValue || Number(discountValue) <= 0) {
      return res.status(400).json({ error: 'Voucher code, customer, and valid discount value are required.' });
    }

    const customer = await User.findOne({ _id: userId, role: 'customer' });
    if (!customer) return res.status(404).json({ error: 'Selected customer does not exist.' });

    const cleanCode = String(code).trim().toUpperCase().replace(/\s+/g, '');
    const existing = await DiscountVoucher.findOne({ code: cleanCode });
    if (existing) {
      return res.status(409).json({ error: `Voucher code ${cleanCode} already exists.` });
    }

    const voucher = await DiscountVoucher.create({
      code: cleanCode,
      userId: customer._id,
      serviceSlug: (serviceSlug || 'ALL').trim(),
      discountType: discountType === 'percent' ? 'percent' : 'flat',
      discountValue: Number(discountValue)
    });

    res.json({
      message: `Discount voucher ${voucher.code} created for ${customer.name} (${voucher.serviceSlug}).`,
      voucher
    });
  } catch {
    res.status(500).json({ error: 'Failed to create discount voucher.' });
  }
});

// Delete Unused Discount Voucher
router.delete('/vouchers/:id', async (req, res) => {
  try {
    await DiscountVoucher.findByIdAndDelete(req.params.id);
    res.json({ message: 'Voucher removed.' });
  } catch {
    res.status(500).json({ error: 'Failed to remove voucher.' });
  }
});

module.exports = router;