import { useState, useEffect, useRef, useCallback } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  Camera,
  Check,
  CheckCheck,
  CircleDot,
  Ellipsis,
  Hash,
  Image as ImageIcon,
  LockKeyhole,
  LogOut,
  MessageCircle,
  Mic,
  PanelRight,
  Phone,
  Plus,
  Reply,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  SquarePen,
  SwitchCamera,
  Trash2,
  Users,
  Video as VideoIcon,
  X,
} from 'lucide-react';
import { getSocket } from './socket';
import * as api from './api';
import { useE2EE } from './hooks/useE2EE';
import Avatar from './Avatar';
import GroupAvatar from './GroupAvatar';
import { useVoiceCall } from './useVoiceCall';
import VoiceCallOverlay from './VoiceCallOverlay';
import StatusBar from './StatusBar';
import StatusPage from './StatusPage';

function convTitle(conv) {
  if (!conv) return '';
  if (conv.isGroup) return conv.name || 'Group';
  const u = conv.otherUser;
  return u?.display_name || u?.username || '';
}

function formatConvTime(dateInput) {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  if (isToday) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) {
    return 'Yesterday';
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export default function Chat({ user, onLogout, onUserUpdate }) {
  const [conversations, setConversations] = useState([]);
  const [convTab, setConvTab] = useState('all'); // 'all' | 'direct' | 'groups'
  const [convFilter, setConvFilter] = useState('');
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [selectedId, setSelectedId] = useState(null);
  const [currentConv, setCurrentConv] = useState(null);
  const isGroup = !!currentConv?.isGroup;
  const other = isGroup ? null : currentConv?.otherUser;
  const [messages, setMessages] = useState([]);
  const [users, setUsers] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [showNewChat, setShowNewChat] = useState(false);
  const [newChatMode, setNewChatMode] = useState('direct');
  const [groupName, setGroupName] = useState('');
  const [groupMembers, setGroupMembers] = useState([]);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [loading, setLoading] = useState(true);
  const [inputValue, setInputValue] = useState('');
  const [listError, setListError] = useState('');
  const [startingChat, setStartingChat] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false
  );
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [onlineIds, setOnlineIds] = useState(() => new Set());
  const [showGroupSettings, setShowGroupSettings] = useState(false);
  const [groupActionError, setGroupActionError] = useState('');
  const [groupActionLoading, setGroupActionLoading] = useState(false);
  const [showChatMenu, setShowChatMenu] = useState(false);
  const [deletingChat, setDeletingChat] = useState(false);
  const [chatActionError, setChatActionError] = useState('');
  const [statuses, setStatuses] = useState([]);
  const [selectedStatuses, setSelectedStatuses] = useState(null);
  const [peerPublicKey, setPeerPublicKey] = useState(null);
  const [peerKeyError, setPeerKeyError] = useState('');
  const [sendError, setSendError] = useState('');
  const [typingUsers, setTypingUsers] = useState({});
  const [replyingTo, setReplyingTo] = useState(null); // { id, content, senderName }
  const [deleteTarget, setDeleteTarget] = useState(null); // { id, content, isMe, canDeleteForBoth, createdTime }
  const [deletingMessage, setDeletingMessage] = useState(false);
  const typingTimeoutRef = useRef(null);
  const messagesEndRef = useRef(null);
  const chatMessagesRef = useRef(null);
  const textareaRef = useRef(null);
  const chatMenuRef = useRef(null);

  // In-chat Media sending states
  const mediaInputRef = useRef(null);
  const [selectedMediaFile, setSelectedMediaFile] = useState(null);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [lightboxMedia, setLightboxMedia] = useState(null);

  // Camera capture states
  const cameraVideoRef = useRef(null);
  const cameraStreamRef = useRef(null);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [cameraFacing, setCameraFacing] = useState('environment');
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState(null);
  const [capturedPhotoFile, setCapturedPhotoFile] = useState(null);
  const [cameraCaption, setCameraCaption] = useState('');
  const [sendingCapturedPhoto, setSendingCapturedPhoto] = useState(false);

  // Voice message recording states
  const mediaRecorderRef = useRef(null);
  const voiceChunksRef = useRef([]);
  const voiceStreamRef = useRef(null);
  const voiceTimerRef = useRef(null);
  const voiceCancelledRef = useRef(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [voiceRecordSeconds, setVoiceRecordSeconds] = useState(0);
  const [sendingVoiceMessage, setSendingVoiceMessage] = useState(false);

  // User Profile & DP states
  const avatarInputRef = useRef(null);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileDisplayName, setProfileDisplayName] = useState(user.display_name || user.displayName || user.username || '');
  const [profileBio, setProfileBio] = useState(user.bio || '');
  const [profileAvatarUrl, setProfileAvatarUrl] = useState(user.avatar_url || user.avatarUrl || '');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileStatusMsg, setProfileStatusMsg] = useState('');
  const [selectedUserProfile, setSelectedUserProfile] = useState(null);

  const isUserOnline = useCallback((userId) => {
    if (userId == null || userId === '') return false;
    return onlineIds.has(String(Number(userId)));
  }, [onlineIds]);

  useEffect(() => {
    setProfileDisplayName(user.display_name || user.displayName || user.username || '');
    setProfileBio(user.bio || '');
    setProfileAvatarUrl(user.avatar_url || user.avatarUrl || '');
  }, [user]);

  const handleMediaSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      alert('File too large (max 50MB)');
      return;
    }
    setSelectedMediaFile(file);
    const url = URL.createObjectURL(file);
    setMediaPreviewUrl(url);
    if (e.target) e.target.value = '';
  };

  const clearSelectedMedia = () => {
    if (mediaPreviewUrl) {
      URL.revokeObjectURL(mediaPreviewUrl);
    }
    setSelectedMediaFile(null);
    setMediaPreviewUrl(null);
  };

  const stopCamera = useCallback(() => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    }
    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async (facing = 'environment') => {
    stopCamera();
    setCameraError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera is not supported in this browser or requires HTTPS.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing },
        audio: false,
      });
      cameraStreamRef.current = stream;
      if (cameraVideoRef.current) {
        cameraVideoRef.current.srcObject = stream;
      }
    } catch (err) {
      console.error('Camera start failed:', err);
      setCameraError(err?.message || 'Camera permission denied or no camera found.');
    }
  }, [stopCamera]);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const openCameraModal = () => {
    if (capturedPhotoUrl) URL.revokeObjectURL(capturedPhotoUrl);
    setCapturedPhotoUrl(null);
    setCapturedPhotoFile(null);
    setCameraCaption('');
    setCameraError('');
    setShowCameraModal(true);
    setTimeout(() => startCamera(cameraFacing), 60);
  };

  const closeCameraModal = () => {
    stopCamera();
    if (capturedPhotoUrl) URL.revokeObjectURL(capturedPhotoUrl);
    setCapturedPhotoUrl(null);
    setCapturedPhotoFile(null);
    setCameraCaption('');
    setShowCameraModal(false);
  };

  const handleFlipCamera = () => {
    const nextFacing = cameraFacing === 'environment' ? 'user' : 'environment';
    setCameraFacing(nextFacing);
    startCamera(nextFacing);
  };

  const handleCapturePhoto = () => {
    const video = cameraVideoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (cameraFacing === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' });
        const preview = URL.createObjectURL(blob);
        setCapturedPhotoFile(file);
        setCapturedPhotoUrl(preview);
        stopCamera();
      },
      'image/jpeg',
      0.92
    );
  };

  const handleRetakePhoto = () => {
    if (capturedPhotoUrl) URL.revokeObjectURL(capturedPhotoUrl);
    setCapturedPhotoUrl(null);
    setCapturedPhotoFile(null);
    startCamera(cameraFacing);
  };

  const handleSendCapturedPhoto = async () => {
    if (!capturedPhotoFile || !selectedId || sendingCapturedPhoto) return;
    setSendingCapturedPhoto(true);
    setCameraError('');
    const caption = cameraCaption.trim();

    try {
      const uploadedMedia = await api.uploadChatMedia(capturedPhotoFile);
      const mediaUrl = uploadedMedia?.url || null;
      const mediaType = uploadedMedia?.type || 'image';

      if (!isGroup && isDirectE2EEReady) {
        const sent = await sendEncryptedMessage(caption, {
          conversationId: selectedId,
          receiverId: other.id,
          recipientPublicKey: peerPublicKey,
          mediaUrl,
          mediaType,
        });
        setMessages((prev) => {
          const id = normalizeId(sent?.id);
          if (id != null && prev.some((m) => normalizeId(m.id ?? m.ID) === id)) return prev;
          return [...prev, {
            id: sent.id,
            sender_id: user.id,
            receiver_id: other.id,
            content: caption,
            media_url: mediaUrl,
            media_type: mediaType,
            mediaUrl,
            mediaType,
            ciphertext: sent.ciphertext,
            iv: sent.iv,
            encrypted: true,
            created_at: sent.created_at ?? sent.createdAt ?? new Date().toISOString(),
          }];
        });
        loadConversations();
      } else if (isGroup && groupKeyReady) {
        const sent = await sendGroupEncryptedMessage(selectedId, caption, {
          mediaUrl,
          mediaType,
        });
        setMessages((prev) => {
          const id = normalizeId(sent?.id);
          if (id != null && prev.some((m) => normalizeId(m.id ?? m.ID) === id)) return prev;
          return [...prev, {
            id: sent.id,
            sender_id: user.id,
            receiver_id: null,
            sender: user,
            content: caption,
            media_url: mediaUrl,
            media_type: mediaType,
            mediaUrl,
            mediaType,
            ciphertext: sent.ciphertext,
            iv: sent.iv,
            encrypted: true,
            created_at: sent.created_at ?? sent.createdAt ?? new Date().toISOString(),
          }];
        });
        loadConversations();
      } else {
        if (!isGroup && !isDirectE2EEReady) {
          throw new Error(peerKeyError || e2eeKeyError || 'End-to-end encryption is not ready for this chat');
        }
        await api.sendMessage(selectedId, caption, null, null, null, mediaUrl, mediaType);
      }

      closeCameraModal();
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      console.error('Send captured photo failed:', err);
      setCameraError(err?.message || 'Failed to send photo');
    } finally {
      setSendingCapturedPhoto(false);
    }
  };

  const formatRecordTime = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const cleanupVoiceRecorder = useCallback(() => {
    if (voiceTimerRef.current) {
      clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
    if (voiceStreamRef.current) {
      voiceStreamRef.current.getTracks().forEach((t) => t.stop());
      voiceStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    setIsRecordingVoice(false);
  }, []);

  useEffect(() => {
    return () => cleanupVoiceRecorder();
  }, [cleanupVoiceRecorder]);

  const startVoiceRecording = async () => {
    if (!selectedId || isRecordingVoice || sendingVoiceMessage) return;
    setSendError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setSendError('Microphone recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceStreamRef.current = stream;
      voiceChunksRef.current = [];
      voiceCancelledRef.current = false;

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
      const mimeType = preferredTypes.find((t) => window.MediaRecorder?.isTypeSupported?.(t)) || '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          voiceChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const wasCancelled = voiceCancelledRef.current;
        const chunks = [...voiceChunksRef.current];
        const actualMime = recorder.mimeType || mimeType || 'audio/webm';
        cleanupVoiceRecorder();

        if (wasCancelled || chunks.length === 0) return;

        const ext = actualMime.includes('mp4') ? 'm4a' : actualMime.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(chunks, { type: actualMime });
        const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: actualMime });

        setSendingVoiceMessage(true);
        try {
          const uploaded = await api.uploadChatMedia(file);
          const mediaUrl = uploaded?.url || null;
          const mediaType = 'audio';

          if (!isGroup && isDirectE2EEReady) {
            const sent = await sendEncryptedMessage('', {
              conversationId: selectedId,
              receiverId: other.id,
              recipientPublicKey: peerPublicKey,
              mediaUrl,
              mediaType,
            });
            setMessages((prev) => {
              const id = normalizeId(sent?.id);
              if (id != null && prev.some((m) => normalizeId(m.id ?? m.ID) === id)) return prev;
              return [...prev, {
                id: sent.id,
                sender_id: user.id,
                receiver_id: other.id,
                content: '',
                media_url: mediaUrl,
                media_type: mediaType,
                mediaUrl,
                mediaType,
                ciphertext: sent.ciphertext,
                iv: sent.iv,
                encrypted: true,
                created_at: sent.created_at ?? sent.createdAt ?? new Date().toISOString(),
              }];
            });
            loadConversations();
          } else if (isGroup && groupKeyReady) {
            const sent = await sendGroupEncryptedMessage(selectedId, '', {
              mediaUrl,
              mediaType,
            });
            setMessages((prev) => {
              const id = normalizeId(sent?.id);
              if (id != null && prev.some((m) => normalizeId(m.id ?? m.ID) === id)) return prev;
              return [...prev, {
                id: sent.id,
                sender_id: user.id,
                receiver_id: null,
                sender: user,
                content: '',
                media_url: mediaUrl,
                media_type: mediaType,
                mediaUrl,
                mediaType,
                ciphertext: sent.ciphertext,
                iv: sent.iv,
                encrypted: true,
                created_at: sent.created_at ?? sent.createdAt ?? new Date().toISOString(),
              }];
            });
            loadConversations();
          } else {
            if (!isGroup && !isDirectE2EEReady) {
              throw new Error(peerKeyError || e2eeKeyError || 'End-to-end encryption is not ready for this chat');
            }
            await api.sendMessage(selectedId, '', null, null, null, mediaUrl, mediaType);
          }
          setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
        } catch (err) {
          console.error('Send voice message failed:', err);
          setSendError(err?.message || 'Failed to send voice message');
        } finally {
          setSendingVoiceMessage(false);
        }
      };

      recorder.start(250);
      setVoiceRecordSeconds(0);
      setIsRecordingVoice(true);
      voiceTimerRef.current = setInterval(() => {
        setVoiceRecordSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      console.error('Microphone access failed:', err);
      cleanupVoiceRecorder();
      setSendError(err?.message || 'Microphone permission denied or unavailable.');
    }
  };

  const cancelVoiceRecording = () => {
    voiceCancelledRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      cleanupVoiceRecorder();
    }
  };

  const stopAndSendVoiceRecording = () => {
    voiceCancelledRef.current = false;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      cleanupVoiceRecorder();
    }
  };

  const handleAvatarSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      alert('Image too large (max 10MB)');
      return;
    }
    setUploadingAvatar(true);
    setProfileStatusMsg('');
    try {
      const updated = await api.uploadAvatar(file);
      setProfileAvatarUrl(updated.avatar_url || updated.avatarUrl);
      if (onUserUpdate) onUserUpdate(updated);
      setProfileStatusMsg('Profile picture updated!');
    } catch (err) {
      console.error('Avatar upload failed:', err);
      setProfileStatusMsg(err.message || 'Avatar upload failed');
    } finally {
      setUploadingAvatar(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleSaveProfile = async (e) => {
    if (e) e.preventDefault();
    setSavingProfile(true);
    setProfileStatusMsg('');
    try {
      const updated = await api.updateProfile({
        displayName: profileDisplayName,
        bio: profileBio,
      });
      if (onUserUpdate) onUserUpdate(updated);
      setProfileStatusMsg('Profile saved successfully!');
      setTimeout(() => setShowProfileModal(false), 700);
    } catch (err) {
      console.error('Save profile failed:', err);
      setProfileStatusMsg(err.message || 'Failed to save profile');
    } finally {
      setSavingProfile(false);
    }
  };

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = () => setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!showChatMenu) return;
    const onClickOutside = (e) => {
      if (chatMenuRef.current && !chatMenuRef.current.contains(e.target)) {
        setShowChatMenu(false);
      }
    };
    document.addEventListener('click', onClickOutside);
    return () => document.removeEventListener('click', onClickOutside);
  }, [showChatMenu]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const key = (id) => String(Number(id));

    const onSnapshot = (payload) => {
      const ids = payload?.onlineUserIds ?? [];
      setOnlineIds(new Set(ids.map((x) => key(x))));
    };
    const onOnline = ({ userId }) => {
      setOnlineIds((prev) => {
        const next = new Set(prev);
        next.add(key(userId));
        return next;
      });
    };
    const onOffline = ({ userId }) => {
      setOnlineIds((prev) => {
        const next = new Set(prev);
        next.delete(key(userId));
        return next;
      });
    };

    socket.on('presence:snapshot', onSnapshot);
    socket.on('presence:online', onOnline);
    socket.on('presence:offline', onOffline);
    return () => {
      socket.off('presence:snapshot', onSnapshot);
      socket.off('presence:online', onOnline);
      socket.off('presence:offline', onOffline);
    };
  }, []);

  const normalizeId = (value) => {
    if (value === null || value === undefined) return null;
    const n = Number(value);
    if (!Number.isNaN(n)) return String(n);
    return String(value);
  };

  const parseCreatedAt = (value) => {
    if (!value) return null;
    if (value instanceof Date) return value;
    const str = String(value);
    if (!str) return null;
    // Legacy UTC timestamp format compatibility
    let normalized = str.includes('T') ? str : str.replace(' ', 'T');
    const hasZone = normalized.endsWith('Z') || /[+\-]\d{2}:\d{2}$/.test(normalized);
    if (!hasZone) normalized += 'Z';
    const d = new Date(normalized);
    if (Number.isNaN(d.getTime())) return null;
    return d;
  };

  const loadConversations = useCallback(() => {
    return api
      .getConversations()
      .then((data) => {
        setConversations(Array.isArray(data) ? data : []);
        setListError('');
      })
      .catch((err) => {
        console.error(err);
        setListError(err?.message || 'Failed to load conversations');
      });
  }, []);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  const loadStatuses = useCallback(() => {
  return api.getStatuses().then(setStatuses).catch((err) => console.error(err));
}, []);

