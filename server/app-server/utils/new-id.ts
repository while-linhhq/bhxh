import { randomUUID } from 'node:crypto';

/** Primary key for user-created entities (employees, cameras, roles, …). */
export function newEntityId(): string {
  return randomUUID();
}
