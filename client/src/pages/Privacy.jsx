import React from 'react';
import { Link } from 'react-router-dom';
import { useConfig } from '../contexts/ConfigContext';
import { adsService } from '../services/adsService';
import AdBanner from '../components/AdBanner';

export default function Privacy({ showToast }) {
  const { config, t } = useConfig();
  const isEs = config?.language === 'es';

  const handleOpenConsent = async () => {
    const opened = await adsService.openPrivacyConsentOptions();
    if (!opened && showToast) {
      showToast(
        isEs
          ? 'La CMP certificada se mostrará cuando esté configurada con los IDs de producción.'
          : 'The certified consent dialog opens when configured with production CMP IDs.',
        'success'
      );
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">🛡️ {t('Privacy.Title') || (isEs ? 'Política de Privacidad y Datos' : 'Privacy Policy & Data Control')}</h1>
          <p className="page-subtitle">
            {isEs
              ? 'Información transparente sobre cómo JSCTrainer recopila, sincroniza y protege tus datos.'
              : 'Transparent overview of how JSCTrainer collects, syncs, and protects your data.'}
          </p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={handleOpenConsent}>
          ⚙️ {t('Privacy.ManageConsent') || (isEs ? 'Preferencias de consentimiento' : 'Ad Consent Preferences')}
        </button>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16, lineHeight: 1.65 }}>
        <section>
          <h3>1. {isEs ? 'Datos que recopilamos' : 'Data We Collect'}</h3>
          <p style={{ color: 'var(--text-2)', fontSize: '.92rem' }}>
            {isEs
              ? 'Al iniciar sesión con Google, JSCTrainer recibe tu identificador único de Google (sub), correo electrónico, nombre y foto de perfil para aislar y sincronizar tu cuenta. También guardamos las rutinas, intervalos, plantillas, programaciones, sesiones completadas y preferencias que tú creas.'
              : 'When signing in with Google, JSCTrainer receives your Google subject identifier (sub), email address, display name, and avatar URL to isolate and sync your account. We also store the routines, intervals, templates, schedules, workout sessions, and preferences you create.'}
          </p>
        </section>

        <section>
          <h3>2. {isEs ? 'Almacenamiento y sincronización' : 'Storage & Synchronization'}</h3>
          <p style={{ color: 'var(--text-2)', fontSize: '.92rem' }}>
            {isEs
              ? 'Tus datos se guardan localmente en tu dispositivo (localStorage) para uso offline y se sincronizan mediante tokens de sesión firmados con el servidor backend de JSCTrainer.'
              : 'Your data is stored locally on your device (localStorage) for offline reliability and synchronized over authenticated session tokens with the JSCTrainer backend server.'}
          </p>
        </section>

        <section>
          <h3>3. {isEs ? 'Publicidad, consentimiento y proveedores' : 'Advertising, Consent & Third-Party Providers'}</h3>
          <p style={{ color: 'var(--text-2)', fontSize: '.92rem' }}>
            {isEs
              ? 'JSCTrainer utiliza Google Identity Services para autenticación y Google AdSense (web) / Google AdMob (Android) para mostrar publicidad. En el Espacio Económico Europeo (EEE), la carga de anuncios personalizados se supedita al consentimiento mediante una CMP certificada por Google (UMP / TCF). Nunca utilizamos datos de salud ni nombres privados de tus rutinas para segmentación publicitaria, ni mostramos anuncios durante una sesión activa.'
              : 'JSCTrainer uses Google Identity Services for authentication and Google AdSense (Web) / Google AdMob (Android) for advertising. In the European Economic Area (EEA), personalized ads require consent through a Google-certified CMP (UMP / TCF). We never use sensitive health data or private routine names for ad targeting, and we never display ads during active workout sessions.'}
          </p>
        </section>

        <section>
          <h3>4. {isEs ? 'Analítica de producto' : 'Product Analytics'}</h3>
          <p style={{ color: 'var(--text-2)', fontSize: '.92rem' }}>
            {isEs
              ? 'Medimos métricas agregadas de uso (rutinas iniciadas/completadas, uso de biblioteca) sin incluir títulos ni descripciones personales de tus rutinas.'
              : 'We measure aggregated product usage metrics (workouts started/completed, library usage) without transmitting routine titles or personal descriptions.'}
          </p>
        </section>

        <section>
          <h3>5. {isEs ? 'Tus derechos: exportación y eliminación' : 'Your Rights: Export & Account Deletion'}</h3>
          <p style={{ color: 'var(--text-2)', fontSize: '.92rem' }}>
            {isEs
              ? 'Puedes exportar todas tus rutinas, plantillas e historial en formato JSON/CSV desde Mis Rutinas o Configuración en cualquier momento. También puedes eliminar permanentemente tu cuenta y todos tus datos asociados desde Configuración → Cuenta y Privacidad.'
              : 'You can export all your routines, templates, and workout history in JSON/CSV format from My Routines or Settings at any time. You can also permanently delete your account and all associated server/local data from Settings → Account & Privacy.'}
          </p>
        </section>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', paddingTop: 8 }}>
          <Link to="/config" className="btn btn-primary btn-sm">⚙️ {t('Nav.Config')}</Link>
          <Link to="/" className="btn btn-ghost btn-sm">{t('Nav.Home')}</Link>
        </div>
      </div>

      <AdBanner placement="info" />
    </div>
  );
}

