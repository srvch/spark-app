export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T = unknown>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
      credentials: 'include',
      headers: init.body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'network_error', 'Network error. Check your connection and try again.');
  }
  const data: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const obj = data !== null && typeof data === 'object' ? (data as { code?: unknown; message?: unknown }) : {};
    throw new ApiError(
      res.status,
      typeof obj.code === 'string' ? obj.code : 'error',
      typeof obj.message === 'string' ? obj.message : 'Something went wrong',
    );
  }
  return data as T;
}
