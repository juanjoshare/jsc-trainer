import React, { useState, useEffect } from 'react';
import { useConfig } from '../contexts/ConfigContext';
import { getSectionTemplates, deleteSectionTemplate } from '../api';
import { calculateSectionDuration, formatDuration } from '../utils/routineCalculations';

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
  
  const [language, setLanguage] = useState(config?.language || 'en');
  const [theme, setTheme] = useState(config?.theme || 'obsidian');
  const [activities, setActivities] = useState(config?.activities || []);
  const [intervalTypes, setIntervalTypes] = useState(config?.intervalTypes || []);
  const [sectionTemplates, setSectionTemplates] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getSectionTemplates()
      .then(setSectionTemplates)
      .catch((err) => console.error('Failed to load templates in Config:', err));
  }, []);

  const handleDeleteSectionTemplate = async (tplId) => {
    try {
      await deleteSectionTemplate(tplId);
      showToast(t('Toast.SuccessTemplateDeleted'), 'success');
      const updated = await getSectionTemplates();
      setSectionTemplates(updated);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  useEffect(() => {
    if (config) {
      setLanguage(config.language);
      setTheme(config.theme || 'obsidian');
      setActivities([...config.activities]);
      
      // Migration & Defaults
      let types = config.intervalTypes || [];
      if (!types || types.length === 0) {
        types = [
          { value: 'work', label: t('Config.DefaultWork'), color: '#6c63ff' },
          { value: 'rest', label: t('Config.DefaultRest'), color: '#43e97b' },
          { value: 'warmup', label: t('Config.DefaultWarmup'), color: '#f7971e' },
          { value: 'cooldown', label: t('Config.DefaultCooldown'), color: '#00c6fb' }
        ];
      } else {
        types = types.map((it, idx) => {
          if (typeof it === 'string') {
            const label = it.charAt(0).toUpperCase() + it.slice(1);
            return {
              value: it,
              label: label,
              color: PRESET_COLORS[idx % PRESET_COLORS.length]
            };
          }
          return it;
        });
      }
      setIntervalTypes(types);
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
    setIntervalTypes([...intervalTypes, { value: Date.now().toString(), label: t('Config.NewType'), color: PRESET_COLORS[0] }]);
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
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
          <h2 style={{ fontSize: '1.2rem' }}>{t('Config.IntervalTypes')}</h2>
          <button className="btn btn-ghost btn-sm" onClick={handleAddIntervalType}>
            + {t('Config.AddType')}
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {intervalTypes.length === 0 ? (
            <div className="empty-state" style={{ padding: '20px' }}>
              <p>{t('Config.NoTypes')}</p>
            </div>
          ) : (
            intervalTypes.map((type, index) => (
              <div key={index} className="routine-row" style={{ padding: '12px 16px', gap: '12px', alignItems: 'center' }}>
                {/* Custom Color Selector to the left */}
                <ColorDropdown 
                  selectedColor={type.color} 
                  onSelect={(color) => handleUpdateIntervalType(index, 'color', color)} 
                />

                <div className="routine-row-info">
                  <input 
                    type="text" 
                    className="form-input" 
                    value={type.label} 
                    placeholder={t('Config.TypePlaceholder')}
                    onChange={(e) => handleUpdateIntervalType(index, 'label', e.target.value)}
                  />
                </div>
                
                <div className="routine-row-actions">
                  <button className="icon-btn danger" style={{ width: '42px', height: '42px', display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => handleRemoveIntervalType(index)}>✕</button>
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
                      onClick={() => handleDeleteSectionTemplate(tpl.id)}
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
    </div>
  );
}


