import { useState, useEffect, useCallback, useRef } from 'react';
import {
  importPublicKey,
  deriveSharedKey,
  encryptMessage,
  decryptMessage,
  generateGroupKey,
  exportGroupKey,
  importGroupKey,
} from '../utils/cryptoUtils';
import { getPrivateKey } from '../utils/keyStorage';
import * as api from '../api';

/**
 * E2EE helpers for both 1-on-1 direct chats and group chats (used by Chat.jsx).
 * Key generation happens once in authKeyHandler on login — this hook only loads existing keys.
 */
export function useE2EE({ userId, peerId, peerPublicKey }) {
  const [keysReady, setKeysReady] = useState(false);
  const [keyError, setKeyError] = useState('');
  const privateKeyRef = useRef(null);
  const sharedKeyCacheRef = useRef(new Map());
  const groupKeyCacheRef = useRef(new Map());
  const groupRawKeyCacheRef = useRef(new Map());

  const cacheKey = useCallback((id) => `${userId}:${Number(id)}`, [userId]);

  const getSharedKeyForPeer = useCallback(async (targetPeerId, targetPeerPublicKey) => {
    if (!privateKeyRef.current) {
      throw new Error('Local private key not initialized');
    }
    if (!targetPeerPublicKey) {
      throw new Error('Peer public key unavailable');
    }
    const peerNum = Number(targetPeerId);
    const ck = cacheKey(peerNum);
    if (sharedKeyCacheRef.current.has(ck)) {
      return sharedKeyCacheRef.current.get(ck);
    }
    const theirPublicKey = await importPublicKey(targetPeerPublicKey);
    const sharedKey = await deriveSharedKey(privateKeyRef.current, theirPublicKey);
    sharedKeyCacheRef.current.set(ck, sharedKey);
    return sharedKey;
  }, [cacheKey]);

  const loadKeys = useCallback(async () => {
    if (!userId) return;
    setKeyError('');
    try {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const privateKey = await getPrivateKey(userId);
        if (privateKey) {
          privateKeyRef.current = privateKey;
          setKeysReady(true);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
      privateKeyRef.current = null;
      setKeysReady(false);
      setKeyError('Encryption keys not ready. Log out and sign in with your password.');
    } catch (err) {
      console.error('[E2EE] Failed to load encryption keys:', err);
      setKeyError(err?.message || 'Failed to load encryption keys');
      setKeysReady(false);
    }
  }, [userId]);

  useEffect(() => {
    loadKeys();
    const onKeysRestored = () => loadKeys();
    window.addEventListener('e2ee-keys-ready', onKeysRestored);
    return () => window.removeEventListener('e2ee-keys-ready', onKeysRestored);
  }, [loadKeys]);

  useEffect(() => {
    sharedKeyCacheRef.current.clear();
  }, [peerPublicKey, userId]);

  const ensureGroupKey = useCallback(async (conversationId) => {
    const cid = Number(conversationId);
    if (!cid || Number.isNaN(cid)) throw new Error('Invalid group conversation id');
    if (!privateKeyRef.current) throw new Error('Encryption keys not ready');

    if (groupKeyCacheRef.current.has(cid)) {
      return groupKeyCacheRef.current.get(cid);
    }

    const status = await api.getGroupKeyStatus(cid);
    const pubKeyMap = new Map((status.memberPublicKeys || []).map((m) => [Number(m.userId), m.publicKey]));

    let rawBase64 = null;

    if (status.myKey?.encryptedKey && status.myKey?.iv) {
      const senderId = Number(status.myKey.senderId);
      let senderPub = pubKeyMap.get(senderId);
      if (!senderPub) {
        const fresh = await api.getUserPublicKey(senderId);
        senderPub = fresh.publicKey;
      }
      const sharedKey = await getSharedKeyForPeer(senderId, senderPub);
      const decrypted = await decryptMessage(sharedKey, status.myKey.encryptedKey, status.myKey.iv, { quiet: true });
      if (!decrypted || decrypted === '[Unable to decrypt message]') {
        throw new Error('Unable to decrypt group key');
      }
      rawBase64 = decrypted;
    } else if (!status.hasAnyKeys) {
      // First member to initialize E2EE for this group: generate & distribute group key
      const newKey = await generateGroupKey();
      rawBase64 = await exportGroupKey(newKey);

      const entries = [];
      for (const [memberId, memberPub] of pubKeyMap.entries()) {
        try {
          const sharedKey = await getSharedKeyForPeer(memberId, memberPub);
          const { ciphertext, iv } = await encryptMessage(sharedKey, rawBase64);
          entries.push({ userId: memberId, encryptedKey: ciphertext, iv });
        } catch {
          // skip member if public key invalid
        }
      }
      if (entries.length > 0) {
        await api.uploadGroupKeys(cid, entries);
      }
    } else {
      throw new Error('Waiting for another group member to share the group encryption key');
    }

    const imported = await importGroupKey(rawBase64);
    groupKeyCacheRef.current.set(cid, imported);
    groupRawKeyCacheRef.current.set(cid, rawBase64);

    // If any members are missing the key and now have a public key, distribute it to them
    const missing = (status.missingMemberIds || []).filter((uid) => pubKeyMap.has(Number(uid)));
    if (missing.length > 0) {
      const extraEntries = [];
      for (const uid of missing) {
        try {
          const sharedKey = await getSharedKeyForPeer(uid, pubKeyMap.get(Number(uid)));
          const { ciphertext, iv } = await encryptMessage(sharedKey, rawBase64);
          extraEntries.push({ userId: Number(uid), encryptedKey: ciphertext, iv });
        } catch {
          // ignore
        }
      }
      if (extraEntries.length > 0) {
        api.uploadGroupKeys(cid, extraEntries).catch(() => {});
      }
    }

    return imported;
  }, [getSharedKeyForPeer]);

  const decryptChatMessage = useCallback(async (msg, targetPeerPublicKey = peerPublicKey, groupConversationId = null) => {
    if (!msg?.ciphertext || !msg?.iv) {
      return msg?.content ?? '';
    }
    if (!privateKeyRef.current) {
      return '[Unable to decrypt message]';
    }

    const senderId = Number(msg.sender_id ?? msg.senderId);
    const receiverId = Number(msg.receiver_id ?? msg.receiverId);
    const convId = groupConversationId ?? msg.conversation_id ?? msg.conversationId ?? null;

    // Group encrypted message (no specific receiverId)
    if (!receiverId && convId) {
      try {
        const groupKey = await ensureGroupKey(convId);
        return decryptMessage(groupKey, msg.ciphertext, msg.iv, { quiet: true });
      } catch {
        return '[Unable to decrypt group message]';
      }
    }

    const peerForDerive = senderId === Number(userId) ? receiverId : senderId;

    let peerKey = targetPeerPublicKey;
    if (!peerKey && peerForDerive) {
      try {
        const data = await api.getUserPublicKey(peerForDerive);
        peerKey = data.publicKey;
      } catch {
        return '[Unable to decrypt message]';
      }
    }

    try {
      const sharedKey = await getSharedKeyForPeer(peerForDerive, peerKey);
      return decryptMessage(sharedKey, msg.ciphertext, msg.iv, { quiet: true });
    } catch {
      return '[Unable to decrypt message]';
    }
  }, [userId, peerPublicKey, getSharedKeyForPeer, ensureGroupKey]);

  const decryptMessageList = useCallback(async (list, targetPeerPublicKey = peerPublicKey, groupConversationId = null) => {
    if (!Array.isArray(list)) return list;
    if (!targetPeerPublicKey && !groupConversationId) return list;
    return Promise.all(
      list.map(async (msg) => {
        if (!msg?.encrypted && !msg?.ciphertext) return msg;
        const content = await decryptChatMessage(msg, targetPeerPublicKey, groupConversationId);
        return { ...msg, content };
      })
    );
  }, [peerPublicKey, decryptChatMessage]);

  const sendEncryptedMessage = useCallback(async (plaintext, options = {}) => {
    const receiverId = Number(options.receiverId ?? peerId);
    let recipientPublicKey = options.recipientPublicKey ?? peerPublicKey;
    const conversationId = options.conversationId ?? null;
    const replyToId = options.replyToId ?? null;
    const replyToContent = options.replyToContent ?? null;
    const replyToSenderName = options.replyToSenderName ?? null;
    const mediaUrl = options.mediaUrl ?? null;
    const mediaType = options.mediaType ?? null;

    if (!keysReady || !privateKeyRef.current) {
      throw new Error('Encryption keys not ready');
    }
    if (!receiverId || Number.isNaN(receiverId)) {
      throw new Error('No recipient selected');
    }

    if (!recipientPublicKey) {
      const fresh = await api.getUserPublicKey(receiverId);
      recipientPublicKey = fresh.publicKey;
    } else {
      try {
        const fresh = await api.getUserPublicKey(receiverId);
        if (fresh.publicKey) recipientPublicKey = fresh.publicKey;
      } catch {
        // use cached peer key
      }
    }

    const trimmed = plaintext?.trim();
    if (!trimmed && !mediaUrl) return null;

    const sharedKey = await getSharedKeyForPeer(receiverId, recipientPublicKey);
    const { ciphertext, iv } = await encryptMessage(sharedKey, trimmed || '');

    return api.sendEncryptedMessage(
      conversationId != null ? Number(conversationId) : null,
      receiverId,
      ciphertext,
      iv,
      replyToId,
      replyToContent,
      replyToSenderName,
      mediaUrl,
      mediaType
    );
  }, [keysReady, peerId, peerPublicKey, getSharedKeyForPeer]);

  const sendGroupEncryptedMessage = useCallback(async (conversationId, plaintext, options = {}) => {
    if (!keysReady || !privateKeyRef.current) {
      throw new Error('Encryption keys not ready');
    }
    const cid = Number(conversationId);
    if (!cid || Number.isNaN(cid)) throw new Error('No group selected');

    const trimmed = plaintext?.trim();
    if (!trimmed && !options.mediaUrl) return null;

    const groupKey = await ensureGroupKey(cid);
    const { ciphertext, iv } = await encryptMessage(groupKey, trimmed || '');

    return api.sendGroupEncryptedMessage(
      cid,
      ciphertext,
      iv,
      options.replyToId ?? null,
      options.replyToContent ?? null,
      options.replyToSenderName ?? null,
      options.mediaUrl ?? null,
      options.mediaType ?? null
    );
  }, [keysReady, ensureGroupKey]);

  const isDirectE2EEReady = keysReady && !!peerPublicKey && !!peerId;

  return {
    keysReady,
    keyError,
    isDirectE2EEReady,
    loadKeys,
    ensureGroupKey,
    sendEncryptedMessage,
    sendGroupEncryptedMessage,
    decryptChatMessage,
    decryptMessageList,
  };
}
