import React, { createContext, useContext, useState, useEffect } from 'react';
import { getConfig, updateConfig } from '../api';
import en from '../i18n/en.json';
import es from '../i18n/es.json';

const translations = { en, es };

export const DEFAULT_INTERVAL_TYPES = [
  { value: 'warmup', label: 'Warm-up', color: '#f7971e', icon: '🔥', description: 'Gradual preparation', visualBehavior: 'standard', sound: 'bell' },
  { value: 'work', label: 'Work', color: '#6c63ff', icon: '⚡', description: 'High-intensity effort', visualBehavior: 'pulse', sound: 'whistle' },
  { value: 'rest', label: 'Rest', color: '#43e97b', icon: '💧', description: 'Complete pause', visualBehavior: 'calm', sound: 'chime' },
  { value: 'active_rest', label: 'Active Rest', color: '#2dd4bf', icon: '🚶', description: 'Low-intensity movement', visualBehavior: 'standard', sound: 'soft' },
  { value: 'recovery', label: 'Recovery', color: '#38bdf8', icon: '🌬️', description: 'Heart-rate recovery', visualBehavior: 'calm', sound: 'chime' },
  { value: 'cooldown', label: 'Cooldown', color: '#00c6fb', icon: '❄️', description: 'Stretching & breathing', visualBehavior: 'calm', sound: 'gong' },
  { value: 'preparation', label: 'Preparation', color: '#fbbf24', icon: '⏳', description: 'Get ready countdown', visualBehavior: 'alert', sound: 'bell' },
  { value: 'custom', label: 'Custom', color: '#a78bfa', icon: '✨', description: 'Custom interval block', visualBehavior: 'standard', sound: 'bell' }
];

export const DEFAULT_ACTIVITIES = [
  { id: 'hiit', name: 'HIIT' },
  { id: 'tabata', name: 'Tabata' },
  { id: 'boxing', name: 'Boxing' },
  { id: 'strength', name: 'Strength Training' },
  { id: 'cardio', name: 'Cardio' },
  { id: 'music', name: 'Music & Guitar' },
  { id: 'focus', name: 'Breathwork & Focus' },
  { id: 'mobility', name: 'Mobility & Stretching' }
];

function detectDefaultLanguage() {
  if (typeof navigator !== 'undefined' && navigator.language) {
    return navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en';
  }
  return 'en';
}

export function normalizeIntervalTypes(rawTypes) {
  if (!Array.isArray(rawTypes) || rawTypes.length === 0) {
    return DEFAULT_INTERVAL_TYPES.map((it) => ({ ...it }));
  }

  return rawTypes.map((it) => {
    if (typeof it === 'string') {
      const def = DEFAULT_INTERVAL_TYPES.find((d) => d.value === it.toLowerCase());
      return def
        ? { ...def }
        : {
            value: it,
            label: it.charAt(0).toUpperCase() + it.slice(1),
            color: '#6c63ff',
            icon: '✨',
            description: '',
            visualBehavior: 'standard',
            sound: 'bell'
          };
    }

    const def = DEFAULT_INTERVAL_TYPES.find((d) => d.value === it.value);
    return {
      value: it.value,
      label: it.label || def?.label || it.value,
      color: it.color || def?.color || '#6c63ff',
      icon: it.icon || def?.icon || '✨',
      description: it.description ?? def?.description ?? '',
      visualBehavior: it.visualBehavior || def?.visualBehavior || 'standard',
      sound: it.sound || def?.sound || 'bell'
    };
  });
}

export const ConfigContext = createContext();

const THEME_META_COLORS = {
  studio: '#0c0d10',
  spatial: '#07090e',
  swiss: '#f5f4ef',
  obsidian: '#0a0a0f',
  cyber: '#050814',
  emerald: '#04120e',
  sunset: '#140914',
  light: '#f8fafc'
};

