import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useConfig, DEFAULT_INTERVAL_TYPES, normalizeIntervalTypes } from '../contexts/ConfigContext';
import { useAuth } from '../contexts/AuthContext';
import { getSectionTemplates, deleteSectionTemplate, getRoutinesLinkedToTemplate } from '../api';
import { calculateSectionDuration, formatDuration } from '../utils/routineCalculations';
import { SOUND_OPTIONS, playSoundByKey } from '../sounds';
import { speakText } from '../utils/speechService';
import { adsService } from '../services/adsService';
import { getProductAnalyticsSummary } from '../services/analyticsService';

const ICON_PRESETS = ['⚡', '🔥', '💧', '🚶', '🌬️', '❄️', '⏳', '✨', '🥊', '🏃', '🏋️', '🧘'];
const VISUAL_BEHAVIORS = ['standard', 'pulse', 'calm', 'alert'];

const PRESET_COLORS = [
  '#6c63ff', '#43e97b', '#f7971e', '#ff4d6d',
  '#00c6fb', '#ff6584', '#a78bfa', '#2dd4bf',
  '#fbbf24', '#a3e635', '#f472b6', '#38bdf8',
  '#818cf8', '#fb7185', '#c084fc', '#94a3b8'
];

function ColorDropdown({ selectedColor, onSelect }) {
  const [isOpen, setIsOpen] = useState(false);
  
  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <button 
        onClick={() => setIsOpen(!isOpen)}
        style={{
          width: '42px',
          height: '42px',
          padding: 0,
          backgroundColor: selectedColor,
          border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: 'var(--radius-sm)',
          cursor: 'pointer',
          boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'transform 0.1s ease'
        }}
        onMouseDown={(e) => e.preventDefault()} // Prevent focus stealing if needed
      >
        <div style={{
          width: '12px',
          height: '12px',
          borderRadius: '50%',
          border: '2px solid rgba(255,255,255,0.8)',
          pointerEvents: 'none'
        }} />
      </button>

      {isOpen && (
        <>
          <div 
            style={{ position: 'fixed', inset: 0, zIndex: 998 }} 
            onClick={() => setIsOpen(false)} 
          />
          <div style={{
            position: 'absolute',
            top: '48px',
            left: '0',
            zIndex: 999,
            backgroundColor: 'var(--surface-3)',
            border: '1px solid var(--border-hover)',
            borderRadius: 'var(--radius-sm)',
            padding: '10px',
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 30px)',
            gap: '8px',
            boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
            animation: 'scaleIn'
          }}>
            {PRESET_COLORS.map(c => (
              <button
                key={c}
                onClick={() => { onSelect(c); setIsOpen(false); }}
                style={{
                  width: '30px',
                  height: '30px',
                  backgroundColor: c,
                  border: selectedColor === c ? '2px solid white' : '1px solid rgba(255,255,255,0.1)',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  padding: 0,
                  transition: 'transform 0.1s ease'
                }}
                onMouseEnter={(e) => {
                  e.target.style.transform = 'scale(1.1)';
                  e.target.style.zIndex = '1';
                }}
                onMouseLeave={(e) => {
                  e.target.style.transform = 'scale(1)';
                  e.target.style.zIndex = '0';
                }}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const THEMES = [
  { id: 'obsidian', key: 'Theme.Obsidian', primary: '#6c63ff', accent: '#ff6584', bg: '#0a0a0f' },
  { id: 'cyber', key: 'Theme.Cyber', primary: '#00f2fe', accent: '#ff007f', bg: '#050814' },
  { id: 'emerald', key: 'Theme.Emerald', primary: '#10b981', accent: '#34d399', bg: '#04120e' },
  { id: 'sunset', key: 'Theme.Sunset', primary: '#f59e0b', accent: '#f43f5e', bg: '#140914' },
  { id: 'light', key: 'Theme.Light', primary: '#4f46e5', accent: '#ec4899', bg: '#ffffff' }
];

export default function Config({ showToast }) {
  const { config, saveConfig, t } = useConfig();
  const { user, logout, deleteAccount } = useAuth();
  const [showDeleteAccountModal, setShowDeleteAccountModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const analyticsSummary = getProductAnalyticsSummary();
  
  const [language, setLanguage] = useState(config?.language || 'en');
  const [theme, setTheme] = useState(config?.theme || 'obsidian');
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
  const [sectionTemplates, setSectionTemplates] = useState([]);
  const [deleteTemplateModal, setDeleteTemplateModal] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getSectionTemplates()
      .then(setSectionTemplates)
      .catch((err) => console.error('Failed to load templates in Config:', err));
  }, []);

  const handleRequestDeleteSectionTemplate = async (tpl) => {
    const linkedRoutines = await getRoutinesLinkedToTemplate(tpl.id).catch(() => []);
    setDeleteTemplateModal({ tpl, linkedRoutines });
  };

  const handleDeleteSectionTemplate = async (tplId) => {
    try {
      await deleteSectionTemplate(tplId);
      showToast(t('Toast.SuccessTemplateDeleted'), 'success');
      const updated = await getSectionTemplates();
      setSectionTemplates(updated);
      setDeleteTemplateModal(null);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  useEffect(() => {
    if (config) {
      setLanguage(config.language);
      setTheme(config.theme || 'obsidian');
      setTimerSize(config.timerSize || 'large');
      setPrepTimeSec(config.prepTimeSec ?? 5);
      setPreChangeWarningSec(config.preChangeWarningSec ?? 3);
      setSoundEnabled(config.soundEnabled ?? true);
      setSoundVolume(config.soundVolume ?? 0.8);
      setVoiceEnabled(config.voiceEnabled ?? false);
      setVoiceVolume(config.voiceVolume ?? 0.9);
      setVoiceTimeRemaining(config.voiceTimeRemaining ?? false);
      setVibrationEnabled(config.vibrationEnabled ?? true);
      setKeepAwake(config.keepAwake ?? true);
      setConfirmOnFinish(config.confirmOnFinish ?? true);
      setActivities([...config.activities]);
      setIntervalTypes(normalizeIntervalTypes(config.intervalTypes));
    }
  }, [config, t]);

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
    if (field === 'label') {
      newTypes[index].value = generateId(val);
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

      {/* Language Card */}
      <div className="card" style={{ marginBottom: '2rem' }}>
        <div className="form-group" style={{ margin: 0 }}>
          <label className="form-label">{t('Config.Language')}</label>
          <select 
            className="form-select"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
          >
            <option value="en">English</option>
            <option value="es">Español</option>
          </select>
        </div>
      </div>

      {/* Training & Audio Preferences Card */}
      <div className="card" style={{ marginBottom: '2rem' }}>
        <h2 style={{ fontSize: '1.2rem', marginBottom: '1.2rem' }}>{t('Config.TrainingAudio') || 'Training, Audio & Timer'}</h2>
        <div className="form-row-3">
          <div className="form-group">
            <label className="form-label" htmlFor="cfg-prep">{t('Config.PrepTime') || 'Prep Countdown'}</label>
            <select id="cfg-prep" className="form-select" value={prepTimeSec} onChange={(e) => setPrepTimeSec(Number(e.target.value))}>
              <option value={0}>0s ({t('Config.Off') || 'Off'})</option>
              <option value={3}>3s</option>
              <option value={5}>5s</option>
              <option value={10}>10s</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="cfg-warn">{t('Config.PreChangeWarn') || 'End-of-Interval Warning'}</label>
            <select id="cfg-warn" className="form-select" value={preChangeWarningSec} onChange={(e) => setPreChangeWarningSec(Number(e.target.value))}>
              <option value={0}>0s ({t('Config.Off') || 'Off'})</option>
              <option value={3}>3s</option>
              <option value={5}>5s</option>
              <option value={10}>10s</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="cfg-timersize">{t('Config.TimerSize') || 'Timer Size'}</label>
            <select id="cfg-timersize" className="form-select" value={timerSize} onChange={(e) => setTimerSize(e.target.value)}>
              <option value="standard">{t('Config.TimerStandard') || 'Standard'}</option>
              <option value="large">{t('Config.TimerLarge') || 'Large'}</option>
              <option value="xlarge">{t('Config.TimerXLarge') || 'Extra Large'}</option>
            </select>
          </div>
        </div>

        <div className="form-row" style={{ marginTop: 8 }}>
          <div className="form-group">
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
              <input type="checkbox" checked={soundEnabled} onChange={(e) => setSoundEnabled(e.target.checked)} />
              <span>🔔 {t('Config.SoundEnabled') || 'Sound Alerts'}</span>
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
              <input type="range" min={0} max={1} step={0.05} value={soundVolume} onChange={(e) => setSoundVolume(Number(e.target.value))} style={{ flex: 1, accentColor: 'var(--primary)' }} />
              <span style={{ fontSize: '.82rem', width: 38 }}>{Math.round(soundVolume * 100)}%</span>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => playSoundByKey('bell', soundVolume)}>🔊</button>
            </div>
          </div>

          <div className="form-group">
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
              <input type="checkbox" checked={voiceEnabled} onChange={(e) => setVoiceEnabled(e.target.checked)} />
              <span>🗣️ {t('Config.VoiceEnabled') || 'Spoken Announcements'}</span>
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
              <input type="range" min={0} max={1} step={0.05} value={voiceVolume} onChange={(e) => setVoiceVolume(Number(e.target.value))} style={{ flex: 1, accentColor: 'var(--primary)' }} />
              <span style={{ fontSize: '.82rem', width: 38 }}>{Math.round(voiceVolume * 100)}%</span>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => speakText(language === 'es' ? 'Siguiente ejercicio: Sentadillas' : 'Next exercise: Squats', { language, volume: voiceVolume })}
              >
                🗣️
              </button>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, marginTop: 8 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '.9rem' }}>
            <input type="checkbox" checked={voiceTimeRemaining} onChange={(e) => setVoiceTimeRemaining(e.target.checked)} />
            <span>{t('Config.VoiceTimeRemaining') || 'Speak remaining time'}</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '.9rem' }}>
            <input type="checkbox" checked={vibrationEnabled} onChange={(e) => setVibrationEnabled(e.target.checked)} />
            <span>{t('Config.Vibration') || 'Vibration'}</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '.9rem' }}>
            <input type="checkbox" checked={keepAwake} onChange={(e) => setKeepAwake(e.target.checked)} />
            <span>{t('Config.KeepAwake') || 'Keep screen awake'}</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '.9rem' }}>
            <input type="checkbox" checked={confirmOnFinish} onChange={(e) => setConfirmOnFinish(e.target.checked)} />
            <span>{t('Config.ConfirmFinish') || 'Confirm before ending'}</span>
          </label>
        </div>
      </div>

      {/* Theme Selector Card */}
      <div className="card" style={{ marginBottom: '2rem' }}>
        <h2 style={{ fontSize: '1.2rem', marginBottom: '1.2rem' }}>{t('Config.Theme')}</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '12px' }}>
          {THEMES.map((th) => {
            const isSelected = theme === th.id;
            return (
              <div
                key={th.id}
                onClick={() => handleSelectTheme(th.id)}
                style={{
                  background: 'var(--surface-2)',
                  border: isSelected ? '2px solid var(--primary)' : '1px solid var(--border)',
                  borderRadius: 'var(--radius)',
                  padding: '14px',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '10px',
                  boxShadow: isSelected ? 'var(--shadow-glow)' : 'none',
                  transition: 'transform 0.15s ease, border-color 0.15s ease'
                }}
              >
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <span style={{ width: '16px', height: '16px', borderRadius: '50%', background: th.primary }} />
                  <span style={{ width: '16px', height: '16px', borderRadius: '50%', background: th.accent }} />
                  <span style={{ width: '16px', height: '16px', borderRadius: '50%', background: th.bg, border: '1px solid rgba(128,128,128,0.3)' }} />
                </div>
                <span style={{ fontSize: '.88rem', fontWeight: isSelected ? 700 : 500, color: isSelected ? 'var(--primary)' : 'var(--text)' }}>
                  {t(th.key)} {isSelected ? '✓' : ''}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="card" style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
          <h2 style={{ fontSize: '1.2rem' }}>{t('Config.Activities')}</h2>
          <button className="btn btn-ghost btn-sm" onClick={handleAddActivity}>
            + {t('Config.AddActivity')}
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
                      type="text" 
                      className="form-input" 
                      value={name} 
                      onChange={(e) => handleUpdateActivity(index, e.target.value)}
                      placeholder={t('Config.ActivityPlaceholder')}
                    />
                  </div>
                  <div className="routine-row-actions">
                    <button className="icon-btn danger" style={{ width: '42px', height: '42px', display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => handleRemoveActivity(index)}>✕</button>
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
              ↺ {t('Config.AddDefaultTypes') || 'Add Default Types'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleAddIntervalType}>
              + {t('Config.AddType')}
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
                  onSelect={(color) => handleUpdateIntervalType(index, 'color', color)}
                />

                <select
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
                    type="text"
                    className="form-input"
                    value={type.label}
                    placeholder={t('Config.TypePlaceholder')}
                    onChange={(e) => handleUpdateIntervalType(index, 'label', e.target.value)}
                  />
                  <input
                    type="text"
                    className="form-input"
                    value={type.description || ''}
                    placeholder={t('Config.TypeDescriptionPlaceholder') || 'Optional description...'}
                    onChange={(e) => handleUpdateIntervalType(index, 'description', e.target.value)}
                    style={{ marginTop: '6px', fontSize: '.82rem', padding: '6px 10px' }}
                  />
                </div>

                <select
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
                    onClick={() => playSoundByKey(type.sound || 'bell', config?.soundVolume ?? 0.8)}
                  >
                    🔊
                  </button>
                </div>

                <div className="routine-row-actions">
                  <button
                    type="button"
                    className="icon-btn danger"
                    style={{ width: '42px', height: '42px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    onClick={() => handleRemoveIntervalType(index)}
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Saved Section Templates */}
      <div className="card" style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
          <h2 style={{ fontSize: '1.2rem' }}>{t('Config.SectionTemplates')}</h2>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {sectionTemplates.length === 0 ? (
            <div className="empty-state" style={{ padding: '20px' }}>
              <p>{t('Config.NoSectionTemplates')}</p>
            </div>
          ) : (
            sectionTemplates.map((tpl) => {
              const totalSec = calculateSectionDuration(tpl);
              const formattedDuration = formatDuration(totalSec);
              const intervals = Array.isArray(tpl.intervals) ? tpl.intervals : [];

              return (
                <div key={tpl.id} className="routine-row" style={{ padding: '12px 16px', gap: '12px', alignItems: 'center' }}>
                  <div className="routine-row-info">
                    <div style={{ fontWeight: 600, fontSize: '0.95rem', color: 'var(--text-1)' }}>
                      📁 {tpl.name}
                    </div>
                    {tpl.description && (
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-3)', marginTop: 2 }}>
                        {tpl.description}
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 10, marginTop: 4, fontSize: '0.8rem', color: 'var(--text-2)' }}>
                      <span className="section-duration-badge" style={{ padding: '2px 8px', fontSize: '0.75rem' }}>
                        ⏱ {formattedDuration}
                      </span>
                      <span>{intervals.length} {t('Manage.IntervalCount')}</span>
                    </div>
                  </div>
                  
                  <div className="routine-row-actions">
                    <button
                      className="icon-btn danger"
                      style={{ width: '42px', height: '42px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      onClick={() => handleRequestDeleteSectionTemplate(tpl)}
                      title="Delete Template"
                    >
                      🗑
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Account, Privacy & Product Insights */}
      <div className="card" style={{ marginBottom: '2rem' }}>
        <h2 style={{ fontSize: '1.2rem', marginBottom: '1rem' }}>🛡️ {t('Config.AccountPrivacy') || 'Account, Privacy & Insights'}</h2>
        {user && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
            <div>
              <div style={{ fontWeight: 700 }}>{user.name}</div>
              <div style={{ fontSize: '.85rem', color: 'var(--text-3)' }}>{user.email}</div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Link to="/manage" className="btn btn-ghost btn-sm">💾 {t('Export.FullBackup') || 'Export / Backup'}</Link>
              <Link to="/privacy" className="btn btn-ghost btn-sm">🛡️ {t('Privacy.Title') || 'Privacy Policy'}</Link>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={async () => {
                  const ok = await adsService.openPrivacyConsentOptions();
                  if (!ok) showToast(t('Privacy.ConsentUnavailable') || 'Consent form uses certified CMP when configured.', 'success');
                }}
              >
                ⚙️ {t('Privacy.ManageConsent') || 'Ad Consent'}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={logout}>{t('Auth.Logout')}</button>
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
            🗑 {t('Privacy.DeleteAccountBtn') || 'Delete Account'}
          </button>
        </div>
      </div>

      {deleteTemplateModal && (
        <div className="modal-overlay" onClick={() => setDeleteTemplateModal(null)}>
          <div className="modal modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">{t('TemplateModal.DeleteConfirm') || 'Delete Template?'}</h3>
              <button type="button" className="modal-close" onClick={() => setDeleteTemplateModal(null)}>✕</button>
            </div>
            <div className="modal-body">
              <p className="confirm-text" style={{ marginBottom: deleteTemplateModal.linkedRoutines.length > 0 ? 12 : 0 }}>
                {deleteTemplateModal.tpl.name}
              </p>
              {deleteTemplateModal.linkedRoutines.length > 0 && (
                <div
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    background: 'rgba(245, 158, 11, 0.12)',
                    border: '1px solid rgba(245, 158, 11, 0.35)',
                    fontSize: '0.84rem'
                  }}
                >
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>
                    ⚠️ {t('TemplateLink.DeleteLinkedWarning', { count: deleteTemplateModal.linkedRoutines.length }) ||
                      `Linked to ${deleteTemplateModal.linkedRoutines.length} routine(s): they will be unlinked automatically while keeping their intervals.`}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>
                    {deleteTemplateModal.linkedRoutines.map((r) => r.name).join(', ')}
                  </div>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={() => setDeleteTemplateModal(null)}>
                {t('CreateEdit.Cancel')}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => handleDeleteSectionTemplate(deleteTemplateModal.tpl.id)}
              >
                {t('Manage.Delete')}
              </button>
            </div>
          </div>
        </div>
      )}

      {showDeleteAccountModal && (
        <div className="modal-overlay" onClick={() => setShowDeleteAccountModal(false)}>
          <div className="modal modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">{t('Privacy.DeleteAccountBtn') || 'Delete Account'}</h3>
              <button type="button" className="modal-close" onClick={() => setShowDeleteAccountModal(false)}>✕</button>
            </div>
            <div className="modal-body">
              <p className="confirm-text" style={{ marginBottom: 12 }}>
                {t('Privacy.DeleteAccountConfirm') || 'Type DELETE to permanently erase your account and all data.'}
              </p>
              <input
                type="text"
                className="form-input"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE"
              />
            </div>
            <div className="modal-footer">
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
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


