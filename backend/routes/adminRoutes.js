const express = require('express');
const fs = require('fs');
const path = require('path');
const { Application, Settings } = require('../../database/models');
const { authMiddleware, adminOnly } = require('../middleware/auth');
const { createZipAndClearCustomerFiles } = require('../utils/bundleHelper');

const router = express.Router();
const servicesDir = path.join(__dirname, '../../services');

// Allow ?token=... query param for direct ZIP / Image / PDF links from admin.js
async function adminAuthWithQuery(req, res, next) {
  if (!req.headers.authorization && req.query.token) {
    req.headers.authorization = `Bearer ${req.query.token}`;
  }
  return authMiddleware(req, res, () => adminOnly(req, res, next));
}

router.use(adminAuthWithQuery);

// 1. Dashboard Stats & Live To-Do Badge
router.get('/stats', async (req, res) => {
  const paidApps = await Application.find({ paymentStatus: 'Paid' });
  const todo_count = paidApps.filter((a) => a.status === 'Pending').length;
  const applied_count = paidApps.filter((a) => a.status === 'Applied').length;
  const completed_count = paidApps.filter((a) => a.status === 'Completed').length;
  const total_revenue = paidApps.reduce((sum, a) => sum + Number(a.paymentAmount || 0), 0);

  res.json({
    stats: {
      todo_count,
      total_applications: paidApps.length,
      applied_count,
      completed_count,
      total_revenue
    }
  });
});

// 2. Admin To-Do Queue (FIFO - Oldest Pending First)
router.get('/todo', async (req, res) => {
  const apps = await Application.find({ paymentStatus: 'Paid', status: 'Pending' })
    .populate('userId', 'name phone')
    .sort({ createdAt: 1 });

  res.json({
    applications: apps.map(formatAppForAdmin)
  });
});

// 3. All Paid Applications (with Search, Status & Service Filters)
router.get('/applications', async (req, res) => {
  const { search = '', status = 'All', service = 'All' } = req.query;
  const query = { paymentStatus: 'Paid' };
  if (status && status !== 'All') query.status = status;
  if (service && service !== 'All') query.serviceId = service;

  let apps = await Application.find(query).populate('userId', 'name phone').sort({ createdAt: -1 });

  if (search.trim()) {
    const q = search.trim().toLowerCase();
    apps = apps.filter(
      (a) =>
        (a.uniqueAppId || '').toLowerCase().includes(q) ||
        (a.userName || '').toLowerCase().includes(q) ||
        (a.userId?.phone || '').includes(q) ||
        (a.orderId || '').toLowerCase().includes(q) ||
        (a.txnRef || '').toLowerCase().includes(q)
    );
  }

  res.json({ applications: apps.map(formatAppForAdmin) });
});

// 4. Inspect Single Application by Unique App ID (Admin Only)
router.get('/applications/:uniqueAppId', async (req, res) => {
  const app = await Application.findOne({ uniqueAppId: req.params.uniqueAppId }).populate('userId', 'name phone');
  if (!app) return res.status(404).json({ error: 'Application not found' });
  res.json({ application: formatAppForAdmin(app) });
});

// 5. Preview / Download Individual Uploaded File (if any remain)
router.get('/applications/:uniqueAppId/files/:storedName', async (req, res) => {
  const app = await Application.findOne({ uniqueAppId: req.params.uniqueAppId });
  if (!app) return res.status(404).json({ error: 'Application not found' });

  const file = (app.files || []).find((f) => f.filename === req.params.storedName);
  if (!file || !fs.existsSync(file.path)) return res.status(404).json({ error: 'File already bundled into ZIP' });

  if (req.query.download === '1') {
    return res.download(file.path, file.filename);
  }
  res.sendFile(path.resolve(file.path));
});

// 6. Admin-Only ZIP Bundle Download (Auto-Status Pending -> Applied)
router.get('/applications/:uniqueAppId/download-zip', async (req, res) => {
  const app = await Application.findOne({ uniqueAppId: req.params.uniqueAppId });
  if (!app) return res.status(404).json({ error: 'Application not found' });

  if (!app.zipPath || !fs.existsSync(app.zipPath)) {
    await createZipAndClearCustomerFiles(app);
  }

  if (app.status === 'Pending') {
    app.status = 'Applied';
    app.isLocked = true;
    app.isReuploaded = false;
    await app.save();
  }

  res.download(app.zipPath, `${app.uniqueAppId}.zip`);
});

