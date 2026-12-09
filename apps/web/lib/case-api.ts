'use client';

import { api, upload } from './api';

/**
 * Calls for one case, acting in one capacity. The capacity travels as the x-acting-as header; the
 * server checks it against the person's assignments on every request.
 */
export function caseApi(caseId: string, actingAs?: string | null) {
  const headers: Record<string, string> = actingAs ? { 'x-acting-as': actingAs } : {};
  const base = `/cases/${caseId}`;
  return {
    get: <T>(path = '') => api<T>(`${base}${path}`, { headers }),
    post: <T>(path: string, body: unknown = {}) => api<T>(`${base}${path}`, { method: 'POST', body: JSON.stringify(body), headers }),
    put: <T>(path: string, body: unknown = {}) => api<T>(`${base}${path}`, { method: 'PUT', body: JSON.stringify(body), headers }),
    patch: <T>(path: string, body: unknown, ifMatch?: number) => api<T>(`${base}${path}`, { method: 'PATCH', body: JSON.stringify(body), headers: { ...headers, ...(ifMatch !== undefined ? { 'if-match': String(ifMatch) } : {}) } }),
    upload: <T>(path: string, form: FormData) => api<T>(`${base}${path}`, { method: 'POST', body: form, headers }),
    downloadUrl: (docId: string, versionNo: number) => `/api${base}/documents/${docId}/versions/${versionNo}/download${actingAs ? `?as=${encodeURIComponent(actingAs)}` : ''}`,
  };
}

export type CaseApi = ReturnType<typeof caseApi>;
export { upload };
