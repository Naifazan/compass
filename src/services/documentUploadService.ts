import { ApplicationReferenceDocument, GrantApplicationWorkspace } from '../types/ngo';
import { readFileAsBase64 } from '../utils/fileExports';

const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

export type AuthFetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export function validateApplicationUploadFile(file: File): void {
  const lower = file.name.toLowerCase();
  const isDocx = lower.endsWith('.docx');
  const isPdf = lower.endsWith('.pdf');

  if (!isDocx && !isPdf) {
    throw new Error(`Unsupported file "${file.name}". Please upload a Word (.docx) or PDF (.pdf) file.`);
  }

  if (file.size === 0) {
    throw new Error(`File "${file.name}" is empty.`);
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error(`File "${file.name}" exceeds the 20 MB maximum size.`);
  }
}

export async function parseDocumentStandalone(
  file: File,
  authFetch: AuthFetchFn
): Promise<Omit<ApplicationReferenceDocument, 'id' | 'uploadedAt'>> {
  validateApplicationUploadFile(file);
  const base64Data = await readFileAsBase64(file);

  const res = await authFetch('/api/documents/parse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileName: file.name, base64Data }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to parse document.');
  }
  return data;
}

export async function uploadApplicationReferenceDocument(
  applicationId: string,
  file: File,
  authFetch: AuthFetchFn
): Promise<GrantApplicationWorkspace> {
  validateApplicationUploadFile(file);
  const base64Data = await readFileAsBase64(file);

  const res = await authFetch(`/api/applications/${applicationId}/reference-docs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileName: file.name, base64Data }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to upload and extract document.');
  }
  return data as GrantApplicationWorkspace;
}

export async function removeApplicationReferenceDocument(
  applicationId: string,
  docId: string,
  authFetch: AuthFetchFn
): Promise<GrantApplicationWorkspace> {
  const res = await authFetch(
    `/api/applications/${applicationId}/reference-docs/${encodeURIComponent(docId)}`,
    { method: 'DELETE' }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to remove reference document.');
  }
  return data as GrantApplicationWorkspace;
}
