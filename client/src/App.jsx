import React, { useState, useCallback, useEffect } from 'react';
import { Routes, Route, Link, useLocation } from 'react-router-dom';
import Home from './pages/Home';
import CreateEditRoutine from './pages/CreateEditRoutine';
import CreateEditTemplate from './pages/CreateEditTemplate';
import ManageRoutines from './pages/ManageRoutines';
import PlayToday from './pages/PlayToday';
import Playback from './pages/Playback';
import Config from './pages/Config';
import Tracking from './pages/Tracking';
import Help from './pages/Help';
import Toast from './components/Toast';
import LoginPage from './components/LoginPage';
import { useConfig } from './contexts/ConfigContext';
import { useAuth } from './contexts/AuthContext';
import { AdMob, BannerAdSize, BannerAdPosition } from '@capacitor-community/admob';

export default function App() {
  const location = useLocation();
  const [toast, setToast] = useState(null);
  const { t } = useConfig();
  const { user, logout } = useAuth();

  useEffect(() => {
    const initAds = async () => {
      try {
        await AdMob.initialize({
          requestTrackingAuthorization: true,
          initializeForTesting: true
        });
        await AdMob.showBanner({
          adId: 'ca-app-pub-3940256099942544/6300978111', // Google Test Banner ID
          adSize: BannerAdSize.ADAPTIVE_BANNER,
          position: BannerAdPosition.BOTTOM_CENTER,
          margin: 0,
          isTesting: true
        });
      } catch (err) {
        console.warn('AdMob skipped: running in browser or missing plugin.', err);
      }
    };
    initAds();
  }, []);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
  }, []);

  // Strict Authentication Guard: If user is not authenticated with Google, block all access and show LoginPage
  if (!user) {
    return <LoginPage />;
  }

  const navItems = [
    { path: '/', label: t('Nav.Brand'), isLogo: true },
    { path: '/', label: t('Nav.Home') },
    { path: '/create', label: t('Nav.Create') },
    { path: '/manage', label: t('Nav.Routines') },
    { path: '/play-today', label: t('Nav.Play') },
    { path: '/tracking', label: t('Nav.Tracking') },
    { path: '/config', label: t('Nav.Config') },
    { path: '/help', label: t('Nav.Help') }
  ];

  return (
    <>
      <nav className="nav">
        <Link to="/" className="nav-brand">
          <span className="brand-icon">⚡</span>
          <span className="brand-name">{t('Nav.Brand')}</span>
          <span className="version-pill" style={{ fontSize: '0.68rem', padding: '2px 6px', borderRadius: '10px', background: 'rgba(99, 102, 241, 0.2)', color: 'var(--primary)', fontWeight: 700, marginLeft: 6 }}>v1.2 (3-Level & Media)</span>
        </Link>
        <div className="nav-links">
          {navItems.filter((n) => !n.isLogo).map((n) => (
            <Link
              key={n.path + n.label}
              to={n.path}
              className={`nav-link${location.pathname === n.path ? ' active' : ''}${n.label === '▶ Play' ? ' play' : ''}`}
            >
              {n.label}
            </Link>
          ))}
        </div>

        {/* User Profile & Logout Control */}
        <div style={{ marginLeft: '12px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'var(--surface-2)', padding: '4px 12px 4px 6px', borderRadius: '99px', border: '1px solid var(--border)' }}>
            <img
              src={user.picture || `https://api.dicebear.com/7.x/bottts/svg?seed=${user.email}`}
              alt={user.name}
              style={{ width: '26px', height: '26px', borderRadius: '50%', objectFit: 'cover' }}
            />
            <span style={{ fontSize: '.82rem', fontWeight: 600, color: 'var(--text)' }}>
              {user.name || user.email}
            </span>
            <button
              className="btn btn-ghost btn-sm"
              onClick={logout}
              title={t('Auth.Logout')}
              style={{ fontSize: '.75rem', padding: '3px 8px', marginLeft: '4px', height: 'auto' }}
            >
              {t('Auth.Logout')}
            </button>
          </div>
        </div>
      </nav>

      <main className="main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/create" element={<CreateEditRoutine showToast={showToast} />} />
          <Route path="/edit/:id" element={<CreateEditRoutine showToast={showToast} />} />
          <Route path="/templates/create" element={<CreateEditTemplate showToast={showToast} />} />
          <Route path="/templates/edit/:id" element={<CreateEditTemplate showToast={showToast} />} />
          <Route path="/manage" element={<ManageRoutines showToast={showToast} />} />
          <Route path="/play-today" element={<PlayToday />} />
          <Route path="/playback/:id" element={<Playback />} />
          <Route path="/tracking" element={<Tracking showToast={showToast} />} />
          <Route path="/config" element={<Config showToast={showToast} />} />
          <Route path="/help" element={<Help />} />
        </Routes>
      </main>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </>
  );
}
