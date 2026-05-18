import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

import { createApp } from '../../app.js';
import { db } from '../../services/db.js';
import { authHeader, loginAsAdmin } from '../helpers/auth.js';

vi.mock('../../services/ai-client.js', () => ({
  enrollEmployee: vi.fn(async () => ({ success: true, embeddings_used: 1 })),
  removeEnrollment: vi.fn(async () => ({})),
  verifyEnrollmentRemote: vi.fn(async () => ({ images: [] })),
}));

describe('Employees CRUD', () => {
  const app = createApp();
  let token: string;
  let testId: string;

  beforeAll(async () => {
    token = await loginAsAdmin(app);
  });

  afterAll(async () => {
    if (testId) {
      await db.attendanceRecord.deleteMany({ where: { employeeId: testId } }).catch(() => {});
      await db.subjectVisit.deleteMany({
        where: { identityId: testId, identityType: 'employee' },
      }).catch(() => {});
      await db.employee.deleteMany({ where: { id: testId } }).catch(() => {});
    }
    await db.$disconnect();
  });

  it('creates an employee with auto UUID', async () => {
    const res = await request(app)
      .post('/api/employees')
      .set(authHeader(token))
      .send({ fullName: 'Vitest Employee' });
    expect(res.status).toBe(201);
    testId = res.body.data.id;
    expect(testId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it('lists the created employee', async () => {
    const res = await request(app).get('/api/employees').set(authHeader(token));
    const ids = res.body.data.map((e: { id: string }) => e.id);
    expect(ids).toContain(testId);
  });

  it('updates the employee', async () => {
    const res = await request(app)
      .put(`/api/employees/${testId}`)
      .set(authHeader(token))
      .send({ fullName: 'Vitest Employee Updated' });
    expect(res.status).toBe(200);
    expect(res.body.data.fullName).toBe('Vitest Employee Updated');
  });

  it('deletes the employee and removes from list', async () => {
    const del = await request(app)
      .delete(`/api/employees/${testId}`)
      .set(authHeader(token));
    expect(del.status).toBe(200);

    const row = await db.employee.findUnique({ where: { id: testId } });
    expect(row).toBeNull();

    const list = await request(app).get('/api/employees').set(authHeader(token));
    const ids = list.body.data.map((e: { id: string }) => e.id);
    expect(ids).not.toContain(testId);
  });
});
