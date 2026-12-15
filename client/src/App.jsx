import React, { useState, useCallback, useEffect } from 'react';
import { Routes, Route, Link, useLocation, useNavigate } from 'react-router-dom';
import Home from './pages/Home';
import CreateEditRoutine from './pages/CreateEditRoutine';
import CreateEditTemplate from './pages/CreateEditTemplate';
import ManageRoutines from './pages/ManageRoutines';
import PlayToday from './pages/PlayToday';
import Playback from './pages/Playback';
import Config from './pages/Config';
import Tracking from './pages/Tracking';
import Help from './pages/Help';
import Library from './pages/Library';
import SharedRoutine from './pages/SharedRoutine';
import Privacy from './pages/Privacy';
import Toast from './components/Toast';
import LoginPage from './components/LoginPage';
import { useConfig } from './contexts/ConfigContext';
import { useAuth } from './contexts/AuthContext';
import { getSyncStatus, subscribeSyncStatus, syncNow } from './api';
import { adsService } from './services/adsService';
import { trackProductEvent, ANALYTICS_EVENTS } from './services/analyticsService';

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const [toast, setToast] = useState(null);
  const [syncState, setSyncState] = useState(() => getSyncStatus());
  const [pwaInstallPrompt, setPwaInstallPrompt] = useState(null);
  const [swWaitingReg, setSwWaitingReg] = useState(null);
  const { t } = useConfig();
  const { user, logout } = useAuth();

  useEffect(() => {
    return subscribeSyncStatus(setSyncState);
  }, []);

  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setPwaInstallPrompt(e);
    };
    const onSwUpdate = (e) => {
      setSwWaitingReg(e.detail || null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('jsctrainer:sw-update', onSwUpdate);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('jsctrainer:sw-update', onSwUpdate);
    };
  }, []);

  // Android hardware back button handling
  useEffect(() => {
    const onBackButton = (e) => {
      if (location.pathname !== '/') {
        e.preventDefault?.();
        navigate(-1);
      }
    };
    document.addEventListener('backbutton', onBackButton, false);
    return () => document.removeEventListener('backbutton', onBackButton, false);
  }, [location.pathname, navigate]);

  const handleInstallPwa = async () => {
    if (!pwaInstallPrompt) return;
    pwaInstallPrompt.prompt();
    await pwaInstallPrompt.userChoice.catch(() => {});
    setPwaInstallPrompt(null);
  };

  const handleApplySwUpdate = () => {
    if (swWaitingReg?.waiting) {
      swWaitingReg.waiting.postMessage({ type: 'SKIP_WAITING' });
      window.location.reload();
    }
  };

  useEffect(() => {
    adsService.initialize();
    trackProductEvent(ANALYTICS_EVENTS.APP_OPEN, {}, adsService.consentStatus === 'personalized');
  }, []);

  useEffect(() => {
    const isPlayback = location.pathname.startsWith('/playback');
    adsService.syncRouteAndWorkoutState(location.pathname, isPlayback);
  }, [location.pathname]);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
  }, []);

  // Strict Authentication Guard (allows /privacy policy inspection publicly)
  if (!user && location.pathname !== '/privacy') {
    return <LoginPage />;
  }

  if (!user && location.pathname === '/privacy') {
    return (
      <>
        <main className="main">
          <Privacy showToast={showToast} />
        </main>
        <Toast toast={toast} onClose={() => setToast(null)} />
      </>
    );
  }

  const navItems = [
    { path: '/', label: t('Nav.Brand'), isLogo: true, hint: t('Hint.GoHome') },
    { path: '/', label: t('Nav.Home'), hint: t('Hint.GoHome') },
    { path: '/create', label: t('Nav.Create'), hint: t('Hint.CreateRoutine') },
    { path: '/manage', label: t('Nav.Routines'), hint: t('Hint.ManageRoutines') },
    { path: '/library', label: t('Nav.Library') || 'Library', hint: t('Hint.GoToLibrary') || 'Browse routine library' },
    { path: '/play-today', label: t('Nav.Play'), hint: t('Hint.PlayToday') },
    { path: '/tracking', label: t('Nav.Tracking'), hint: t('Hint.GoToTracking') },
    { path: '/config', label: t('Nav.Config'), hint: t('Hint.GoToConfig') },
    { path: '/help', label: t('Nav.Help'), hint: t('Hint.GoToHelp') }
  ];

  return (
    <>
      <nav className="nav">
        <Link to="/" className="nav-brand" title={t('Hint.GoHome')}>
          <span className="brand-icon">⚡</span>
          <span className="brand-name">{t('Nav.Brand')}</span>
          <span className="version-pill" style={{ fontSize: '0.68rem', padding: '2px 6px', borderRadius: '10px', background: 'rgba(99, 102, 241, 0.2)', color: 'var(--primary)', fontWeight: 700, marginLeft: 6, whiteSpace: 'nowrap' }}>v2.0</span>
        </Link>
        <div className="nav-links">
          {navItems.filter((n) => !n.isLogo).map((n) => (
            <Link
              key={n.path + n.label}
              to={n.path}
              className={`nav-link${location.pathname === n.path ? ' active' : ''}${n.label === '▶ Play' ? ' play' : ''}`}
              title={n.hint}
            >
              {n.label}
            </Link>
          ))}
        </div>

        {/* Sync Status & User Profile Control */}
        <div style={{ marginLeft: '12px', display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => syncNow({ forcePush: true })}
            disabled={syncState.status === 'syncing'}
            title={syncState.lastError || t('Sync.ManualHint') || 'Sync now'}
            style={{ fontSize: '.75rem', padding: '4px 10px', borderRadius: '99px', border: '1px solid var(--border)' }}
          >
            {syncState.status === 'syncing'
              ? `🔄 ${t('Sync.Syncing')}`
              : syncState.status === 'offline'
              ? `🟠 ${t('Sync.Offline')}${syncState.pendingChanges > 0 ? ` (${syncState.pendingChanges})` : ''}`
              : syncState.status === 'conflict'
              ? `⚠️ ${t('Sync.Conflict')}`
              : syncState.status === 'error'
              ? `🔴 ${t('Sync.Error')}`
              : `🟢 ${t('Sync.Synced')}`}
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'var(--surface-2)', padding: '4px 12px 4px 6px', borderRadius: '99px', border: '1px solid var(--border)' }}>
            <img
              src={user.picture || `https://api.dicebear.com/7.x/bottts/svg?seed=${user.email}`}
              alt={user.name}
              style={{ width: '26px', height: '26px', borderRadius: '50%', objectFit: 'cover' }}
            />
            <span className="nav-user-name" style={{ fontSize: '.82rem', fontWeight: 600, color: 'var(--text)', whiteSpace: 'nowrap' }}>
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
        {swWaitingReg && (
          <div style={{ background: 'rgba(108,99,255,0.15)', borderBottom: '1px solid var(--primary)', padding: '8px 16px', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, fontSize: '.85rem' }}>
            <span>⚡ {t('PWA.UpdateAvailable') || 'A new version of JSCTrainer is ready.'}</span>
            <button type="button" className="btn btn-primary btn-xs" onClick={handleApplySwUpdate}>
              {t('PWA.ReloadNow') || 'Update'}
            </button>
          </div>
        )}
        <Routes>
          <Route path="/" element={<Home pwaInstallPrompt={pwaInstallPrompt} onInstallPwa={handleInstallPwa} />} />
          <Route path="/create" element={<CreateEditRoutine showToast={showToast} />} />
          <Route path="/edit/:id" element={<CreateEditRoutine showToast={showToast} />} />
          <Route path="/templates/create" element={<CreateEditTemplate showToast={showToast} />} />
          <Route path="/templates/edit/:id" element={<CreateEditTemplate showToast={showToast} />} />
          <Route path="/manage" element={<ManageRoutines showToast={showToast} />} />
          <Route path="/library" element={<Library showToast={showToast} />} />
          <Route path="/shared" element={<SharedRoutine showToast={showToast} />} />
          <Route path="/shared/:code" element={<SharedRoutine showToast={showToast} />} />
          <Route path="/play-today" element={<PlayToday />} />
          <Route path="/playback/:id" element={<Playback />} />
          <Route path="/tracking" element={<Tracking showToast={showToast} />} />
          <Route path="/config" element={<Config showToast={showToast} />} />
          <Route path="/help" element={<Help />} />
          <Route path="/privacy" element={<Privacy showToast={showToast} />} />
        </Routes>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        <Link to="/" className={`mobile-nav-item${location.pathname === '/' ? ' active' : ''}`}>
          <span>🏠</span>
          <span>{t('Nav.Home')}</span>
        </Link>
        <Link to="/manage" className={`mobile-nav-item${location.pathname === '/manage' ? ' active' : ''}`}>
          <span>📋</span>
          <span>{t('Nav.Routines')}</span>
        </Link>
        <Link to="/play-today" className={`mobile-nav-item mobile-nav-play${location.pathname === '/play-today' ? ' active' : ''}`}>
          <span>▶</span>
          <span>{t('Nav.Play')}</span>
        </Link>
        <Link to="/library" className={`mobile-nav-item${location.pathname === '/library' ? ' active' : ''}`}>
          <span>📚</span>
          <span>{t('Nav.Library') || 'Library'}</span>
        </Link>
        <Link to="/tracking" className={`mobile-nav-item${location.pathname === '/tracking' ? ' active' : ''}`}>
          <span>📊</span>
          <span>{t('Nav.Tracking')}</span>
        </Link>
      </nav>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </>
  );
}
