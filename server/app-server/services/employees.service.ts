import type { CreateEmployeeInput, UpdateEmployeeInput } from '../validators/employee.validator.js';
import * as aiClient from './ai-client.js';
import { AppError } from '../utils/app-error.js';
import { db } from './db.js';

export async function listEmployees(isActive?: boolean) {
  return db.employee.findMany({
    where: isActive !== undefined ? { isActive } : undefined,
    orderBy: { createdAt: 'desc' },
  });
}

export async function getEmployee(id: string) {
  const emp = await db.employee.findUnique({ where: { id } });
  if (!emp) throw new AppError('Employee not found', 404, 'NOT_FOUND');
  return emp;
}

export async function createEmployee(input: CreateEmployeeInput) {
  const existing = await db.employee.findUnique({ where: { id: input.id } });
  if (existing) throw new AppError('Employee ID already exists', 409, 'CONFLICT');

  return db.employee.create({
    data: {
      id: input.id,
      fullName: input.fullName,
      department: input.department,
      position: input.position,
    },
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
    },
  });
}

export async function deleteEmployee(id: string) {
  await getEmployee(id);
  await aiClient.removeEnrollment(id);
  return db.employee.update({
    where: { id },
    data: { isActive: false },
  });
}

export async function setEnrollmentStatus(id: string, status: 'pending' | 'enrolled' | 'failed') {
  return db.employee.update({
    where: { id },
    data: { enrollmentStatus: status, enrolledAt: status === 'enrolled' ? new Date() : undefined },
  });
}
