import { API_URL } from './config';

/**
 * Sends a short crash report to the Spark server, so admins can see what went wrong on phones.
 * Never throws, and never sends tokens, messages or anything typed by the user.
 */
export function reportError(error: unknown, context = ''): void {
  try {
    const e = error instanceof Error ? error : new Error(String(error));
    void fetch(`${API_URL}/client-errors`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        message: e.message.slice(0, 500) || 'Unknown error',
        stack: (e.stack ?? '').slice(0, 4000),
        context: context.slice(0, 200),
        appVersion: '1.0.0',
      }),
    }).catch(() => undefined);
  } catch {
    // Reporting must never cause another error.
  }
}

/** Reports any unexpected JavaScript error that is not caught by a screen. */
export function installGlobalErrorReporting(): void {
  const errorUtils = (globalThis as { ErrorUtils?: { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void } }).ErrorUtils;
  if (!errorUtils) return;
  const previous = errorUtils.getGlobalHandler();
  errorUtils.setGlobalHandler((error, fatal) => {
    reportError(error, fatal ? 'fatal' : 'global');
    previous(error, fatal);
  });
}
