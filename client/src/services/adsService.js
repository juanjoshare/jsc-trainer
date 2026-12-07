import { Capacitor } from '@capacitor/core';
import { AdMob, BannerAdSize, BannerAdPosition, AdmobConsentStatus } from '@capacitor-community/admob';
import { getAdsConfig } from '../config/adsConfig.js';
import { trackProductEvent, ANALYTICS_EVENTS } from './analyticsService.js';
import {
  isAdAllowedOnRoute,
  shouldRequestNonPersonalizedAds,
  canTriggerInterstitial
} from './adsPolicy.js';

export { isAdAllowedOnRoute };

const CONSENT_STORAGE_KEY = 'rt_ad_consent_status';

class AdsService {
  constructor() {
    this.initialized = false;
    this.workoutActive = false;
    this.bannerVisible = false;
    this.consentStatus = this.loadSavedConsent(); // 'personalized' | 'non_personalized' | 'unknown'
    this.completedSessionsSinceLastInterstitial = 0;
    this.lastInterstitialAt = 0;
    this.adEventsLog = [];
    this.adsenseScriptRequested = false;
  }

  loadSavedConsent() {
    try {
      if (typeof localStorage === 'undefined') return 'unknown';
      return localStorage.getItem(CONSENT_STORAGE_KEY) || 'unknown';
    } catch {
      return 'unknown';
    }
  }

