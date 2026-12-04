const crypto = require('crypto');

// Non-sequential Universal Unique ID (No year, no 001)
async function generateUniqueAppId(prefix, ApplicationModel) {
  let id = '';
  let exists = true;
  while (exists) {
    const rand = crypto.randomInt(100000, 999999);
    id = `${prefix}-${rand}`;
    exists = await ApplicationModel.exists({ uniqueAppId: id });
  }
  return id;
}

// Build Dynamic UPI URI with Service ID, Unique App ID & Transaction ID in Description (tn)
function buildDynamicUpiPayload({ upiId, merchantName, amount, serviceId, uniqueAppId }) {
  const orderId = 'ORD' + crypto.randomInt(10000000, 99999999);
  const txnRef = 'TXN' + crypto.randomInt(10000000, 99999999);
  const description = `SRV:${serviceId} | APP:${uniqueAppId} | TXN:${txnRef}`;
  const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(merchantName)}&am=${amount}&cu=INR&tr=${txnRef}&tn=${encodeURIComponent(description)}`;
  return { orderId, txnRef, description, upiUri };
}

module.exports = { generateUniqueAppId, buildDynamicUpiPayload };