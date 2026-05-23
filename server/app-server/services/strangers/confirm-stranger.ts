import { db } from '../db.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/app-error.js';
import {
  augmentEmployeeEnrollment,
  deleteStrangerVectors,
} from '../ai-client.js';
import { getObjectStream } from '../minio.js';
import { setEnrollmentStatus } from '../employees.service.js';
import { rebuildAttendanceForEmployeeDates } from '../attendance-rebuild.js';

const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;

export interface ConfirmStrangerResult {
  strangerId: string;
  employeeId: string;
  visitsMigrated: number;
  embeddingsAdded: number;
  imagesSaved: number;
  hadPriorTemplate: boolean;
}

async function bufferFromSnapshot(path: string): Promise<{ buffer: Buffer; filename: string } | null> {
  if (!IMAGE_EXT.test(path)) {
    return null;
  }
  try {
    const stream = await getObjectStream(env.minio.bucketSnapshots, path);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const buffer = Buffer.concat(chunks);
    const filename = path.split('/').pop() ?? 'face.jpg';
    return { buffer, filename };
  } catch {
    return null;
  }
}

function collectFacePaths(
  stranger: {
    snapshotPath: string | null;
    references: Array<{ faceSnapshotPath: string | null }>;
  },
): string[] {
  const paths = new Set<string>();
  if (stranger.snapshotPath) {
    paths.add(stranger.snapshotPath);
  }
  for (const ref of stranger.references) {
    if (ref.faceSnapshotPath) {
      paths.add(ref.faceSnapshotPath);
    }
  }
  return [...paths];
}

export async function confirmStrangerAsEmployee(
  strangerId: string,
  employeeId: string,
): Promise<ConfirmStrangerResult> {
  const [stranger, employee] = await Promise.all([
    db.stranger.findUnique({
      where: { id: strangerId },
      include: { references: true },
    }),
    db.employee.findUnique({ where: { id: employeeId }, select: { id: true, isActive: true } }),
  ]);

  if (!stranger) {
    throw new AppError('Stranger not found', 404, 'STRANGER_NOT_FOUND');
  }
  if (!employee) {
    throw new AppError('Employee not found', 404, 'EMPLOYEE_NOT_FOUND');
  }
  if (!employee.isActive) {
    throw new AppError('Employee is inactive', 400, 'EMPLOYEE_INACTIVE');
  }

  const facePaths = collectFacePaths(stranger);
  if (facePaths.length === 0) {
    throw new AppError(
      'No face snapshots available for this stranger',
      422,
      'STRANGER_NO_FACE_IMAGES',
    );
  }

  const filePayloads: Array<{ buffer: Buffer; originalname: string; mimetype: string }> = [];
  for (const path of facePaths) {
    const file = await bufferFromSnapshot(path);
    if (file) {
      filePayloads.push({
        buffer: file.buffer,
        originalname: file.filename,
        mimetype: 'image/jpeg',
      });
    }
  }

  if (filePayloads.length === 0) {
    throw new AppError('Failed to load stranger face images from storage', 502, 'STORAGE_READ_FAILED');
  }

  const augment = await augmentEmployeeEnrollment(employeeId, filePayloads);

  const visitsBefore = await db.subjectVisit.findMany({
    where: { identityType: 'stranger', identityId: strangerId },
    select: { enteredAt: true },
  });

  const { count: visitsMigrated } = await db.subjectVisit.updateMany({
    where: { identityType: 'stranger', identityId: strangerId },
    data: { identityType: 'employee', identityId: employeeId },
  });

  const workDates = [
    ...new Set(visitsBefore.map((v) => v.enteredAt.toISOString().slice(0, 10))),
  ];
  await rebuildAttendanceForEmployeeDates(employeeId, workDates);

  try {
    await deleteStrangerVectors(strangerId);
  } catch {
    /* best-effort — DB is source of truth for visits */
  }

  await db.$transaction([
    db.strangerReference.deleteMany({ where: { strangerId } }),
    db.stranger.delete({ where: { id: strangerId } }),
  ]);

  await setEnrollmentStatus(employeeId, 'enrolled');

  return {
    strangerId,
    employeeId,
    visitsMigrated,
    embeddingsAdded: augment.embeddings_added,
    imagesSaved: augment.images_saved,
    hadPriorTemplate: augment.had_prior_template,
  };
}
