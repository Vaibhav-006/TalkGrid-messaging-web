const express = require('express');
const { User, findUserBySqlId, ensureMongoConnected, formatUser } = require('../mongo');
const { authMiddleware } = require('../auth');
const { createUploader, getUploadedFileUrl } = require('../cloudinary');

const router = express.Router();
router.use(authMiddleware);

const avatarUpload = createUploader('talkgrid_avatars', 10);

router.get('/', async (req, res) => {
  try {
    await ensureMongoConnected();
    const q = (req.query.q || '').trim().toLowerCase();
    if (!q) return res.json([]);

    const user = await User.findOne({
      sqlId: { $ne: Number(req.user.id) },
      username: q,
    }).lean();

    if (!user) return res.json([]);
    res.json([formatUser(user)]);
  } catch (err) {
    console.error('User search error:', err);
    res.status(500).json({ error: 'Search failed' });
  }
});

router.post('/me/avatar', avatarUpload.single('avatar'), async (req, res) => {
  try {
    await ensureMongoConnected();
    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }
    const avatarUrl = getUploadedFileUrl(req, req.file);
    const updated = await User.findOneAndUpdate(
      { sqlId: Number(req.user.id) },
      { avatarUrl },
      { new: true }
    ).lean();
    return res.json(formatUser(updated));
  } catch (err) {
    console.error('Avatar upload failed:', err);
    return res.status(500).json({ error: err.message || 'Avatar upload failed' });
  }
});

router.put('/me/profile', async (req, res) => {
  try {
    await ensureMongoConnected();
    const { displayName, bio, avatarColor } = req.body || {};
    const updates = {};
    if (typeof displayName === 'string') updates.displayName = displayName.trim();
    if (typeof bio === 'string') updates.bio = bio.trim().slice(0, 160);
    if (typeof avatarColor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(avatarColor.trim())) {
      updates.avatarColor = avatarColor.trim();
    }

    const updated = await User.findOneAndUpdate(
      { sqlId: Number(req.user.id) },
      updates,
      { new: true }
    ).lean();
    return res.json(formatUser(updated));
  } catch (err) {
    console.error('Profile update failed:', err);
    return res.status(500).json({ error: err.message || 'Failed to update profile' });
  }
});

router.get('/:userId/public-profile', async (req, res) => {
  try {
    await ensureMongoConnected();
    const targetId = parseInt(req.params.userId, 10);
    if (!targetId || Number.isNaN(targetId)) {
      return res.status(400).json({ error: 'Invalid user id' });
    }
    const user = await findUserBySqlId(targetId);
    if (!user) return res.status(404).json({ error: 'User not found' });
    return res.json(formatUser(user));
  } catch (err) {
    console.error('Public profile fetch error:', err);
    return res.status(500).json({ error: 'Failed to load user profile' });
  }
});

router.put('/me/public-key', async (req, res) => {
  try {
    await ensureMongoConnected();
    const publicKey = typeof req.body?.publicKey === 'string' ? req.body.publicKey.trim() : '';
    if (!publicKey || publicKey.length < 32) {
      return res.status(400).json({ error: 'Valid publicKey (Base64 SPKI) required' });
    }

    await User.findOneAndUpdate(
      { sqlId: Number(req.user.id) },
      { publicKey },
      { new: true }
    );

    return res.json({ ok: true, publicKey });
  } catch (err) {
    console.error('public-key upload error:', err);
    return res.status(500).json({ error: 'Failed to store public key' });
  }
});

router.get('/:userId/public-key', async (req, res) => {
  try {
    await ensureMongoConnected();
    const targetId = parseInt(req.params.userId, 10);
    if (!targetId || Number.isNaN(targetId)) {
      return res.status(400).json({ error: 'Invalid user id' });
    }

    const user = await User.findOne({ sqlId: targetId }).select('publicKey sqlId').lean();
    if (!user?.publicKey) {
      return res.status(404).json({ error: 'User has no public key yet' });
    }

    return res.json({ userId: targetId, publicKey: user.publicKey });
  } catch (err) {
    console.error('public-key fetch error:', err);
    return res.status(500).json({ error: 'Failed to load public key' });
  }
});

router.get('/me/profile', async (req, res) => {
  try {
    await ensureMongoConnected();
    const user = await findUserBySqlId(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    return res.json({
      userId: user.sqlId,
      username: user.username,
      displayName: user.displayName,
      avatarColor: user.avatarColor,
      avatarUrl: user.avatarUrl || null,
      bio: user.bio || '',
      publicKey: user.publicKey || null,
      encryptedPrivateKeyBackup: user.encryptedPrivateKeyBackup || null,
      encryptedPrivateKeyIV: user.encryptedPrivateKeyIV || null,
      encryptedPrivateKeySalt: user.encryptedPrivateKeySalt || null,
      encryptedBackupUpdatedAt: user.encryptedBackupUpdatedAt || null,
    });
  } catch (err) {
    console.error('profile fetch error:', err);
    return res.status(500).json({ error: 'Failed to load profile' });
  }
});

router.put('/me/encrypted-key-backup', async (req, res) => {
  try {
    await ensureMongoConnected();
    const encryptedPrivateKey = typeof req.body?.encryptedPrivateKey === 'string'
      ? req.body.encryptedPrivateKey.trim()
      : '';
    const iv = typeof req.body?.iv === 'string' ? req.body.iv.trim() : '';
    const salt = typeof req.body?.salt === 'string' ? req.body.salt.trim() : '';

    if (!encryptedPrivateKey || !iv || !salt) {
      return res.status(400).json({
        error: 'encryptedPrivateKey, iv, and salt (all Base64) required',
      });
    }

    await User.findOneAndUpdate(
      { sqlId: Number(req.user.id) },
      {
        encryptedPrivateKeyBackup: encryptedPrivateKey,
        encryptedPrivateKeyIV: iv,
        encryptedPrivateKeySalt: salt,
        encryptedBackupUpdatedAt: new Date(),
      }
    );

    return res.json({ ok: true, message: 'Encrypted key backup stored successfully' });
  } catch (err) {
    console.error('backup upload error:', err);
    return res.status(500).json({ error: 'Failed to store encrypted backup' });
  }
});

module.exports = router;
