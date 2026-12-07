/**
 * Privacy-Respecting Product Analytics Service
 * Never collects or transmits routine names, private descriptions, or personal user identifiers.
 * Respects user consent before emitting external/ad analytics.
 */

const STORAGE_KEY = 'rt_product_analytics_v2';

export const ANALYTICS_EVENTS = {
  APP_OPEN: 'app_open',
  ROUTINE_CREATED: 'routine_created',
  ROUTINE_EDITED: 'routine_edited',
  ROUTINE_STARTED: 'routine_started',
  ROUTINE_COMPLETED: 'routine_completed',
  ROUTINE_ABANDONED: 'routine_abandoned',
  INTERVAL_SKIPPED: 'interval_skipped',
  TEMPLATE_CREATED: 'template_created',
  ROUTINE_SHARED: 'routine_shared',
  ROUTINE_IMPORTED: 'routine_imported',
  SESSION_SAVED: 'session_saved',
  AD_IMPRESSION: 'ad_impression',
  AD_ERROR: 'ad_error'
};

function loadMetrics() {
  try {
    if (typeof localStorage === 'undefined') return createEmptyMetrics();
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyMetrics();
    return { ...createEmptyMetrics(), ...JSON.parse(raw) };
  } catch {
    return createEmptyMetrics();
  }
}

function createEmptyMetrics() {
  return {
    counts: {},
    activeDays: [],
    totalWorkoutDurationSec: 0,
    completedWorkouts: 0,
    startedWorkouts: 0,
    lastEventAt: null
  };
}

function saveMetrics(metrics) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(metrics));
    }
  } catch {
    // ignore storage quota
  }
}

/**
 * Strips any accidental PII or private text fields before recording event metadata.
 */
export function sanitizeEventMetadata(meta = {}) {
  const ALLOWED_KEYS = new Set([
    'category',
    'difficulty',
    'intervalCount',
    'durationSec',
    'status',
    'format',
    'placement',
    'platform'
  ]);
  const clean = {};
  for (const [k, v] of Object.entries(meta || {})) {
    if (ALLOWED_KEYS.has(k)) {
      clean[k] = v;
    }
  }
  return clean;
}

export function trackProductEvent(eventName, metadata = {}, consentGranted = true) {
  const safeMeta = sanitizeEventMetadata(metadata);
  const metrics = loadMetrics();
  metrics.counts[eventName] = (metrics.counts[eventName] || 0) + 1;
  metrics.lastEventAt = new Date().toISOString();

  const today = new Date().toISOString().slice(0, 10);
  if (!metrics.activeDays.includes(today)) {
    metrics.activeDays = [...metrics.activeDays, today].slice(-90);
  }

  if (eventName === ANALYTICS_EVENTS.ROUTINE_STARTED) {
    metrics.startedWorkouts += 1;
  } else if (eventName === ANALYTICS_EVENTS.ROUTINE_COMPLETED) {
    metrics.completedWorkouts += 1;
    metrics.totalWorkoutDurationSec += Number(safeMeta.durationSec) || 0;
  }

  saveMetrics(metrics);

  return {
    event: eventName,
    metadata: safeMeta,
    consentGranted: Boolean(consentGranted),
    recordedAt: metrics.lastEventAt
  };
}

export function getProductAnalyticsSummary() {
  const m = loadMetrics();
  const completionRate =
    m.startedWorkouts > 0 ? Math.min(100, Math.round((m.completedWorkouts / m.startedWorkouts) * 100)) : 0;
  const avgDurationSec =
    m.completedWorkouts > 0 ? Math.round(m.totalWorkoutDurationSec / m.completedWorkouts) : 0;

  return {
    ...m,
    completionRate,
    avgDurationSec
  };
}

export function resetProductAnalytics() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