// 7. Update Tracking & Mark Completed
router.put('/applications/:uniqueAppId/complete', async (req, res) => {
  const { application_number, tracking_dob, tracking_link } = req.body;
  const app = await Application.findOne({ uniqueAppId: req.params.uniqueAppId });
  if (!app) return res.status(404).json({ error: 'Application not found' });

  app.officialAppNo = application_number;
  app.trackingDob = tracking_dob;
  app.trackingLink = tracking_link;
  app.status = 'Completed';
  await app.save();
  res.json({ message: 'Application marked as Completed!' });
});

// 8. Request Re-upload with Description
router.post('/applications/:uniqueAppId/request-reupload', async (req, res) => {
  const app = await Application.findOne({ uniqueAppId: req.params.uniqueAppId });
  if (!app) return res.status(404).json({ error: 'Application not found' });

  app.status = 'Re-upload Required';
  app.reuploadReason = req.body.reason || 'Please re-upload clear documents.';
  await app.save();
  res.json({ message: 'Re-upload requested.' });
});

// 9. Folder-Based Service Manager (List, Create, Quick Toggle & Full Edit)
router.get('/services', async (req, res) => {
  const settings = await Settings.findOne();
  const list = [];
  if (fs.existsSync(servicesDir)) {
    for (const folder of fs.readdirSync(servicesDir)) {
      const cfgPath = path.join(servicesDir, folder, 'config.json');
      if (fs.existsSync(cfgPath)) {
        const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
        list.push({
          service_name: cfg.serviceName || cfg.service_name || folder,
          folder_slug: folder,
          id_prefix: cfg.prefix || cfg.id_prefix || folder.toUpperCase().slice(0, 3),
          service_fee: cfg.service_fee ?? (folder === 'pan-card' ? (settings?.panFee || 150) : 100),
          estimated_time: cfg.estimated_time || '3 - 5 Working Days',
          description: cfg.description || '',
          payment_enabled: cfg.payment_enabled !== false,
          is_active: cfg.is_active !== false,
          fields: Array.isArray(cfg.fields) ? cfg.fields : []
        });
      }
    }
  }
  res.json({ services: list });
});

router.post('/services', async (req, res) => {
  const { service_name, folder_slug, id_prefix, service_fee, estimated_time, description, payment_enabled, fields } = req.body;
  const targetDir = path.join(servicesDir, folder_slug);
  if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });

  const config = {
    serviceId: `SRV-${id_prefix.toUpperCase()}`,
    serviceName: service_name,
    folder_slug,
    prefix: id_prefix.toUpperCase(),
    service_fee: Number(service_fee),
    estimated_time,
    description,
    payment_enabled: Boolean(payment_enabled),
    is_active: true,
    fields: fields || []
  };
  fs.writeFileSync(path.join(targetDir, 'config.json'), JSON.stringify(config, null, 2));
  res.json({ message: `Service /services/${folder_slug}/ created and published!` });
});

router.put('/services/:slug', async (req, res) => {
  const cfgPath = path.join(servicesDir, req.params.slug, 'config.json');
  if (!fs.existsSync(cfgPath)) return res.status(404).json({ error: 'Service not found' });
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  Object.assign(cfg, req.body);
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
  res.json({ message: 'Service updated.' });
});

router.put('/services/:slug/edit', async (req, res) => {
  const cfgPath = path.join(servicesDir, req.params.slug, 'config.json');
  if (!fs.existsSync(cfgPath)) {
    return res.status(404).json({ error: 'Service folder not found.' });
  }

  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  const {
    service_name,
    id_prefix,
    service_fee,
    estimated_time,
    description,
    payment_enabled,
    is_active,
    fields
  } = req.body;

  if (service_name) {
    cfg.serviceName = service_name.trim();
    cfg.service_name = service_name.trim();
  }
  if (id_prefix) {
    const cleanPrefix = id_prefix.trim().toUpperCase();
    cfg.prefix = cleanPrefix;
    cfg.id_prefix = cleanPrefix;
    cfg.serviceId = `SRV-${cleanPrefix}`;
  }
  if (service_fee !== undefined) {
    cfg.service_fee = Number(service_fee);
    if (req.params.slug === 'pan-card') {
      await Settings.findOneAndUpdate({}, { panFee: Number(service_fee) });
    }
  }
  if (estimated_time !== undefined) cfg.estimated_time = estimated_time.trim();
  if (description !== undefined) cfg.description = description.trim();
  if (payment_enabled !== undefined) cfg.payment_enabled = Boolean(payment_enabled);
  if (is_active !== undefined) cfg.is_active = Boolean(is_active);
  if (Array.isArray(fields)) cfg.fields = fields;

  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
  res.json({ message: `Service "${cfg.serviceName}" updated successfully!`, service: cfg });
});

