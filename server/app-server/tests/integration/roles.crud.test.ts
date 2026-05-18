import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

import { createApp } from '../../app.js';
import { db } from '../../services/db.js';
import { authHeader, loginAsAdmin } from '../helpers/auth.js';

describe('Roles CRUD', () => {
  const app = createApp();
  let token: string;
  let testId: string;

  beforeAll(async () => {
    token = await loginAsAdmin(app);
  });

  afterAll(async () => {
    if (testId) {
      await db.role.deleteMany({ where: { id: testId } }).catch(() => {});
    }
    await db.$disconnect();
  });

  it('creates a role with auto UUID', async () => {
    const res = await request(app)
      .post('/api/roles')
      .set(authHeader(token))
      .send({ name: `Vitest Role ${Date.now()}`, description: 'test' });
    expect(res.status).toBe(201);
    testId = res.body.data.id;
    expect(testId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it('rejects duplicate role name', async () => {
    const name = `Dup Role ${Date.now()}`;
    const first = await request(app)
      .post('/api/roles')
      .set(authHeader(token))
      .send({ name });
    expect(first.status).toBe(201);
    const dup = await request(app)
      .post('/api/roles')
      .set(authHeader(token))
      .send({ name });
    expect(dup.status).toBe(409);
    await db.role.delete({ where: { id: first.body.data.id } }).catch(() => {});
  });

  it('deletes the role', async () => {
    const del = await request(app)
      .delete(`/api/roles/${testId}`)
      .set(authHeader(token));
    expect(del.status).toBe(204);
    expect(await db.role.findUnique({ where: { id: testId } })).toBeNull();
  });
});
