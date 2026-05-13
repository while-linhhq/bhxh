import { http } from '@/services/httpClient';

export interface LoginPayload { username: string; password: string; }
export interface AuthResponse { accessToken: string; refreshToken: string; user: { id: string; username: string; role: string }; }

export async function login(payload: LoginPayload): Promise<AuthResponse> {
  const { data } = await http.post('/api/auth/login', payload);
  return data.data;
}
