import React from 'react';
import { Link } from 'react-router-dom';
import { useConfig } from '../contexts/ConfigContext';

export default function Home() {
  const { t } = useConfig();

  return (
    <>
      <section className="home-hero">
        <div className="home-hero-bg">
          <div className="orb orb-1" />
          <div className="orb orb-2" />
          <div className="orb orb-3" />
        </div>
        <div className="home-badge">{t('Home.Badge')}</div>
        <h1 className="home-title">
          {t('Home.Title')}<br />
          <span className="gradient-text">{t('Home.TitleHighlight')}</span>
        </h1>
        <p className="home-sub">
          {t('Home.Subtitle')}
        </p>
        <div className="home-actions">
          <Link to="/create" className="btn btn-primary btn-lg">
            <span className="btn-icon">✦</span> {t('Home.CreateRoutine')}
          </Link>
          <Link to="/play-today" className="btn btn-glow btn-lg">
            <span className="btn-icon">▶</span> {t('Home.PlayToday')}
          </Link>
          <Link to="/manage" className="btn btn-ghost btn-lg">
            <span className="btn-icon">≡</span> {t('Home.ManageRoutines')}
          </Link>
        </div>
      </section>
    </>
  );
}
