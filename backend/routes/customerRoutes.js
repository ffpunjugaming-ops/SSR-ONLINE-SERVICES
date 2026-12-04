const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const { Application, Settings, DiscountVoucher } = require('../../database/models');
const { authMiddleware } = require('../middleware/auth');
const { generateUniqueAppId, buildDynamicUpiPayload } = require('../../gateway/upiGateway');
const { createZipAndClearCustomerFiles } = require('../utils/bundleHelper');

const router = express.Router();
const uploadDir = path.join(__dirname, '../uploads');
const servicesDir = path.join(__dirname, '../../services');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => cb(null, `${Date.now()}-${file.originalname.replace(/\s+/g, '_')}`)
});
const upload = multer({ storage });

const DEFAULT_PAN_FIELDS = [
  { name: 'aadhaar_front', label: '1. Aadhaar Card Front', type: 'file', required: true, allow_camera: true },
  { name: 'aadhaar_back', label: '2. Aadhaar Card Back', type: 'file', required: true, allow_camera: true },
  { name: 'photo', label: '3. Passport Photo', type: 'file', required: true, allow_camera: true },
  { name: 'signature', label: '4. Signature', type: 'file', required: true, allow_camera: true },
  { name: 'fatherName', label: '5. Full Name of Father', type: 'text', required: true },
  { name: 'motherName', label: '6. Full Name of Mother', type: 'text', required: true },
  { name: 'phone', label: '7. Phone Number (10-digit)', type: 'tel', required: true, pattern: '^[0-9]{10}$' },
  { name: 'email', label: '8. Email ID (Optional)', type: 'email', required: false },
  {
    name: 'dobProofType',
    label: '9. Date of Birth Proof Type',
    type: 'select',
    required: true,
    options: ['Date of Birth Certificate', 'SSC Marks Memo', 'Ayushman Bharat Card (Health Card)', 'Voter ID', 'Others']
  },
  { name: 'dob_proof', label: 'Upload Date of Birth Proof', type: 'file', required: true, allow_camera: true }
];

function loadServiceConfig(slug, settings) {
  const cfgPath = path.join(servicesDir, slug, 'config.json');
  if (!fs.existsSync(cfgPath)) return null;
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  const fields = Array.isArray(cfg.fields) && cfg.fields.length > 0
    ? cfg.fields
    : (slug === 'pan-card' ? DEFAULT_PAN_FIELDS : []);
  return {
    serviceId: cfg.serviceId || `SRV-${slug.toUpperCase()}`,
    serviceName: cfg.serviceName || cfg.service_name || slug,
    folder_slug: slug,
    prefix: cfg.prefix || cfg.id_prefix || slug.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 6),
    service_fee: cfg.service_fee ?? (slug === 'pan-card' ? (settings?.panFee || 150) : 100),
    payment_enabled: cfg.payment_enabled !== false,
    is_active: cfg.is_active !== false,
    description: cfg.description || '',
    fields
  };
}

// Get Public Settings
router.get('/settings', authMiddleware, async (req, res) => {
  const settings = await Settings.findOne();
  res.json(settings || {});
});

// List All Active Services
router.get('/services', authMiddleware, async (req, res) => {
  const settings = await Settings.findOne();
  const list = [];
  if (fs.existsSync(servicesDir)) {
    for (const folder of fs.readdirSync(servicesDir)) {
      const cfg = loadServiceConfig(folder, settings);
      if (cfg && cfg.is_active) list.push(cfg);
    }
  }
  res.json({ services: list });
});

// Get Single Service Config by Slug
router.get('/services/:slug', authMiddleware, async (req, res) => {
  const settings = await Settings.findOne();
  const cfg = loadServiceConfig(req.params.slug, settings);
  if (!cfg || !cfg.is_active) return res.status(404).json({ error: 'Service not found or inactive.' });
  res.json({ service: cfg });
});

