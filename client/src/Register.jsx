import { useState } from 'react';
import { Layers, MessageCircle, Phone } from 'lucide-react';
import * as api from './api';

function TalkGridMark() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
      <rect x="8.5" y="8.5" width="2.6" height="2.6" rx="0.7" fill="currentColor" stroke="none" />
      <rect x="12.9" y="8.5" width="2.6" height="2.6" rx="0.7" fill="currentColor" stroke="none" />
      <rect x="8.5" y="12.9" width="2.6" height="2.6" rx="0.7" fill="currentColor" stroke="none" />
      <rect x="12.9" y="12.9" width="2.6" height="2.6" rx="0.7" fill="currentColor" stroke="none" />
    </svg>
  );
}

export default function Register({ onRegister, onSwitch, error, setError }) {
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const { user, token } = await api.register(username, password, displayName || username);
      onRegister(user, token, password);
    } catch (err) {
      setError(err.message || 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="tg-auth-register-page">
      <div className="tg-register-shell">
        {/* Left Form Column */}
        <div className="tg-register-form-col">
          <div className="tg-brand-stack tg-brand-stack--dark">
            <div className="tg-brand-circle">
              <TalkGridMark />
            </div>
            <span className="tg-brand-name tg-brand-name--dark">TalkGrid</span>
          </div>

          <div className="tg-register-form-wrap">
            <span className="tg-kicker">YOUR NEXT CHAPTER</span>
            <h1 className="tg-register-title">Make room for your people.</h1>
            <p className="tg-register-sub">
              A calmer, private place for the conversations that move things forward.
            </p>

            {error && <div className="auth-error">{error}</div>}

            <form onSubmit={handleSubmit} className="tg-auth-form">
              <div className="tg-field-row">
                <div className="tg-field">
                  <label htmlFor="reg-username">Username</label>
                  <input
                    id="reg-username"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="alex_morgan"
                    required
                  />
                </div>
                <div className="tg-field">
                  <label htmlFor="reg-displayname">Display name</label>
                  <input
                    id="reg-displayname"
                    type="text"
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Alex Morgan"
                  />
                </div>
              </div>

              <div className="tg-field">
                <label htmlFor="reg-password">Password</label>
                <input
                  id="reg-password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                />
                <span className="tg-field-hint">
                  At least 4 characters. Secures your encrypted messages across devices.
                </span>
              </div>

              <button type="submit" className="tg-auth-submit" disabled={submitting}>
                {submitting ? 'Creating account...' : 'Create my TalkGrid'}
              </button>
            </form>

            <p className="tg-card-toggle">
              Already have an account?{' '}
              <button type="button" onClick={onSwitch}>
                Sign in
              </button>
            </p>
          </div>
        </div>

        {/* Right Dark Plum Feature Card */}
        <div className="tg-register-side-col">
          <div className="tg-register-side-card">
            <div className="tg-side-graphic" aria-hidden>
              <div className="tg-ring tg-ring--outer" />
              <div className="tg-ring tg-ring--inner" />
              <div className="tg-sphere-main tg-sphere-main--sm">
                <div className="tg-sphere-grid">
                  <span /><span /><span /><span />
                </div>
              </div>
              <div className="tg-node tg-node--coral" />
              <div className="tg-node tg-node--blue" />
              <div className="tg-dot tg-dot--1" />
              <div className="tg-dot tg-dot--2" />
            </div>

            <div className="tg-side-content">
              <span className="tg-kicker">TALKGRID</span>
              <h2 className="tg-side-title">A little more in sync.</h2>
              <ul className="tg-side-features">
                <li>
                  <MessageCircle size={16} className="tg-side-feat-icon" />
                  <span>Conversations that stay private</span>
                </li>
                <li>
                  <Layers size={16} className="tg-side-feat-icon" />
                  <span>Groups with room to breathe</span>
                </li>
                <li>
                  <Phone size={16} className="tg-side-feat-icon" />
                  <span>Voice calls &amp; media, always within reach</span>
                </li>
              </ul>
            </div>

            <div className="tg-side-footer">
              End-to-end encrypted by default
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
