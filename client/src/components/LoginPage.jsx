import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useConfig } from '../contexts/ConfigContext';
import { SparklesIcon, RefreshIcon } from './Icons';

export default function LoginPage() {
  const { googleClientId, saveClientId, loginWithGoogleCredential, authLoading, authError } = useAuth();
  const { t } = useConfig();
  const googleBtnRef = useRef(null);
  const hasClientId = !!googleClientId;
  const allowDevConfig =
    Boolean(import.meta.env?.DEV) ||
    (typeof window !== 'undefined' && window.location.search.includes('devConfig=1'));
  const [showConfigId, setShowConfigId] = useState(!hasClientId);
  const [inputClientId, setInputClientId] = useState(googleClientId || '');
  const [gsiReady, setGsiReady] = useState(() => Boolean(typeof window !== 'undefined' && window.google?.accounts?.id));
  const [gsiSlow, setGsiSlow] = useState(false);
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';

  useEffect(() => {
    if (!hasClientId || gsiReady) return undefined;
    const slowTimer = setTimeout(() => setGsiSlow(true), 5500);
    return () => clearTimeout(slowTimer);
  }, [hasClientId, gsiReady]);

  useEffect(() => {
    if (!hasClientId) return;
    let intervalId;

    const initGsi = () => {
      if (window.google?.accounts?.id) {
        try {
          window.google.accounts.id.initialize({
            client_id: googleClientId,
            callback: (response) => {
              if (response.credential) {
                loginWithGoogleCredential(response.credential);
              }
            },
            auto_select: true
          });

          if (googleBtnRef.current) {
            googleBtnRef.current.innerHTML = '';
            window.google.accounts.id.renderButton(googleBtnRef.current, {
              theme: 'filled_blue',
              size: 'large',
              width: 280,
              text: 'signin_with',
              shape: 'pill'
            });
          }
          setGsiReady(true);
          window.google.accounts.id.prompt();
        } catch (err) {
          console.warn("GSI Initialization Warning:", err);
        }
      }
    };

    if (window.google?.accounts?.id) {
      initGsi();
    } else {
      intervalId = setInterval(() => {
        if (window.google?.accounts?.id) {
          initGsi();
          clearInterval(intervalId);
        }
      }, 300);
    }
    return () => clearInterval(intervalId);
  }, [googleClientId, hasClientId]);

  const handleSaveId = (e) => {
    e.preventDefault();
    if (inputClientId.trim()) {
      saveClientId(inputClientId.trim());
      setShowConfigId(false);
    }
  };

  return (
    <div className="home-hero" style={{ minHeight: '100dvh', justifyContent: 'center' }}>
      <div className="home-hero-bg">
        <div className="orb orb-1" />
        <div className="orb orb-2" />
        <div className="orb orb-3" />
      </div>

      <div className="home-badge">
        <SparklesIcon size={14} />
        <span>{t('Auth.ProtectedTitle')}</span>
      </div>

      <h1 className="home-title">
        {t('Auth.HeroTitle')}<br />
        <span className="gradient-text">{t('Auth.HeroTitleHighlight')}</span>
      </h1>

      <p className="home-sub">{t('Auth.HeroSubtitle')}</p>

      <div className="login-pillars" style={{ position: 'relative', zIndex: 2 }}>
        <span className="login-pillar-chip">⚡ {t('Auth.PillarFitness') || 'Fitness & HIIT'}</span>
        <span className="login-pillar-chip">🎸 {t('Auth.PillarMusic') || 'Metronome & Tabs'}</span>
        <span className="login-pillar-chip">🛡️ {t('Auth.PillarNoAds') || '0 ads in session'}</span>
      </div>

      {/* If no client ID is configured → show setup instructions prominently */}
      {!hasClientId ? (
        <div className="card" style={{ maxWidth: '520px', width: '100%', position: 'relative', zIndex: 2, textAlign: 'left', margin: '16px 0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
            <span style={{ fontSize: '1.6rem' }}>⚙️</span>
            <div>
              <div style={{ fontWeight: 700 }}>Configuración inicial requerida</div>
              <div style={{ fontSize: '.85rem', color: 'var(--text-2)' }}>Necesitas un Google OAuth 2.0 Client ID para activar el login</div>
            </div>
          </div>

          {/* Step-by-step instructions */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '18px' }}>
            {[
              { n: 1, text: 'Ve a ', link: 'https://console.cloud.google.com', label: 'Google Cloud Console' },
              { n: 2, text: 'Crea un proyecto o selecciona uno existente.' },
              { n: 3, text: 'Ve a APIs & Services → Credentials → Create Credentials → OAuth 2.0 Client ID.' },
              { n: 4, text: 'Elige "Web application". En "Authorized JavaScript origins" añade:', extra: [currentOrigin] },
              { n: 5, text: 'Copia el "Client ID" generado (termina en .apps.googleusercontent.com) y pégalo abajo.' }
            ].map((step) => (
              <div key={step.n} style={{ display: 'flex', gap: '12px' }}>
                <span style={{ background: 'var(--primary)', color: '#fff', width: '24px', height: '24px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '.8rem', fontWeight: 700, flexShrink: 0, marginTop: '2px' }}>{step.n}</span>
                <div style={{ fontSize: '.88rem', color: 'var(--text-2)', lineHeight: '1.5' }}>
                  {step.text}
                  {step.link && <a href={step.link} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--primary-text)', fontWeight: 600 }}>{step.label}</a>}
                  {step.extra && (
                    <ul style={{ marginTop: '4px', paddingLeft: '16px' }}>
                      {step.extra.map(e => <li key={e} style={{ fontFamily: 'monospace', fontSize: '.82rem', color: 'var(--text)' }}>{e}</li>)}
                    </ul>
                  )}
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleSaveId} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Google OAuth Client ID</label>
              <input
                type="text"
                className="form-input"
                value={inputClientId}
                onChange={(e) => setInputClientId(e.target.value)}
                placeholder="xxxxxxxxxx-xxxxx.apps.googleusercontent.com"
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" style={{ justifyContent: 'center' }}>
              ✓ {t('Auth.SaveClientId')} y continuar
            </button>
          </form>
        </div>
      ) : (
        <>
          {/* Real Google Sign-In Button */}
          <div style={{ position: 'relative', zIndex: 2, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px', margin: '20px 0' }}>
            <div ref={googleBtnRef} style={{ minHeight: '44px' }} />
            {authLoading && (
              <div style={{ fontSize: '.88rem', color: 'var(--primary-text)', fontWeight: 600 }}>
                {t('Auth.Verifying') || 'Verifying session with server...'}
              </div>
            )}
            {authError && (
              <div className="form-error" style={{ maxWidth: '420px', textAlign: 'center', padding: '10px 14px', borderRadius: 'var(--radius-sm)', background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.35)' }}>
                {authError}
              </div>
            )}
            {!gsiReady && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                <div className="skeleton" style={{ width: 280, height: 42, borderRadius: 99 }} />
                <div style={{ fontSize: '.82rem', color: 'var(--text-3)' }}>
                  {t('Auth.LoadingGoogle') || 'Loading Google Sign-In...'}
                </div>
                {gsiSlow && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => window.location.reload()}
                  >
                    <RefreshIcon size={14} />
                    <span>{t('Auth.RetryGoogle') || 'Retry loading'}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Developer option to override Client ID (hidden in production unless ?devConfig=1) */}
          {allowDevConfig && (
            <div style={{ position: 'relative', zIndex: 2, marginTop: '20px' }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowConfigId(!showConfigId)}
                style={{ fontSize: '.78rem', color: 'var(--text-3)' }}
              >
                {showConfigId ? t('Auth.HideGcpConfig') : t('Auth.ShowGcpConfig')}
              </button>

              {showConfigId && (
                <form onSubmit={handleSaveId} className="card" style={{ marginTop: '12px', maxWidth: '420px', textAlign: 'left', padding: '14px' }}>
                  <div className="form-group" style={{ marginBottom: '10px' }}>
                    <label className="form-label" htmlFor="dev-gcp-client-id">Google OAuth Client ID</label>
                    <input
                      id="dev-gcp-client-id"
                      type="text"
                      className="form-input"
                      value={inputClientId}
                      onChange={(e) => setInputClientId(e.target.value)}
                      placeholder="xxxxxxxxxx.apps.googleusercontent.com"
                    />
                  </div>
                  <button type="submit" className="btn btn-primary btn-sm" style={{ width: '100%', justifyContent: 'center' }}>
                    {t('Auth.SaveClientId')}
                  </button>
                </form>
              )}
            </div>
          )}
        </>
      )}

      <div style={{ position: 'relative', zIndex: 2, marginTop: 22 }}>
        <Link to="/privacy" style={{ fontSize: '.82rem', color: 'var(--text-3)', textDecoration: 'underline' }}>
          🛡️ {t('Privacy.Title') || 'Privacy Policy & Data Control'}
        </Link>
      </div>
    </div>
  );
}
