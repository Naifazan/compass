export interface QueuedSectionPatch {
  key: string; // `${appId}::${sectionId}`
  appId: string;
  sectionId: string;
  patch: Record<string, unknown>;
  queuedAt: string;
}

const STORAGE_KEY = 'grantcompass_offline_draft_queue_v1';

function readQueue(): QueuedSectionPatch[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeQueue(items: QueuedSectionPatch[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota issues cleanly
  }
}

export function enqueueOfflineSectionPatch(
  appId: string,
  sectionId: string,
  patch: Record<string, unknown>
): QueuedSectionPatch[] {
  const key = `${appId}::${sectionId}`;
  const current = readQueue().filter((item) => item.key !== key);
  const next: QueuedSectionPatch[] = [
    ...current,
    {
      key,
      appId,
      sectionId,
      patch,
      queuedAt: new Date().toISOString(),
    },
  ];
  writeQueue(next);
  return next;
}

export function getOfflineQueueCount(appId?: string): number {
  const items = readQueue();
  return appId ? items.filter((i) => i.appId === appId).length : items.length;
}

export async function flushOfflineSectionPatches(
  authFetch: (url: string, init?: RequestInit) => Promise<Response>,
  appId?: string
): Promise<{ syncedCount: number; remainingCount: number }> {
  const items = readQueue();
  const remaining: QueuedSectionPatch[] = [];
  let syncedCount = 0;

  for (const item of items) {
    if (appId && item.appId !== appId) {
      remaining.push(item);
      continue;
    }
    try {
      const res = await authFetch(
        `/api/applications/${encodeURIComponent(item.appId)}/sections/${encodeURIComponent(
          item.sectionId
        )}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item.patch),
        }
      );
      if (res.ok) {
        syncedCount += 1;
      } else {
        remaining.push(item);
      }
    } catch {
      remaining.push(item);
    }
  }

  writeQueue(remaining);
  return { syncedCount, remainingCount: remaining.length };
}
