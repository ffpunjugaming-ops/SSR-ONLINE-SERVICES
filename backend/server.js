require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const connectDB = require('../database/db');
const { Settings } = require('../database/models');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Serve Separate Frontend Folders
const frontendDir = path.join(__dirname, '../frontend');
app.use(express.static(frontendDir));

// Health Check Endpoint
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', service: 'srikanth-online-seva' });
});

// Public API for Visitors Dashboard & Support Channels (No Login Required)
app.get('/api/public/home', async (req, res) => {
  try {
    const s = (await Settings.findOne()) || {};
    const servicesDir = path.join(__dirname, '../services');
    const services = [];

    if (fs.existsSync(servicesDir)) {
      for (const folder of fs.readdirSync(servicesDir)) {
        const cfgPath = path.join(servicesDir, folder, 'config.json');
        if (fs.existsSync(cfgPath)) {
          const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
          if (cfg.is_active !== false) {
            services.push({
              service_id: cfg.serviceId || folder.toUpperCase(),
              service_name: cfg.serviceName || cfg.service_name || folder,
              folder_slug: folder,
              service_fee: cfg.service_fee ?? (folder === 'pan-card' ? (s.panFee || 150) : 100),
              estimated_time: cfg.estimated_time || '3 - 5 Working Days',
              description: cfg.description || 'Fast, verified online document processing with live tracking.'
            });
          }
        }
      }
    }

    res.json({
      siteName: s.siteName || 'Srikanth Online Seva',
      primaryColor: s.primaryColor || '#2563eb',
      supportWhatsapp: s.supportWhatsapp || '7997284383',
      supportEmail: s.supportEmail || 'ffpunjugaming@gmail.com',
      supportPhone: s.supportPhone || '',
      supportOtherName: s.supportOtherName || '',
      supportOtherUrl: s.supportOtherUrl || '',
      announcement: s.customTexts?.announcement_banner || '',
      welcomeTitle: s.customTexts?.welcome_title || 'Fast & Trusted Online Document Services',
      welcomeSubtitle: s.customTexts?.welcome_subtitle || 'Apply online from home, pay securely via Dynamic UPI QR, and track your application status in real time.',
      footerNote: s.customTexts?.footer_note || 'Secure Citizen Document Portal',
      allowRegistration: s.featureFlags?.allow_registration !== false,
      services
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load portal data.' });
  }
});

// API Routes
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/customer', require('./routes/customerRoutes'));
app.use('/api/admin/customers', require('./routes/customerAdminRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/gateway', require('./routes/gatewayRoutes'));
app.use('/api/tickets', require('./routes/ticketRoutes'));

// Root URL -> Visitors Dashboard
app.get('/', (req, res) => {
  res.sendFile(path.join(frontendDir, 'index.html'));
});

// Fallback for non-API routes
app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API route not found.' });
  }
  return res.sendFile(path.join(frontendDir, 'index.html'));
});

const port = process.env.PORT || 3000;
connectDB()
  .then(() => {
    app.listen(port, () => {
      console.log(`Server running on port ${port}`);
    });
  })
  .catch((err) => {
    console.error('Database connection failed:', err.message);
    process.exit(1);
  });