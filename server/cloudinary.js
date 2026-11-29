const fs = require('fs');
const path = require('path');
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const { CloudinaryStorage } = require('multer-storage-cloudinary');

const isCloudinaryConfigured = Boolean(
  process.env.CLOUDINARY_CLOUD_NAME &&
  process.env.CLOUDINARY_API_KEY &&
  process.env.CLOUDINARY_API_SECRET
);

if (isCloudinaryConfigured) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

/**
 * Creates a multer upload middleware.
 * If Cloudinary is configured via .env, uploads to Cloudinary.
 * Otherwise, falls back gracefully to local disk storage in server/uploads/.
 */
function createUploader(folder = 'chat_uploads', maxMb = 30) {
  if (isCloudinaryConfigured) {
    const storage = new CloudinaryStorage({
      cloudinary,
      params: {
        folder,
        resource_type: 'auto',
      },
    });
    return multer({
      storage,
      limits: { fileSize: maxMb * 1024 * 1024 },
    });
  }

  // Fallback: Local disk storage
  const uploadDir = path.join(__dirname, 'uploads', folder);
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }

  const localStorage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname) || '';
      const uniqueName = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}${ext}`;
      cb(null, uniqueName);
    },
  });

  return multer({
    storage: localStorage,
    limits: { fileSize: maxMb * 1024 * 1024 },
  });
}

function getUploadedFileUrl(req, file) {
  if (!file) return null;
  // If Cloudinary, path is already the full remote URL (https://res.cloudinary.com/...)
  if (file.path && (file.path.startsWith('http://') || file.path.startsWith('https://'))) {
    return file.path;
  }
  if (file.secure_url) return file.secure_url;
  if (file.url) return file.url;

  // Local fallback: relative URL served by Express
  const rel = path.relative(path.join(__dirname, 'uploads'), file.path).replace(/\\/g, '/');
  const protocol = req.protocol || 'http';
  const host = req.get('host') || 'localhost:3001';
  return `${protocol}://${host}/uploads/${rel}`;
}

module.exports = {
  cloudinary,
  isCloudinaryConfigured,
  createUploader,
  getUploadedFileUrl,
};
