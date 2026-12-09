// Browser-side client for the AG Insolvency API (same site; the session cookie is sent automatically).

export interface FieldIssue {
  field: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    message: string,
    readonly issues: FieldIssue[] = [],
    /** Rule findings behind a refusal (e.g. why a resolution cannot be recorded as passed). */
    readonly findings: { rule: string; severity: string; message: string }[] = [],
  ) {
    super(message);
  }

  /** Field-level messages keyed by field name, for forms. */
  fieldErrors(): Record<string, string> {
    return Object.fromEntries(this.issues.map((i) => [i.field, i.message]));
  }
}

async function send(path: string, init: RequestInit) {
  const json = init.body && !(init.body instanceof FormData);
  return fetch(`/api${path}`, {
    ...init,
    credentials: 'same-origin',
    headers: { ...(json ? { 'content-type': 'application/json' } : {}), ...init.headers },
  });
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res = await send(path, init);
  // Access tokens last an hour; try one quiet refresh before giving up.
  if (res.status === 401 && (await fetch('/auth/refresh', { method: 'POST' })).ok) {
    res = await send(path, init);
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const message = Array.isArray(body.message) ? body.message.join(' ') : body.message ?? `Request failed (${res.status}).`;
    throw new ApiError(res.status, body.code, message, body.issues ?? [], body.findings ?? []);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export const post = <T>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body: JSON.stringify(body) });
export const put = <T>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body: JSON.stringify(body) });
export const patch =<T>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
export const del = (path: string) => api<void>(path, { method: 'DELETE' });
/** Multipart upload; the browser sets the boundary header itself. */
export const upload = <T>(path: string, form: FormData) => api<T>(path, { method: 'POST', body: form });

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.');
