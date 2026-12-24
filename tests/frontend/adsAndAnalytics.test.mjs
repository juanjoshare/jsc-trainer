import test from 'node:test';
import assert from 'node:assert/strict';
import { getAdsConfig } from '../../client/src/config/adsConfig.js';
import {
  isAdAllowedOnRoute,
  shouldRequestNonPersonalizedAds,
  canTriggerInterstitial
} from '../../client/src/services/adsPolicy.js';
import { sanitizeEventMetadata, trackProductEvent, ANALYTICS_EVENTS } from '../../client/src/services/analyticsService.js';

test('ads route policy strictly forbids ads on workout playback and editor routes', () => {
  assert.equal(isAdAllowedOnRoute('/'), true);
  assert.equal(isAdAllowedOnRoute('/play-today'), true);
  assert.equal(isAdAllowedOnRoute('/library'), true);
  assert.equal(isAdAllowedOnRoute('/tracking'), true);
  assert.equal(isAdAllowedOnRoute('/help'), true);
  assert.equal(isAdAllowedOnRoute('/privacy'), true);

  assert.equal(isAdAllowedOnRoute('/playback'), false);
  assert.equal(isAdAllowedOnRoute('/playback/abc-123'), false);
  assert.equal(isAdAllowedOnRoute('/create'), false);
  assert.equal(isAdAllowedOnRoute('/edit/abc-123'), false);
  assert.equal(isAdAllowedOnRoute('/templates/create'), false);
});

test('adsConfig uses test mode by default and disables rewarded ads', () => {
  const cfg = getAdsConfig();
  assert.equal(cfg.testMode, true);
  assert.equal(cfg.formats.rewarded, false);
  assert.ok(cfg.admob.bannerIdAndroid.includes('3940256099942544'));
  assert.equal(cfg.adsense.publisherId, '');
});

test('adsPolicy enforces non-personalized ads without consent and blocks interstitials during workout or frequency cap', () => {
  assert.equal(shouldRequestNonPersonalizedAds('unknown'), true);
  assert.equal(shouldRequestNonPersonalizedAds('non_personalized'), true);
  assert.equal(shouldRequestNonPersonalizedAds('personalized'), false);

  const cfg = getAdsConfig();
  assert.equal(
    canTriggerInterstitial({
      cfg,
      workoutActive: true,
      isNative: true,
      completedSessionsSinceLast: 5,
      lastInterstitialAt: 0,
      nowMs: 1000000
    }),
    false
  );

  assert.equal(
    canTriggerInterstitial({
      cfg,
      workoutActive: false,
      isNative: true,
      completedSessionsSinceLast: 2,
      lastInterstitialAt: 0,
      nowMs: 1000000
    }),
    true
  );

  // Cooldown active -> blocked
  assert.equal(
    canTriggerInterstitial({
      cfg,
      workoutActive: false,
      isNative: true,
      completedSessionsSinceLast: 3,
      lastInterstitialAt: 950000,
      nowMs: 1000000
    }),
    false
  );
});

test('analyticsService strips routine names, descriptions, and PII from event metadata', () => {
  const clean = sanitizeEventMetadata({
    routineName: 'Secret Rehab Routine',
    description: 'Private medical note',
    email: 'user@example.com',
    category: 'hiit',
    difficulty: 'intermediate',
    durationSec: 600
  });
  assert.equal(clean.routineName, undefined);
  assert.equal(clean.description, undefined);
  assert.equal(clean.email, undefined);
  assert.equal(clean.category, 'hiit');
  assert.equal(clean.durationSec, 600);

  const recorded = trackProductEvent(ANALYTICS_EVENTS.ROUTINE_COMPLETED, {
    routineName: 'ShouldBeStripped',
    category: 'tabata',
    durationSec: 240
  });
  assert.equal(recorded.metadata.routineName, undefined);
  assert.equal(recorded.metadata.category, 'tabata');
});
