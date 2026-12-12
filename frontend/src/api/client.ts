import axios from 'axios';

// Em produção o backend serve o frontend: mesma origem, base relativa.
// No dev local, defina VITE_API_URL (ex.: http://localhost:8000).
export const API_URL: string = import.meta.env.VITE_API_URL || '';

export const TOKEN_KEY = 'access_token';

export const api = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const url: string = error?.config?.url ?? '';
    // Credenciais inválidas no login também retornam 401: não redirecionar nesse caso.
    if (status === 401 && !url.includes('/api/auth/login') && !url.includes('/api/auth/google')) {
      localStorage.removeItem(TOKEN_KEY);
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  },
);
