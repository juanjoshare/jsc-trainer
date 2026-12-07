import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useConfig } from '../contexts/ConfigContext';
import AdBanner from '../components/AdBanner';

export default function Help() {
  const { t } = useConfig();
  const [searchTerm, setSearchTerm] = useState('');

  const sections = [
    {
      id: 'routines',
      icon: '⏱️',
      title: t('Help.SecRoutinesTitle'),
      desc: t('Help.SecRoutinesDesc'),
      steps: [
        { title: t('Help.Step1Title'), desc: t('Help.Step1Desc') },
        { title: t('Help.Step2Title'), desc: t('Help.Step2Desc') },
        { title: t('Help.Step3Title'), desc: t('Help.Step3Desc') }
      ]
    },
    {
      id: 'config',
      icon: '⚙️',
      title: t('Help.SecConfigTitle'),
      desc: t('Help.SecConfigDesc'),
      tips: [
        t('Help.ConfigTip1'),
        t('Help.ConfigTip2')
      ]
    },
    {
      id: 'playback',
      icon: '🔥',
      title: t('Help.SecPlaybackTitle'),
      desc: t('Help.SecPlaybackDesc'),
      tips: [
        t('Help.PlaybackTip1'),
        t('Help.PlaybackTip2')
      ]
    },
    {
      id: 'backup',
      icon: '📁',
      title: t('Help.SecBackupTitle'),
      desc: t('Help.SecBackupDesc'),
      items: [
        t('Help.BackupExport'),
        t('Help.BackupImport')
      ]
    }
  ];

  const filteredSections = sections.filter((sec) => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    return (
      sec.title.toLowerCase().includes(term) ||
      sec.desc.toLowerCase().includes(term) ||
      (sec.steps && sec.steps.some(s => s.title.toLowerCase().includes(term) || s.desc.toLowerCase().includes(term))) ||
      (sec.tips && sec.tips.some(tp => tp.toLowerCase().includes(term))) ||
      (sec.items && sec.items.some(it => it.toLowerCase().includes(term)))
    );
  });

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Help.Title')}</h1>
          <p className="page-subtitle">{t('Help.Subtitle')}</p>
        </div>
      </div>

      {/* Quick Search Bar */}
      <div className="card" style={{ marginBottom: '1.5rem', padding: '16px' }}>
        <input
          type="text"
          className="form-input"
          placeholder={t('Help.SearchPlaceholder')}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          style={{ width: '100%', fontSize: '1rem' }}
        />
      </div>

      {/* Quick Links / Actions */}
      <div className="card" style={{ marginBottom: '2rem' }}>
        <h2 style={{ fontSize: '1.1rem', marginBottom: '1rem' }}>{t('Help.QuickActionsTitle')}</h2>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
          <Link to="/create" className="btn btn-primary btn-sm">
            ✦ {t('Help.CreateNewRoutine')}
          </Link>
          <Link to="/config" className="btn btn-ghost btn-sm">
            ⚙️ {t('Help.GoToConfig')}
          </Link>
          <Link to="/tracking" className="btn btn-ghost btn-sm">
            📊 {t('Help.ViewTracking')}
          </Link>
        </div>
      </div>

      {/* Help Sections */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        {filteredSections.map((sec) => (
          <div key={sec.id} className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
              <span style={{ fontSize: '1.8rem' }}>{sec.icon}</span>
              <div>
                <h2 style={{ fontSize: '1.25rem', margin: 0 }}>{sec.title}</h2>
                <p style={{ fontSize: '.9rem', color: 'var(--text-2)', margin: '4px 0 0 0' }}>{sec.desc}</p>
              </div>
            </div>

            {/* Steps */}
            {sec.steps && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '16px' }}>
                {sec.steps.map((st, idx) => (
                  <div key={idx} className="routine-row" style={{ padding: '12px 16px', gap: '14px', alignItems: 'flex-start' }}>
                    <span style={{
                      backgroundColor: 'var(--primary)',
                      color: '#fff',
                      width: '26px',
                      height: '26px',
                      borderRadius: '50%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 'bold',
                      fontSize: '.85rem',
                      flexShrink: 0
                    }}>
                      {idx + 1}
                    </span>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '.95rem', color: 'var(--text)' }}>{st.title}</div>
                      <div style={{ fontSize: '.88rem', color: 'var(--text-2)', marginTop: '4px' }}>{st.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Tips / Items */}
            {sec.tips && (
              <ul style={{ margin: '12px 0 0 0', paddingLeft: '20px', color: 'var(--text-2)', fontSize: '.92rem', lineHeight: '1.6' }}>
                {sec.tips.map((tp, idx) => (
                  <li key={idx} style={{ marginBottom: '8px' }}>{tp}</li>
                ))}
              </ul>
            )}

            {sec.items && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '12px' }}>
                {sec.items.map((it, idx) => (
                  <div key={idx} className="routine-row" style={{ padding: '10px 14px', fontSize: '.9rem', color: 'var(--text)' }}>
                    {it}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <AdBanner placement="info" />
    </div>
  );
}
