/**
 * Centralized Advertising & Consent Configuration
 * Separates test/development configuration from production via environment variables.
 * Never hardcode real production AdSense/AdMob IDs here.
 */

const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};

// Official Google AdMob test unit IDs (used ONLY when testMode === true)
const ADMOB_GOOGLE_TEST_IDS = {
  bannerAndroid: 'ca-app-pub-3940256099942544/6300978111',
  interstitialAndroid: 'ca-app-pub-3940256099942544/1033173712'
};

export function getAdsConfig() {
  const testMode = env.VITE_ADS_TEST_MODE !== 'false';
  const enabled = env.VITE_ADS_ENABLED !== 'false';

  return {
    enabled,
    testMode,
    formats: {
      banner: true,
      interstitial: env.VITE_ADS_INTERSTITIAL_ENABLED !== 'false',
      rewarded: false // Disabled by product policy in v2.0
    },
    adsense: {
      publisherId: env.VITE_ADSENSE_PUBLISHER_ID || '',
      slots: {
        dashboard: env.VITE_ADSENSE_SLOT_DASHBOARD || '',
        library: env.VITE_ADSENSE_SLOT_LIBRARY || '',
        history: env.VITE_ADSENSE_SLOT_HISTORY || '',
        info: env.VITE_ADSENSE_SLOT_INFO || ''
      }
    },
    admob: {
      appIdAndroid: env.VITE_ADMOB_APP_ID || '',
      bannerIdAndroid: testMode ? ADMOB_GOOGLE_TEST_IDS.bannerAndroid : env.VITE_ADMOB_BANNER_ID || '',
      interstitialIdAndroid: testMode
        ? ADMOB_GOOGLE_TEST_IDS.interstitialAndroid
        : env.VITE_ADMOB_INTERSTITIAL_ID || ''
    },
    frequency: {
      minSessionsBetweenInterstitials: Math.max(
        1,
        Number(env.VITE_ADS_MIN_SESSIONS_BETWEEN_INTERSTITIALS) || 2
      ),
      interstitialCooldownMs: Math.max(
        60000,
        Number(env.VITE_ADS_INTERSTITIAL_COOLDOWN_MS) || 300000
      )
    },
    consent: {
      cmpScriptUrl: env.VITE_CMP_SCRIPT_URL || '',
      requireExplicitConsentForPersonalized: true
    }
  };
}

