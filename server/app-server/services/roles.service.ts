import type { CreateRoleInput, UpdateRoleInput } from '../validators/role.validator.js';
import { AppError } from '../utils/app-error.js';
import { newEntityId } from '../utils/new-id.js';
import { db } from './db.js';

export async function listRoles() {
  return db.role.findMany({ orderBy: { createdAt: 'desc' } });
}

export async function getRole(id: string) {
  const role = await db.role.findUnique({ where: { id } });
  if (!role) throw new AppError('Role not found', 404, 'NOT_FOUND');
  return role;
}

export async function createRole(input: CreateRoleInput) {
  const existingName = await db.role.findUnique({ where: { name: input.name } });
  if (existingName) throw new AppError('Role name already exists', 409, 'CONFLICT');

  return db.role.create({
    data: { id: newEntityId(), name: input.name, description: input.description },
  });
}

export async function updateRole(id: string, input: UpdateRoleInput) {
  await getRole(id);

  if (input.name !== undefined) {
    const existing = await db.role.findFirst({ where: { name: input.name, NOT: { id } } });
    if (existing) throw new AppError('Role name already exists', 409, 'CONFLICT');
  }

  return db.role.update({
    where: { id },
    data: {
      ...(input.name !== undefined && { name: input.name }),
      ...(input.description !== undefined && { description: input.description }),
      ...(input.isActive !== undefined && { isActive: input.isActive }),
    },
  });
}

export async function deleteRole(id: string) {
  await getRole(id);

  const assigned = await db.employee.count({ where: { roleId: id } });
  if (assigned > 0) {
    throw new AppError(`Cannot delete role: ${assigned} employee(s) are assigned to it`, 409, 'CONFLICT');
  }

  return db.role.delete({ where: { id } });
}
