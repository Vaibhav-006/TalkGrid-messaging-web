import { useState } from 'react';

export default function Avatar({ user, size = 40, presence, className = '' }) {
  if (!user) return null;
  const [imgError, setImgError] = useState(false);
  const name = user.display_name || user.displayName || user.username || '?';
  const initial = name.charAt(0).toUpperCase();
  const color = user.avatar_color || user.avatarColor || '#25D366';
  const avatarUrl = user.avatar_url || user.avatarUrl;
  const showPresence = presence !== undefined && presence !== null;

  return (
    <span
      className={`avatar-with-presence ${className}`}
      style={{
        width: size,
        height: size,
        display: 'inline-flex',
        position: 'relative',
        flexShrink: 0,
        verticalAlign: 'middle',
      }}
    >
      {avatarUrl && !imgError ? (
        <img
          src={avatarUrl}
          alt={name}
          onError={() => setImgError(true)}
          style={{
            width: size,
            height: size,
            borderRadius: '50%',
            objectFit: 'cover',
            display: 'block',
          }}
        />
      ) : (
        <div
          className="avatar avatar--gradient"
          style={{
            width: size,
            height: size,
            borderRadius: '50%',
            background: `linear-gradient(135deg, ${color} 0%, color-mix(in srgb, ${color} 70%, #000) 100%)`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 600,
            fontSize: size * 0.45,
            color: '#fff',
          }}
        >
          {initial}
        </div>
      )}
      {showPresence && (
        <span
          className={`presence-dot ${presence ? 'presence-dot--online' : 'presence-dot--offline'}`}
          style={{
            width: Math.max(8, size * 0.26),
            height: Math.max(8, size * 0.26),
          }}
          title={presence ? 'Online' : 'Offline'}
          aria-label={presence ? 'Online' : 'Offline'}
        />
      )}
    </span>
  );
}
