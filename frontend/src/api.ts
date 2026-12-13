export type User = { id: string; name: string; email: string };
export type Role = 'owner' | 'editor' | 'viewer';
export type Room = { id: string; name: string; role: Role; ownerId: string; documentId: string;
  filename: string; updatedAt: string; createdAt: string; memberCount?: number };
export type Member = { id: string; name: string; role: Role };
export type Invitation = { id: string; role: Role; expiresAt: string; revokedAt: string | null };
export class RequestError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, { method, credentials: 'same-origin',
    ...(body !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  if (response.status === 204) return undefined as T;
  const result = await response.json();
  if (!response.ok) throw new RequestError(response.status, result.error?.code ?? result.code ?? 'REQUEST_FAILED',
    result.error?.message ?? result.message ?? 'Request failed. Please try again.');
  return (result.data ?? result) as T;
}
