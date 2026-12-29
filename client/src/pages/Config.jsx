import React, { useState, useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useConfig, DEFAULT_INTERVAL_TYPES, normalizeIntervalTypes } from '../contexts/ConfigContext';
import { useAuth } from '../contexts/AuthContext';
import { SOUND_OPTIONS, playSoundByKey } from '../sounds';
import { speakText } from '../utils/speechService';
import { adsService } from '../services/adsService';
import { getProductAnalyticsSummary } from '../services/analyticsService';
import Modal from '../components/Modal';
import {
  VolumeIcon,
  TrashIcon,
  CloseIcon,
  FolderIcon,
  ShieldIcon,
  SaveIcon,
  SettingsIcon,
  LogoutIcon,
  RotateCcwIcon,
  PlusIcon,
  CheckIcon,
  BellIcon,
  MicIcon
} from '../components/Icons';

const ICON_PRESETS = ['⚡', '🔥', '💧', '🚶', '🌬️', '❄️', '⏳', '✨', '🥊', '🏃', '🏋️', '🧘'];
const VISUAL_BEHAVIORS = ['standard', 'pulse', 'calm', 'alert'];

const PRESET_COLORS = [
  '#6c63ff', '#43e97b', '#f7971e', '#ff4d6d',
  '#00c6fb', '#ff6584', '#a78bfa', '#2dd4bf',
  '#fbbf24', '#a3e635', '#f472b6', '#38bdf8',
  '#818cf8', '#fb7185', '#c084fc', '#94a3b8'
];

