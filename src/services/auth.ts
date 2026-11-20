import axios from 'axios';

const API_URL = `${(import.meta.env.VITE_API_URL || 'http://localhost:5212/api').replace(/\/$/, '')}/auth`;

export interface User {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  subscriptionEnd: string;
  isTrial: boolean;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: User;
}

export const auth = {
  async register(email: string, password: string, firstName: string, lastName: string) {
    const response = await axios.post<AuthResponse>(`${API_URL}/register`, {
      email,
      password,
      firstName,
      lastName,
    });
    return response.data;
  },

  async login(email: string, password: string) {
    const response = await axios.post<AuthResponse>(`${API_URL}/login`, {
      email,
      password,
    });
    return response.data;
  },

  // Tells the server to revoke the refresh token. Best effort: the user is signed out locally either way.
  async logout(refreshToken: string | null) {
    if (!refreshToken) return;
    try {
      await axios.post(`${API_URL}/logout`, { refreshToken }, { timeout: 4000 });
    } catch {
      /* ignore */
    }
  },

  async refresh(refreshToken: string) {
    const response = await axios.post<{ accessToken: string; refreshToken: string }>(
      `${API_URL}/refresh`,
      { refreshToken }
    );
    return response.data;
  },
};