useEffect(() => {
  loadStatuses();
}, [loadStatuses]);

  useEffect(() => {
    if (!selectedId) {
      setCurrentConv(null);
      setMessages([]);
      setInputValue('');
      setLoading(false);
      setShowGroupSettings(false);
      setReplyingTo(null);
      return;
    }
    setShowChatMenu(false);
    setChatActionError('');
    setLoading(true);
    setPeerPublicKey(null);
    setPeerKeyError('');
    api.getConversation(selectedId).then((data) => {
      setCurrentConv(data);
      setMessages(data.messages || []);
    }).catch((err) => {
      console.error(err);
      setListError(err?.message || 'Could not load chat.');
    }).finally(() => setLoading(false));
  }, [selectedId]);

  useEffect(() => {
    if (!chatMessagesRef.current || !messagesEndRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = chatMessagesRef.current;
    const isNearBottom = scrollHeight - scrollTop - clientHeight < 150;
    
    // Auto-scroll if we're already near the bottom (reading latest)
    // or if it's the initial load.
    if (isNearBottom || messages.length <= 1) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  useEffect(() => {
    if (!loading && selectedId) {
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
      }, 50);
    }
  }, [loading, selectedId]);

  useEffect(() => {
    if (selectedId && messages.length > 0) {
      const unreadFromOthers = messages.some(m => Number(m.sender_id) !== Number(user.id) && m.status !== 'seen');
      if (unreadFromOthers) {
        api.markConversationAsRead(selectedId).catch(() => {});
      }
    }
  }, [selectedId, messages, user.id]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const onNewMessage = async (msg) => {
      const isEncrypted = !!(msg.ciphertext || msg.encrypted);
      const isDirectEncrypted = isEncrypted && (msg.receiver_id != null || msg.receiverId != null);
      if (isDirectEncrypted) return;

      const cid = msg.conversation_id ?? msg.conversationId ?? msg.conversation_ID;
      if (cid === selectedId || cid == null) {
        let content = msg.content;
        if (isEncrypted && cid) {
          content = await decryptChatMessage(msg, null, cid);
        }
        const fixed = {
          ...msg,
          content,
          created_at: msg.created_at ?? msg.CREATED_AT ?? msg.createdAt ?? new Date().toISOString(),
        };
        setMessages((prev) => {
          const id = normalizeId(fixed.id ?? fixed.ID);
          if (id != null && prev.some((m) => normalizeId(m.id ?? m.ID) === id)) return prev;
          return [...prev, fixed];
        });
      }
      loadConversations();
    };
    const onNewConversation = (conv) => {
      if (!conv?.id) return;
      setShowNewChat(false);
      setConversations((prev) => {
        if (prev.some((c) => c.id === conv.id)) return prev;
        return [conv, ...prev];
      });
    };
    const onDeletedMessage = ({ id }) => {
      const targetId = normalizeId(id);
      if (!targetId) return;
      setMessages((prev) => prev.filter((m) => normalizeId(m.id ?? m.ID) !== targetId));
      loadConversations();
    };
    const applyGroupConversation = (conv) => {
      if (!conv?.id) return;
      setConversations((prev) =>
        prev.map((c) => (c.id === conv.id ? { ...c, ...conv } : c))
      );
      if (selectedId === conv.id) {
        setCurrentConv((prev) => ({ ...prev, ...conv }));
      }
    };
    const onGroupUpdated = ({ conversationId, conversation }) => {
      if (conversation) applyGroupConversation(conversation);
      else loadConversations();
    };
    const onGroupRemoved = ({ conversationId }) => {
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      if (selectedId === conversationId) {
        setSelectedId(null);
        setCurrentConv(null);
        setMessages([]);
        setShowGroupSettings(false);
        if (isMobile) setMobileChatOpen(false);
      }
    };
    const onGroupDeleted = ({ conversationId }) => {
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      if (selectedId === conversationId) {
        setSelectedId(null);
        setCurrentConv(null);
        setMessages([]);
        setShowGroupSettings(false);
        if (isMobile) setMobileChatOpen(false);
      }
    };
    const onConversationDeleted = ({ conversationId }) => {
      onGroupRemoved({ conversationId });
    };
    const onTypingStart = ({ conversationId, userId }) => {
      if (Number(userId) === Number(user.id)) return;
      setTypingUsers((prev) => {
        const current = prev[conversationId] || [];
        if (current.includes(userId)) return prev;
        return { ...prev, [conversationId]: [...current, userId] };
      });
    };
    const onTypingStop = ({ conversationId, userId }) => {
      setTypingUsers((prev) => {
        const current = prev[conversationId] || [];
        const next = current.filter((id) => Number(id) !== Number(userId));
        if (current.length === next.length) return prev;
        return { ...prev, [conversationId]: next };
      });
    };
    const onStatusUpdate = ({ conversationId, readerId, status }) => {
      if (Number(readerId) === Number(user.id)) return;
      if (conversationId === selectedId) {
        setMessages((prev) => prev.map(m => {
          if (Number(m.sender_id) === Number(user.id) && m.status !== 'seen') {
            return { ...m, status: 'seen' };
          }
          return m;
        }));
      }
    };
    socket.on('message:new', onNewMessage);
    socket.on('conversation:new', onNewConversation);
    socket.on('message:deleted', onDeletedMessage);
    socket.on('group:updated', onGroupUpdated);
    socket.on('group:removed', onGroupRemoved);
    socket.on('group:deleted', onGroupDeleted);
    socket.on('conversation:deleted', onConversationDeleted);
    socket.on('typing:start', onTypingStart);
    socket.on('typing:stop', onTypingStop);
    socket.on('messages:status_update', onStatusUpdate);
    return () => {
      socket.off('message:new', onNewMessage);
      socket.off('conversation:new', onNewConversation);
      socket.off('message:deleted', onDeletedMessage);
      socket.off('group:updated', onGroupUpdated);
      socket.off('group:removed', onGroupRemoved);
      socket.off('group:deleted', onGroupDeleted);
      socket.off('conversation:deleted', onConversationDeleted);
      socket.off('typing:start', onTypingStart);
      socket.off('typing:stop', onTypingStop);
      socket.off('messages:status_update', onStatusUpdate);
    };
  }, [selectedId, loadConversations, isMobile, user.id]);

  const openDeleteModal = useCallback((msg) => {
    if (!msg) return;
    const msgId = normalizeId(msg.id ?? msg.ID);
    if (!msgId) return;

    const isMe = Number(msg.sender_id ?? msg.senderId ?? msg.senderSqlId) === Number(user.id);
    const createdRaw = msg.created_at ?? msg.CREATED_AT ?? msg.createdAt;
    const createdTime = createdRaw ? new Date(createdRaw).getTime() : Date.now();
    const isWithin5Min = Date.now() - createdTime <= 5 * 60 * 1000;
    const canDeleteForBoth = isMe && isWithin5Min;

    const sender = msg.sender;
    const senderLabel = sender?.display_name || sender?.username;
    const senderName = isMe
      ? (user.display_name || user.username)
      : (senderLabel || (isGroup ? 'Someone' : (other?.display_name || other?.username || 'Them')));

    setDeleteTarget({
      id: msgId,
      content: msg.content,
      senderName,
      isMe,
      canDeleteForBoth,
      createdTime,
    });
  }, [user.id, user.display_name, user.username, isGroup, other]);

  const confirmDeleteMessage = async (mode) => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    setDeletingMessage(true);
    try {
      await api.deleteMessage(targetId, mode);
      setMessages((prev) => prev.filter((m) => normalizeId(m.id ?? m.ID) !== targetId));
      setDeleteTarget(null);
      loadConversations();
    } catch (err) {
      console.error(err);
      setListError(err?.message || 'Failed to delete message');
    } finally {
      setDeletingMessage(false);
    }
  };

  useEffect(() => {
    if (!deleteTarget) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setDeleteTarget(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleteTarget]);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend(e);
    }
  };

  const resetNewChatForm = () => {
    setSearchTerm('');
    setUsers([]);
    setGroupName('');
    setGroupMembers([]);
    setListError('');
  };

  const openNewChat = (mode) => {
    setNewChatMode(mode);
    setShowNewChat(true);
    resetNewChatForm();
  };

  const addGroupMember = (u) => {
    if (!u?.id || u.id === user.id) return;
    setGroupMembers((prev) => (prev.some((m) => m.id === u.id) ? prev : [...prev, u]));
    setSearchTerm('');
    setUsers([]);
  };

  const removeGroupMember = (userId) => {
    setGroupMembers((prev) => prev.filter((m) => m.id !== userId));
  };

  const createGroup = async (e) => {
    if (e) e.preventDefault();
    const name = groupName.trim();
    if (!name) {
      setListError('Enter a group name.');
      return;
    }
    if (groupMembers.length < 1) {
      setListError('Add at least one member.');
      return;
    }
    setListError('');
    setCreatingGroup(true);
    try {
      const conv = await api.createGroup(name, groupMembers.map((m) => m.id));
      setConversations((prev) => {
        if (prev.some((c) => c.id === conv.id)) {
          return prev.map((c) => (c.id === conv.id ? { ...c, ...conv } : c));
        }
        return [conv, ...prev];
      });
      setSelectedId(conv.id);
      setCurrentConv(conv);
      setMessages(conv.messages || []);
      setShowNewChat(false);
      resetNewChatForm();
      if (isMobile) setMobileChatOpen(true);
    } catch (err) {
      console.error(err);
      setListError(err?.message || 'Could not create group.');
    } finally {
      setCreatingGroup(false);
    }
  };

  const startChat = (otherUser) => {
    setListError('');
    setStartingChat(true);
    api.getOrCreateDirect(otherUser.id)
      .then((conv) => {
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === conv.id);
          if (exists) return prev.map((c) => (c.id === conv.id ? { ...c, ...conv } : c));
          return [conv, ...prev];
        });
        setSelectedId(conv.id);
        setCurrentConv(conv);
        setMessages(conv.messages || []);
        setShowNewChat(false);
        if (isMobile) setMobileChatOpen(true);
      })
      .catch((err) => {
        console.error(err);
        setListError(err?.message || 'Could not start chat. Is the server running?');
      })
      .finally(() => setStartingChat(false));
  };

  const handleSearch = async (e) => {
    if (e) e.preventDefault();
    const term = searchTerm.trim();
    setUsers([]);
    setListError('');
    if (!term) return;
    try {
      const result = await api.searchUser(term);
      setUsers(result);
      if (result.length === 0) {
        setListError('No user found with that username.');
      }
    } catch (err) {
      console.error(err);
      setListError(err.message || 'Search failed');
    }
  };

  const selectConversation = (convId) => {
    if (convId == null) return;
    setListError('');
    setSelectedId(convId);
    if (isMobile) setMobileChatOpen(true);
  };

  const [groupKeyReady, setGroupKeyReady] = useState(false);
  const socket = getSocket();
  const {
    keysReady,
    isDirectE2EEReady,
    keyError: e2eeKeyError,
    ensureGroupKey,
    sendEncryptedMessage,
    sendGroupEncryptedMessage,
    decryptChatMessage,
    decryptMessageList,
    loadKeys,
  } = useE2EE({
    userId: user.id,
    socket,
    peerId: other?.id,
    peerPublicKey,
  });

  useEffect(() => {
    if (!selectedId || !isGroup || !keysReady) {
      setGroupKeyReady(false);
      return;
    }
    let cancelled = false;
    ensureGroupKey(selectedId)
      .then(() => {
        if (!cancelled) setGroupKeyReady(true);
      })
      .catch((err) => {
        console.warn('[E2EE] Group key init:', err?.message);
        if (!cancelled) setGroupKeyReady(false);
      });
    return () => { cancelled = true; };
  }, [selectedId, isGroup, keysReady, ensureGroupKey]);

  useEffect(() => {
    if (!other?.id || isGroup) {
      setPeerPublicKey(null);
      setPeerKeyError('');
      return;
    }
    setPeerKeyError('');
    let cancelled = false;
    api.getUserPublicKey(other.id)
      .then((data) => {
        if (!cancelled) setPeerPublicKey(data.publicKey);
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) {
          setPeerPublicKey(null);
          setPeerKeyError(err?.message || 'Could not load encryption key for this user');
        }
      });
    return () => { cancelled = true; };
  }, [other?.id, isGroup, selectedId]);

  useEffect(() => {
    if (!selectedId || !keysReady) return;
    if (!isGroup && !peerPublicKey) return;
    if (isGroup && !groupKeyReady) return;
    let cancelled = false;
    (async () => {
      const needsDecrypt = messages.some(
        (m) => (m.ciphertext || m.encrypted) && m.content === '🔒 Encrypted message'
      );
      if (!needsDecrypt) return;
      try {
        const decrypted = await decryptMessageList(
          messages,
          isGroup ? null : peerPublicKey,
          isGroup ? selectedId : null
        );
        if (!cancelled) {
          setMessages((prev) => {
            if (prev.length !== decrypted.length) return decrypted;
            const changed = decrypted.some((m, i) => m.content !== prev[i]?.content);
            return changed ? decrypted : prev;
          });
        }
      } catch (err) {
        console.error('[E2EE] Failed to decrypt history:', err);
      }
    })();
    return () => { cancelled = true; };
  }, [selectedId, isGroup, peerPublicKey, groupKeyReady, keysReady, messages, decryptMessageList]);

  useEffect(() => {
    const sock = getSocket();
    if (!sock || isGroup || !peerPublicKey || !other?.id) return;

    const onReceive = async (payload) => {
      const senderId = Number(payload.senderId ?? payload.sender_id);
      if (senderId === Number(user.id)) return;

      const convId = payload.conversationId ?? payload.conversation_id;
      if (convId != null && Number(convId) !== Number(selectedId)) return;

      const receiverId = Number(payload.receiverId ?? payload.receiver_id);
      const involved = senderId === Number(user.id) || receiverId === Number(user.id);
      if (!involved) return;

      const peerId = senderId === Number(user.id) ? receiverId : senderId;
      if (Number(peerId) !== Number(other.id)) return;

      if (!keysReady) return;

      try {
        let senderPubKey = peerPublicKey;
        if (senderId === Number(other.id)) {
          try {
            const data = await api.getUserPublicKey(senderId);
            senderPubKey = data.publicKey;
          } catch {
            senderPubKey = peerPublicKey;
          }
        }
        const content = await decryptChatMessage(payload, senderPubKey);
        const fixed = {
          id: payload.id ?? `${payload.senderId}-${payload.iv}`,
          sender_id: payload.senderId ?? payload.sender_id,
          receiver_id: payload.receiverId ?? payload.receiver_id,
          content,
          ciphertext: payload.ciphertext,
          iv: payload.iv,
          encrypted: true,
          media_url: payload.media_url ?? payload.mediaUrl ?? null,
          media_type: payload.media_type ?? payload.mediaType ?? null,
          mediaUrl: payload.media_url ?? payload.mediaUrl ?? null,
          mediaType: payload.media_type ?? payload.mediaType ?? null,
          created_at: payload.created_at ?? payload.createdAt ?? new Date().toISOString(),
          reply_to_id: payload.reply_to_id ?? payload.replyToId ?? null,
          reply_to_content: payload.reply_to_content ?? payload.replyToContent ?? null,
          reply_to_sender_name: payload.reply_to_sender_name ?? payload.replyToSenderName ?? null,
          replyToId: payload.reply_to_id ?? payload.replyToId ?? null,
          replyToContent: payload.reply_to_content ?? payload.replyToContent ?? null,
          replyToSenderName: payload.reply_to_sender_name ?? payload.replyToSenderName ?? null,
        };
        setMessages((prev) => {
          const id = normalizeId(fixed.id);
          if (id != null && prev.some((m) => normalizeId(m.id ?? m.ID) === id)) return prev;
          return [...prev, fixed];
        });
        loadConversations();
      } catch (err) {
        console.error('[E2EE] receive_message failed:', err);
      }
    };

    sock.on('receive_message', onReceive);
    return () => sock.off('receive_message', onReceive);
  }, [selectedId, isGroup, peerPublicKey, keysReady, other?.id, user.id, decryptChatMessage, loadConversations]);

  const handleSend = async (e) => {
    if (e) e.preventDefault();
    const content = inputValue.trim();
    if ((!content && !selectedMediaFile) || !selectedId) return;
    setInputValue('');
    setSendError('');
    const replyId = replyingTo?.id ?? null;
    const replyContent = replyingTo?.content ?? null;
    const replySenderName = replyingTo?.senderName ?? null;
    setReplyingTo(null);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';

    const fileToUpload = selectedMediaFile;
    clearSelectedMedia();

    const sock = getSocket();
    if (sock && selectedId) {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      sock.emit('typing:stop', { conversationId: selectedId });
    }

    const useE2EEPath = !isGroup && isDirectE2EEReady;

    try {
      let uploadedMedia = null;
      if (fileToUpload) {
        setUploadingMedia(true);
        uploadedMedia = await api.uploadChatMedia(fileToUpload);
        setUploadingMedia(false);
      }

      const mediaUrl = uploadedMedia?.url || null;
      const mediaType = uploadedMedia?.type || null;

      if (useE2EEPath) {
        const sent = await sendEncryptedMessage(content, {
          conversationId: selectedId,
          receiverId: other.id,
          recipientPublicKey: peerPublicKey,
          replyToId: replyId,
          replyToContent: replyContent,
          replyToSenderName: replySenderName,
          mediaUrl,
          mediaType,
        });
        setMessages((prev) => {
          const id = normalizeId(sent?.id);
          if (id != null && prev.some((m) => normalizeId(m.id ?? m.ID) === id)) return prev;
          return [...prev, {
            id: sent.id,
            sender_id: user.id,
            receiver_id: other.id,
            content,
            media_url: mediaUrl,
            media_type: mediaType,
            mediaUrl,
            mediaType,
            ciphertext: sent.ciphertext,
            iv: sent.iv,
            encrypted: true,
            created_at: sent.created_at ?? sent.createdAt ?? new Date().toISOString(),
            reply_to_id: replyId,
            reply_to_content: replyContent,
            reply_to_sender_name: replySenderName,
            replyToId: replyId,
            replyToContent: replyContent,
            replyToSenderName: replySenderName,
          }];
        });
        setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
        loadConversations();
      } else if (isGroup && groupKeyReady) {
        const sent = await sendGroupEncryptedMessage(selectedId, content, {
          replyToId: replyId,
          replyToContent: replyContent,
          replyToSenderName: replySenderName,
          mediaUrl,
          mediaType,
        });
        setMessages((prev) => {
          const id = normalizeId(sent?.id);
          if (id != null && prev.some((m) => normalizeId(m.id ?? m.ID) === id)) return prev;
          return [...prev, {
            id: sent.id,
            sender_id: user.id,
            receiver_id: null,
            sender: user,
            content,
            media_url: mediaUrl,
            media_type: mediaType,
            mediaUrl,
            mediaType,
            ciphertext: sent.ciphertext,
            iv: sent.iv,
            encrypted: true,
            created_at: sent.created_at ?? sent.createdAt ?? new Date().toISOString(),
            reply_to_id: replyId,
            reply_to_content: replyContent,
            reply_to_sender_name: replySenderName,
            replyToId: replyId,
            replyToContent: replyContent,
            replyToSenderName: replySenderName,
          }];
        });
        setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
        loadConversations();
      } else {
        if (!isGroup && !isDirectE2EEReady) {
          setSendError(
            peerKeyError || e2eeKeyError || 'End-to-end encryption is not ready for this chat'
          );
          setInputValue(content);
          return;
        }
        await api.sendMessage(selectedId, content, replyId, replyContent, replySenderName, mediaUrl, mediaType);
        setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
      }
    } catch (err) {
      console.error(err);
      setUploadingMedia(false);
      setSendError(err?.message || 'Failed to send message');
      setInputValue(content);
    }
  };

  const memberCount = isGroup ? (currentConv?.members?.length ?? 0) : 0;
  const isGroupAdmin = isGroup && currentConv?.myRole === 'admin';
  const hasOtherGroupAdmin = isGroup && (currentConv?.members || []).some(
    (m) => m.role === 'admin' && m.id !== user.id
  );
  const isOnlyGroupAdmin = isGroupAdmin && !hasOtherGroupAdmin;

  const handlePromoteMember = async (memberId) => {
    if (!selectedId || !isGroupAdmin) return;
    setGroupActionError('');
    setGroupActionLoading(true);
    try {
      const conv = await api.promoteGroupAdmin(selectedId, memberId);
      setCurrentConv((prev) => ({ ...prev, ...conv }));
      setConversations((prev) => prev.map((c) => (c.id === conv.id ? { ...c, ...conv } : c)));
    } catch (err) {
      setGroupActionError(err?.message || 'Failed to promote member');
    } finally {
      setGroupActionLoading(false);
    }
  };

  const handleRemoveMember = async (memberId) => {
    if (!selectedId || !isGroupAdmin) return;
    if (!window.confirm('Remove this member from the group?')) return;
    setGroupActionError('');
    setGroupActionLoading(true);
    try {
      await api.removeGroupMemberFromChat(selectedId, memberId);
      loadConversations();
      if (selectedId) {
        const conv = await api.getConversation(selectedId);
        setCurrentConv(conv);
      }
    } catch (err) {
      setGroupActionError(err?.message || 'Failed to remove member');
    } finally {
      setGroupActionLoading(false);
    }
  };

  const handleDeleteGroup = async () => {
    if (!selectedId || !isGroupAdmin) return;
    if (!window.confirm('Delete this group permanently? This cannot be undone.')) return;
    setGroupActionError('');
    setGroupActionLoading(true);
    try {
      await api.deleteGroup(selectedId);
      setConversations((prev) => prev.filter((c) => c.id !== selectedId));
      setSelectedId(null);
      setCurrentConv(null);
      setMessages([]);
      setShowGroupSettings(false);
      if (isMobile) setMobileChatOpen(false);
    } catch (err) {
      setGroupActionError(err?.message || 'Failed to delete group');
    } finally {
      setGroupActionLoading(false);
    }
  };

  const clearActiveChat = (convId) => {
    const id = Number(convId);
    setConversations((prev) => prev.filter((c) => Number(c.id) !== id));
    setSelectedId(null);
    setCurrentConv(null);
    setMessages([]);
    setShowGroupSettings(false);
    setShowChatMenu(false);
    setChatActionError('');
    if (isMobile) setMobileChatOpen(false);
  };

  const handleDeleteChat = async () => {
    const convId = selectedId;
    if (convId == null || deletingChat) return;
    const deleteEntireGroup = isOnlyGroupAdmin;
    const confirmMessage = deleteEntireGroup
      ? 'Delete this group permanently for all members? This cannot be undone.'
      : isGroup
        ? 'Leave this group? You will no longer receive messages from it.'
        : 'Delete this chat from your account? The other person will still have the conversation.';
    if (!window.confirm(confirmMessage)) return;

    setListError('');
    setGroupActionError('');
    setChatActionError('');
    setDeletingChat(true);
    setShowChatMenu(false);
    try {
      if (deleteEntireGroup) {
        await api.deleteGroup(convId);
      } else {
        await api.deleteChat(convId);
      }
      clearActiveChat(convId);
      await loadConversations();
    } catch (err) {
      const message = err?.message || 'Failed to delete chat';
      setChatActionError(message);
      setListError(message);
      if (showGroupSettings) setGroupActionError(message);
    } finally {
      setDeletingChat(false);
    }
  };

  const switchToConversation = useCallback((convId) => {
    if (convId == null) return;
    setListError('');
    setShowNewChat(false);
    setSelectedId(convId);
    if (isMobile) setMobileChatOpen(true);
  }, [isMobile]);

  const voice = useVoiceCall({
    socket,
    userId: user.id,
    selectedConversationId: selectedId,
    otherUser: other,
    onSwitchConversation: switchToConversation,
  });

  const layoutClass =
    isMobile && mobileChatOpen && selectedId
      ? 'app-layout app-layout--mobile app-layout--mobile-chat'
      : isMobile
        ? 'app-layout app-layout--mobile'
        : 'app-layout';

  const typingUserIds = selectedId ? typingUsers[selectedId] || [] : [];
  const isTyping = typingUserIds.length > 0;
  let typingLabel = '';
  if (isTyping) {
    if (isGroup) {
      const names = typingUserIds.map((tid) => {
        const m = currentConv?.members?.find((x) => Number(x.id) === Number(tid));
        return m ? m.display_name || m.username : 'Someone';
      });
      typingLabel = names.length > 1 ? `${names.length} people are typing...` : `${names[0]} is typing...`;
    } else {
      typingLabel = 'typing...';
    }
  }

  const filteredConversations = conversations.filter((c) => {
    if (convTab === 'direct' && c.isGroup) return false;
    if (convTab === 'groups' && !c.isGroup) return false;
    if (convFilter.trim()) {
      const q = convFilter.trim().toLowerCase();
      const title = convTitle(c).toLowerCase();
      const preview = (c.lastMessage || '').toLowerCase();
      if (!title.includes(q) && !preview.includes(q)) return false;
    }
    return true;
  });

  const groupConversations = conversations.filter((c) => c.isGroup);
  const sharedMediaMessages = messages.filter((m) => m.media_url || m.mediaUrl);

  const openMyProfile = () => {
    setProfileDisplayName(user.display_name || user.displayName || user.username || '');
    setProfileBio(user.bio || '');
    setProfileAvatarUrl(user.avatar_url || user.avatarUrl || '');
    setProfileStatusMsg('');
    setShowProfileModal(true);
  };

  return (
    <div className={layoutClass}>
      <VoiceCallOverlay voice={voice} peerUser={other} />
      {selectedStatuses && (
        <StatusPage
          statuses={selectedStatuses}
          onClose={() => setSelectedStatuses(null)}
          currentUserId={user.id}
          setStatuses={setStatuses}
          setSelectedStatuses={setSelectedStatuses}
        />
      )}

      {/* Column 1: Orbit Dark Plum Navigation Rail */}
      <aside className="orbit-nav-rail">
        <div className="orbit-rail-brand">
          <div className="orbit-rail-logo" aria-hidden>
            <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
              <rect x="8.5" y="8.5" width="2.6" height="2.6" rx="0.7" fill="currentColor" stroke="none" />
              <rect x="12.9" y="8.5" width="2.6" height="2.6" rx="0.7" fill="currentColor" stroke="none" />
              <rect x="8.5" y="12.9" width="2.6" height="2.6" rx="0.7" fill="currentColor" stroke="none" />
              <rect x="12.9" y="12.9" width="2.6" height="2.6" rx="0.7" fill="currentColor" stroke="none" />
            </svg>
          </div>
          <div className="orbit-rail-brand-text">
            <div className="orbit-rail-title">TalkGrid</div>
            <div className="orbit-rail-subtitle">PRIVATE &amp; CONNECTED</div>
          </div>
        </div>

        <div className="orbit-rail-section-label">
          <span>Your space</span>
        </div>
        <nav className="orbit-rail-nav">
          <button
            type="button"
            className={`orbit-rail-item ${convTab === 'all' && !showNewChat ? 'active' : ''}`}
            onClick={() => { setShowNewChat(false); setConvTab('all'); }}
          >
            <MessageCircle size={16} />
            <span className="orbit-rail-item-label">Messages</span>
            <span className="orbit-rail-badge">{conversations.length}</span>
          </button>
          <button
            type="button"
            className={`orbit-rail-item ${convTab === 'direct' && !showNewChat ? 'active' : ''}`}
            onClick={() => { setShowNewChat(false); setConvTab('direct'); }}
          >
            <LockKeyhole size={16} />
            <span className="orbit-rail-item-label">Personal</span>
          </button>
          <button
            type="button"
            className={`orbit-rail-item ${convTab === 'groups' && !showNewChat ? 'active' : ''}`}
            onClick={() => { setShowNewChat(false); setConvTab('groups'); }}
          >
            <Users size={16} />
            <span className="orbit-rail-item-label">Groups</span>
          </button>
          <button
            type="button"
            className="orbit-rail-item"
            onClick={() => {
              if (statuses.length > 0) {
                setSelectedStatuses(statuses[0]);
              }
            }}
          >
            <CircleDot size={16} />
            <span className="orbit-rail-item-label">Stories</span>
            {statuses.length > 0 && <span className="orbit-rail-dot" />}
          </button>
        </nav>

        <div className="orbit-rail-section-label orbit-rail-section-label--spaced">
          <span>Channels</span>
          <button
            type="button"
            className="orbit-rail-add-btn"
            onClick={() => openNewChat('group')}
            title="Create new group"
            aria-label="Create new group"
          >
            <Plus size={15} />
          </button>
        </div>
        <div className="orbit-rail-channels">
          {groupConversations.length === 0 ? (
            <div className="orbit-rail-empty-ch">No groups yet</div>
          ) : (
            groupConversations.slice(0, 6).map((g) => (
              <button
                key={g.id}
                type="button"
                className={`orbit-rail-channel ${g.id === selectedId ? 'active' : ''}`}
                onClick={() => {
                  setShowNewChat(false);
                  selectConversation(g.id);
                }}
              >
                <Hash size={15} className="orbit-rail-hash" />
                <span className="orbit-rail-channel-name">{g.name || 'Group'}</span>
              </button>
            ))
          )}
        </div>

        <div className="orbit-rail-e2ee-card">
          <div className="orbit-rail-e2ee-title">
            <Sparkles size={15} className="orbit-rail-sparkle" />
            <span>Zero-Knowledge</span>
          </div>
          <p className="orbit-rail-e2ee-desc">
            Direct &amp; group chats are encrypted end-to-end on your device.
          </p>
          <div className="orbit-rail-progress-wrap">
            <div className="orbit-rail-progress-bar">
              <div
                className="orbit-rail-progress-fill"
                style={{ width: keysReady ? '100%' : '45%' }}
              />
            </div>
            <span className="orbit-rail-progress-label">
              {keysReady ? 'E2EE' : 'Sync'}
            </span>
          </div>
        </div>

        <div className="orbit-rail-user-footer">
          <div
            className="orbit-rail-user-card"
            onClick={openMyProfile}
            title="Edit Profile, DP & Bio"
            role="button"
            tabIndex={0}
          >
            <Avatar user={user} size={36} presence={!!socket?.connected} />
            <div className="orbit-rail-user-meta">
              <div className="orbit-rail-user-name">{user.display_name || user.username}</div>
              <div className="orbit-rail-user-status">
                <span className={`orbit-status-dot ${socket?.connected ? 'online' : ''}`} />
                {socket?.connected ? 'Available' : 'Connecting'}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="orbit-rail-logout-btn"
            onClick={onLogout}
            title="Logout"
            aria-label="Logout"
          >
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      {/* Column 2: Warm Cream Conversations List */}
      <aside className="sidebar">
        <header className="orbit-conv-header">
          <div className="orbit-conv-header-top">
            <div>
              <h1 className="orbit-conv-title">Messages</h1>
              <p className="orbit-conv-subtitle">A good place to pick up.</p>
            </div>
            <div className="orbit-conv-header-btns">
              <button
                type="button"
                className="orbit-icon-btn orbit-mobile-only-btn"
                onClick={openMyProfile}
                title="Edit Profile & DP"
                aria-label="Edit Profile"
              >
                <Avatar user={user} size={26} presence={!!socket?.connected} />
              </button>
              <button
                type="button"
                className="orbit-icon-btn"
                onClick={() => openNewChat('direct')}
                title="New chat"
                aria-label="New chat"
              >
                <SquarePen size={17} />
              </button>
              <button
                type="button"
                className="orbit-icon-btn orbit-mobile-only-btn"
                onClick={onLogout}
                title="Logout"
                aria-label="Logout"
              >
                <LogOut size={16} />
              </button>
            </div>
          </div>

          {!showNewChat && (
            <>
              <div className="orbit-search-wrap">
                <Search size={15} className="orbit-search-icon" />
                <input
                  type="text"
                  className="orbit-search-input"
                  value={convFilter}
                  onChange={(e) => setConvFilter(e.target.value)}
                  placeholder="Find a conversation"
                />
                {convFilter && (
                  <button
                    type="button"
                    className="orbit-search-clear"
                    onClick={() => setConvFilter('')}
                    aria-label="Clear search"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <div className="orbit-tabs">
                <button
                  type="button"
                  className={`orbit-tab ${convTab === 'all' ? 'active' : ''}`}
                  onClick={() => setConvTab('all')}
                >
                  All
                </button>
                <button
                  type="button"
                  className={`orbit-tab ${convTab === 'direct' ? 'active' : ''}`}
                  onClick={() => setConvTab('direct')}
                >
                  Personal
                </button>
                <button
                  type="button"
                  className={`orbit-tab ${convTab === 'groups' ? 'active' : ''}`}
                  onClick={() => setConvTab('groups')}
                >
                  Groups
                </button>
              </div>
            </>
          )}
        </header>

        {showNewChat ? (
          <>
            <div className="new-chat-header new-chat-header--tabs">
              <button
                type="button"
                className={`new-chat-tab ${newChatMode === 'direct' ? 'active' : ''}`}
                onClick={() => { setNewChatMode('direct'); resetNewChatForm(); }}
              >
                Direct
              </button>
              <button
                type="button"
                className={`new-chat-tab ${newChatMode === 'group' ? 'active' : ''}`}
                onClick={() => { setNewChatMode('group'); resetNewChatForm(); }}
              >
                Group
              </button>
            </div>
            {newChatMode === 'group' && (
              <form className="group-create-form" onSubmit={createGroup}>
                <input
                  type="text"
                  placeholder="Group name"
                  value={groupName}
                  onChange={(e) => { setGroupName(e.target.value); setListError(''); }}
                  maxLength={100}
                />
                {groupMembers.length > 0 && (
                  <div className="group-member-chips">
                    {groupMembers.map((m) => (
                      <span key={m.id} className="group-member-chip">
                        {m.display_name || m.username}
                        <button type="button" onClick={() => removeGroupMember(m.id)} aria-label="Remove">×</button>
                      </span>
                    ))}
                  </div>
                )}
                <button
                  type="submit"
                  className="btn-primary btn-sm"
                  disabled={creatingGroup || !groupName.trim() || groupMembers.length < 1}
                >
                  {creatingGroup ? 'Creating…' : 'Create group'}
                </button>
              </form>
            )}
            <form className="new-chat-search" onSubmit={handleSearch}>
              <input
                type="text"
                placeholder="Search username (exact match)"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setListError('');
                  setUsers([]);
                }}
              />
              <button type="submit" className="btn-primary btn-sm">
                Search
              </button>
            </form>
            {listError && <div key="list-error" className="sidebar-error">{listError}</div>}
            {(startingChat || creatingGroup) && (
              <div key="sidebar-loading" className="sidebar-loading">
                {creatingGroup ? 'Creating group…' : 'Opening chat…'}
              </div>
            )}
            <div className="conversation-list">
              {users.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  className="user-list-item"
                  onClick={() => (newChatMode === 'group' ? addGroupMember(u) : startChat(u))}
                  disabled={startingChat || creatingGroup}
                >
                  <Avatar user={u} size={48} presence={isUserOnline(u.id)} />
                  <span className="name">{u.display_name || u.username}</span>
                  {newChatMode === 'group' && groupMembers.some((m) => m.id === u.id) && (
                    <span className="group-added-label">Added</span>
                  )}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="new-chat-back-btn"
              onClick={() => { setShowNewChat(false); resetNewChatForm(); }}
            >
              ← Back to chats
            </button>
          </>
        ) : (
          <>
            <StatusBar
              statuses={statuses}
              currentUser={user}
              onRefresh={loadStatuses}
              onOpen={(group) => setSelectedStatuses(group)}
            />
            <div className="orbit-conv-section-row">
              <span>RECENT</span>
              <div className="orbit-conv-quick-btns">
                <button type="button" className="orbit-mini-pill-btn" onClick={() => openNewChat('direct')}>
                  + Chat
                </button>
                <button type="button" className="orbit-mini-pill-btn orbit-mini-pill-btn--primary" onClick={() => openNewChat('group')}>
                  + Group
                </button>
              </div>
            </div>
            {listError && <div key="list-error" className="sidebar-error">{listError}</div>}
            <div className="conversation-list">
              {filteredConversations.length === 0 ? (
                <div className="orbit-empty-list">
                  <p>No conversations found.</p>
                </div>
              ) : (
                filteredConversations.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`conversation-item ${c.id === selectedId ? 'active' : ''}`}
                    onClick={() => selectConversation(c.id)}
                  >
                    {c.isGroup ? (
                      <GroupAvatar name={c.name} size={42} />
                    ) : (
                      <Avatar user={c.otherUser} size={42} presence={isUserOnline(c.otherUser?.id)} />
                    )}
                    <div className="meta">
                      <div className="orbit-conv-row-top">
                        <p className="name">{convTitle(c)}</p>
                        <span className="orbit-conv-time">{formatConvTime(c.lastAt)}</span>
                      </div>
                      <p className="preview">{c.lastMessage || 'No messages yet'}</p>
                      <div className="orbit-conv-tags">
                        <span className="orbit-conv-tag">
                          {c.isGroup ? `${c.members?.length || 0} members · E2EE` : 'Personal · E2EE'}
                        </span>
                        {c.id === selectedId && <span className="orbit-conv-active-dot" />}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </>
        )}
      </aside>
      <main className="chat-area">
        {!selectedId ? (
          <div className="empty-chat empty-chat--desktop-only">
            <div className="empty-chat-icon" aria-hidden>
              <svg viewBox="0 0 80 80" fill="none">
                <circle cx="40" cy="40" r="38" stroke="url(#emptyGrad)" strokeWidth="2" opacity="0.4" />
                <path d="M24 32c0-4.4 3.6-8 8-8h16c4.4 0 8 3.6 8 8v6c0 4.4-3.6 8-8 8H36l-8 6.5V46c-4.4 0-8-3.6-8-8v-6z" fill="url(#emptyGrad)" opacity="0.85" />
                <defs>
                  <linearGradient id="emptyGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#14b8a6" />
                    <stop offset="100%" stopColor="#6366f1" />
                  </linearGradient>
                </defs>
              </svg>
            </div>
            <h2>Welcome to TalkGrid</h2>
            <p>Select a conversation or start a new chat to begin messaging</p>
            <div className="empty-chat-hints">
              <span className="hint-chip">Direct messages</span>
              <span className="hint-chip">Group chats</span>
              <span className="hint-chip">Voice calls</span>
            </div>
          </div>
        ) : (
          <>
            <header className="chat-header">
              {isMobile && (
                <button
                  type="button"
                  className="chat-back-btn"
                  onClick={() => setMobileChatOpen(false)}
                  aria-label="Back to chats"
                >
                  <ArrowLeft size={20} />
                </button>
              )}
              {isGroup ? (
                <GroupAvatar name={currentConv?.name} size={40} />
              ) : (
                <div
                  className="chat-header-avatar-clickable"
                  onClick={() => other && setSelectedUserProfile(other)}
                  title="View profile & DP"
                >
                  <Avatar user={other} size={40} presence={isUserOnline(other?.id)} />
                </div>
              )}
              <div
                className="chat-header-main"
                onClick={() => !isGroup && other && setSelectedUserProfile(other)}
                style={{ cursor: !isGroup ? 'pointer' : 'default' }}
                title={!isGroup ? 'View user profile & bio' : undefined}
              >
                <h2 className="name">{convTitle(currentConv)}</h2>
                <p className={`chat-header-presence ${!isGroup && isUserOnline(other?.id) ? 'chat-header-presence--online' : ''}`}>
                  {isTyping ? (
                    <span className="typing-indicator">{typingLabel}</span>
                  ) : (
                    isGroup
                      ? `${memberCount} members${groupKeyReady ? ' · End-to-end encrypted' : ''}`
                      : isDirectE2EEReady
                        ? (isUserOnline(other?.id) ? 'Active now · End-to-end encrypted' : 'Offline · End-to-end encrypted')
                        : (isUserOnline(other?.id) ? 'Active now' : 'Offline')
                  )}
                </p>
              </div>
              <div className="orbit-chat-header-actions">
                {!isGroup && (
                  <button
                    type="button"
                    className="orbit-header-icon-btn"
                    onClick={() => voice.startCall()}
                    disabled={!other || voice.phase !== 'idle'}
                    title="Voice call"
                    aria-label="Start voice call"
                  >
                    <Phone size={18} />
                  </button>
                )}
                {isGroup && (
                  <button
                    type="button"
                    className="orbit-header-icon-btn"
                    onClick={() => { setShowGroupSettings(true); setGroupActionError(''); setShowChatMenu(false); }}
                    title="Group settings"
                    aria-label="Group settings"
                  >
                    <Settings size={18} />
                  </button>
                )}
                {!isMobile && (
                  <button
                    type="button"
                    className={`orbit-header-icon-btn ${showRightPanel ? 'active' : ''}`}
                    onClick={() => setShowRightPanel((v) => !v)}
                    title="Toggle conversation details"
                    aria-label="Toggle conversation details"
                  >
                    <PanelRight size={18} />
                  </button>
                )}
                <div className="chat-menu-wrap" ref={chatMenuRef}>
                  <button
                    type="button"
                    className="orbit-header-icon-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowChatMenu((open) => !open);
                    }}
                    title="Chat options"
                    aria-label="Chat options"
                    aria-expanded={showChatMenu}
                    aria-haspopup="menu"
                  >
                    <Ellipsis size={18} />
                  </button>
                  {showChatMenu && (
                  <div
                    className="chat-menu-dropdown"
                    role="menu"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className="chat-menu-item chat-menu-item--danger"
                      role="menuitem"
                      disabled={deletingChat}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteChat();
                      }}
                    >
                      {isOnlyGroupAdmin
                        ? 'Delete group'
                        : isGroup
                          ? 'Leave group'
                          : 'Delete chat'}
                    </button>
                  </div>
                )}
                </div>
              </div>
            </header>
            {chatActionError && (
              <div className="chat-action-error" role="alert">{chatActionError}</div>
            )}
            {sendError && (
              <div className="chat-action-error" role="alert">{sendError}</div>
            )}
            {!isGroup && peerKeyError && (
              <div className="chat-action-error" role="alert">{peerKeyError}</div>
            )}
            {showGroupSettings && isGroup && (
              <div className="group-settings-backdrop" onClick={() => setShowGroupSettings(false)}>
                <div className="group-settings-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Group settings">
                  <header className="group-settings-header">
                    <div>
                      <h3>{convTitle(currentConv)}</h3>
                      <p>{memberCount} members · {isGroupAdmin ? 'You are an admin' : 'Member'}</p>
                    </div>
                    <button type="button" className="group-settings-close" onClick={() => setShowGroupSettings(false)} aria-label="Close">×</button>
                  </header>
                  {groupActionError && <div className="group-settings-error">{groupActionError}</div>}
                  <div className="group-settings-members">
                    <p className="group-settings-label">Members</p>
                    {(currentConv?.members || []).map((m) => (
                      <div key={m.id} className="group-settings-member">
                        <Avatar user={m} size={40} presence={isUserOnline(m.id)} />
                        <div className="group-settings-member-info">
                          <span className="name">{m.display_name || m.username}</span>
                          {m.role === 'admin' && <span className="admin-badge">Admin</span>}
                        </div>
                        {isGroupAdmin && m.id !== user.id && m.role !== 'admin' && (
                          <div className="group-settings-member-actions">
                            <button
                              type="button"
                              className="btn-secondary btn-sm"
                              disabled={groupActionLoading}
                              onClick={() => handlePromoteMember(m.id)}
                            >
                              Make admin
                            </button>
                            <button
                              type="button"
                              className="btn-ghost btn-sm group-remove-btn"
                              disabled={groupActionLoading}
                              onClick={() => handleRemoveMember(m.id)}
                            >
                              Remove
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  {isGroupAdmin && (
                    <div className="group-settings-danger">
                      <button
                        type="button"
                        className="group-delete-btn"
                        disabled={groupActionLoading}
                        onClick={handleDeleteGroup}
                      >
                        Delete group
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
            <div className="chat-messages" ref={chatMessagesRef}>
              <div className="orbit-date-divider">
                <span className="orbit-date-line" />
                <span className="orbit-date-pill">Today</span>
                <span className="orbit-date-line" />
              </div>
              {loading ? (
                <div key="loading" className="chat-loading">
                  <div className="loading-spinner" aria-hidden />
                  <p>Loading messages…</p>
                </div>
              ) : (
                messages.map((msg, index) => {
                  const isMe = Number(msg.sender_id) === Number(user.id);
                  const msgId = msg.id ?? msg.ID ?? `msg-${index}`;
                  const createdRaw = msg.created_at ?? msg.CREATED_AT ?? msg.createdAt;
                  const createdDate = parseCreatedAt(createdRaw);
                  const timeStr = createdDate
                    ? createdDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    : '';
                  const canDelete = isMe;
                  const sender = msg.sender;
                  const senderLabel = sender?.display_name || sender?.username;
                  const hasReply = !!(msg.reply_to_id || msg.replyToId);
                  const senderNameForReply = isMe
                    ? (user.display_name || user.username)
                    : (senderLabel || (isGroup ? 'Someone' : (other?.display_name || other?.username || 'Them')));

                  // ── Mobile gesture: hold to delete (450ms), swipe-right to reply ──
                  const SWIPE_THRESHOLD = 60;
                  let touchStartX = 0;
                  let touchStartY = 0;
                  let isSwiping = false;
                  let triggered = false;
                  let holdTimer = null;
                  let holdTriggered = false;

                  const onTouchStart = (e) => {
                    touchStartX = e.touches[0].clientX;
                    touchStartY = e.touches[0].clientY;
                    isSwiping = false;
                    triggered = false;
                    holdTriggered = false;
                    const el = e.currentTarget;
                    el.classList.remove('message-bubble--snap-back', 'message-bubble--triggered');

                    // 550ms hold triggers delete option on mobile ONLY if finger is completely static
                    holdTimer = setTimeout(() => {
                      if (!isSwiping && !triggered) {
                        holdTriggered = true;
                        if (navigator.vibrate) {
                          try { navigator.vibrate(40); } catch (_) {}
                        }
                        openDeleteModal(msg);
                      }
                    }, 550);
                  };

                  const onTouchMove = (e) => {
                    const dx = e.touches[0].clientX - touchStartX;
                    const dy = e.touches[0].clientY - touchStartY;
                    // Any movement > 4px in any direction immediately cancels hold-to-delete!
                    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
                      if (holdTimer) {
                        clearTimeout(holdTimer);
                        holdTimer = null;
                      }
                    }
                    if (holdTriggered) return;
                    // Only swipe right; ignore if mainly vertical
                    if (!isSwiping && Math.abs(dy) > Math.abs(dx)) return;
                    if (dx <= 0) return;
                    isSwiping = true;
                    // Clamp to 80px max drag
                    const clamp = Math.min(dx, 80);
                    const el = e.currentTarget;
                    el.classList.add('message-bubble--swiping');
                    el.style.transform = `translateX(${clamp}px)`;
                    if (clamp >= SWIPE_THRESHOLD && !triggered) {
                      triggered = true;
                      el.classList.add('message-bubble--triggered');
                    }
                  };

                  const onTouchEnd = (e) => {
                    if (holdTimer) {
                      clearTimeout(holdTimer);
                      holdTimer = null;
                    }
                    const el = e.currentTarget;
                    el.classList.remove('message-bubble--swiping');
                    el.classList.add('message-bubble--snap-back');
                    el.style.transform = '';
                    if (holdTriggered) {
                      holdTriggered = false;
                      return;
                    }
                    if (triggered) {
                      setReplyingTo({
                        id: msg.id ?? msg.ID,
                        content: msg.content,
                        senderName: senderNameForReply,
                      });
                    }
                    setTimeout(() => {
                      el.classList.remove('message-bubble--snap-back', 'message-bubble--triggered');
                    }, 350);
                  };

                  const onTouchCancel = () => {
                    if (holdTimer) {
                      clearTimeout(holdTimer);
                      holdTimer = null;
                    }
                  };

                  const onContextMenu = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    // If user was swiping or hold cancelled, don't trigger context menu
                    if (isSwiping || triggered) return;
                    openDeleteModal(msg);
                  };

                  return (
                    <div key={msgId} className={`message-row ${isMe ? 'me' : ''}`}>
                      {!isMe && (
                        <div className="orbit-msg-avatar">
                          <Avatar user={sender || other} size={28} />
                        </div>
                      )}
                      <div className={`orbit-msg-col ${isMe ? 'me' : ''}`}>
                        <div className={`orbit-msg-meta ${isMe ? 'me' : ''}`}>
                          {isMe ? (
                            <>
                              <span className="orbit-msg-time">{timeStr}</span>
                              <span className="orbit-msg-sender">You</span>
                            </>
                          ) : (
                            <>
                              <span className="orbit-msg-sender">{senderNameForReply}</span>
                              <span className="orbit-msg-time">{timeStr}</span>
                            </>
                          )}
                        </div>
                        <div
                          className="message-bubble"
                          onTouchStart={onTouchStart}
                          onTouchMove={onTouchMove}
                          onTouchEnd={onTouchEnd}
                          onTouchCancel={onTouchCancel}
                          onContextMenu={onContextMenu}
                        >
                          {hasReply && (
                            <div className="reply-quote">
                              <span className="reply-quote-sender">
                                {msg.reply_to_sender_name || msg.replyToSenderName || 'Message'}
                              </span>
                              <span className="reply-quote-content">
                                {msg.reply_to_content || msg.replyToContent || ''}
                              </span>
                            </div>
                          )}
                          <button
                            type="button"
                            className="message-reply-btn"
                            onTouchStart={(e) => {
                              e.stopPropagation();
                              if (holdTimer) {
                                clearTimeout(holdTimer);
                                holdTimer = null;
                              }
                            }}
                            onTouchMove={(e) => e.stopPropagation()}
                            onTouchEnd={(e) => e.stopPropagation()}
                            onTouchCancel={(e) => e.stopPropagation()}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (holdTimer) {
                                clearTimeout(holdTimer);
                                holdTimer = null;
                              }
                              setReplyingTo({
                                id: msg.id ?? msg.ID,
                                content: msg.content,
                                senderName: senderNameForReply,
                              });
                            }}
                            title="Reply"
                            aria-label="Reply to message"
                          >
                            <Reply size={14} />
                          </button>
                          {(() => {
                            const mediaUrl = msg.media_url || msg.mediaUrl;
                            if (!mediaUrl) return null;
                            const mType = msg.media_type || msg.mediaType;
                            const isAudio = mType === 'audio' || (!mType && /\.(mp3|wav|m4a)($|\?)/i.test(mediaUrl));
                            const isVideo = !isAudio && (mType === 'video' || /\.(mp4|webm|mov|ogg)($|\?)/i.test(mediaUrl));
                            return (
                              <div className={`message-media-attachment ${isAudio ? 'message-media-attachment--audio' : ''}`}>
                                {isAudio ? (
                                  <audio
                                    src={mediaUrl}
                                    controls
                                    className="message-audio-player"
                                    preload="metadata"
                                  />
                                ) : isVideo ? (
                                  <video
                                    src={mediaUrl}
                                    controls
                                    className="message-video-player"
                                    preload="metadata"
                                  />
                                ) : (
                                  <img
                                    src={mediaUrl}
                                    alt="Shared media"
                                    className="message-image-preview"
                                    loading="lazy"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setLightboxMedia({ url: mediaUrl, type: 'image' });
                                    }}
                                  />
                                )}
                              </div>
                            );
                          })()}
                          {msg.content && msg.content !== '🔒 Encrypted message' && (
                            <div className="message-text-content">{msg.content}</div>
                          )}
                          {msg.content === '🔒 Encrypted message' && !msg.media_url && !msg.mediaUrl && (
                            <div className="message-text-content">{msg.content}</div>
                          )}
                        </div>
                        {isMe && (
                          <div className="orbit-msg-status">
                            {msg.status === 'seen' ? (
                              <>
                                <span>Seen</span>
                                <CheckCheck size={14} className="orbit-seen-icon" />
                              </>
                            ) : (
                              <>
                                <span>Sent</span>
                                <Check size={13} className="orbit-sent-icon" />
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              {isTyping && (
                <div className="orbit-typing-row">
                  <span className="orbit-typing-dots">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>{typingLabel}</span>
                </div>
              )}
              <div key="messages-end" ref={messagesEndRef} />
            </div>
          </>
        )}
        <form className="chat-input-wrap" onSubmit={handleSend}>
          <div className={`orbit-composer-card ${!selectedId ? 'chat-input-disabled' : ''}`}>
            {mediaPreviewUrl && (
              <div className="chat-media-preview-bar">
                <div className="chat-media-preview-thumb">
                  {selectedMediaFile?.type?.startsWith('video') ? (
                    <video src={mediaPreviewUrl} className="preview-media-element" />
                  ) : (
                    <img src={mediaPreviewUrl} alt="Preview" className="preview-media-element" />
                  )}
                  <span className="preview-media-badge">
                    {selectedMediaFile?.type?.startsWith('video') ? '🎥 Video' : '📷 Photo'}
                  </span>
                </div>
                <div className="chat-media-preview-info">
                  <span className="chat-media-filename">{selectedMediaFile?.name}</span>
                  <span className="chat-media-filesize">
                    {selectedMediaFile?.size ? `${(selectedMediaFile.size / (1024 * 1024)).toFixed(1)} MB` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  className="reply-preview-close"
                  onClick={clearSelectedMedia}
                  aria-label="Remove media"
                >
                  ×
                </button>
              </div>
            )}
            {replyingTo && (
              <div className="reply-preview-bar">
                <div className="reply-preview-content">
                  <span className="reply-preview-sender">{replyingTo.senderName}</span>
                  <span className="reply-preview-text">{replyingTo.content}</span>
                </div>
                <button
                  type="button"
                  className="reply-preview-close"
                  onClick={() => setReplyingTo(null)}
                  aria-label="Cancel reply"
                >
                  ×
                </button>
              </div>
            )}
            <input
              type="file"
              ref={mediaInputRef}
              accept="image/*,video/*"
              style={{ display: 'none' }}
              onChange={handleMediaSelect}
            />
            {isRecordingVoice ? (
              <div className="orbit-voice-recorder-bar">
                <div className="orbit-voice-rec-info">
                  <span className="orbit-voice-rec-dot" />
                  <span className="orbit-voice-rec-label">Recording voice message</span>
                  <span className="orbit-voice-rec-timer">{formatRecordTime(voiceRecordSeconds)}</span>
                </div>
                <div className="orbit-voice-rec-actions">
                  <button
                    type="button"
                    className="orbit-voice-cancel-btn"
                    onClick={cancelVoiceRecording}
                    title="Discard recording"
                    aria-label="Discard recording"
                  >
                    <Trash2 size={16} />
                    <span>Cancel</span>
                  </button>
                  <button
                    type="button"
                    className="orbit-send-pill-btn"
                    onClick={stopAndSendVoiceRecording}
                    title="Send voice message"
                    aria-label="Send voice message"
                  >
                    <span>Send</span>
                    <ArrowUp size={15} />
                  </button>
                </div>
              </div>
            ) : (
              <>
                <textarea
                  ref={textareaRef}
                  className="orbit-composer-textarea"
                  value={inputValue}
                  onChange={(e) => {
                    setInputValue(e.target.value);
                    const t = e.target;
                    t.style.height = 'auto';
                    t.style.height = `${Math.min(t.scrollHeight, 120)}px`;

                    const sock = getSocket();
                    if (sock && selectedId) {
                      sock.emit('typing:start', { conversationId: selectedId });
                      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
                      typingTimeoutRef.current = setTimeout(() => {
                        sock.emit('typing:stop', { conversationId: selectedId });
                      }, 2000);
                    }
                  }}
                  placeholder={
                    selectedId
                      ? (selectedMediaFile
                        ? 'Add a caption (optional)...'
                        : `Write a message to ${convTitle(currentConv) || 'chat'}...`)
                      : 'Select a conversation to start messaging'
                  }
                  rows={2}
                  disabled={!selectedId || uploadingMedia || sendingVoiceMessage}
                  onKeyDown={handleKeyDown}
                  enterKeyHint="send"
                  autoComplete="off"
                  autoCorrect="on"
                />
                <div className="orbit-composer-toolbar">
                  <div className="orbit-composer-tools">
                    <button
                      type="button"
                      className="orbit-tool-btn"
                      title="Attach photo or video"
                      disabled={!selectedId || uploadingMedia || sendingVoiceMessage}
                      onClick={() => mediaInputRef.current?.click()}
                    >
                      <Plus size={17} />
                    </button>
                    <button
                      type="button"
                      className="orbit-tool-btn"
                      title="Send photo or video"
                      disabled={!selectedId || uploadingMedia || sendingVoiceMessage}
                      onClick={() => mediaInputRef.current?.click()}
                    >
                      <ImageIcon size={16} />
                    </button>
                    <button
                      type="button"
                      className="orbit-tool-btn"
                      title="Take a photo with camera"
                      aria-label="Take photo"
                      disabled={!selectedId || uploadingMedia || sendingVoiceMessage}
                      onClick={openCameraModal}
                    >
                      <Camera size={16} />
                    </button>
                    <button
                      type="button"
                      className="orbit-tool-btn"
                      title="Record voice message"
                      aria-label="Record voice message"
                      disabled={!selectedId || uploadingMedia || sendingVoiceMessage}
                      onClick={startVoiceRecording}
                    >
                      <Mic size={16} />
                    </button>
                    <span className="orbit-enter-hint">↵ to send</span>
                  </div>
                  <button
                    type="submit"
                    className="orbit-send-pill-btn"
                    aria-label="Send"
                    disabled={!selectedId || (!inputValue.trim() && !selectedMediaFile) || uploadingMedia || sendingVoiceMessage}
                  >
                    {uploadingMedia || sendingVoiceMessage ? (
                      <>
                        <span className="send-btn-spinner" />
                        <span>{sendingVoiceMessage ? 'Sending' : 'Uploading'}</span>
                      </>
                    ) : (
                      <>
                        <span>Send</span>
                        <ArrowUp size={15} />
                      </>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
          <div className="orbit-composer-footer">
            <span>
              <LockKeyhole size={12} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }} />
              {(!isGroup && isDirectE2EEReady) || (isGroup && groupKeyReady) ? 'End-to-end encrypted' : 'Messages stay in your workspace'}
            </span>
            <span className="orbit-connection-pill">
              {socket?.connected ? 'Connected' : 'Connecting'}
              <span className={`orbit-status-dot ${socket?.connected ? 'online' : ''}`} />
            </span>
          </div>
        </form>
      </main>

      {/* Column 4: Orbit Right Details Sidebar */}
      {selectedId && showRightPanel && !isMobile && (
        <aside className="orbit-details-panel">
          <div className="orbit-details-header">
            <span className="orbit-details-title">Conversation</span>
            <button
              type="button"
              className="orbit-header-icon-btn"
              onClick={() => setShowRightPanel(false)}
              title="Close panel"
              aria-label="Close panel"
            >
              <X size={16} />
            </button>
          </div>

          <div className="orbit-details-profile">
            <div className="orbit-details-avatar-wrap">
              {isGroup ? (
                <GroupAvatar name={currentConv?.name} size={72} />
              ) : (
                <Avatar user={other} size={72} presence={isUserOnline(other?.id)} />
              )}
            </div>
            <h3 className="orbit-details-name">{convTitle(currentConv)}</h3>
            <p className="orbit-details-sub">
              {isGroup
                ? `${memberCount} members`
                : (other?.bio?.trim() ? other.bio : `@${other?.username || 'user'}`)}
            </p>
            <div className="orbit-details-actions">
              {!isGroup ? (
                <button
                  type="button"
                  className="orbit-details-btn"
                  onClick={() => voice.startCall()}
                  disabled={!other || voice.phase !== 'idle'}
                >
                  <Phone size={14} />
                  <span>Voice call</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="orbit-details-btn"
                  onClick={() => { setShowGroupSettings(true); setGroupActionError(''); }}
                >
                  <Settings size={14} />
                  <span>Settings</span>
                </button>
              )}
              {!isGroup && (
                <button
                  type="button"
                  className="orbit-details-btn orbit-details-btn--icon"
                  onClick={() => other && setSelectedUserProfile(other)}
                  title="View full profile"
                >
                  <Users size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="orbit-details-section">
            <div className="orbit-details-section-head">
              <span>Shared in this chat</span>
              <span className="orbit-details-count">{sharedMediaMessages.length}</span>
            </div>
            {sharedMediaMessages.length === 0 ? (
              <p className="orbit-details-empty">No photos or videos shared yet.</p>
            ) : (
              <div className="orbit-shared-list">
                {sharedMediaMessages.slice(-6).reverse().map((m, idx) => {
                  const mUrl = m.media_url || m.mediaUrl;
                  const mType = m.media_type || m.mediaType;
                  const isAud = mType === 'audio';
                  const isVid = !isAud && (mType === 'video' || /\.(mp4|webm|mov|ogg)($|\?)/i.test(mUrl || ''));
                  return (
                    <button
                      key={m.id || idx}
                      type="button"
                      className="orbit-shared-item"
                      onClick={() => {
                        if (isAud) {
                          window.open(mUrl, '_blank');
                        } else {
                          setLightboxMedia({ url: mUrl, type: isVid ? 'video' : 'image' });
                        }
                      }}
                    >
                      <div className="orbit-shared-icon">
                        {isAud ? <Mic size={16} /> : isVid ? <VideoIcon size={16} /> : <ImageIcon size={16} />}
                      </div>
                      <div className="orbit-shared-meta">
                        <div className="orbit-shared-name">
                          {isAud ? 'Voice message' : isVid ? 'Shared video' : 'Shared photo'}
                        </div>
                        <div className="orbit-shared-date">
                          {formatConvTime(m.created_at || m.createdAt)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {isGroup && (
            <div className="orbit-details-section">
              <div className="orbit-details-section-head">
                <span>People here</span>
                <span className="orbit-details-count">{memberCount}</span>
              </div>
              <div className="orbit-people-row">
                {(currentConv?.members || []).slice(0, 5).map((m) => (
                  <Avatar key={m.id} user={m} size={32} presence={isUserOnline(m.id)} />
                ))}
                {isGroupAdmin && (
                  <button
                    type="button"
                    className="orbit-people-more-btn"
                    onClick={() => { setShowGroupSettings(true); setGroupActionError(''); }}
                    title="Manage members"
                  >
                    <Plus size={14} />
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="orbit-details-tip-card">
            <div className="orbit-details-tip-title">
              <Sparkles size={14} />
              <span>{isGroup ? 'Group chat' : 'End-to-end encrypted'}</span>
            </div>
            <p className="orbit-details-tip-desc">
              {isGroup
                ? 'Share photos, videos, and encrypted messages with everyone in one place.'
                : 'Messages are encrypted locally on your device so only you and the recipient can read them.'}
            </p>
          </div>
        </aside>
      )}

      {deleteTarget && (
        <div className="delete-modal-overlay" onClick={() => setDeleteTarget(null)}>
          <div className="delete-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="delete-modal-icon">
              <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 6h18"/>
                <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/>
                <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
                <line x1="10" y1="11" x2="10" y2="17"/>
                <line x1="14" y1="11" x2="14" y2="17"/>
              </svg>
            </div>
            <h3 className="delete-modal-title">Delete message?</h3>
            {deleteTarget.content && (
              <div className="delete-modal-preview">
                "{deleteTarget.content.length > 70 ? deleteTarget.content.slice(0, 70) + '…' : deleteTarget.content}"
              </div>
            )}
            <p className="delete-modal-desc">
              {deleteTarget.canDeleteForBoth
                ? 'You can delete this message for everyone or only for yourself.'
                : deleteTarget.isMe
                ? 'Sent more than 5 minutes ago. You can only delete it for yourself.'
                : 'This message will be removed from your chat only.'}
            </p>
            <div className="delete-modal-actions">
              <button
                type="button"
                className="delete-modal-btn delete-modal-btn--reply"
                onClick={() => {
                  setReplyingTo({
                    id: deleteTarget.id,
                    content: deleteTarget.content,
                    senderName: deleteTarget.senderName,
                  });
                  setDeleteTarget(null);
                }}
              >
                <span className="btn-icon">↩</span>
                <div className="btn-text">
                  <span className="btn-label">Reply to message</span>
                  <span className="btn-sub">Quote this message in your reply</span>
                </div>
              </button>
              {deleteTarget.canDeleteForBoth && (
                <button
                  type="button"
                  className="delete-modal-btn delete-modal-btn--everyone"
                  onClick={() => confirmDeleteMessage('everyone')}
                  disabled={deletingMessage}
                >
                  <span className="btn-icon">👥</span>
                  <div className="btn-text">
                    <span className="btn-label">Delete for both</span>
                    <span className="btn-sub">Remove for everyone in this chat</span>
                  </div>
                </button>
              )}
              <button
                type="button"
                className="delete-modal-btn delete-modal-btn--me"
                onClick={() => confirmDeleteMessage('me')}
                disabled={deletingMessage}
              >
                <span className="btn-icon">👤</span>
                <div className="btn-text">
                  <span className="btn-label">Delete for me</span>
                  <span className="btn-sub">Remove only from your view</span>
                </div>
              </button>
              <button
                type="button"
                className="delete-modal-btn delete-modal-btn--cancel"
                onClick={() => setDeleteTarget(null)}
                disabled={deletingMessage}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit My Profile Modal */}
      {showProfileModal && (
        <div className="profile-modal-overlay" onClick={() => setShowProfileModal(false)}>
          <div className="profile-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="profile-modal-header">
              <h3>Profile &amp; Status</h3>
              <button
                type="button"
                className="profile-modal-close"
                onClick={() => setShowProfileModal(false)}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <div className="profile-avatar-section">
              <input
                type="file"
                ref={avatarInputRef}
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handleAvatarSelect}
              />
              <div
                className="profile-avatar-wrapper"
                onClick={() => !uploadingAvatar && avatarInputRef.current?.click()}
                title="Change profile picture"
              >
                <Avatar
                  user={{
                    ...user,
                    avatar_url: profileAvatarUrl,
                    avatarUrl: profileAvatarUrl,
                    display_name: profileDisplayName,
                  }}
                  size={96}
                />
                <div className="profile-avatar-overlay">
                  {uploadingAvatar ? (
                    <span className="send-btn-spinner" />
                  ) : (
                    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
                      <circle cx="12" cy="13" r="4"/>
                    </svg>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="btn-secondary btn-sm change-dp-btn"
                disabled={uploadingAvatar}
                onClick={() => avatarInputRef.current?.click()}
              >
                {uploadingAvatar ? 'Uploading...' : 'Change Profile Picture'}
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="profile-form">
              <div className="profile-form-group">
                <label htmlFor="profile-username">Username</label>
                <input
                  id="profile-username"
                  type="text"
                  value={user.username}
                  disabled
                  className="profile-input profile-input--disabled"
                />
              </div>

              <div className="profile-form-group">
                <label htmlFor="profile-displayname">Display Name</label>
                <input
                  id="profile-displayname"
                  type="text"
                  value={profileDisplayName}
                  onChange={(e) => setProfileDisplayName(e.target.value)}
                  placeholder="Your display name"
                  maxLength={50}
                  className="profile-input"
                />
              </div>

              <div className="profile-form-group">
                <div className="profile-label-row">
                  <label htmlFor="profile-bio">Bio / About</label>
                  <span className="profile-char-count">{profileBio.length}/160</span>
                </div>
                <textarea
                  id="profile-bio"
                  value={profileBio}
                  onChange={(e) => setProfileBio(e.target.value)}
                  placeholder="Hey there! I am using TalkGrid."
                  rows={3}
                  maxLength={160}
                  className="profile-textarea"
                />
              </div>

              {profileStatusMsg && (
                <p className={`profile-status-msg ${profileStatusMsg.includes('failed') ? 'error' : 'success'}`}>
                  {profileStatusMsg}
                </p>
              )}

              <div className="profile-modal-actions">
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  onClick={() => setShowProfileModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary btn-sm"
                  disabled={savingProfile || uploadingAvatar}
                >
                  {savingProfile ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View User Profile Modal */}
      {selectedUserProfile && (
        <div className="profile-modal-overlay" onClick={() => setSelectedUserProfile(null)}>
          <div className="profile-modal-box user-view-box" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="profile-modal-close"
              onClick={() => setSelectedUserProfile(null)}
              aria-label="Close"
            >
              ×
            </button>
            <div className="user-view-header">
              <Avatar user={selectedUserProfile} size={100} presence={isUserOnline(selectedUserProfile.id)} />
              <h3 className="user-view-name">
                {selectedUserProfile.display_name || selectedUserProfile.displayName || selectedUserProfile.username}
              </h3>
              <span className="user-view-username">@{selectedUserProfile.username}</span>
            </div>

            <div className="user-view-body">
              <div className="user-view-section">
                <span className="user-view-label">About / Bio</span>
                <p className="user-view-bio">
                  {selectedUserProfile.bio?.trim() ? selectedUserProfile.bio : 'Hey there! I am using TalkGrid.'}
                </p>
              </div>
              <div className="user-view-section">
                <span className="user-view-label">Status</span>
                <span className={`user-view-presence ${isUserOnline(selectedUserProfile.id) ? 'online' : 'offline'}`}>
                  {isUserOnline(selectedUserProfile.id) ? '● Online' : '○ Offline'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Media Lightbox */}
      {lightboxMedia && (
        <div className="lightbox-overlay" onClick={() => setLightboxMedia(null)}>
          <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="lightbox-close-btn"
              onClick={() => setLightboxMedia(null)}
              aria-label="Close viewer"
            >
              ×
            </button>
            {lightboxMedia.type === 'video' ? (
              <video src={lightboxMedia.url} controls autoPlay className="lightbox-video" />
            ) : (
              <img src={lightboxMedia.url} alt="Full view" className="lightbox-image" />
            )}
            <div className="lightbox-toolbar">
              <a
                href={lightboxMedia.url}
                target="_blank"
                rel="noreferrer"
                download
                className="lightbox-download-link"
              >
                Open Full Resolution ↗
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Camera Photo Capture Modal */}
      {showCameraModal && (
        <div className="camera-modal-overlay" onClick={closeCameraModal}>
          <div className="camera-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="camera-modal-header">
              <div className="camera-modal-title">
                <Camera size={18} />
                <span>Take a photo</span>
              </div>
              <button
                type="button"
                className="profile-modal-close"
                onClick={closeCameraModal}
                aria-label="Close camera"
              >
                <X size={18} />
              </button>
            </div>

            <div className="camera-viewport">
              {cameraError ? (
                <div className="camera-error-state">
                  <Camera size={32} />
                  <p>{cameraError}</p>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => {
                      closeCameraModal();
                      mediaInputRef.current?.click();
                    }}
                  >
                    Choose from files instead
                  </button>
                </div>
              ) : capturedPhotoUrl ? (
                <img
                  src={capturedPhotoUrl}
                  alt="Captured preview"
                  className="camera-captured-img"
                />
              ) : (
                <video
                  ref={cameraVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`camera-live-video ${cameraFacing === 'user' ? 'mirrored' : ''}`}
                />
              )}
            </div>

            {capturedPhotoUrl ? (
              <div className="camera-post-capture">
                <input
                  type="text"
                  className="camera-caption-input"
                  value={cameraCaption}
                  onChange={(e) => setCameraCaption(e.target.value)}
                  placeholder="Add a caption (optional)..."
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSendCapturedPhoto();
                    }
                  }}
                />
                <div className="camera-actions-row">
                  <button
                    type="button"
                    className="camera-secondary-btn"
                    onClick={handleRetakePhoto}
                    disabled={sendingCapturedPhoto}
                  >
                    <RotateCcw size={15} />
                    <span>Retake</span>
                  </button>
                  <button
                    type="button"
                    className="orbit-send-pill-btn"
                    onClick={handleSendCapturedPhoto}
                    disabled={sendingCapturedPhoto}
                  >
                    {sendingCapturedPhoto ? (
                      <>
                        <span className="send-btn-spinner" />
                        <span>Sending...</span>
                      </>
                    ) : (
                      <>
                        <span>Send photo</span>
                        <ArrowUp size={15} />
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              !cameraError && (
                <div className="camera-live-controls">
                  <button
                    type="button"
                    className="camera-flip-btn"
                    onClick={handleFlipCamera}
                    title="Switch camera"
                    aria-label="Switch camera"
                  >
                    <SwitchCamera size={18} />
                  </button>
                  <button
                    type="button"
                    className="camera-shutter-btn"
                    onClick={handleCapturePhoto}
                    title="Capture photo"
                    aria-label="Capture photo"
                  >
                    <span className="camera-shutter-inner" />
                  </button>
                  <div style={{ width: 40 }} />
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