// 10. Payment & Site Customizer Settings
router.get('/settings', async (req, res) => {
  const s = (await Settings.findOne()) || {};
  const services = [];
  if (fs.existsSync(servicesDir)) {
    for (const folder of fs.readdirSync(servicesDir)) {
      const cfgPath = path.join(servicesDir, folder, 'config.json');
      if (fs.existsSync(cfgPath)) {
        const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
        services.push({
          service_name: cfg.serviceName || folder,
          folder_slug: folder,
          service_fee: cfg.service_fee ?? (s.panFee || 150),
          payment_enabled: cfg.payment_enabled !== false
        });
      }
    }
  }
  res.json({
    settings: {
      site_name: s.siteName || 'Srikanth Online Seva',
      support_whatsapp: s.supportWhatsapp || '7997284383',
      support_email: s.supportEmail || 'ffpunjugaming@gmail.com',
      support_phone: s.supportPhone || '',
      support_other_name: s.supportOtherName || '',
      support_other_url: s.supportOtherUrl || '',
      upi_id: s.merchantUpi || '',
      upi_merchant_name: s.merchantName || '',
      test_mode: s.testMode !== false,
      primary_color: s.primaryColor || '#2563eb',
      custom_texts: s.customTexts || {},
      feature_flags: s.featureFlags || {}
    },
    services
  });
});

router.put('/settings/payment', async (req, res) => {
  const { upi_id, upi_merchant_name, test_mode, service_pricing } = req.body;
  await Settings.findOneAndUpdate(
    {},
    {
      merchantUpi: upi_id,
      merchantName: upi_merchant_name,
      testMode: Boolean(test_mode)
    },
    { upsert: true }
  );

  if (Array.isArray(service_pricing)) {
    for (const sp of service_pricing) {
      const cfgPath = path.join(servicesDir, sp.folder_slug, 'config.json');
      if (fs.existsSync(cfgPath)) {
        const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
        cfg.service_fee = Number(sp.service_fee);
        cfg.payment_enabled = Boolean(sp.payment_enabled);
        fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
      }
      if (sp.folder_slug === 'pan-card') {
        await Settings.findOneAndUpdate({}, { panFee: Number(sp.service_fee) });
      }
    }
  }
  res.json({ message: 'Payment settings updated!' });
});

router.put('/settings/site', async (req, res) => {
  const {
    site_name,
    support_whatsapp,
    support_email,
    support_phone,
    support_other_name,
    support_other_url,
    primary_color,
    custom_texts,
    feature_flags
  } = req.body;
  const updated = await Settings.findOneAndUpdate(
    {},
    {
      siteName: site_name,
      supportWhatsapp: support_whatsapp,
      supportEmail: support_email,
      supportPhone: support_phone || '',
      supportOtherName: support_other_name || '',
      supportOtherUrl: support_other_url || '',
      primaryColor: primary_color || '#2563eb',
      customTexts: custom_texts || {},
      featureFlags: feature_flags || {}
    },
    { new: true, upsert: true }
  );
  res.json({ settings: req.body, updated });
});

function formatAppForAdmin(app) {
  const filesMap = {};
  (app.files || []).forEach((f) => {
    filesMap[f.field] = { storedName: f.filename, originalName: f.filename, size: f.size };
  });
  return {
    unique_app_id: app.uniqueAppId,
    customer_name: app.userName || app.userId?.name || 'Customer',
    customer_phone: app.userId?.phone || app.formData?.phone || '-',
    service_name: app.serviceName || 'PAN Card',
    payment_amount: app.paymentAmount || 0,
    order_id: app.orderId,
    gateway_payment_id: app.txnRef,
    status: app.status,
    zip_filename: app.zipFilename || `${app.uniqueAppId}.zip`,
    customer_data_cleared: Boolean(app.customerDataCleared),
    form_data: app.formData || {},
    files: filesMap,
    application_number: app.officialAppNo || '',
    tracking_dob: app.trackingDob || '',
    tracking_link: app.trackingLink || '',
    created_at: app.createdAt
  };
}

module.exports = router;