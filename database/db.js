const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { User, Settings } = require('./models');

async function connectDB() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('MongoDB Connected');

  // Seed default Admin if not exists
  const adminExists = await User.findOne({ role: 'admin' });
  if (!adminExists) {
    const hash = await bcrypt.hash('admin123', 10);
    await User.create({
      name: 'Admin',
      phone: '9999999999',
      email: 'admin@portal.com',
      passwordHash: hash,
      role: 'admin'
    });
    console.log('Default Admin created -> Phone: 9999999999 | Pass: admin123');
  }

  // Seed default Settings if not exists
  const settingsExists = await Settings.findOne();
  if (!settingsExists) {
    await Settings.create({
      siteName: 'Online PAN & Document Portal',
      supportWhatsapp: '7997284383',
      supportEmail: 'ffpunjugaming@gmail.com',
      merchantUpi: '7997284383@postbank',
      merchantName: 'Online Service Portal',
      panFee: 150,
      testMode: true
    });
  }
}

module.exports = connectDB;