import { z } from 'zod';

export const createCameraSchema = z.object({
  id: z.string().regex(/^[a-z0-9_-]{3,32}$/, 'ID must be lowercase alphanumeric, 3-32 chars'),
  name: z.string().min(2).max(64),
  rtspUrl: z.string().url().or(z.string().startsWith('rtsp://')),
  location: z.string().max(128).optional(),
  zone: z.string().max(64).optional(),
});

export const updateCameraSchema = z.object({
  name: z.string().min(2).max(64).optional(),
  rtspUrl: z.string().optional(),
  location: z.string().max(128).optional(),
  zone: z.string().max(64).optional(),
  isActive: z.boolean().optional(),
});

export type CreateCameraInput = z.infer<typeof createCameraSchema>;
export type UpdateCameraInput = z.infer<typeof updateCameraSchema>;
