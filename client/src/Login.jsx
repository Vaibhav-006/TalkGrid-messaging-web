import { useState } from 'react';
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

export default function Login({ onLogin, onSwitch, error, setError }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const { user, token } = await api.login(username, password);
      onLogin(user, token, password);
    } catch (err) {
      setError(err.message || 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="tg-auth-login-page">
      <div className="tg-login-shell">
        {/* Left Hero */}
        <div className="tg-login-hero">
          <div className="tg-brand-stack">
            <div className="tg-brand-circle">
              <TalkGridMark />
            </div>
            <span className="tg-brand-name">TalkGrid</span>
          </div>

          <div className="tg-hero-center">
            <div className="tg-hero-graphic" aria-hidden>
              <div className="tg-ring tg-ring--outer" />
              <div className="tg-ring tg-ring--inner" />
              <div className="tg-sphere-main">
                <div className="tg-sphere-grid">
                  <span /><span /><span /><span />
                </div>
              </div>
              <div className="tg-node tg-node--coral" />
              <div className="tg-node tg-node--blue" />
              <div className="tg-dot tg-dot--1" />
              <div className="tg-dot tg-dot--2" />
              <div className="tg-dot tg-dot--3" />
            </div>

            <div className="tg-hero-copy">
              <h1 className="tg-hero-title">
                Good ideas start with a<br />hello.
              </h1>
              <p className="tg-hero-sub">
                Your people, groups, and private conversations—<br />
                back in TalkGrid.
              </p>
            </div>
          </div>

          <div className="tg-login-footer">
            <span>A little more human, a little more private.</span>
            <span className="tg-login-footer-status">
              <span className="tg-coral-dot" />
              End-to-end encrypted
            </span>
          </div>
        </div>

        {/* Right Floating Warm Cream Card */}
        <div className="tg-login-card-col">
          <div className="tg-login-card">
            <h2 className="tg-card-title">Welcome back</h2>
            <p className="tg-card-sub">Pick up where the conversations left off.</p>

            {error && <div className="auth-error">{error}</div>}

            <form onSubmit={handleSubmit} className="tg-auth-form">
              <div className="tg-field">
                <label htmlFor="username">Username</label>
                <input
                  id="username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter your username"
                  required
                />
                <span className="tg-field-hint">Use your TalkGrid username.</span>
              </div>

              <div className="tg-field">
                <label htmlFor="password">Password</label>
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                />
              </div>

              <button type="submit" className="tg-auth-submit" disabled={submitting}>
                {submitting ? 'Signing in...' : 'Sign in to TalkGrid'}
              </button>
            </form>

            <div className="tg-card-divider">
              <span className="tg-card-divider-line" />
              <span className="tg-card-divider-text">YOUR SPACE IS WAITING</span>
              <span className="tg-card-divider-line" />
            </div>

            <p className="tg-card-toggle">
              New to TalkGrid?{' '}
              <button type="button" onClick={onSwitch}>
                Create your account
              </button>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
