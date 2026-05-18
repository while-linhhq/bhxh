import { z } from 'zod';

export const createEmployeeSchema = z.object({
  fullName: z.string().min(2).max(128),
  department: z.string().max(64).optional(),
  position: z.string().max(64).optional(),
  roleId: z.string().optional().nullable(),
});

export const updateEmployeeSchema = z.object({
  fullName: z.string().min(2).max(128).optional(),
  department: z.string().max(64).optional(),
  position: z.string().max(64).optional(),
  isActive: z.boolean().optional(),
  roleId: z.string().optional().nullable(),
});

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;
