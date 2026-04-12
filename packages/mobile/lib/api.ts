import axios from 'axios';
import { useAuthStore } from '@/store/authStore';

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000';

export const api = axios.create({
  baseURL: API_URL,
  timeout: 30000,
  headers: {
    'X-Requested-With': 'XMLHttpRequest',
  },
});

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Auth
export const login = (email: string, password: string) =>
  api.post('/api/auth/login', { email, password });

export const register = (email: string, password: string, role: string = 'viewer') =>
  api.post('/api/auth/register', { email, password, role });

// Matches
export const getMatches = () => api.get('/api/matches');

// Streams — returns array of { key, label, hls_url } same as web
export const getStreams = (matchId: string) => api.get(`/api/streams/${matchId}`);
// legacy single stream (backward compat)
export const getStream = (matchId: string) => api.get(`/api/streams/${matchId}`);
