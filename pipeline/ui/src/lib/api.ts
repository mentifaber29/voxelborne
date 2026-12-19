/* The fetch wrapper from app.js, typed.
 *
 * Same behaviour: 204 is null, and a failure carries the server's `detail`
 * through rather than an HTTP number nobody can act on.
 */

const API = "/api";

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(message: string, status: number, detail: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    headers: options.body ? { "Content-Type": "application/json" } : undefined,
    ...options,
  });
  if (response.status === 204) return null as T;
  const text = await response.text();
  const payload = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const detail = (payload as { detail?: unknown } | null)?.detail;
    const message =
      typeof detail === "string"
        ? detail
        : (detail as { message?: string } | undefined)?.message ||
          `HTTP ${response.status}`;
    throw new ApiError(message, response.status, detail);
  }
  return payload as T;
}

export const get = <T>(path: string) => request<T>(path);
export const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) });
export const patch = <T>(path: string, body: unknown) =>
  request<T>(path, { method: "PATCH", body: JSON.stringify(body) });
export const del = (path: string) => request<null>(path, { method: "DELETE" });

/* Collision and unplaced-plot errors carry the offending keys; naming them is
   the difference between "that did not work" and knowing what to move. A
   collision message already lists them, so appending would say it twice. */
export function errorMessage(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const detail = (error as ApiError).detail as { keys?: unknown } | undefined;
  const keys = Array.isArray(detail?.keys) ? (detail.keys as string[]) : [];
  const named = keys.length > 0 && !error.message.includes(keys[0]);
  return named ? `${error.message}: ${keys.join(", ")}` : error.message;
}