// Submit Any Dynamic Service Application -> Applies Voucher & Returns Dynamic UPI QR Payload
router.post('/apply', authMiddleware, upload.any(), async (req, res) => {
  try {
    const settings = await Settings.findOne();
    const slug = req.body.serviceSlug || 'pan-card';
    const svc = loadServiceConfig(slug, settings);
    if (!svc) return res.status(404).json({ error: 'Selected service not found.' });

    const originalFee = Number(svc.service_fee || 0);
    let finalFee = originalFee;
    let discountAmount = 0;
    let appliedVoucher = null;
    const rawVoucherCode = String(req.body.voucherCode || '').trim().toUpperCase();

    if (rawVoucherCode && svc.payment_enabled) {
      const voucher = await DiscountVoucher.findOne({
        code: rawVoucherCode,
        userId: req.user._id,
        isUsed: false
      });

      if (!voucher) {
        return res.status(400).json({ error: 'Invalid or already used voucher code for your account.' });
      }

      if (voucher.serviceSlug !== 'ALL' && voucher.serviceSlug !== slug) {
        return res.status(400).json({
          error: `Voucher ${voucher.code} applies only to service "${voucher.serviceSlug}", not "${slug}".`
        });
      }

      discountAmount = voucher.discountType === 'percent'
        ? Math.round((originalFee * Number(voucher.discountValue)) / 100)
        : Number(voucher.discountValue);

      discountAmount = Math.min(originalFee, Math.max(0, discountAmount));
      finalFee = Math.max(1, originalFee - discountAmount);
      appliedVoucher = voucher;
    }

    const uniqueAppId = await generateUniqueAppId(svc.prefix, Application);
    const files = (req.files || []).map((f) => ({
      field: f.fieldname,
      filename: f.filename,
      path: f.path,
      size: f.size
    }));
    const storageBytes = files.reduce((sum, f) => sum + f.size, 0);

    const formData = { ...req.body };
    delete formData.serviceSlug;
    delete formData.voucherCode;

    const qr = buildDynamicUpiPayload({
      upiId: settings?.merchantUpi,
      merchantName: settings?.merchantName,
      amount: finalFee,
      serviceId: svc.serviceId,
      uniqueAppId
    });

    const app = await Application.create({
      uniqueAppId,
      userId: req.user._id,
      userName: req.user.name,
      serviceId: svc.serviceId,
      serviceName: svc.serviceName,
      formData,
      files,
      storageBytes,
      orderId: qr.orderId,
      txnRef: qr.txnRef,
      paymentDescription: qr.description,
      originalFee,
      discountCode: appliedVoucher ? appliedVoucher.code : '',
      discountAmount,
      paymentAmount: finalFee,
      paymentStatus: svc.payment_enabled ? 'Unpaid' : 'Paid',
      status: svc.payment_enabled ? 'Draft' : 'Pending'
    });

    if (appliedVoucher) {
      appliedVoucher.isUsed = true;
      appliedVoucher.usedAt = new Date();
      appliedVoucher.usedOnAppId = uniqueAppId;
      await appliedVoucher.save();
    }

    if (!svc.payment_enabled) {
      await createZipAndClearCustomerFiles(app);
    }

    res.json({
      applicationId: app._id,
      uniqueAppId,
      ...qr,
      originalFee,
      discountCode: appliedVoucher ? appliedVoucher.code : '',
      discountAmount,
      amount: finalFee,
      paymentRequired: svc.payment_enabled,
      testMode: settings?.testMode !== false
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to submit application.' });
  }
});

// Get Customer's Paid Applications (Status & Tracking Only)
router.get('/applications', authMiddleware, async (req, res) => {
  const apps = await Application.find(
    { userId: req.user._id, paymentStatus: 'Paid' },
    'uniqueAppId serviceName status officialAppNo trackingLink reuploadReason customerDataCleared createdAt'
  ).sort({ createdAt: -1 });
  res.json(apps);
});

// Re-upload Flagged Documents
router.post('/reupload/:id', authMiddleware, upload.any(), async (req, res) => {
  const app = await Application.findOne({ _id: req.params.id, userId: req.user._id });
  if (!app || app.status !== 'Re-upload Required') return res.status(400).json({ error: 'Not eligible for re-upload.' });
  const newFiles = (req.files || []).map((f) => ({
    field: f.fieldname,
    filename: f.filename,
    path: f.path,
    size: f.size
  }));
  app.files = newFiles;
  app.storageBytes = newFiles.reduce((s, f) => s + f.size, 0);
  app.customerDataCleared = false;
  app.status = 'Pending';
  app.reuploadReason = '';
  app.isReuploaded = true;
  await app.save();
  await createZipAndClearCustomerFiles(app);
  res.json({ message: 'Documents re-uploaded, zipped for Admin, and sent back to Admin To-Do List.' });
});

module.exports = router;