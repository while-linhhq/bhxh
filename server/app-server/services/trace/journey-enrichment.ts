import type { SubjectVisit } from '@prisma/client';

import { cameraNameByIds } from '../camera-labels.js';

export interface JourneyVisitRow {
  id: string;
  globalTrackId: string;
  identityType: string;
  identityId: string | null;
  cameraId: string | null;
  cameraName: string | null;
  cameFromCamera: string | null;
  cameFromCameraName: string | null;
  nextCamera: string | null;
  nextCameraName: string | null;
  enteredAt: Date;
  exitedAt: Date | null;
  snapshotPath: string | null;
  stepIndex: number;
  movementLabel: string | null;
  durationSeconds: number | null;
  isOngoing: boolean;
}

export interface JourneySummary {
  totalSteps: number;
  totalDurationSeconds: number;
  firstCameraName: string | null;
  lastCameraName: string | null;
  routePath: string | null;
  ongoingSteps: number;
}

export interface EnrichedJourney {
  visits: JourneyVisitRow[];
  summary: JourneySummary;
}

function visitDurationSeconds(enteredAt: Date, exitedAt: Date | null, now = Date.now()): number {
  const end = exitedAt?.getTime() ?? now;
  return Math.max(0, Math.floor((end - enteredAt.getTime()) / 1000));
}

export async function enrichJourneyVisits(visits: SubjectVisit[]): Promise<EnrichedJourney> {
  const cameraIds = visits.flatMap((v) => [
    v.cameraId,
    v.cameFromCamera,
    v.nextCamera,
  ]);
  const cameraNames = await cameraNameByIds(cameraIds);

  const rows: JourneyVisitRow[] = visits.map((v, index) => {
    const cameraName = v.cameraId ? cameraNames.get(v.cameraId) ?? v.cameraId : null;
    const cameFromCameraName = v.cameFromCamera
      ? cameraNames.get(v.cameFromCamera) ?? v.cameFromCamera
      : null;
    const nextCameraName = v.nextCamera
      ? cameraNames.get(v.nextCamera) ?? v.nextCamera
      : null;

    const isOngoing = v.exitedAt === null;
    const durationSeconds = visitDurationSeconds(v.enteredAt, v.exitedAt);

    let movementLabel: string | null = null;
    if (cameFromCameraName && cameraName) {
      movementLabel = `${cameFromCameraName} → ${cameraName}`;
    } else if (cameraName && nextCameraName) {
      movementLabel = `${cameraName} → ${nextCameraName}`;
    }

    return {
      id: v.id,
      globalTrackId: v.globalTrackId,
      identityType: v.identityType,
      identityId: v.identityId,
      cameraId: v.cameraId,
      cameraName,
      cameFromCamera: v.cameFromCamera,
      cameFromCameraName,
      nextCamera: v.nextCamera,
      nextCameraName,
      enteredAt: v.enteredAt,
      exitedAt: v.exitedAt,
      snapshotPath: v.snapshotPath,
      stepIndex: index + 1,
      movementLabel,
      durationSeconds,
      isOngoing,
    };
  });

  const totalDurationSeconds = rows.reduce((sum, r) => sum + (r.durationSeconds ?? 0), 0);
  const routeNames = rows
    .map((r) => r.cameraName)
    .filter((n): n is string => Boolean(n));

  const summary: JourneySummary = {
    totalSteps: rows.length,
    totalDurationSeconds,
    firstCameraName: routeNames[0] ?? null,
    lastCameraName: routeNames[routeNames.length - 1] ?? null,
    routePath: routeNames.length > 0 ? routeNames.join(' → ') : null,
    ongoingSteps: rows.filter((r) => r.isOngoing).length,
  };

  return { visits: rows, summary };
}
