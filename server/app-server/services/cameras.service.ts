import type { CreateCameraInput, UpdateCameraInput } from '../validators/camera.validator.js';
import { AppError } from '../utils/app-error.js';
import { db } from './db.js';

export async function listCameras(isActive?: boolean) {
  return db.camera.findMany({
    where: isActive !== undefined ? { isActive } : undefined,
    orderBy: { createdAt: 'desc' },
  });
}

export async function getCamera(id: string) {
  const cam = await db.camera.findUnique({ where: { id } });
  if (!cam) throw new AppError('Camera not found', 404, 'NOT_FOUND');
  return cam;
}

export async function createCamera(input: CreateCameraInput) {
  const existing = await db.camera.findUnique({ where: { id: input.id } });
  if (existing) throw new AppError('Camera ID already exists', 409, 'CONFLICT');
  return db.camera.create({ data: { id: input.id, name: input.name, rtspUrl: input.rtspUrl, location: input.location, zone: input.zone } });
}

export async function updateCamera(id: string, input: UpdateCameraInput) {
  await getCamera(id);
  return db.camera.update({
    where: { id },
    data: {
      ...(input.name !== undefined && { name: input.name }),
      ...(input.rtspUrl !== undefined && { rtspUrl: input.rtspUrl }),
      ...(input.location !== undefined && { location: input.location }),
      ...(input.zone !== undefined && { zone: input.zone }),
      ...(input.isActive !== undefined && { isActive: input.isActive }),
    },
  });
}

export async function deleteCamera(id: string) {
  await getCamera(id);
  return db.camera.update({ where: { id }, data: { isActive: false } });
}
