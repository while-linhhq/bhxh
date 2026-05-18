import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

import { createApp } from '../../app.js';
import { db } from '../../services/db.js';
import { authHeader, loginAsAdmin } from '../helpers/auth.js';

vi.mock('../../services/ai-client.js', () => ({
  getCamerasStatus: vi.fn(async () => ({ cameras: [] })),
  startCamera: vi.fn(async () => ({})),
  stopCamera: vi.fn(async () => ({})),
}));

describe('Cameras CRUD', () => {
  const app = createApp();
  let token: string;
  let testId: string;

  beforeAll(async () => {
    token = await loginAsAdmin(app);
  });

  afterAll(async () => {
    if (testId) {
      await db.camera.deleteMany({ where: { id: testId } }).catch(() => {});
    }
    await db.$disconnect();
  });

  it('creates a camera with auto UUID', async () => {
    const res = await request(app)
      .post('/api/cameras')
      .set(authHeader(token))
      .send({
        name: 'Vitest camera',
        rtspUrl: 'rtsp://127.0.0.1:8554/test',
        location: 'lab',
        zone: 'z1',
      });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    testId = res.body.data.id;
    expect(testId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it('lists the created camera', async () => {
    const res = await request(app).get('/api/cameras').set(authHeader(token));
    expect(res.status).toBe(200);
    const ids = res.body.data.map((c: { id: string }) => c.id);
    expect(ids).toContain(testId);
  });

  it('updates the camera', async () => {
    const res = await request(app)
      .put(`/api/cameras/${testId}`)
      .set(authHeader(token))
      .send({ name: 'Vitest camera updated' });
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Vitest camera updated');
  });

  it('deletes the camera and removes it from the list', async () => {
    const del = await request(app)
      .delete(`/api/cameras/${testId}`)
      .set(authHeader(token));
    expect(del.status).toBe(200);

    const row = await db.camera.findUnique({ where: { id: testId } });
    expect(row).toBeNull();

    const list = await request(app).get('/api/cameras').set(authHeader(token));
    const ids = list.body.data.map((c: { id: string }) => c.id);
    expect(ids).not.toContain(testId);
  });
});