  saveConsentStatus(status) {
    this.consentStatus = status;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(CONSENT_STORAGE_KEY, status);
      }
    } catch {
      // ignore
    }
  }

  logEvent(type, detail = {}) {
    this.adEventsLog = [
      { type, detail, at: new Date().toISOString() },
      ...this.adEventsLog
    ].slice(0, 50);
  }

  isNative() {
    return typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform();
  }

  shouldRequestNonPersonalizedAds() {
    return shouldRequestNonPersonalizedAds(this.consentStatus);
  }

  async initialize() {
    if (this.initialized) return;
    const cfg = getAdsConfig();
    if (!cfg.enabled) {
      this.logEvent('ads_disabled');
      return;
    }

    try {
      if (this.isNative()) {
        await AdMob.initialize({
          initializeForTesting: cfg.testMode
        });
        await this.syncAndroidUmpConsent(cfg);
      } else {
        this.initWebCmpHook(cfg);
      }
      this.initialized = true;
      this.logEvent('initialized', { testMode: cfg.testMode, native: this.isNative() });
    } catch (err) {
      this.logEvent('init_error', { message: err?.message });
    }
  }

  async syncAndroidUmpConsent(cfg) {
    try {
      const consentInfo = await AdMob.requestConsentInfo({
        debugGeography: cfg.testMode ? 1 : 0
      });
      if (consentInfo.isConsentFormAvailable && consentInfo.status === AdmobConsentStatus.REQUIRED) {
        await AdMob.showConsentForm();
      }
      const updated = await AdMob.requestConsentInfo();
      if (updated.status === AdmobConsentStatus.OBTAINED) {
        this.saveConsentStatus('personalized');
      } else if (updated.status === AdmobConsentStatus.NOT_REQUIRED) {
        this.saveConsentStatus('non_personalized');
      }
    } catch {
      // Graceful fallback to non-personalized if UMP unavailable
      if (this.consentStatus === 'unknown') {
        this.saveConsentStatus('non_personalized');
      }
    }
  }

  initWebCmpHook(cfg) {
    if (typeof window === 'undefined') return;
    // Load Google-certified TCF CMP script if configured by publisher
    if (cfg.consent.cmpScriptUrl && !document.getElementById('jsc-cmp-script')) {
      const s = document.createElement('script');
      s.id = 'jsc-cmp-script';
      s.src = cfg.consent.cmpScriptUrl;
      s.async = true;
      document.head.appendChild(s);
    }

    // Read TCF v2.2 consent signal when a certified CMP is present
    if (typeof window.__tcfapi === 'function') {
      try {
        window.__tcfapi('addEventListener', 2, (tcData, success) => {
          if (success && tcData && (tcData.eventStatus === 'tcloaded' || tcData.eventStatus === 'useractioncomplete')) {
            const hasPurpose1 = Boolean(tcData.purpose?.consents?.[1]);
            this.saveConsentStatus(hasPurpose1 ? 'personalized' : 'non_personalized');
          }
        });
      } catch {
        // ignore CMP errors
      }
    }
  }

  async openPrivacyConsentOptions() {
    if (this.isNative()) {
      try {
        await AdMob.showPrivacyOptionsForm();
        await this.syncAndroidUmpConsent(getAdsConfig());
        return true;
      } catch {
        return false;
      }
    }
    if (typeof window !== 'undefined' && typeof window.__tcfapi === 'function') {
      try {
        window.__tcfapi('displayConsentUi', 2, () => {});
        return true;
      } catch {
        return false;
      }
    }
    if (typeof window !== 'undefined' && window.googlefc?.callbackQueue) {
      window.googlefc.callbackQueue.push(() => window.googlefc.showRevocationMessage?.());
      return true;
    }
    return false;
  }

  ensureAdSenseLoaded() {
    const cfg = getAdsConfig();
    if (!cfg.enabled || cfg.testMode || !cfg.adsense.publisherId || this.isNative()) return false;
    if (typeof document === 'undefined') return false;

    window.adsbygoogle = window.adsbygoogle || [];
    // Respect European consent choice
    if (this.shouldRequestNonPersonalizedAds()) {
      window.adsbygoogle.requestNonPersonalizedAds = 1;
    } else {
      window.adsbygoogle.requestNonPersonalizedAds = 0;
    }

    if (!this.adsenseScriptRequested && !document.getElementById('jsc-adsense-script')) {
      this.adsenseScriptRequested = true;
      const script = document.createElement('script');
      script.id = 'jsc-adsense-script';
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(cfg.adsense.publisherId)}`;
      script.onerror = () => {
        this.logEvent('adsense_load_failed');
        trackProductEvent(ANALYTICS_EVENTS.AD_ERROR, { format: 'adsense', platform: 'web' });
      };
      document.head.appendChild(script);
    }
    return true;
  }

  async syncRouteAndWorkoutState(pathname, isWorkoutActive = false) {
    this.workoutActive = Boolean(isWorkoutActive);
    const cfg = getAdsConfig();

    if (!cfg.enabled || !cfg.formats.banner || this.workoutActive || !isAdAllowedOnRoute(pathname)) {
      await this.hideNativeBanner();
      return;
    }

    if (this.isNative() && cfg.admob.bannerIdAndroid) {
      await this.showNativeBanner(cfg);
    }
  }

  async showNativeBanner(cfg) {
    if (this.bannerVisible || this.workoutActive) return;
    try {
      await this.initialize();
      await AdMob.showBanner({
        adId: cfg.admob.bannerIdAndroid,
        adSize: BannerAdSize.ADAPTIVE_BANNER,
        position: BannerAdPosition.BOTTOM_CENTER,
        margin: 0,
        isTesting: cfg.testMode,
        npa: this.shouldRequestNonPersonalizedAds()
      });
      this.bannerVisible = true;
      this.logEvent('banner_shown', { platform: 'android', testMode: cfg.testMode });
      trackProductEvent(ANALYTICS_EVENTS.AD_IMPRESSION, { format: 'banner', platform: 'android' }, this.consentStatus === 'personalized');
    } catch (err) {
      this.logEvent('banner_error', { message: err?.message });
      trackProductEvent(ANALYTICS_EVENTS.AD_ERROR, { format: 'banner', platform: 'android' });
    }
  }

  async hideNativeBanner() {
    if (!this.isNative() || !this.bannerVisible) return;
    try {
      await AdMob.hideBanner();
      this.bannerVisible = false;
      this.logEvent('banner_hidden');
    } catch {
      this.bannerVisible = false;
    }
  }

  canShowInterstitial(nowMs = Date.now()) {
    return canTriggerInterstitial({
      cfg: getAdsConfig(),
      workoutActive: this.workoutActive,
      isNative: this.isNative(),
      completedSessionsSinceLast: this.completedSessionsSinceLastInterstitial,
      lastInterstitialAt: this.lastInterstitialAt,
      nowMs
    });
  }

  recordCompletedWorkoutTransition() {
    this.completedSessionsSinceLastInterstitial += 1;
  }

  async maybeShowPostWorkoutInterstitial() {
    const now = Date.now();
    if (!this.canShowInterstitial(now)) return false;

    const cfg = getAdsConfig();
    try {
      await this.initialize();
      await AdMob.prepareInterstitial({
        adId: cfg.admob.interstitialIdAndroid,
        isTesting: cfg.testMode,
        npa: this.shouldRequestNonPersonalizedAds()
      });
      await AdMob.showInterstitial();
      this.completedSessionsSinceLastInterstitial = 0;
      this.lastInterstitialAt = now;
      this.logEvent('interstitial_shown', { testMode: cfg.testMode });
      trackProductEvent(ANALYTICS_EVENTS.AD_IMPRESSION, { format: 'interstitial', platform: 'android' }, this.consentStatus === 'personalized');
      return true;
    } catch (err) {
      this.logEvent('interstitial_error', { message: err?.message });
      trackProductEvent(ANALYTICS_EVENTS.AD_ERROR, { format: 'interstitial', platform: 'android' });
      return false;
    }
  }

  getStatusSnapshot() {
    const cfg = getAdsConfig();
    return {
      enabled: cfg.enabled,
      testMode: cfg.testMode,
      workoutActive: this.workoutActive,
      bannerVisible: this.bannerVisible,
      consentStatus: this.consentStatus,
      recentEvents: this.adEventsLog.slice(0, 10)
    };
  }
}

export const adsService = new AdsService();
