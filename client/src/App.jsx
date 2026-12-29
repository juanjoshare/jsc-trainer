import React, { useState, useCallback, useEffect, useRef } from 'react';
import { Routes, Route, Link, useLocation, useNavigate } from 'react-router-dom';
import Home from './pages/Home';
import CreateEditRoutine from './pages/CreateEditRoutine';
import CreateEditTemplate from './pages/CreateEditTemplate';
import ManageRoutines from './pages/ManageRoutines';
import PlayToday from './pages/PlayToday';
import Playback from './pages/Playback';
import Stopwatch from './pages/Stopwatch';
import Profile from './pages/Profile';
import Social from './pages/Social';
import Config from './pages/Config';
import Tracking from './pages/Tracking';
import Help from './pages/Help';
import Library from './pages/Library';
import SharedRoutine from './pages/SharedRoutine';
import Privacy from './pages/Privacy';
import Toast from './components/Toast';
import LoginPage from './components/LoginPage';
import {
  ZapIcon,
  HomeIcon,
  ListIcon,
  PlayIcon,
  BookIcon,
  ChartIcon,
  PlusIcon,
  ClockIcon,
  SettingsIcon,
  HelpIcon,
  LogoutIcon,
  ShieldIcon,
  RefreshIcon,
  ChevronDownIcon
} from './components/Icons';
import { useConfig } from './contexts/ConfigContext';
import { useAuth } from './contexts/AuthContext';
import { getSyncStatus, subscribeSyncStatus, syncNow } from './api';
import { getSocialOverview } from './services/friendsApi';
import { adsService } from './services/adsService';
import { trackProductEvent, ANALYTICS_EVENTS } from './services/analyticsService';

