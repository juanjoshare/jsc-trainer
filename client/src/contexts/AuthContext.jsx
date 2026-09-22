import React, { createContext, useContext, useState, useEffect } from 'react';
import { getActiveUser, setActiveUser, ensureData } from '../api';

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => getActiveUser());
  const [googleClientId, setGoogleClientId] = useState(() => {
    return import.meta.env.VITE_GOOGLE_CLIENT_ID
      || localStorage.getItem('rt_google_client_id')
      || '503799406164-qadm00fj25hsb4f6lci9hfm5v0dfoiap.apps.googleusercontent.com';
  });

  useEffect(() => {
    // Load official Google Identity Services SDK
    if (!document.getElementById('google-gsi-script')) {
      const script = document.createElement('script');
      script.id = 'google-gsi-script';
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
  }, []);

  const saveClientId = (newId) => {
    if (newId) {
      localStorage.setItem('rt_google_client_id', newId.trim());
      setGoogleClientId(newId.trim());
    }
  };

  const loginWithGoogleCredential = (credentialToken) => {
    try {
      // Decode JWT Payload from Google Identity Services
      const base64Url = credentialToken.split('.')[1];
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = decodeURIComponent(
        atob(base64)
          .split('')
          .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
          .join('')
      );
      const payload = JSON.parse(jsonPayload);

      const userData = {
        id: payload.sub,
        sub: payload.sub,
        email: payload.email,
        name: payload.name || payload.email.split('@')[0],
        picture: payload.picture || `https://api.dicebear.com/7.x/bottts/svg?seed=${payload.email}`
      };

      setActiveUser(userData);
      setUser(userData);
      ensureData();
    } catch (err) {
      console.error("Failed to decode Google Credential", err);
    }
  };

  const logout = () => {
    try {
      if (window.google?.accounts?.id) {
        window.google.accounts.id.disableAutoSelect();
      }
    } catch (e) {
      console.warn("Failed to disable auto-select", e);
    }
    setActiveUser(null);
    setUser(null);
    ensureData();
  };

  return (
    <AuthContext.Provider value={{
      user,
      googleClientId,
      saveClientId,
      loginWithGoogleCredential,
      logout
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
