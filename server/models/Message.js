const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
  {
    sqlId: { type: Number, required: true, unique: true, index: true },
    conversationSqlId: { type: Number, required: true, index: true },
    senderSqlId: { type: Number, required: true, index: true },
    receiverSqlId: { type: Number, default: null, index: true },
    content: { type: String, default: null },
    mediaUrl: { type: String, default: null },
    mediaType: { type: String, enum: ['image', 'video', 'audio', null], default: null },
    ciphertext: { type: String, default: null },
    iv: { type: String, default: null },
    status: { type: String, enum: ['sent', 'delivered', 'seen'], default: 'sent' },
    // Reply-to fields (optional)
    replyToId: { type: Number, default: null },
    replyToContent: { type: String, default: null },
    replyToSenderName: { type: String, default: null },
    // Soft delete per-user ("Delete for me")
    deletedFor: { type: [Number], default: [] },
  },
  { timestamps: true }
);

messageSchema.index({ conversationSqlId: 1, createdAt: 1 });

const Message = mongoose.models.Message || mongoose.model('Message', messageSchema);

const ENCRYPTED_PREVIEW = '🔒 Encrypted message';

function formatMessage(doc, sender = null) {
  if (!doc) return null;
  const ciphertext = doc.ciphertext || null;
  return {
    id: doc.sqlId,
    sender_id: doc.senderSqlId,
    receiver_id: doc.receiverSqlId ?? null,
    content: ciphertext ? ENCRYPTED_PREVIEW : (doc.content ?? ''),
    ciphertext,
    iv: doc.iv ?? null,
    encrypted: !!ciphertext,
    media_url: doc.mediaUrl ?? null,
    media_type: doc.mediaType ?? null,
    mediaUrl: doc.mediaUrl ?? null,
    mediaType: doc.mediaType ?? null,
    status: doc.status || 'sent',
    created_at: doc.createdAt,
    sender,
    reply_to_id: doc.replyToId ?? null,
    reply_to_content: doc.replyToContent ?? null,
    reply_to_sender_name: doc.replyToSenderName ?? null,
    replyToId: doc.replyToId ?? null,
    replyToContent: doc.replyToContent ?? null,
    replyToSenderName: doc.replyToSenderName ?? null,
  };
}

module.exports = { Message, messageSchema, formatMessage, ENCRYPTED_PREVIEW };
