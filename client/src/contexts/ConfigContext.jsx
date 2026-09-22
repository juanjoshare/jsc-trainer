import React, { createContext, useContext, useState, useEffect } from 'react';
import { getConfig, updateConfig } from '../api';
import en from '../i18n/en.json';
import es from '../i18n/es.json';

const translations = { en, es };

export const ConfigContext = createContext();

export function ConfigProvider({ children }) {
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);

  // Fetch initial config
  useEffect(() => {
    getConfig().then((data) => {
      setConfig(data);
      if (data?.theme) {
        document.documentElement.setAttribute('data-theme', data.theme);
      }
      setLoading(false);
    }).catch(err => {
      console.error("Failed to load config", err);
      // Fallback config if server fails
      const fallback = {
        language: 'en',
        theme: 'obsidian',
        intervalTypes: [
          { value: 'warmup', label: 'Warmup', color: '#38bdf8' },
          { value: 'work', label: 'Work', color: '#4ade80' },
          { value: 'rest', label: 'Rest', color: '#f87171' },
          { value: 'cooldown', label: 'Cooldown', color: '#818cf8' }
        ],
        activities: ['Running', 'Cycling', 'HIIT', 'Yoga', 'Strength Training']
      };
      setConfig(fallback);
      document.documentElement.setAttribute('data-theme', 'obsidian');
      setLoading(false);
    });
  }, []);

  // Update theme on document whenever config changes
  useEffect(() => {
    if (config?.theme) {
      document.documentElement.setAttribute('data-theme', config.theme);
    }
  }, [config?.theme]);

  // Update config function
  const saveConfig = async (newConfig) => {
    try {
      const savedConfig = await updateConfig(newConfig);
      setConfig(savedConfig);
      return true;
    } catch (err) {
      console.error("Failed to update config", err);
      return false;
    }
  };

  // Translation function
  const t = (key, params = {}) => {
    const lang = config?.language || 'en';
    let text = translations[lang]?.[key] || translations['en'][key] || key;
    
    // Replace params (e.g. {{count}})
    Object.keys(params).forEach(p => {
      text = text.replace(new RegExp(`{{${p}}}`, 'g'), params[p]);
    });
    
    return text;
  };

  if (loading) {
    return <div className="loading-overlay">Loading...</div>; // Could inject better loading UI later if needed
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
