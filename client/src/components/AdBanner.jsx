import React, { useEffect } from 'react';
import { getAdsConfig } from '../config/adsConfig';
import { adsService } from '../services/adsService';

export default function AdBanner({ placement = 'dashboard' }) {
  const cfg = getAdsConfig();
  const slotId = cfg.adsense.slots[placement] || '';
  const hasProdAdSense = !cfg.testMode && Boolean(cfg.adsense.publisherId) && Boolean(slotId);

  useEffect(() => {
    if (!cfg.enabled || !cfg.formats.banner || adsService.isNative() || adsService.workoutActive) return;
    if (hasProdAdSense && adsService.ensureAdSenseLoaded()) {
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {
        // ignore adsbygoogle push errors
      }
    }
  }, [cfg.enabled, cfg.formats.banner, hasProdAdSense]);

  if (!cfg.enabled || !cfg.formats.banner || adsService.isNative() || adsService.workoutActive) {
    return null;
  }

  if (!hasProdAdSense) {
    const isProdBuild = typeof import.meta !== 'undefined' && Boolean(import.meta.env?.PROD);
    if (!cfg.testMode || isProdBuild) return null;
    return (
      <aside
        aria-label="Advertisement slot"
        style={{
          marginTop: 24,
          padding: '10px 14px',
          borderRadius: 'var(--radius-sm)',
          border: '1px dashed var(--border)',
          background: 'rgba(255,255,255,0.02)',
          textAlign: 'center',
          fontSize: '.74rem',
          color: 'var(--text-3)'
        }}
      >
        AdSense Slot ({placement}) · Test Mode
      </aside>
    );
  }

  return (
    <aside aria-label="Advertisement" style={{ marginTop: 24, textAlign: 'center', overflow: 'hidden' }}>
      <ins
        className="adsbygoogle"
        style={{ display: 'block' }}
        data-ad-client={cfg.adsense.publisherId}
        data-ad-slot={slotId}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </aside>
  );
}