function ColorDropdown({ selectedColor, onSelect, label = 'Choose color' }) {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onEsc = (e) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isOpen]);

  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        onClick={() => setIsOpen(!isOpen)}
        style={{
          width: '44px',
          height: '44px',
          padding: 0,
          backgroundColor: selectedColor,
          border: '1px solid var(--border-hover)',
          borderRadius: 'var(--radius-sm)',
          cursor: 'pointer',
          boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'transform 0.1s ease'
        }}
      >
        <div style={{
          width: '12px',
          height: '12px',
          borderRadius: '50%',
          border: '2px solid rgba(255,255,255,0.9)',
          pointerEvents: 'none'
        }} />
      </button>

      {isOpen && (
        <>
          <div
            style={{ position: 'fixed', inset: 0, zIndex: 998 }}
            onClick={() => setIsOpen(false)}
          />
          <div
            role="listbox"
            aria-label={label}
            style={{
              position: 'absolute',
              top: '50px',
              left: '0',
              zIndex: 999,
              backgroundColor: 'var(--surface)',
              border: '1px solid var(--border-hover)',
              borderRadius: 'var(--radius-sm)',
              padding: '10px',
              display: 'grid',
              gridTemplateColumns: 'repeat(4, 34px)',
              gap: '8px',
              boxShadow: 'var(--shadow)',
              animation: 'scaleIn 0.16s ease'
            }}
          >
            {PRESET_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="option"
                aria-selected={selectedColor === c}
                aria-label={`Color ${c}`}
                onClick={() => { onSelect(c); setIsOpen(false); }}
                style={{
                  width: '34px',
                  height: '34px',
                  backgroundColor: c,
                  border: selectedColor === c ? '2px solid var(--text)' : '1px solid var(--border)',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  padding: 0,
                  transition: 'transform 0.1s ease'
                }}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const MODERN_THEMES_2026 = [
  {
    id: 'studio',
    key: 'Theme.Studio',
    descKey: 'Theme.StudioDesc',
    badge: '2026',
    bg: '#0c0d10',
    surface: '#14161c',
    primary: '#ff5a1f',
    accent: '#c8ff2e',
    text: '#f3f4f6',
    radius: '8px'
  },
  {
    id: 'spatial',
    key: 'Theme.Spatial',
    descKey: 'Theme.SpatialDesc',
    badge: '2026',
    bg: 'radial-gradient(circle at 25% 15%, rgba(59,130,246,0.35), #07090f 75%)',
    surface: 'rgba(28,35,56,0.72)',
    primary: '#3b82f6',
    accent: '#30e88a',
    text: '#f4f7ff',
    radius: '999px'
  },
  {
    id: 'swiss',
    key: 'Theme.Swiss',
    descKey: 'Theme.SwissDesc',
    badge: '2026',
    bg: '#f5f4ef',
    surface: '#ffffff',
    primary: '#111214',
    accent: '#e03a1a',
    text: '#111214',
    radius: '4px'
  }
];

const CLASSIC_THEMES = [
  { id: 'obsidian', key: 'Theme.Obsidian', primary: '#6c63ff', accent: '#ff6584', bg: '#0a0a0f' },
  { id: 'cyber', key: 'Theme.Cyber', primary: '#00f2fe', accent: '#ff007f', bg: '#050814' },
  { id: 'emerald', key: 'Theme.Emerald', primary: '#10b981', accent: '#34d399', bg: '#04120e' },
  { id: 'sunset', key: 'Theme.Sunset', primary: '#f59e0b', accent: '#f43f5e', bg: '#140914' },
  { id: 'light', key: 'Theme.Light', primary: '#4f46e5', accent: '#ec4899', bg: '#ffffff' }
];

export default function Config({ showToast }) {
  const { config, saveConfig, t } = useConfig();
  const { user, logout, deleteAccount } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const validTabs = ['training', 'appearance', 'types', 'account'];
  const rawTab = searchParams.get('tab');
  const activeTab = validTabs.includes(rawTab) ? rawTab : 'training';
  const setActiveTab = (next) => {
    setSearchParams(next === 'training' ? {} : { tab: next }, { replace: true });
  };
  const [showDeleteAccountModal, setShowDeleteAccountModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const analyticsSummary = getProductAnalyticsSummary();
  
  const [language, setLanguage] = useState(config?.language || 'en');
  const [theme, setTheme] = useState(config?.theme || 'studio');
  const [timerSize, setTimerSize] = useState(config?.timerSize || 'large');
  const [prepTimeSec, setPrepTimeSec] = useState(config?.prepTimeSec ?? 5);
  const [preChangeWarningSec, setPreChangeWarningSec] = useState(config?.preChangeWarningSec ?? 3);
  const [soundEnabled, setSoundEnabled] = useState(config?.soundEnabled ?? true);
  const [soundVolume, setSoundVolume] = useState(config?.soundVolume ?? 0.8);
  const [voiceEnabled, setVoiceEnabled] = useState(config?.voiceEnabled ?? false);
  const [voiceVolume, setVoiceVolume] = useState(config?.voiceVolume ?? 0.9);
  const [voiceTimeRemaining, setVoiceTimeRemaining] = useState(config?.voiceTimeRemaining ?? false);
  const [vibrationEnabled, setVibrationEnabled] = useState(config?.vibrationEnabled ?? true);
  const [keepAwake, setKeepAwake] = useState(config?.keepAwake ?? true);
  const [confirmOnFinish, setConfirmOnFinish] = useState(config?.confirmOnFinish ?? true);
  const [activities, setActivities] = useState(config?.activities || []);
  const [intervalTypes, setIntervalTypes] = useState(config?.intervalTypes || []);
  const [saving, setSaving] = useState(false);

  const resetFromConfig = (cfg) => {
    if (!cfg) return;
    setLanguage(cfg.language);
    setTheme(cfg.theme || 'studio');
    document.documentElement.setAttribute('data-theme', cfg.theme || 'studio');
    setTimerSize(cfg.timerSize || 'large');
    setPrepTimeSec(cfg.prepTimeSec ?? 5);
    setPreChangeWarningSec(cfg.preChangeWarningSec ?? 3);
    setSoundEnabled(cfg.soundEnabled ?? true);
    setSoundVolume(cfg.soundVolume ?? 0.8);
    setVoiceEnabled(cfg.voiceEnabled ?? false);
    setVoiceVolume(cfg.voiceVolume ?? 0.9);
    setVoiceTimeRemaining(cfg.voiceTimeRemaining ?? false);
    setVibrationEnabled(cfg.vibrationEnabled ?? true);
    setKeepAwake(cfg.keepAwake ?? true);
    setConfirmOnFinish(cfg.confirmOnFinish ?? true);
    setActivities([...cfg.activities]);
    setIntervalTypes(normalizeIntervalTypes(cfg.intervalTypes));
  };

  useEffect(() => {
    resetFromConfig(config);
  }, [config]);

  const hasUnsavedChanges = useMemo(() => {
    if (!config) return false;
    return (
      language !== config.language ||
      theme !== (config.theme || 'studio') ||
      timerSize !== (config.timerSize || 'large') ||
      Number(prepTimeSec) !== Number(config.prepTimeSec ?? 5) ||
      Number(preChangeWarningSec) !== Number(config.preChangeWarningSec ?? 3) ||
      soundEnabled !== (config.soundEnabled ?? true) ||
      Number(soundVolume) !== Number(config.soundVolume ?? 0.8) ||
      voiceEnabled !== (config.voiceEnabled ?? false) ||
      Number(voiceVolume) !== Number(config.voiceVolume ?? 0.9) ||
      voiceTimeRemaining !== (config.voiceTimeRemaining ?? false) ||
      vibrationEnabled !== (config.vibrationEnabled ?? true) ||
      keepAwake !== (config.keepAwake ?? true) ||
      confirmOnFinish !== (config.confirmOnFinish ?? true) ||
      JSON.stringify(activities) !== JSON.stringify(config.activities || []) ||
      JSON.stringify(intervalTypes) !== JSON.stringify(normalizeIntervalTypes(config.intervalTypes))
    );
  }, [
    config,
    language,
    theme,
    timerSize,
    prepTimeSec,
    preChangeWarningSec,
    soundEnabled,
    soundVolume,
    voiceEnabled,
    voiceVolume,
    voiceTimeRemaining,
    vibrationEnabled,
    keepAwake,
    confirmOnFinish,
    activities,
    intervalTypes
  ]);

  // Revert previewed theme if leaving without saving
  useEffect(() => {
    return () => {
      if (config?.theme) {
        document.documentElement.setAttribute('data-theme', config.theme);
      }
    };
  }, [config?.theme]);

  const handleSelectTheme = (newThemeId) => {
    setTheme(newThemeId);
    document.documentElement.setAttribute('data-theme', newThemeId);
  };

  const generateId = (label) => label.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');

  const handleSave = async () => {
    setSaving(true);
    const newConfig = {
      language,
      theme,
      timerSize,
      prepTimeSec: Math.max(0, Number(prepTimeSec) || 0),
      preChangeWarningSec: Math.max(0, Number(preChangeWarningSec) || 0),
      soundEnabled,
      soundVolume: Number(soundVolume),
      voiceEnabled,
      voiceVolume: Number(voiceVolume),
      voiceTimeRemaining,
      vibrationEnabled,
      keepAwake,
      confirmOnFinish,
      activities: activities.map(a => typeof a === 'string' ? { id: generateId(a), name: a } : a),
      intervalTypes: intervalTypes.map(it => ({
        ...it,
        value: it.value || generateId(it.label)
      }))
    };
    
    const success = await saveConfig(newConfig);
    if (success) {
      showToast(t('Toast.SuccessRoutineUpdated'), 'success');
    } else {
      showToast(t('Toast.ErrorGeneric'), "error");
    }
    setSaving(false);
  };

  const handleAddActivity = () => {
    setActivities([...activities, { id: Date.now().toString(), name: t('Config.NewActivity') }]);
  };

  const handleUpdateActivity = (index, name) => {
    const newActivities = [...activities];
    const item = typeof newActivities[index] === 'string' ? { name: newActivities[index] } : newActivities[index];
    newActivities[index] = { ...item, name, id: generateId(name) };
    setActivities(newActivities);
  };

  const handleRemoveActivity = (index) => {
    setActivities(activities.filter((_, i) => i !== index));
  };

  const handleAddIntervalType = () => {
    setIntervalTypes([
      ...intervalTypes,
      {
        value: 'custom_' + Date.now().toString(36),
        label: t('Config.NewType'),
        color: PRESET_COLORS[intervalTypes.length % PRESET_COLORS.length],
        icon: '✨',
        description: '',
        visualBehavior: 'standard',
        sound: 'bell'
      }
    ]);
  };

  const handleRestoreMissingDefaultTypes = () => {
    const existingValues = new Set(intervalTypes.map((it) => it.value));
    const missing = DEFAULT_INTERVAL_TYPES.filter((def) => !existingValues.has(def.value));
    if (missing.length > 0) {
      setIntervalTypes([...intervalTypes, ...missing.map((m) => ({ ...m }))]);
      showToast(t('Config.DefaultsRestored') || 'Missing default interval types added!', 'success');
    }
  };

  const handleUpdateIntervalType = (index, field, val) => {
    const newTypes = [...intervalTypes];
    newTypes[index] = { ...newTypes[index], [field]: val };
    // Preserve stable internal `value` on existing types so routines never lose their reference
    if (field === 'label' && !newTypes[index].value) {
      newTypes[index].value = generateId(val) || `custom_${Date.now().toString(36)}`;
    }
    setIntervalTypes(newTypes);
  };

  const handleRemoveIntervalType = (index) => {
    setIntervalTypes(intervalTypes.filter((_, i) => i !== index));
  };

  if (!config) return null;

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Config.Title')}</h1>
          <p className="page-subtitle">{t('Config.Subtitle')}</p>
        </div>
        <button onClick={handleSave} className="btn btn-primary" disabled={saving}>
          {saving ? t('Config.Saving') : t('Config.Save')}
        </button>
      </div>

      {/* 4 Focused Settings Tabs */}
      <div className="config-tabs-bar" role="tablist" aria-label={t('Config.Title')}>
        {[
          { id: 'training', label: t('Config.TabTraining') || 'Training & Audio' },
          { id: 'appearance', label: t('Config.TabAppearance') || 'Language & Theme' },
          { id: 'types', label: t('Config.TabTypes') || 'Types & Activities' },
          { id: 'account', label: t('Config.TabAccount') || 'Account & Privacy' }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`discipline-tab-btn${activeTab === tab.id ? ' active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Language Card */}
      {activeTab === 'appearance' && (
      <div className="card" style={{ marginBottom: '2rem' }}>
        <div className="form-group" style={{ margin: 0 }}>
          <label className="form-label" htmlFor="cfg-language">{t('Config.Language')}</label>
          <select
            id="cfg-language"
            name="language"
            className="form-select"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
          >
            <option value="en">English</option>
            <option value="es">Español</option>
          </select>
        </div>
      </div>
      )}

      {/* Training & Audio Preferences Card */}
      {activeTab === 'training' && (
      <div className="card" style={{ marginBottom: '2rem' }}>
        <h2 style={{ fontSize: '1.2rem', marginBottom: '1.2rem' }}>{t('Config.TrainingAudio') || 'Training, Audio & Timer'}</h2>
        <div className="form-row-3">
          <div className="form-group">
            <label className="form-label" htmlFor="cfg-prep">{t('Config.PrepTime') || 'Prep Countdown'}</label>
            <select id="cfg-prep" name="prepTimeSec" className="form-select" value={prepTimeSec} onChange={(e) => setPrepTimeSec(Number(e.target.value))}>
              <option value={0}>0s ({t('Config.Off') || 'Off'})</option>
              <option value={3}>3s</option>
              <option value={5}>5s</option>
              <option value={10}>10s</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="cfg-warn">{t('Config.PreChangeWarn') || 'End-of-Interval Warning'}</label>
            <select id="cfg-warn" name="preChangeWarningSec" className="form-select" value={preChangeWarningSec} onChange={(e) => setPreChangeWarningSec(Number(e.target.value))}>
              <option value={0}>0s ({t('Config.Off') || 'Off'})</option>
              <option value={3}>3s</option>
              <option value={5}>5s</option>
              <option value={10}>10s</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="cfg-timersize">{t('Config.TimerSize') || 'Timer Size'}</label>
            <select id="cfg-timersize" name="timerSize" className="form-select" value={timerSize} onChange={(e) => setTimerSize(e.target.value)}>
              <option value="standard">{t('Config.TimerStandard') || 'Standard'}</option>
              <option value="large">{t('Config.TimerLarge') || 'Large'}</option>
              <option value="xlarge">{t('Config.TimerXLarge') || 'Extra Large'}</option>
            </select>
          </div>
        </div>

        <div className="form-row" style={{ marginTop: 8 }}>
          <div className="form-group">
            <label htmlFor="cfg-sound-enabled" style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
              <input id="cfg-sound-enabled" name="soundEnabled" type="checkbox" checked={soundEnabled} onChange={(e) => setSoundEnabled(e.target.checked)} />
              <BellIcon size={16} style={{ color: 'var(--primary-text)' }} />
              <span>{t('Config.SoundEnabled') || 'Sound Alerts'}</span>
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
              <input
                id="cfg-sound-volume"
                name="soundVolume"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={soundVolume}
                aria-label={`${t('Config.SoundEnabled') || 'Sound Alerts'} — ${t('Tools.Volume') || 'Volume'}`}
                onChange={(e) => setSoundVolume(Number(e.target.value))}
                style={{ flex: 1, accentColor: 'var(--primary)' }}
              />
              <span style={{ fontSize: '.82rem', width: 38, fontVariantNumeric: 'tabular-nums' }}>{Math.round(soundVolume * 100)}%</span>
              <button
                type="button"
                className="icon-btn"
                aria-label={t('Config.TestSound') || 'Test sound'}
                title={t('Config.TestSound') || 'Test sound'}
                onClick={() => playSoundByKey('bell', soundVolume)}
              >
                <VolumeIcon size={16} />
              </button>
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="cfg-voice-enabled" style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
              <input id="cfg-voice-enabled" name="voiceEnabled" type="checkbox" checked={voiceEnabled} onChange={(e) => setVoiceEnabled(e.target.checked)} />
              <MicIcon size={16} style={{ color: 'var(--primary-text)' }} />
              <span>{t('Config.VoiceEnabled') || 'Spoken Announcements'}</span>
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
              <input
                id="cfg-voice-volume"
                name="voiceVolume"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={voiceVolume}
                aria-label={`${t('Config.VoiceEnabled') || 'Spoken Announcements'} — ${t('Tools.Volume') || 'Volume'}`}
                onChange={(e) => setVoiceVolume(Number(e.target.value))}
                style={{ flex: 1, accentColor: 'var(--primary)' }}
              />
              <span style={{ fontSize: '.82rem', width: 38, fontVariantNumeric: 'tabular-nums' }}>{Math.round(voiceVolume * 100)}%</span>
              <button
                type="button"
                className="icon-btn"
                aria-label={t('Config.VoiceEnabled') || 'Test voice'}
                title={t('Config.VoiceEnabled') || 'Test voice'}
                onClick={() => speakText(language === 'es' ? 'Siguiente ejercicio: Sentadillas' : 'Next exercise: Squats', { language, volume: voiceVolume })}
              >
                <MicIcon size={16} />
              </button>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, marginTop: 8 }}>
          <label htmlFor="cfg-voice-remaining" style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '.9rem' }}>
            <input id="cfg-voice-remaining" name="voiceTimeRemaining" type="checkbox" checked={voiceTimeRemaining} onChange={(e) => setVoiceTimeRemaining(e.target.checked)} />
            <span>{t('Config.VoiceTimeRemaining') || 'Speak remaining time'}</span>
          </label>
          <label htmlFor="cfg-vibration" style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '.9rem' }}>
            <input id="cfg-vibration" name="vibrationEnabled" type="checkbox" checked={vibrationEnabled} onChange={(e) => setVibrationEnabled(e.target.checked)} />
            <span>{t('Config.Vibration') || 'Vibration'}</span>
          </label>
          <label htmlFor="cfg-keep-awake" style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '.9rem' }}>
            <input id="cfg-keep-awake" name="keepAwake" type="checkbox" checked={keepAwake} onChange={(e) => setKeepAwake(e.target.checked)} />
            <span>{t('Config.KeepAwake') || 'Keep screen awake'}</span>
          </label>
          <label htmlFor="cfg-confirm-finish" style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '.9rem' }}>
            <input id="cfg-confirm-finish" name="confirmOnFinish" type="checkbox" checked={confirmOnFinish} onChange={(e) => setConfirmOnFinish(e.target.checked)} />
            <span>{t('Config.ConfirmFinish') || 'Confirm before ending'}</span>
          </label>
        </div>
      </div>
      )}

      {/* Theme Selector Card */}
      {activeTab === 'appearance' && (
      <div className="card" style={{ marginBottom: '2rem' }}>
        <h2 style={{ fontSize: '1.2rem', marginBottom: 4 }}>{t('Config.Theme')}</h2>
        <p style={{ fontSize: '.86rem', color: 'var(--text-2)', marginBottom: 16 }}>
          {t('Theme.Section2026Hint') || 'Choose between 3 modern 2026 design systems (live preview) or classic color themes.'}
        </p>

        <div style={{ fontSize: '.78rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: 'var(--text-3)', marginBottom: 10 }}>
          {t('Theme.Section2026') || '2026 Design Styles'}
        </div>
        <div className="theme-worlds-grid">
          {MODERN_THEMES_2026.map((th) => {
            const isSelected = theme === th.id;
            return (
              <button
                type="button"
                key={th.id}
                aria-pressed={isSelected}
                className={`theme-world-card${isSelected ? ' selected' : ''}`}
                onClick={() => handleSelectTheme(th.id)}
              >
                <div className="theme-world-preview" style={{ background: th.bg }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '.86rem', fontWeight: 700, color: th.text }}>
                      00:45
                    </span>
                    <span style={{ width: 22, height: 10, borderRadius: th.radius, background: th.accent }} />
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <span style={{ flex: 1, height: 16, borderRadius: th.radius, background: th.surface, border: '1px solid rgba(128,128,128,0.22)' }} />
                    <span style={{ width: 42, height: 16, borderRadius: th.radius, background: th.primary }} />
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <strong style={{ fontSize: '.95rem', color: isSelected ? 'var(--primary-text)' : 'var(--text)' }}>
                    {t(th.key)}
                  </strong>
                  {isSelected && <CheckIcon size={15} style={{ color: 'var(--primary-text)' }} />}
                </div>
                <span style={{ fontSize: '.78rem', color: 'var(--text-2)', lineHeight: 1.4 }}>
                  {t(th.descKey)}
                </span>
              </button>
            );
          })}
        </div>

        <div style={{ fontSize: '.78rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: 'var(--text-3)', marginBottom: 10 }}>
          {t('Theme.SectionClassic') || 'Classic Themes'}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '10px' }}>
          {CLASSIC_THEMES.map((th) => {
            const isSelected = theme === th.id;
            return (
              <button
                type="button"
                key={th.id}
                aria-pressed={isSelected}
                onClick={() => handleSelectTheme(th.id)}
                style={{
                  background: 'var(--surface-2)',
                  border: isSelected ? '2px solid var(--primary)' : '1px solid var(--border)',
                  borderRadius: 'var(--radius)',
                  padding: '12px',
                  cursor: 'pointer',
                  fontFamily: 'var(--font)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '8px',
                  boxShadow: isSelected ? 'var(--shadow-glow)' : 'none',
                  transition: 'transform 0.15s ease, border-color 0.15s ease'
                }}
              >
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <span style={{ width: '15px', height: '15px', borderRadius: '50%', background: th.primary }} />
                  <span style={{ width: '15px', height: '15px', borderRadius: '50%', background: th.accent }} />
                  <span style={{ width: '15px', height: '15px', borderRadius: '50%', background: th.bg, border: '1px solid rgba(128,128,128,0.35)' }} />
                </div>
                <span style={{ fontSize: '.84rem', fontWeight: isSelected ? 700 : 500, color: isSelected ? 'var(--primary-text)' : 'var(--text)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <span>{t(th.key)}</span>
                  {isSelected && <CheckIcon size={14} />}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      )}

      {activeTab === 'types' && (
      <>
      <div className="card" style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
          <h2 style={{ fontSize: '1.2rem' }}>{t('Config.Activities')}</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={handleAddActivity}>
            <PlusIcon size={15} />
            <span>{t('Config.AddActivity')}</span>
          </button>
        </div>
        
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {activities.length === 0 ? (
            <div className="empty-state" style={{ padding: '20px' }}>
              <p>{t('Config.NoActivities')}</p>
            </div>
          ) : (
            activities.map((act, index) => {
              const name = typeof act === 'string' ? act : act.name;
              return (
                <div key={index} className="routine-row" style={{ padding: '10px 16px' }}>
                  <div className="routine-row-info">
                    <input
                      id={`cfg-activity-${index}`}
                      name={`activity_${index}`}
                      type="text"
                      className="form-input"
                      aria-label={`${t('Config.Activities')} ${index + 1}`}
                      value={name}
                      onChange={(e) => handleUpdateActivity(index, e.target.value)}
                      placeholder={t('Config.ActivityPlaceholder')}
                    />
                  </div>
                  <div className="routine-row-actions">
                    <button
                      type="button"
                      className="icon-btn danger"
                      style={{ width: '42px', height: '42px' }}
                      aria-label={t('Hint.RemoveActivity') || 'Remove activity'}
                      title={t('Hint.RemoveActivity') || 'Remove activity'}
                      onClick={() => handleRemoveActivity(index)}
                    >
                      <CloseIcon size={16} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="card" style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '8px' }}>
          <h2 style={{ fontSize: '1.2rem' }}>{t('Config.IntervalTypes')}</h2>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleRestoreMissingDefaultTypes}>
              <RotateCcwIcon size={15} />
              <span>{t('Config.AddDefaultTypes') || 'Add Default Types'}</span>
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleAddIntervalType}>
              <PlusIcon size={15} />
              <span>{t('Config.AddType')}</span>
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {intervalTypes.length === 0 ? (
            <div className="empty-state" style={{ padding: '20px' }}>
              <p>{t('Config.NoTypes')}</p>
            </div>
          ) : (
            intervalTypes.map((type, index) => (
              <div key={type.value || index} className="routine-row" style={{ padding: '12px 16px', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
                <ColorDropdown
                  selectedColor={type.color}
                  label={`${t('Hint.PickColor') || 'Choose color'} — ${type.label}`}
                  onSelect={(color) => handleUpdateIntervalType(index, 'color', color)}
                />

                <select
                  id={`cfg-type-icon-${index}`}
                  name={`typeIcon_${index}`}
                  aria-label={`${t('Config.TypeIcon') || 'Icon'} — ${type.label}`}
                  className="form-select"
                  value={type.icon || '✨'}
                  onChange={(e) => handleUpdateIntervalType(index, 'icon', e.target.value)}
                  style={{ width: '70px', padding: '8px' }}
                  title={t('Config.TypeIcon') || 'Icon'}
                >
                  {ICON_PRESETS.map((ic) => (
                    <option key={ic} value={ic}>{ic}</option>
                  ))}
                </select>

                <div className="routine-row-info" style={{ minWidth: '150px' }}>
                  <input
                    id={`cfg-type-label-${index}`}
                    name={`typeLabel_${index}`}
                    aria-label={`${t('Config.IntervalTypes')} ${index + 1}`}
                    type="text"
                    className="form-input"
                    value={type.label}
                    placeholder={t('Config.TypePlaceholder')}
                    onChange={(e) => handleUpdateIntervalType(index, 'label', e.target.value)}
                  />
                  <input
                    id={`cfg-type-desc-${index}`}
                    name={`typeDescription_${index}`}
                    aria-label={`${t('Config.TypeDescriptionPlaceholder') || 'Description'} — ${type.label}`}
                    type="text"
                    className="form-input"
                    value={type.description || ''}
                    placeholder={t('Config.TypeDescriptionPlaceholder') || 'Optional description...'}
                    onChange={(e) => handleUpdateIntervalType(index, 'description', e.target.value)}
                    style={{ marginTop: '6px', fontSize: '.82rem', padding: '6px 10px' }}
                  />
                </div>

                <select
                  id={`cfg-type-visual-${index}`}
                  name={`typeVisual_${index}`}
                  aria-label={`${t('Config.VisualBehavior') || 'Visual effect'} — ${type.label}`}
                  className="form-select"
                  value={type.visualBehavior || 'standard'}
                  onChange={(e) => handleUpdateIntervalType(index, 'visualBehavior', e.target.value)}
                  style={{ width: '125px', fontSize: '.85rem' }}
                  title={t('Config.VisualBehavior') || 'Visual effect'}
                >
                  {VISUAL_BEHAVIORS.map((vb) => (
                    <option key={vb} value={vb}>{vb}</option>
                  ))}
                </select>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <select
                    id={`cfg-type-sound-${index}`}
                    name={`typeSound_${index}`}
                    aria-label={`${t('Config.TransitionSound') || 'Transition sound'} — ${type.label}`}
                    className="form-select"
                    value={type.sound || 'bell'}
                    onChange={(e) => handleUpdateIntervalType(index, 'sound', e.target.value)}
                    style={{ width: '120px', fontSize: '.85rem' }}
                    title={t('Config.TransitionSound') || 'Transition sound'}
                  >
                    {SOUND_OPTIONS.map((s) => (
                      <option key={s.id} value={s.id}>{t(s.labelKey) || s.defaultLabel}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="icon-btn"
                    title={t('Config.TestSound') || 'Test sound'}
                    aria-label={`${t('Config.TestSound') || 'Test sound'} ${type.label}`}
                    onClick={() => playSoundByKey(type.sound || 'bell', config?.soundVolume ?? 0.8)}
                  >
                    <VolumeIcon size={16} />
                  </button>
                </div>

                <div className="routine-row-actions">
                  <button
                    type="button"
                    className="icon-btn danger"
                    style={{ width: '42px', height: '42px' }}
                    aria-label={`${t('Hint.RemoveIntervalType') || 'Remove interval type'} ${type.label}`}
                    title={t('Hint.RemoveIntervalType') || 'Remove interval type'}
                    onClick={() => handleRemoveIntervalType(index)}
                  >
                    <CloseIcon size={16} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Section Templates Shortcut (avoids duplicating full manager from ManageRoutines) */}
      <div className="card" style={{ marginBottom: '2rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
        <div>
          <h2 style={{ fontSize: '1.1rem', marginBottom: 4, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <FolderIcon size={18} style={{ color: 'var(--primary-text)' }} />
            <span>{t('Config.SectionTemplates')}</span>
          </h2>
          <p style={{ fontSize: '.86rem', color: 'var(--text-2)', margin: 0 }}>
            {t('Config.ManageTemplatesHint') || 'Create, edit, duplicate, or remove reusable section templates in My Routines.'}
          </p>
        </div>
        <Link to="/manage?tab=templates" className="btn btn-ghost btn-sm">
          <FolderIcon size={15} />
          <span>{t('Config.ManageTemplatesLink') || 'Manage Section Templates'}</span>
        </Link>
      </div>
      </>
      )}

      {/* Account, Privacy & Product Insights */}
      {activeTab === 'account' && (
      <div className="card" style={{ marginBottom: '2rem' }}>
        <h2 style={{ fontSize: '1.2rem', marginBottom: '1rem', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <ShieldIcon size={20} style={{ color: 'var(--primary-text)' }} />
          <span>{t('Config.AccountPrivacy') || 'Account, Privacy & Insights'}</span>
        </h2>
        {user && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
            <div>
              <div style={{ fontWeight: 700 }}>{user.name}</div>
              <div style={{ fontSize: '.85rem', color: 'var(--text-3)' }}>{user.email}</div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Link to="/manage" className="btn btn-ghost btn-sm">
                <SaveIcon size={15} />
                <span>{t('Export.FullBackup') || 'Export / Backup'}</span>
              </Link>
              <Link to="/privacy" className="btn btn-ghost btn-sm">
                <ShieldIcon size={15} />
                <span>{t('Privacy.Title') || 'Privacy Policy'}</span>
              </Link>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={async () => {
                  const ok = await adsService.openPrivacyConsentOptions();
                  if (!ok) showToast(t('Privacy.ConsentUnavailable') || 'Consent form uses certified CMP when configured.', 'success');
                }}
              >
                <SettingsIcon size={15} />
                <span>{t('Privacy.ManageConsent') || 'Ad Consent'}</span>
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={logout}>
                <LogoutIcon size={15} />
                <span>{t('Auth.Logout')}</span>
              </button>
            </div>
          </div>
        )}

        <div className="stats-grid" style={{ marginBottom: 16 }}>
          <div className="stat-card" style={{ padding: 12 }}>
            <div className="stat-value" style={{ fontSize: '1.3rem' }}>{analyticsSummary.startedWorkouts}</div>
            <div className="stat-label">{t('Analytics.Started') || 'Workouts Started'}</div>
          </div>
          <div className="stat-card" style={{ padding: 12 }}>
            <div className="stat-value" style={{ fontSize: '1.3rem' }}>{analyticsSummary.completedWorkouts}</div>
            <div className="stat-label">{t('Analytics.Completed') || 'Workouts Completed'}</div>
          </div>
          <div className="stat-card" style={{ padding: 12 }}>
            <div className="stat-value" style={{ fontSize: '1.3rem' }}>{analyticsSummary.completionRate}%</div>
            <div className="stat-label">{t('Analytics.CompletionRate') || 'Completion Rate'}</div>
          </div>
          <div className="stat-card" style={{ padding: 12 }}>
            <div className="stat-value" style={{ fontSize: '1.3rem' }}>{analyticsSummary.activeDays.length}</div>
            <div className="stat-label">{t('Analytics.ActiveDays') || 'Active Days'}</div>
          </div>
        </div>

        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <span style={{ fontSize: '.84rem', color: 'var(--text-3)' }}>
            {t('Privacy.DeleteAccountHint') || 'Permanently delete your account and all synchronized routines, templates, and history.'}
          </span>
          <button type="button" className="btn btn-danger btn-sm" onClick={() => setShowDeleteAccountModal(true)}>
            <TrashIcon size={15} />
            <span>{t('Privacy.DeleteAccountBtn') || 'Delete Account'}</span>
          </button>
        </div>
      </div>
      )}

      {/* Sticky Unsaved Changes Bar */}
      {hasUnsavedChanges && (
        <div className="unsaved-banner" role="region" aria-label={t('Common.UnsavedChanges') || 'Unsaved changes'}>
          <span style={{ fontWeight: 600, fontSize: '.9rem' }}>
            {t('Common.UnsavedChanges') || 'You have unsaved changes'}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => resetFromConfig(config)}>
              {t('Common.DiscardChanges') || 'Discard'}
            </button>
            <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={handleSave}>
              <SaveIcon size={15} />
              <span>{saving ? t('Config.Saving') : t('Config.Save')}</span>
            </button>
          </div>
        </div>
      )}

      {showDeleteAccountModal && (
        <Modal
          title={t('Privacy.DeleteAccountBtn') || 'Delete Account'}
          size="sm"
          onClose={() => setShowDeleteAccountModal(false)}
          closeLabel={t('Common.Close') || 'Close'}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setShowDeleteAccountModal(false)}>{t('CreateEdit.Cancel')}</button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={deleteConfirmText !== 'DELETE' || deletingAccount}
                onClick={async () => {
                  setDeletingAccount(true);
                  try {
                    await deleteAccount();
                  } catch (err) {
                    showToast(err.message, 'error');
                    setDeletingAccount(false);
                  }
                }}
              >
                {deletingAccount ? '...' : (t('Privacy.DeleteAccountBtn') || 'Delete Account')}
              </button>
            </>
          }
        >
          <div className="modal-body">
            <p className="confirm-text" style={{ marginBottom: 12 }}>
              {t('Privacy.DeleteAccountConfirm') || 'Type DELETE to permanently erase your account and all data.'}
            </p>
            <input
              id="cfg-delete-confirm"
              name="deleteConfirm"
              type="text"
              className="form-input"
              aria-label="Type DELETE to confirm"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="DELETE"
            />
          </div>
        </Modal>
      )}
    </div>
  );
}


