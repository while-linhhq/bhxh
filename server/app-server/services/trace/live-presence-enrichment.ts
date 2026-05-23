import type { SubjectVisit } from '@prisma/client';

import { cameraNameByIds } from '../camera-labels.js';
import { db } from '../db.js';

export type LivePresenceKind = 'member' | 'stranger' | 'pending_recognition';

export interface LivePresenceRow {
  id: string;
  globalTrackId: string;
  identityType: string;
  identityId: string | null;
  presenceKind: LivePresenceKind;
  displayName: string;
  department: string | null;
  cameraId: string | null;
  cameraName: string | null;
  cameraZone: string | null;
  cameraLocation: string | null;
  cameFromCamera: string | null;
  cameFromCameraName: string | null;
  enteredAt: Date;
  dwellSeconds: number;
  snapshotPath: string | null;
  strangerFirstSeenAt: Date | null;
}

export interface LivePresenceSummary {
  totalPresent: number;
  memberCount: number;
  strangerCount: number;
  pendingRecognitionCount: number;
  cameraCount: number;
  longestDwellSeconds: number;
  byCamera: Array<{ cameraId: string; cameraName: string; count: number }>;
}

export interface EnrichedLivePresence {
  items: LivePresenceRow[];
  summary: LivePresenceSummary;
}

function presenceKind(identityType: string): LivePresenceKind {
  if (identityType === 'employee') return 'member';
  if (identityType === 'stranger') return 'stranger';
  return 'pending_recognition';
}

export async function enrichLivePresence(visits: SubjectVisit[]): Promise<EnrichedLivePresence> {
  const now = Date.now();

  const cameraIds = visits.flatMap((v) => [v.cameraId, v.cameFromCamera]);
  const cameraNames = await cameraNameByIds(cameraIds);

  const uniqueCameraIds = [...new Set(visits.map((v) => v.cameraId).filter(Boolean))] as string[];
  const cameras =
    uniqueCameraIds.length > 0
      ? await db.camera.findMany({
          where: { id: { in: uniqueCameraIds } },
          select: { id: true, name: true, zone: true, location: true },
        })
      : [];
  const cameraMeta = new Map(cameras.map((c) => [c.id, c]));

  const strangerIds = visits
    .filter((v) => v.identityType === 'stranger' && v.identityId)
    .map((v) => v.identityId!);
  const strangers =
    strangerIds.length > 0
      ? await db.stranger.findMany({
          where: { id: { in: strangerIds } },
          select: { id: true, firstSeenAt: true },
        })
      : [];
  const strangerMap = new Map(strangers.map((s) => [s.id, s]));

  const employeeIds = visits
    .filter((v) => v.identityType === 'employee' && v.identityId)
    .map((v) => v.identityId!);
  const employees =
    employeeIds.length > 0
      ? await db.employee.findMany({
          where: { id: { in: employeeIds } },
          select: { id: true, fullName: true, department: true, position: true },
        })
      : [];
  const empMap = new Map(employees.map((e) => [e.id, e]));

  const items: LivePresenceRow[] = visits.map((v) => {
    const kind = presenceKind(v.identityType);
    const cam = v.cameraId ? cameraMeta.get(v.cameraId) : undefined;
    const emp = v.identityId ? empMap.get(v.identityId) : undefined;
    const stranger = v.identityId ? strangerMap.get(v.identityId) : undefined;

    let displayName: string;
    if (kind === 'member' && emp) {
      displayName = emp.fullName;
    } else if (kind === 'stranger' && v.identityId) {
      displayName = v.identityId.slice(0, 8);
    } else {
      displayName = v.globalTrackId;
    }

    const dwellSeconds = Math.max(
      0,
      Math.floor((now - v.enteredAt.getTime()) / 1000),
    );

    return {
      id: v.id,
      globalTrackId: v.globalTrackId,
      identityType: v.identityType,
      identityId: v.identityId,
      presenceKind: kind,
      displayName,
      department: emp?.department ?? null,
      cameraId: v.cameraId,
      cameraName: v.cameraId ? cameraNames.get(v.cameraId) ?? cam?.name ?? v.cameraId : null,
      cameraZone: cam?.zone ?? null,
      cameraLocation: cam?.location ?? null,
      cameFromCamera: v.cameFromCamera,
      cameFromCameraName: v.cameFromCamera
        ? cameraNames.get(v.cameFromCamera) ?? v.cameFromCamera
        : null,
      enteredAt: v.enteredAt,
      dwellSeconds,
      snapshotPath: v.snapshotPath,
      strangerFirstSeenAt: stranger?.firstSeenAt ?? null,
    };
  });

  const byCameraMap = new Map<string, { cameraName: string; count: number }>();
  for (const row of items) {
    if (!row.cameraId) continue;
    const entry = byCameraMap.get(row.cameraId) ?? {
      cameraName: row.cameraName ?? row.cameraId,
      count: 0,
    };
    entry.count += 1;
    byCameraMap.set(row.cameraId, entry);
  }

  const dwells = items.map((i) => i.dwellSeconds);
  const summary: LivePresenceSummary = {
    totalPresent: items.length,
    memberCount: items.filter((i) => i.presenceKind === 'member').length,
    strangerCount: items.filter((i) => i.presenceKind === 'stranger').length,
    pendingRecognitionCount: items.filter((i) => i.presenceKind === 'pending_recognition').length,
    cameraCount: byCameraMap.size,
    longestDwellSeconds: dwells.length > 0 ? Math.max(...dwells) : 0,
    byCamera: [...byCameraMap.entries()]
      .map(([cameraId, { cameraName, count }]) => ({ cameraId, cameraName, count }))
      .sort((a, b) => b.count - a.count),
  };

  return { items, summary };
}
