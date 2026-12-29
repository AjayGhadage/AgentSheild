import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import api, { getToken, setToken, setActiveOrgId } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [organization, setOrganization] = useState(null);
  const [organizations, setOrganizations] = useState([]);
  const [oauthError, setOauthError] = useState('');
  const [loading, setLoading] = useState(true);

  const loadMe = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setUser(null);
      setOrganization(null);
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get('/auth/me');
      setUser(data.data.user);
      setOrganization(data.data.organization);
      setOrganizations(data.data.organizations || []);
      setActiveOrgId(data.data.organization?.id);
    } catch {
      setToken(null);
      setActiveOrgId(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Handle Google OAuth callback fragment (#oauth_token=... or #oauth_error=...) cleanly
    const rawHash = window.location.hash || '';
    if (rawHash.includes('oauth_token=') || rawHash.includes('oauth_error=')) {
      const params = new URLSearchParams(rawHash.replace(/^#/, ''));
      const token = params.get('oauth_token');
      const orgId = params.get('org_id');
      const err = params.get('oauth_error');
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      if (token) {
        setToken(token);
        if (orgId) setActiveOrgId(orgId);
      } else if (err) {
        setOauthError(err);
      }
    }
    loadMe();
  }, [loadMe]);

  const login = async (email, password) => {
    setOauthError('');
    const { data } = await api.post('/auth/login', { email, password });
    setToken(data.data.token);
    setActiveOrgId(data.data.organization.id);
    setUser(data.data.user);
    setOrganization(data.data.organization);
    await loadMe();
  };

  const register = async (payload) => {
    setOauthError('');
    const { data } = await api.post('/auth/register', payload);
    setToken(data.data.token);
    setActiveOrgId(data.data.organization.id);
    setUser(data.data.user);
    setOrganization(data.data.organization);
    await loadMe();
  };

  const loginWithGoogleCredential = async (credential) => {
    setOauthError('');
    const { data } = await api.post('/auth/google/token', { credential });
    setToken(data.data.token);
    setActiveOrgId(data.data.organization.id);
    setUser(data.data.user);
    setOrganization(data.data.organization);
    await loadMe();
  };

  const logout = () => {
    setToken(null);
    setActiveOrgId(null);
    setUser(null);
    setOrganization(null);
    setOrganizations([]);
  };

  const switchOrganization = async (orgId) => {
    setActiveOrgId(orgId);
    await loadMe();
  };

  return (
    <AuthContext.Provider value={{ user, organization, organizations, oauthError, setOauthError, loading, login, register, loginWithGoogleCredential, logout, switchOrganization, refreshAuth: loadMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
