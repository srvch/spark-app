import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL } from './config';

const TOKEN_KEY = 'spark_session_token';
const CACHE_PREFIX = 'cache:';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const getToken = () => SecureStore.getItemAsync(TOKEN_KEY);
export const setToken = (token: string) => SecureStore.setItemAsync(TOKEN_KEY, token);
export const clearToken = () => SecureStore.deleteItemAsync(TOKEN_KEY);

/** Last good answer for each GET path, so screens still show something when the phone is offline. */
async function readCache<T>(path: string): Promise<T | undefined> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_PREFIX + path);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

function writeCache(path: string, data: unknown): void {
  AsyncStorage.setItem(CACHE_PREFIX + path, JSON.stringify(data)).catch(() => undefined);
}

/** Forgets every cached answer. Called on sign-out so the next person on this phone sees nothing of the last one. */
export async function clearCache(): Promise<void> {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(CACHE_PREFIX));
    await AsyncStorage.multiRemove(keys);
  } catch {
    // Nothing to clear.
  }
}

/**
 * Calls the Spark API as the signed-in user. Errors come back as ApiError with the server's message.
 * GET answers are cached; when the network is down a cached answer is returned instead of an error.
 */
export async function api<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method ?? 'GET';
  const cacheable = method === 'GET' && !path.startsWith('/auth');
  const token = await getToken();
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      // Only send a JSON content type when there is a body: the server rejects an empty JSON body.
      headers: {
        ...(opts.body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  } catch {
    if (cacheable) {
      const cached = await readCache<T>(path);
      if (cached !== undefined) return cached;
    }
    throw new ApiError(0, 'network_error', 'Check your connection and try again');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, data.code ?? 'error', data.message ?? 'Something went wrong');
  }
  if (cacheable) writeCache(path, data);
  return data as T;
}
