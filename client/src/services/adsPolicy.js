const ALLOWED_BANNER_PATHS = new Set(['/', '/play-today', '/library', '/social', '/tracking', '/help', '/privacy']);
const BLOCKED_AD_PREFIXES = ['/playback', '/stopwatch', '/create', '/edit', '/templates'];

export function isAdAllowedOnRoute(pathname = '/') {
  for (const prefix of BLOCKED_AD_PREFIXES) {
    if (pathname.startsWith(prefix)) return false;
  }
  return ALLOWED_BANNER_PATHS.has(pathname);
}

export function shouldRequestNonPersonalizedAds(consentStatus) {
  return consentStatus !== 'personalized';
}

export function canTriggerInterstitial({
  cfg,
  workoutActive,
  isNative,
  completedSessionsSinceLast,
  lastInterstitialAt,
  nowMs = Date.now()
}) {
  if (!cfg?.enabled || !cfg?.formats?.interstitial) return false;
  if (workoutActive) return false;
  if (!isNative || !cfg?.admob?.interstitialIdAndroid) return false;
  if (completedSessionsSinceLast < cfg.frequency.minSessionsBetweenInterstitials) return false;
  if (nowMs - lastInterstitialAt < cfg.frequency.interstitialCooldownMs) return false;
  return true;
}

