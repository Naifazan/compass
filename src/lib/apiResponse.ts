/**
 * Read a fetch response once and normalize JSON or proxy/HTML errors.
 * This keeps AI quota failures readable even when an upstream service
 * returns a non-JSON 4xx/5xx response.
 */
export async function readApiResponse<T = any>(
  response: Response
): Promise<T> {
  const raw = await response.text();
  let data: unknown = {};

  if (raw.trim()) {
    try {
      data = JSON.parse(raw) as unknown;
    } catch {
      data = {};
    }
  }

  if (!response.ok) {
    const record = data && typeof data === 'object'
      ? (data as Record<string, unknown>)
      : {};
    const nestedError = record.error;
    const nestedRecord =
      nestedError && typeof nestedError === 'object'
        ? (nestedError as Record<string, unknown>)
        : {};

    const message =
      (typeof nestedError === 'string' && nestedError) ||
      (typeof nestedRecord.message === 'string' && nestedRecord.message) ||
      (typeof record.message === 'string' && record.message) ||
      raw.trim().slice(0, 600) ||
      `Request failed with HTTP ${response.status}.`;

    throw new Error(message);
  }

  return data as T;
}
