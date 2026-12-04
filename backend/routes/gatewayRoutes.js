const express = require('express');
const crypto = require('crypto');
const { Application } = require('../../database/models');
const { createZipAndClearCustomerFiles } = require('../utils/bundleHelper');

const router = express.Router();

// Check Payment Status by Order ID (Polled by Customer QR Modal)
router.get('/status/:orderId', async (req, res) => {
  const app = await Application.findOne({ orderId: req.params.orderId });
  if (!app) return res.status(404).json({ error: 'Order not found.' });
  res.json({
    orderId: app.orderId,
    uniqueAppId: app.uniqueAppId,
    paymentStatus: app.paymentStatus,
    status: app.status,
    zipFilename: app.zipFilename
  });
});

// Test-Mode Auto Payment Simulator -> Zips Files & Deletes Raw Customer Data
router.post('/simulate-pay/:orderId', async (req, res) => {
  const app = await Application.findOne({ orderId: req.params.orderId });
  if (!app) return res.status(404).json({ error: 'Order not found.' });

  app.paymentStatus = 'Paid';
  app.status = 'Pending';
  app.txnRef = app.txnRef || ('SIM-' + crypto.randomInt(100000, 999999));
  await app.save();

  await createZipAndClearCustomerFiles(app);

  res.json({
    message: 'Payment confirmed! Files zipped and moved to Admin Dashboard.',
    uniqueAppId: app.uniqueAppId,
    zipFilename: app.zipFilename
  });
});

// Live Gateway / UPI Webhook -> Zips Files & Deletes Raw Customer Data
router.post('/webhook', async (req, res) => {
  try {
    const sig = req.headers['x-gateway-signature'] || req.headers['x-razorpay-signature'];
    const secret = process.env.GATEWAY_WEBHOOK_SECRET || '';
    if (secret && sig) {
      const expected = crypto.createHmac('sha256', secret).update(JSON.stringify(req.body)).digest('hex');
      if (sig !== expected) {
        return res.status(401).json({ error: 'Invalid webhook signature.' });
      }
    }

    const orderId = req.body.orderId || req.body.payload?.payment?.entity?.notes?.orderId;
    const txnRef = req.body.txnRef || req.body.payload?.payment?.entity?.id || ('TXN-' + Date.now());
    if (!orderId) return res.status(400).json({ error: 'Missing orderId in webhook payload.' });

    const app = await Application.findOne({ orderId });
    if (!app) return res.status(404).json({ error: 'Application not found for orderId.' });

    if (app.paymentStatus !== 'Paid') {
      app.paymentStatus = 'Paid';
      app.status = 'Pending';
      app.txnRef = txnRef;
      await app.save();
      await createZipAndClearCustomerFiles(app);
    }

    res.json({ ok: true, uniqueAppId: app.uniqueAppId });
  } catch {
    res.status(500).json({ error: 'Webhook processing failed.' });
  }
});

module.exports = router;