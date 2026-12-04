const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  phone: { type: String, required: true, unique: true },
  email: { type: String, default: '' },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['customer', 'admin'], default: 'customer' },
  accountStatus: { type: String, enum: ['active', 'blocked'], default: 'active' },
  tokenVersion: { type: Number, default: 0 }
}, { timestamps: true });

const applicationSchema = new mongoose.Schema({
  uniqueAppId: { type: String, required: true, unique: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  userName: String,
  serviceId: { type: String, default: 'SRV-PAN' },
  serviceName: { type: String, default: 'PAN Card' },
  formData: { type: Object, required: true },
  files: [{ field: String, filename: String, path: String, size: Number }],
  zipFilename: { type: String, default: '' },
  zipPath: { type: String, default: '' },
  customerDataCleared: { type: Boolean, default: false },
  storageBytes: { type: Number, default: 0 },
  filesPurged: { type: Boolean, default: false },
  orderId: String,
  txnRef: String,
  paymentDescription: String,
  originalFee: { type: Number, default: 0 },
  discountCode: { type: String, default: '' },
  discountAmount: { type: Number, default: 0 },
  paymentAmount: Number,
  paymentStatus: { type: String, enum: ['Unpaid', 'Paid'], default: 'Unpaid' },
  status: {
    type: String,
    enum: ['Draft', 'Pending', 'Re-upload Required', 'Applied', 'Completed'],
    default: 'Draft'
  },
  reuploadReason: { type: String, default: '' },
  isReuploaded: { type: Boolean, default: false },
  isLocked: { type: Boolean, default: false },
  trackingLink: { type: String, default: '' },
  officialAppNo: { type: String, default: '' },
  trackingDob: { type: String, default: '' }
}, { timestamps: true });

const ticketSchema = new mongoose.Schema({
  ticketId: { type: String, required: true, unique: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  userName: String,
  userPhone: String,
  uniqueAppId: { type: String, default: '' },
  subject: { type: String, required: true },
  message: { type: String, required: true },
  status: { type: String, enum: ['Open', 'In Process', 'Completed'], default: 'Open' },
  adminReply: { type: String, default: '' }
}, { timestamps: true });

const discountVoucherSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  serviceSlug: { type: String, required: true, default: 'ALL' },
  discountType: { type: String, enum: ['flat', 'percent'], default: 'flat' },
  discountValue: { type: Number, required: true, min: 1 },
  isUsed: { type: Boolean, default: false },
  usedAt: { type: Date, default: null },
  usedOnAppId: { type: String, default: '' }
}, { timestamps: true });

const settingsSchema = new mongoose.Schema({
  siteName: { type: String, default: 'Srikanth Online Seva' },
  supportWhatsapp: { type: String, default: '7997284383' },
  supportEmail: { type: String, default: 'ffpunjugaming@gmail.com' },
  supportPhone: { type: String, default: '' },
  supportOtherName: { type: String, default: '' },
  supportOtherUrl: { type: String, default: '' },
  merchantUpi: { type: String, default: '7997284383@postbank' },
  merchantName: { type: String, default: 'Srikanth Online Seva' },
  panFee: { type: Number, default: 150 },
  testMode: { type: Boolean, default: true },
  primaryColor: { type: String, default: '#2563eb' },
  customTexts: { type: Object, default: {} },
  featureFlags: { type: Object, default: {} }
});

module.exports = {
  User: mongoose.model('User', userSchema),
  Application: mongoose.model('Application', applicationSchema),
  Ticket: mongoose.model('Ticket', ticketSchema),
  DiscountVoucher: mongoose.model('DiscountVoucher', discountVoucherSchema),
  Settings: mongoose.model('Settings', settingsSchema)
};