function isRouteActive(pathname, navPath) {
  if (navPath === '/') return pathname === '/';
  if (navPath === '/manage') {
    return (
      pathname === '/manage' ||
      pathname === '/create' ||
      pathname.startsWith('/edit/') ||
      pathname.startsWith('/templates/')
    );
  }
  return pathname === navPath || pathname.startsWith(`${navPath}/`);
}

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const [toast, setToast] = useState(null);
  const [syncState, setSyncState] = useState(() => getSyncStatus());
  const [pwaInstallPrompt, setPwaInstallPrompt] = useState(null);
  const [swWaitingReg, setSwWaitingReg] = useState(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [socialAlertCount, setSocialAlertCount] = useState(0);
  const accountMenuRef = useRef(null);
  const { t } = useConfig();
  const { user, logout } = useAuth();

  const isPlaybackRoute = location.pathname.startsWith('/playback');

  useEffect(() => {
    if (!user) {
      setSocialAlertCount(0);
      return;
    }
    let active = true;
    getSocialOverview()
      .then((data) => {
        if (active) setSocialAlertCount(Number(data?.totalAlerts) || 0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user, location.pathname]);

  useEffect(() => {
    return subscribeSyncStatus(setSyncState);
  }, []);

  useEffect(() => {
    setAccountMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handleOutside = (e) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target)) {
        setAccountMenuOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [accountMenuOpen]);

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
    adsService.syncRouteAndWorkoutState(location.pathname, isPlaybackRoute);
  }, [location.pathname, isPlaybackRoute]);

  const showToast = useCallback((message, type = 'success', options = {}) => {
    setToast({ message, type, ...options });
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
    { path: '/', label: t('Nav.Home'), hint: t('Hint.GoHome') },
    { path: '/play-today', label: t('Nav.Play'), hint: t('Hint.PlayToday'), isPlay: true },
    { path: '/manage', label: t('Nav.Routines'), hint: t('Hint.ManageRoutines') },
    { path: '/library', label: t('Nav.Library') || 'Library', hint: t('Hint.GoToLibrary') || 'Browse routine library' },
    { path: '/tracking', label: t('Nav.Tracking'), hint: t('Hint.GoToTracking') }
  ];

  const syncLabel =
    syncState.status === 'syncing'
      ? t('Sync.Syncing')
      : syncState.status === 'offline'
      ? `${t('Sync.Offline')}${syncState.pendingChanges > 0 ? ` (${syncState.pendingChanges})` : ''}`
      : syncState.status === 'conflict'
      ? t('Sync.Conflict')
      : syncState.status === 'error'
      ? t('Sync.Error')
      : t('Sync.Synced');

  const mobileNavItems = [
    { path: '/', label: t('Nav.Home'), Icon: HomeIcon },
    { path: '/manage', label: t('Nav.Routines'), Icon: ListIcon },
    { path: '/play-today', label: t('Nav.Play'), Icon: PlayIcon, isPlay: true },
    { path: '/library', label: t('Nav.Library') || 'Library', Icon: BookIcon },
    { path: '/tracking', label: t('Nav.Tracking'), Icon: ChartIcon }
  ];

  return (
    <>
      {!isPlaybackRoute && (
        <a href="#main-content" className="skip-link">
          {t('Nav.SkipToContent') || 'Skip to main content'}
        </a>
      )}
      {!isPlaybackRoute && (
        <nav className="nav" aria-label="Primary navigation">
          <Link to="/" className="nav-brand" title={t('Hint.GoHome')}>
            <span className="brand-icon"><ZapIcon size={20} /></span>
            <span className="brand-name">{t('Nav.Brand')}</span>
            <span
              className="version-pill"
              style={{
                fontSize: '0.68rem',
                padding: '2px 7px',
                borderRadius: '10px',
                background: 'var(--primary-dim)',
                color: 'var(--primary-text)',
                fontWeight: 700,
                marginLeft: 4,
                whiteSpace: 'nowrap'
              }}
            >
              v2.0
            </span>
          </Link>

          <div className="nav-links">
            {navItems.map((n) => {
              const active = isRouteActive(location.pathname, n.path);
              return (
                <Link
                  key={n.path}
                  to={n.path}
                  className={`nav-link${active ? ' active' : ''}${n.isPlay ? ' play' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  title={n.hint}
                >
                  {n.label}
                </Link>
              );
            })}
          </div>

          {/* Sync Status & Account Menu (provides full mobile parity for Config, Help, Create, Logout) */}
          <div className="nav-right-controls">
            <button
              type="button"
              className="nav-sync-pill"
              onClick={() => syncNow({ forcePush: true })}
              disabled={syncState.status === 'syncing'}
              title={syncState.lastError || t('Sync.ManualHint') || 'Sync now'}
              aria-label={`${syncLabel} — ${t('Sync.ManualHint') || 'Sync now'}`}
            >
              <span className={`sync-dot ${syncState.status}`} />
              <span className="nav-sync-label">{syncLabel}</span>
            </button>

            <div className="nav-account-wrap" ref={accountMenuRef}>
              <button
                type="button"
                className="nav-account-trigger"
                onClick={() => setAccountMenuOpen((o) => !o)}
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
                aria-label={`${user.name?.split(' ')[0] || user.email} — ${t('Nav.AccountMenu') || 'Account menu'}`}
              >
                <img
                  src={user.picture || `https://api.dicebear.com/7.x/bottts/svg?seed=${user.email}`}
                  alt=""
                  className="nav-account-avatar"
                />
                <span className="nav-user-name" style={{ fontSize: '.82rem', fontWeight: 600, whiteSpace: 'nowrap' }}>
                  {user.name?.split(' ')[0] || user.email}
                </span>
                {socialAlertCount > 0 && <span className="social-alert-badge">{socialAlertCount}</span>}
                <ChevronDownIcon size={14} style={{ color: 'var(--text-3)' }} />
              </button>

              {accountMenuOpen && (
                <div className="nav-account-dropdown" role="menu">
                  <div className="nav-account-header">
                    <div style={{ fontWeight: 700, fontSize: '.9rem', color: 'var(--text)' }}>
                      {user.name || user.email}
                    </div>
                    {user.email && (
                      <div style={{ fontSize: '.76rem', color: 'var(--text-3)', wordBreak: 'break-all' }}>
                        {user.email}
                      </div>
                    )}
                  </div>
                  <Link to="/social" className="nav-account-menu-item" role="menuitem" style={{ justifyContent: 'space-between' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                      <span aria-hidden="true">👥</span>
                      <span>{t('Social.Title') || 'Social & Friends'}</span>
                    </span>
                    {socialAlertCount > 0 && <span className="social-alert-badge">{socialAlertCount}</span>}
                  </Link>
                  <Link to="/profile" className="nav-account-menu-item" role="menuitem">
                    <ShieldIcon size={16} />
                    <span>{t('Profile.MenuLink') || 'My Profile & @handle'}</span>
                  </Link>
                  <Link to="/create" className="nav-account-menu-item" role="menuitem">
                    <PlusIcon size={16} />
                    <span>{t('Home.CreateRoutine')}</span>
                  </Link>
                  <Link to="/stopwatch" className="nav-account-menu-item" role="menuitem">
                    <ClockIcon size={16} />
                    <span>{t('Stopwatch.NavShort') || 'Stopwatch'}</span>
                  </Link>
                  <Link to="/config" className="nav-account-menu-item" role="menuitem">
                    <SettingsIcon size={16} />
                    <span>{t('Nav.Config')}</span>
                  </Link>
                  <Link to="/help" className="nav-account-menu-item" role="menuitem">
                    <HelpIcon size={16} />
                    <span>{t('Nav.Help')}</span>
                  </Link>
                  <Link to="/privacy" className="nav-account-menu-item" role="menuitem">
                    <ShieldIcon size={16} />
                    <span>{t('Privacy.Title') || 'Privacy'}</span>
                  </Link>
                  <button
                    type="button"
                    className="nav-account-menu-item"
                    role="menuitem"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      syncNow({ forcePush: true });
                    }}
                  >
                    <RefreshIcon size={16} />
                    <span>{syncLabel}</span>
                  </button>
                  <div style={{ borderTop: '1px solid var(--border)', margin: '6px 0' }} />
                  <button
                    type="button"
                    className="nav-account-menu-item danger"
                    role="menuitem"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      logout();
                    }}
                  >
                    <LogoutIcon size={16} />
                    <span>{t('Auth.Logout')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </nav>
      )}

      <main id="main-content" className={`main${isPlaybackRoute ? ' main-immersive' : ''}`}>
        {swWaitingReg && !isPlaybackRoute && (
          <div
            style={{
              background: 'var(--primary-dim)',
              borderBottom: '1px solid var(--primary)',
              padding: '8px 16px',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              gap: 12,
              fontSize: '.85rem'
            }}
          >
            <span>{t('PWA.UpdateAvailable') || 'A new version of JSCTrainer is ready.'}</span>
            <button type="button" className="btn btn-primary btn-xs" onClick={handleApplySwUpdate}>
              {t('PWA.ReloadNow') || 'Update'}
            </button>
          </div>
        )}
        <Routes>
          <Route path="/" element={<Home pwaInstallPrompt={pwaInstallPrompt} onInstallPwa={handleInstallPwa} socialAlertCount={socialAlertCount} />} />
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
          <Route path="/stopwatch" element={<Stopwatch showToast={showToast} />} />
          <Route path="/profile" element={<Profile showToast={showToast} />} />
          <Route path="/profile/:handle" element={<Profile showToast={showToast} />} />
          <Route path="/social" element={<Social showToast={showToast} />} />
          <Route path="/tracking" element={<Tracking showToast={showToast} />} />
          <Route path="/config" element={<Config showToast={showToast} />} />
          <Route path="/help" element={<Help />} />
          <Route path="/privacy" element={<Privacy showToast={showToast} />} />
        </Routes>
      </main>

      {/* Mobile Bottom Navigation (hidden during immersive workout playback) */}
      {!isPlaybackRoute && (
        <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
          {mobileNavItems.map(({ path, label, Icon, isPlay }) => {
            const active = isRouteActive(location.pathname, path);
            return (
              <Link
                key={path}
                to={path}
                className={`mobile-nav-item${isPlay ? ' mobile-nav-play' : ''}${active ? ' active' : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={20} />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
      )}

      <Toast toast={toast} onClose={() => setToast(null)} />
    </>
  );
}
