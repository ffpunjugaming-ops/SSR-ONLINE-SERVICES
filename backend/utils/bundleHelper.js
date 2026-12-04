const fs = require('fs');
const path = require('path');
const archiver = require('archiver');
const sharp = require('sharp');

const bundlesDir = path.join(__dirname, '../bundles');
if (!fs.existsSync(bundlesDir)) {
  fs.mkdirSync(bundlesDir, { recursive: true });
}

function sanitizeFieldName(fieldName) {
  const cleaned = String(fieldName || 'document')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'document';
}

function buildFieldEntryName(fileObj, index, isCompressedJpeg = false) {
  const baseName = sanitizeFieldName(fileObj.field);
  const rawExt = path.extname(fileObj.filename || fileObj.path || '').toLowerCase();
  const ext = isCompressedJpeg ? '.jpg' : (rawExt || '.bin');
  const suffix = index > 0 ? `_${index + 1}` : '';
  return `${baseName}${suffix}${ext}`;
}

async function createZipAndClearCustomerFiles(app) {
  const zipFilename = `${app.uniqueAppId}.zip`;
  const zipPath = path.join(bundlesDir, zipFilename);
  const files = Array.isArray(app.files) ? [...app.files] : [];

  await new Promise((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', resolve);
    output.on('error', reject);
    archive.on('error', reject);

    archive.pipe(output);

    const fieldCounts = {};
    const savedEntries = {};

    const prepareAndAddFiles = async () => {
      for (const f of files) {
        if (f.path && fs.existsSync(f.path)) {
          const safeField = sanitizeFieldName(f.field);
          const idx = fieldCounts[safeField] || 0;
          fieldCounts[safeField] = idx + 1;

          const ext = path.extname(f.filename || f.path).toLowerCase();
          const isImage = ['.jpg', '.jpeg', '.png'].includes(ext);

          if (isImage) {
            try {
              const compressed = await sharp(f.path).jpeg({ quality: 92, mozjpeg: true }).toBuffer();
              const entryName = buildFieldEntryName({ ...f, field: safeField }, idx, true);
              archive.append(compressed, { name: entryName });
              savedEntries[safeField] = entryName;
              continue;
            } catch {
              // Fall back to original file if sharp fails
            }
          }

          const entryName = buildFieldEntryName({ ...f, field: safeField }, idx, false);
          archive.file(f.path, { name: entryName });
          savedEntries[safeField] = entryName;
        }
      }

      const payload = {
        uniqueAppId: app.uniqueAppId,
        serviceId: app.serviceId,
        serviceName: app.serviceName,
        customerName: app.userName,
        orderId: app.orderId,
        txnRef: app.txnRef,
        paymentAmount: app.paymentAmount,
        submittedAt: app.createdAt,
        formData: app.formData || {},
        zipFilesByField: savedEntries
      };

      archive.append(JSON.stringify(payload, null, 2), { name: 'form_details.json' });
      await archive.finalize();
    };

    prepareAndAddFiles().catch(reject);
  });

  // Delete raw uploaded files after bundling into ZIP
  for (const f of files) {
    if (f.path && fs.existsSync(f.path)) {
      try {
        fs.unlinkSync(f.path);
      } catch {
        // Ignore single file deletion error
      }
    }
  }

  app.zipFilename = zipFilename;
  app.zipPath = zipPath;
  app.files = [];
  app.storageBytes = 0;
  app.filesPurged = true;
  app.customerDataCleared = true;
  await app.save();

  return { zipFilename, zipPath };
}

module.exports = { createZipAndClearCustomerFiles, bundlesDir };