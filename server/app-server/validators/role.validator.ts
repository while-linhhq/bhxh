import { z } from 'zod';

export const createRoleSchema = z.object({
  name: z.string().min(2).max(128),
  description: z.string().max(256).optional(),
});

export const updateRoleSchema = z.object({
  name: z.string().min(2).max(128).optional(),
  description: z.string().max(256).optional().nullable(),
  isActive: z.boolean().optional(),
});

export type CreateRoleInput = z.infer<typeof createRoleSchema>;
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;
