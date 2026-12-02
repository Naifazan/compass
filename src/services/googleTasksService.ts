import { PipelineItem } from '../types/ngo';

export interface GoogleTaskList {
  id: string;
  title: string;
  updated?: string;
}

export interface GoogleTaskItem {
  id: string;
  title: string;
  notes?: string;
  due?: string;
  status: 'needsAction' | 'completed';
  updated?: string;
  completed?: string;
}

export function parseDeadlineToIso(deadlineLabel: string): string | undefined {
  if (!deadlineLabel || deadlineLabel.toLowerCase().includes('rolling') || deadlineLabel.toLowerCase().includes('see call')) {
    return undefined;
  }
  // Try DD/MM/YYYY
  const parts = deadlineLabel.split('/');
  if (parts.length === 3) {
    const day = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1;
    const year = parseInt(parts[2], 10);
    const d = new Date(year, month, day, 23, 59, 59);
    if (!isNaN(d.getTime())) {
      return d.toISOString();
    }
  }

  // Try standard parse
  const parsed = new Date(deadlineLabel);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }

  return undefined;
}

export async function fetchGoogleTaskLists(accessToken: string): Promise<GoogleTaskList[]> {
  const res = await fetch('https://tasks.googleapis.com/tasks/v1/users/@me/lists', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error('AUTH_REQUIRED');
  }
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error?.message || 'Failed to fetch Google Task lists.');
  }

  const data = await res.json();
  return data.items || [];
}

export async function createGoogleTaskList(accessToken: string, title: string): Promise<GoogleTaskList> {
  const res = await fetch('https://tasks.googleapis.com/tasks/v1/users/@me/lists', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title }),
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error('AUTH_REQUIRED');
  }
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error?.message || 'Failed to create Google Task list.');
  }

  return await res.json();
}

export async function fetchGoogleTasks(accessToken: string, listId = '@default'): Promise<GoogleTaskItem[]> {
  const res = await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${listId}/tasks?showCompleted=true&showHidden=true`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error('AUTH_REQUIRED');
  }
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error?.message || 'Failed to fetch tasks.');
  }

  const data = await res.json();
  return data.items || [];
}

export async function createGoogleTask(
  accessToken: string,
  listId: string,
  task: { title: string; notes?: string; due?: string }
): Promise<GoogleTaskItem> {
  const body: Record<string, string> = {
    title: task.title,
  };
  if (task.notes) body.notes = task.notes;
  if (task.due) body.due = task.due;

  const res = await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${listId}/tasks`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error('AUTH_REQUIRED');
  }
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error?.message || 'Failed to create task.');
  }

  return await res.json();
}

export async function updateGoogleTaskStatus(
  accessToken: string,
  listId: string,
  taskId: string,
  status: 'needsAction' | 'completed'
): Promise<GoogleTaskItem> {
  const res = await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${listId}/tasks/${taskId}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ status }),
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error('AUTH_REQUIRED');
  }
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error?.message || 'Failed to update task.');
  }

  return await res.json();
}

export async function deleteGoogleTask(
  accessToken: string,
  listId: string,
  taskId: string
): Promise<void> {
  const res = await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${listId}/tasks/${taskId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error('AUTH_REQUIRED');
  }
  if (!res.ok && res.status !== 204) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error?.message || 'Failed to delete task.');
  }
}

export async function syncGrantDeadlineToGoogleTasks(
  accessToken: string,
  listId: string,
  item: PipelineItem
): Promise<GoogleTaskItem> {
  const due = parseDeadlineToIso(item.deadlineLabel);
  const notes = [
    `Donor: ${item.funderName}`,
    `Pipeline Stage: ${item.stage}`,
    `Award Range: $${item.minGrant.toLocaleString()} – $${item.maxGrant.toLocaleString()}`,
    `Focus Areas: ${item.focusAreas.join(' · ')}`,
    `Deadline Label: ${item.deadlineLabel}`,
    item.websiteUrl ? `Grant Portal: ${item.websiteUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return await createGoogleTask(accessToken, listId, {
    title: `[Grant Deadline] ${item.title}`,
    notes,
    due,
  });
}
