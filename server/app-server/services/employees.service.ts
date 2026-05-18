import type { CreateEmployeeInput, UpdateEmployeeInput } from '../validators/employee.validator.js';
import * as aiClient from './ai-client.js';
import { AppError } from '../utils/app-error.js';
import { newEntityId } from '../utils/new-id.js';
import { db } from './db.js';

export async function listEmployees(isActive?: boolean) {
  return db.employee.findMany({
    where: isActive !== undefined ? { isActive } : undefined,
    orderBy: { createdAt: 'desc' },
    include: { role: { select: { id: true, name: true } } },
  });
}

export async function getEmployee(id: string) {
  const emp = await db.employee.findUnique({
    where: { id },
    include: { role: { select: { id: true, name: true } } },
  });
  if (!emp) throw new AppError('Employee not found', 404, 'NOT_FOUND');
  return emp;
}

export async function createEmployee(input: CreateEmployeeInput) {
  return db.employee.create({
    data: {
      id: newEntityId(),
      fullName: input.fullName,
      department: input.department,
      position: input.position,
      roleId: input.roleId ?? null,
    },
    include: { role: { select: { id: true, name: true } } },
  });
}

export async function updateEmployee(id: string, input: UpdateEmployeeInput) {
  await getEmployee(id);
  return db.employee.update({
    where: { id },
    data: {
      ...(input.fullName !== undefined && { fullName: input.fullName }),
      ...(input.department !== undefined && { department: input.department }),
      ...(input.position !== undefined && { position: input.position }),
      ...(input.isActive !== undefined && { isActive: input.isActive }),
      ...(input.roleId !== undefined && { roleId: input.roleId }),
    },
    include: { role: { select: { id: true, name: true } } },
  });
}

export async function deleteEmployee(id: string) {
  await getEmployee(id);

  try {
    await aiClient.removeEnrollment(id);
  } catch {
    /* AI server may be down — still remove DB rows */
  }

  await db.$transaction([
    db.attendanceRecord.deleteMany({ where: { employeeId: id } }),
    db.subjectVisit.deleteMany({
      where: { identityId: id, identityType: 'employee' },
    }),
    db.employee.delete({ where: { id } }),
  ]);
}

export async function setEnrollmentStatus(id: string, status: 'pending' | 'enrolled' | 'failed') {
  return db.employee.update({
    where: { id },
    data: { enrollmentStatus: status, enrolledAt: status === 'enrolled' ? new Date() : undefined },
  });
}