export function ConfigProvider({ children }) {
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getConfig()
      .then((data) => {
        const normalized = {
          language: data?.language || detectDefaultLanguage(),
          theme: data?.theme || 'studio',
          timerSize: data?.timerSize || 'large',
          countdownSec: data?.countdownSec ?? 3,
          soundEnabled: data?.soundEnabled ?? true,
          voiceEnabled: data?.voiceEnabled ?? false,
          voiceTimeRemaining: data?.voiceTimeRemaining ?? false,
          soundVolume: data?.soundVolume ?? 0.8,
          voiceVolume: data?.voiceVolume ?? 0.9,
          vibrationEnabled: data?.vibrationEnabled ?? true,
          preChangeWarningSec: data?.preChangeWarningSec ?? 3,
          prepTimeSec: data?.prepTimeSec ?? 5,
          keepAwake: data?.keepAwake ?? true,
          confirmOnFinish: data?.confirmOnFinish ?? true,
          weeklySessionGoal: data?.weeklySessionGoal ?? 3,
          weeklyMinutesGoal: data?.weeklyMinutesGoal ?? 90,
          focusProfile: data?.focusProfile || 'all',
          trainingDaysGoal: Array.isArray(data?.trainingDaysGoal) ? data.trainingDaysGoal : ['mon', 'wed', 'fri'],
          intervalTypes: normalizeIntervalTypes(data?.intervalTypes),
          activities:
            Array.isArray(data?.activities) && data.activities.length > 0
              ? data.activities.map((a) =>
                  typeof a === 'string'
                    ? { id: a.toLowerCase().replace(/[^a-z0-9_]/g, '_'), name: a }
                    : a
                )
              : DEFAULT_ACTIVITIES.map((a) => ({ ...a }))
        };
        setConfig(normalized);
        document.documentElement.setAttribute('data-theme', normalized.theme);
        setLoading(false);
      })
      .catch((err) => {
        console.error('Failed to load config', err);
        const fallback = {
          language: detectDefaultLanguage(),
          theme: 'studio',
          timerSize: 'large',
          countdownSec: 3,
          soundEnabled: true,
          voiceEnabled: false,
          voiceTimeRemaining: false,
          soundVolume: 0.8,
          voiceVolume: 0.9,
          vibrationEnabled: true,
          preChangeWarningSec: 3,
          prepTimeSec: 5,
          keepAwake: true,
          confirmOnFinish: true,
          weeklySessionGoal: 3,
          weeklyMinutesGoal: 90,
          focusProfile: 'all',
          trainingDaysGoal: ['mon', 'wed', 'fri'],
          intervalTypes: DEFAULT_INTERVAL_TYPES.map((it) => ({ ...it })),
          activities: DEFAULT_ACTIVITIES.map((a) => ({ ...a }))
        };
        setConfig(fallback);
        document.documentElement.setAttribute('data-theme', 'studio');
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (config?.theme) {
      document.documentElement.setAttribute('data-theme', config.theme);
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.setAttribute('content', THEME_META_COLORS[config.theme] || '#0c0d10');
      }
    }
    if (config?.language) {
      document.documentElement.lang = config.language;
    }
  }, [config?.theme, config?.language]);

  const saveConfig = async (newConfig) => {
    try {
      const savedConfig = await updateConfig({
        ...config,
        ...newConfig,
        intervalTypes: normalizeIntervalTypes(newConfig.intervalTypes ?? config?.intervalTypes)
      });
      setConfig({
        ...config,
        ...savedConfig,
        intervalTypes: normalizeIntervalTypes(savedConfig.intervalTypes)
      });
      return true;
    } catch (err) {
      console.error('Failed to update config', err);
      return false;
    }
  };

  const t = (key, params = {}) => {
    const lang = config?.language || 'en';
    let text = translations[lang]?.[key] || translations['en'][key] || key;

    Object.keys(params).forEach((p) => {
      text = text.replace(new RegExp(`{{${p}}}`, 'g'), params[p]);
    });

    return text;
  };

  if (loading) {
    return (
      <div className="page-container" style={{ paddingTop: 96 }}>
        <div className="skeleton skeleton-card" style={{ height: 140, marginBottom: 20 }} />
        <div className="stats-grid">
          <div className="skeleton skeleton-card" />
          <div className="skeleton skeleton-card" />
          <div className="skeleton skeleton-card" />
          <div className="skeleton skeleton-card" />
        </div>
      </div>
    );
  }

  return (
    <ConfigContext.Provider value={{ config, saveConfig, t }}>
      {children}
    </ConfigContext.Provider>
  );
}

export function useConfig() {
  return useContext(ConfigContext);
}
