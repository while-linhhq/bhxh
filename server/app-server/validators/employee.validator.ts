import { z } from 'zod';

export const createEmployeeSchema = z.object({
  id: z.string().regex(/^[A-Z0-9]{3,16}$/, 'ID must be uppercase alphanumeric, 3-16 chars'),
  fullName: z.string().min(2).max(128),
  department: z.string().max(64).optional(),
  position: z.string().max(64).optional(),
});

export const updateEmployeeSchema = z.object({
  fullName: z.string().min(2).max(128).optional(),
  department: z.string().max(64).optional(),
  position: z.string().max(64).optional(),
  isActive: z.boolean().optional(),
});

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;
