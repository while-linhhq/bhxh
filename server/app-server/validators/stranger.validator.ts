import { z } from 'zod';

export const confirmStrangerSchema = z.object({
  employeeId: z.string().uuid(),
});
