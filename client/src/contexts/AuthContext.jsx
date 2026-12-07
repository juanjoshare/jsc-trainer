import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  getActiveUser,
  getAuthSession,
  setAuthSession,
  ensureData,
  authenticateWithGoogleToken,
  verifyCurrentSession,
  logoutFromServer,
  deleteAccountOnServer,
  syncNow
} from '../api';

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => getActiveUser());
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [googleClientId, setGoogleClientId] = useState(() => {
    return (
      import.meta.env.VITE_GOOGLE_CLIENT_ID ||
      localStorage.getItem('rt_google_client_id') ||
      '503799406164-qadm00fj25hsb4f6lci9hfm5v0dfoiap.apps.googleusercontent.com'
    );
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

  // Verify existing server-issued session on mount & listen for 401 unauthorized events
  useEffect(() => {
    const current = getAuthSession();
    if (current) {
      verifyCurrentSession().then((verified) => {
        if (!verified) {
          setUser(null);
        } else {
          setUser(verified.user);
          syncNow({ forcePush: true }).catch(() => {});
        }
      });
    }

    const handleUnauthorized = () => {
      setAuthSession(null);
      setUser(null);
    };
    window.addEventListener('jsctrainer:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('jsctrainer:unauthorized', handleUnauthorized);
  }, []);

  const saveClientId = (newId) => {
    if (newId) {
      localStorage.setItem('rt_google_client_id', newId.trim());
      setGoogleClientId(newId.trim());
    }
  };

  const loginWithGoogleCredential = useCallback(async (credentialToken) => {
    setAuthLoading(true);
    setAuthError('');
    try {
      // Server validates Google ID token signature, issuer, audience, and expiry
      const session = await authenticateWithGoogleToken(credentialToken);
      setUser(session.user);
      ensureData();
      await syncNow({ forcePush: true });
    } catch (err) {
      console.error('Authentication failed:', err);
      setAuthSession(null);
      setUser(null);
      setAuthError(err?.message || 'Google authentication failed on server.');
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      if (window.google?.accounts?.id) {
        window.google.accounts.id.disableAutoSelect();
      }
    } catch (e) {
      console.warn('Failed to disable auto-select', e);
    }
    await logoutFromServer();
    setUser(null);
    ensureData();
  }, []);

  const deleteAccount = useCallback(async () => {
    await deleteAccountOnServer();
    try {
      if (window.google?.accounts?.id) {
        window.google.accounts.id.disableAutoSelect();
      }
    } catch {
      // ignore
    }
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authLoading,
        authError,
        clearAuthError: () => setAuthError(''),
        googleClientId,
        saveClientId,
        loginWithGoogleCredential,
        logout,
        deleteAccount
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
