import axios from 'axios';

const TOKEN_KEY = 'agentshield_token';
const ORG_KEY = 'agentshield_org_id';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}
export function getActiveOrgId() {
  return localStorage.getItem(ORG_KEY);
}
export function setActiveOrgId(orgId) {
  if (orgId) localStorage.setItem(ORG_KEY, orgId);
  else localStorage.removeItem(ORG_KEY);
}

const api = axios.create({
  baseURL: '/api/v1',
  timeout: 60000,
});

api.interceptors.request.use((config) => {
  const token = getToken();
  const orgId = getActiveOrgId();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  if (orgId) config.headers['X-Organization-Id'] = orgId;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const message = err.response?.data?.error?.message || err.message || 'Request failed';
    return Promise.reject(Object.assign(new Error(message), { status: err.response?.status, data: err.response?.data }));
  }
);

export default api;
