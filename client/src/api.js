const DEFAULT_PROD_API = 'https://talkgrid-messaging-web.onrender.com/api';

function resolveApiBase() {
  const fromEnv = import.meta.env.VITE_API_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/+$/, '');
  if (import.meta.env.DEV) return '/api';
  if (typeof window !== 'undefined') {
    const h = window.location.hostname;
    if (h === 'localhost' || h === '127.0.0.1') {
      return 'http://localhost:3001/api';
    }
  }
  return DEFAULT_PROD_API;
}

const API = resolveApiBase();
const DEFAULT_TIMEOUT_MS = 8000;

async function fetchWithTimeout(url, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Server not responding — run npm run dev and ensure port 3001 is up');
    }
    throw new Error('Cannot reach server — run npm run dev in the project folder');
  } finally {
    clearTimeout(timer);
  }
}

function getToken() {
  return localStorage.getItem('chat_token');
}

function headers() {
  const t = getToken();
  return {
    'Content-Type': 'application/json',
    ...(t ? { Authorization: `Bearer ${t}` } : {}),
  };
}

export async function register(username, password, displayName) {
  const res = await fetchWithTimeout(`${API}/auth/register`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ username, password, displayName: displayName || username }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Registration failed');
  return data;
}

export async function login(username, password) {
  const res = await fetchWithTimeout(`${API}/auth/login`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ username, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Login failed');
  return data;
}

export async function getMe() {
  const res = await fetchWithTimeout(`${API}/auth/me`, { headers: headers() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Not authenticated');
  return data;
}

export async function searchUser(username) {
  const q = username?.trim().toLowerCase();
  if (!q) return [];
  const res = await fetch(`${API}/users?q=${encodeURIComponent(q)}`, { headers: headers() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to search user');
  return data;
}

export async function getConversations() {
  const res = await fetch(`${API}/conversations`, { headers: headers() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load conversations');
  return data;
}

export async function getOrCreateDirect(userId) {
  const res = await fetch(`${API}/conversations/direct/${userId}`, {
    method: 'POST',
    headers: headers(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to create conversation');
  return data;
}

export async function createGroup(name, memberIds) {
  const res = await fetch(`${API}/conversations/group`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ name, memberIds }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to create group');
  return data;
}

export async function getConversation(id) {
  const res = await fetch(`${API}/conversations/${id}`, { headers: headers() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load conversation');
  return data;
}

export async function sendMessage(conversationId, content, replyToId = null, replyToContent = null, replyToSenderName = null, mediaUrl = null, mediaType = null) {
  const res = await fetch(`${API}/messages/send`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ conversationId, content, replyToId, replyToContent, replyToSenderName, mediaUrl, mediaType }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to send message');
  return data;
}

/** Send an encrypted direct message (ciphertext + IV already computed client-side). */
export async function sendEncryptedMessage(conversationId, receiverId, ciphertext, iv, replyToId = null, replyToContent = null, replyToSenderName = null, mediaUrl = null, mediaType = null) {
  const res = await fetch(`${API}/messages/send-encrypted`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ conversationId, receiverId, ciphertext, iv, replyToId, replyToContent, replyToSenderName, mediaUrl, mediaType }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to send encrypted message');
  return data;
}

/** Send an encrypted group message (ciphertext + IV computed with shared group key). */
export async function sendGroupEncryptedMessage(conversationId, ciphertext, iv, replyToId = null, replyToContent = null, replyToSenderName = null, mediaUrl = null, mediaType = null) {
  const res = await fetch(`${API}/messages/send-group-encrypted`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ conversationId, ciphertext, iv, replyToId, replyToContent, replyToSenderName, mediaUrl, mediaType }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to send encrypted group message');
  return data;
}

/** Fetch current user's encrypted group key + member public keys for a group chat. */
export async function getGroupKeyStatus(conversationId) {
  const res = await fetch(`${API}/conversations/${conversationId}/group-key`, {
    headers: headers(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load group encryption keys');
  return data;
}

/** Upload per-member encrypted group keys. */
export async function uploadGroupKeys(conversationId, keys) {
  const res = await fetch(`${API}/conversations/${conversationId}/group-keys`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ keys }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to save group encryption keys');
  return data;
}

/** Upload image or video to Cloudinary for in-chat media. */
export async function uploadChatMedia(file) {
  const t = getToken();
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch(`${API}/messages/upload`, {
    method: 'POST',
    headers: t ? { Authorization: `Bearer ${t}` } : {},
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to upload chat media');
  return data; // { url, type }
}

/** Upload profile picture (DP) to Cloudinary. */
export async function uploadAvatar(file) {
  const t = getToken();
  const formData = new FormData();
  formData.append('avatar', file);
  const res = await fetch(`${API}/users/me/avatar`, {
    method: 'POST',
    headers: t ? { Authorization: `Bearer ${t}` } : {},
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to upload avatar');
  return data;
}

/** Update profile info (displayName, bio, avatarColor). */
export async function updateProfile({ displayName, bio, avatarColor }) {
  const res = await fetch(`${API}/users/me/profile`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ displayName, bio, avatarColor }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to update profile');
  return data;
}

/** Fetch another user's public profile (including DP & bio). */
export async function getUserPublicProfile(userId) {
  const res = await fetch(`${API}/users/${userId}/public-profile`, { headers: headers() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load user profile');
  return data;
}

export async function deleteMessage(id, mode = 'everyone') {
  const res = await fetch(`${API}/messages/${id}?mode=${encodeURIComponent(mode)}`, {
    method: 'DELETE',
    headers: { ...headers(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Failed to delete message');
  }
}

export async function promoteGroupAdmin(conversationId, userId) {
  const res = await fetch(`${API}/conversations/${conversationId}/members/${userId}/admin`, {
    method: 'PATCH',
    headers: headers(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to promote member');
  return data;
}

export async function removeGroupMemberFromChat(conversationId, userId) {
  const res = await fetch(`${API}/conversations/${conversationId}/members/${userId}`, {
    method: 'DELETE',
    headers: headers(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to remove member');
  return data;
}

export async function deleteGroup(conversationId) {
  const res = await fetch(`${API}/conversations/${conversationId}`, {
    method: 'DELETE',
    headers: headers(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to delete group');
  return data;
}

export async function deleteChat(conversationId) {
  const res = await fetch(`${API}/conversations/${conversationId}/me`, {
    method: 'DELETE',
    headers: headers(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to delete chat');
  return data;
}

export async function getStatuses() {
  const res = await fetch(`${API}/status`, { headers: headers() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load statuses');
  return data;
}


export async function uploadStatus(file) {
  const t = getToken();
  const formData = new FormData();
  formData.append('media', file);
  const res = await fetch(`${API}/status`, {
    method: 'POST',
    headers: t ? { Authorization: `Bearer ${t}` } : {},
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to upload status');
  return data;
}

export async function deleteStatus(id) {
  const res = await fetch(`${API}/status/${id}`, {
    method: 'DELETE',
    headers: headers(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to delete status');
  return data;
}

/** Upload ECDH public key (SPKI Base64) for the authenticated user. */
export async function uploadPublicKey(publicKey) {
  const res = await fetch(`${API}/users/me/public-key`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ publicKey }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to upload public key');
  return data;
}

/** Fetch a user's ECDH public key by user id. */
export async function getUserPublicKey(userId) {
  const res = await fetch(`${API}/users/${userId}/public-key`, { headers: headers() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load public key');
  return data;
}

/** Fetch full user profile including encrypted backup (used for multi-device recovery). */
export async function fetchUserProfile() {
  const res = await fetchWithTimeout(`${API}/users/me/profile`, {
    headers: headers(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load user profile');
  return data;
}

/** Upload encrypted private key backup for multi-device recovery. */
export async function uploadEncryptedKeyBackup(backup) {
  const res = await fetchWithTimeout(`${API}/users/me/encrypted-key-backup`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify(backup),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to upload encrypted key backup');
  return data;
}

export async function markConversationAsRead(id) {
  const res = await fetchWithTimeout(`${API}/messages/conversation/${id}/read`, {
    method: 'POST',
    headers: headers(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to mark as read');
  return data;
}


