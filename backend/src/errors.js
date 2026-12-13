export class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
export function requireName(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 80) {
    throw new ApiError(400, 'INVALID_NAME', 'Room name must contain 1–80 characters.');
  }
  return value.trim();
}
export function requireRole(value) {
  if (!['editor', 'viewer'].includes(value)) throw new ApiError(400, 'INVALID_ROLE', 'Choose editor or viewer.');
  return value;
}
