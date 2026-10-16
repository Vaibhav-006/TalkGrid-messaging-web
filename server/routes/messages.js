const express = require('express');
const {
  Message,
  formatMessage,
  nextMessageId,
  findUserBySqlId,
  formatUser,
  ensureMongoConnected,
} = require('../mongo');
const { authMiddleware } = require('../auth');
const { emitToConversationMembers, isConversationMember } = require('../conversationUtils');
const { saveAndBroadcastEncryptedMessage } = require('../e2eeMessages');

function createRouter(io) {
  const router = express.Router();
  router.use(authMiddleware);

  router.get('/conversation/:conversationId', async (req, res) => {
    try {
      await ensureMongoConnected();
      const convId = parseInt(req.params.conversationId, 10);
      if (!(await isConversationMember(convId, req.user.id))) {
        return res.status(404).json({ error: 'Conversation not found' });
      }
      const myId = Number(req.user.id);
      const messages = await Message.find({
        conversationSqlId: convId,
        deletedFor: { $ne: myId },
      }).sort({ createdAt: 1 }).lean();
      const senderIds = [...new Set(messages.map((m) => m.senderSqlId))];
      const users = await Promise.all(senderIds.map((id) => findUserBySqlId(id)));
      const userMap = new Map(users.filter(Boolean).map((u) => [u.sqlId, formatUser(u)]));
      res.json(messages.map((m) => formatMessage(m, userMap.get(m.senderSqlId) ?? null)));
    } catch (err) {
      console.error('GET messages error:', err);
      res.status(500).json({ error: 'Failed to load messages' });
    }
  });

  router.post('/send', async (req, res) => {
    try {
      await ensureMongoConnected();
      const { conversationId, content, replyToId, replyToContent: clientReplyContent, replyToSenderName: clientReplySender } = req.body;
      if (!content?.trim()) return res.status(400).json({ error: 'Content required' });
      const convId = parseInt(conversationId, 10);
      if (!(await isConversationMember(convId, req.user.id))) {
        return res.status(404).json({ error: 'Conversation not found' });
      }

      const replyId = replyToId ? parseInt(replyToId, 10) : null;

      // Use client-provided snapshot (already decrypted) — fallback to DB lookup
      let replyToContent = clientReplyContent || null;
      let replyToSenderName = clientReplySender || null;
      if (replyId && (!replyToContent || !replyToSenderName)) {
        const replyMsg = await Message.findOne({ sqlId: replyId }).lean();
        if (replyMsg) {
          if (!replyToContent) {
            replyToContent = replyMsg.content || (replyMsg.ciphertext ? '\ud83d\udd12 Encrypted message' : '');
          }
          if (!replyToSenderName) {
            const replySender = await findUserBySqlId(replyMsg.senderSqlId);
            replyToSenderName = replySender ? (replySender.displayName || replySender.username) : null;
          }
        }
      }

      const messageSqlId = await nextMessageId();
      const msg = await Message.create({
        sqlId: messageSqlId,
        conversationSqlId: convId,
        senderSqlId: Number(req.user.id),
        content: content.trim(),
        replyToId: replyId,
        replyToContent,
        replyToSenderName,
      });

      const senderDoc = await findUserBySqlId(req.user.id);
      const payload = {
        id: msg.sqlId,
        conversation_id: convId,
        sender_id: msg.senderSqlId,
        content: msg.content,
        created_at: msg.createdAt,
        sender: formatUser(senderDoc),
        reply_to_id: replyId,
        reply_to_content: replyToContent,
        reply_to_sender_name: replyToSenderName,
        replyToId: replyId,
        replyToContent,
        replyToSenderName,
      };

      emitToConversationMembers(io, convId, 'message:new', payload);
      res.status(201).json(payload);
    } catch (err) {
      console.error('POST /send error:', err);
      res.status(500).json({ error: 'Failed to send message' });
    }
  });

  router.post('/send-encrypted', async (req, res) => {
    try {
      await ensureMongoConnected();
      const { conversationId, receiverId, ciphertext, iv, replyToId, replyToContent: clientReplyContent, replyToSenderName: clientReplySender } = req.body;
      const ct = typeof ciphertext === 'string' ? ciphertext.trim() : '';
      const ivStr = typeof iv === 'string' ? iv.trim() : '';
      const rid = parseInt(receiverId, 10);
      const convId = conversationId != null ? parseInt(conversationId, 10) : null;
      const replyId = replyToId ? parseInt(replyToId, 10) : null;

      if (!rid || Number.isNaN(rid)) {
        return res.status(400).json({ error: 'Valid receiverId required' });
      }
      if (!ct || !ivStr) {
        return res.status(400).json({ error: 'ciphertext and iv are required' });
      }

      // Use client-provided snapshot (already decrypted on client) — no server-side decryption needed
      const replyToContent = clientReplyContent || null;
      const replyToSenderName = clientReplySender || null;

      const outbound = await saveAndBroadcastEncryptedMessage(io, {
        senderId: Number(req.user.id),
        receiverId: rid,
        ciphertext: ct,
        iv: ivStr,
        conversationId: convId,
        replyToId: replyId,
        replyToContent,
        replyToSenderName,
      });

      return res.status(201).json(outbound);
    } catch (err) {
      console.error('[E2EE] POST /send-encrypted failed:', err);
      return res.status(err.status || 500).json({ error: err.message || 'Failed to send encrypted message' });
    }
  });

  const DELETE_WINDOW_MS = 5 * 60 * 1000;

  router.delete('/:id', async (req, res) => {
    try {
      await ensureMongoConnected();
      const id = parseInt(req.params.id, 10);
      if (!id || Number.isNaN(id)) {
        return res.status(400).json({ error: 'Invalid message id' });
      }
      const msg = await Message.findOne({ sqlId: id }).lean();
      if (!msg) return res.status(404).json({ error: 'Message not found' });

      const myId = Number(req.user.id);
      const isSender = msg.senderSqlId === myId;
      const rawMode = req.body?.mode || req.query?.mode || 'everyone';
      const mode = String(rawMode).toLowerCase();

      // ── "Delete for me" (available for sender or receiver anytime) ──
      if (mode === 'me') {
        const member = await isConversationMember(msg.conversationSqlId, myId);
        if (!member && !isSender && msg.receiverSqlId !== myId) {
          return res.status(403).json({ error: 'Not allowed to delete this message' });
        }
        await Message.updateOne({ sqlId: id }, { $addToSet: { deletedFor: myId } });
        io.to(`user:${myId}`).emit('message:deleted', {
          id,
          conversation_id: msg.conversationSqlId,
          mode: 'me',
        });
        return res.status(200).json({ ok: true, mode: 'me' });
      }

      // ── "Delete for both / everyone" ──
      if (!isSender) {
        return res.status(403).json({ error: 'You can only delete your own messages for both' });
      }
      if (msg.createdAt && Date.now() - new Date(msg.createdAt).getTime() > DELETE_WINDOW_MS) {
        return res.status(403).json({ error: 'Can only delete for both within 5 minutes' });
      }

      await Message.deleteOne({ sqlId: id });
      emitToConversationMembers(io, msg.conversationSqlId, 'message:deleted', {
        id,
        conversation_id: msg.conversationSqlId,
        mode: 'everyone',
      });
      return res.status(200).json({ ok: true, mode: 'everyone' });
    } catch (err) {
      console.error('DELETE message error:', err);
      return res.status(500).json({ error: 'Failed to delete message' });
    }
  });

  router.post('/conversation/:conversationId/read', async (req, res) => {
    try {
      await ensureMongoConnected();
      const convId = parseInt(req.params.conversationId, 10);
      const readerId = Number(req.user.id);
      if (Number.isNaN(convId) || Number.isNaN(readerId)) {
        return res.status(400).json({ error: 'Invalid ID' });
      }

      await Message.updateMany(
        { conversationSqlId: convId, senderSqlId: { $ne: readerId }, status: { $ne: 'seen' } },
        { $set: { status: 'seen' } }
      );

      emitToConversationMembers(io, convId, 'messages:status_update', {
        conversationId: convId,
        readerId,
        status: 'seen'
      });

      res.status(200).json({ success: true });
    } catch (err) {
      console.error('Read receipt error:', err);
      res.status(500).json({ error: 'Failed to update read status' });
    }
  });

  return router;
}

module.exports = createRouter;
