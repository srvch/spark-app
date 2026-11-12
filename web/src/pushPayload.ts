export interface PushPayload {
  title: string;
  sparkId?: string;
  /** A path inside the app to open when the notification is tapped. */
  url?: string;
}

/** Only paths within this app: never another site, a protocol-relative URL, or a script. */
const isAppPath = (v: unknown): v is string => typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') && !v.includes('\\');

interface PushData {
  json(): unknown;
  text(): string;
}

const DEFAULT_TITLE = 'Spark';
const MAX_TITLE = 120;

export function parsePushPayload(data: PushData | null | undefined): PushPayload {
  if (!data) return { title: DEFAULT_TITLE };
  try {
    const parsed: unknown = data.json();
    if (typeof parsed !== 'object' || parsed === null) return { title: DEFAULT_TITLE };
    const { title, sparkId, url } = parsed as { title?: unknown; sparkId?: unknown; url?: unknown };
    const out: PushPayload = {
      title: typeof title === 'string' && title.length > 0 ? title : DEFAULT_TITLE,
    };
    if (typeof sparkId === 'string') out.sparkId = sparkId;
    if (isAppPath(url)) out.url = url;
    return out;
  } catch {
    // not JSON; fall through to text
  }
  try {
    const text = data.text().trim();
    if (text.length > 0) return { title: text.slice(0, MAX_TITLE) };
  } catch {
    // unreadable payload
  }
  return { title: DEFAULT_TITLE };
}
