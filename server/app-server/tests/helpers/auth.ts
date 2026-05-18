import request from 'supertest';
import type { Express } from 'express';

export async function loginAsAdmin(app: Express): Promise<string> {
  const password = process.env.SEED_ADMIN_PASSWORD ?? 'Admin123!';
  const res = await request(app)
    .post('/api/auth/login')
    .send({ username: 'admin', password });
  if (res.status !== 200 || !res.body?.data?.accessToken) {
    throw new Error(`Login failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body.data.accessToken as string;
}

export function authHeader(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}
