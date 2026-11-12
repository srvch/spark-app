/** Where a Spark's shareable link points: the server renders a preview page there, then sends people on to the app. */
export const sparkShareUrl = (id: string, origin: string = window.location.origin): string => `${origin}/s/${id}`;

export interface ShareDetails {
  /** When it starts, already formatted for people, e.g. "Sat 7:00 am". */
  when: string;
  area: string;
}

/** The invite text. With details it names the day, time and area; never the exact venue. */
export const shareMessage = (title: string, details?: ShareDetails): string =>
  details ? `Join me for "${title}", ${details.when}, near ${details.area}, on Spark` : `Join me at "${title}" on Spark`;

/** "Sat 7:00 am" in the viewer's language and time zone. */
export const whenText = (iso: string): string =>
  new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });

export const whatsappHref = (text: string, url: string): string => `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;

/** True where the browser has its own share sheet (most phones). */
export const canNativeShare = (): boolean => typeof navigator !== 'undefined' && typeof navigator.share === 'function';

/** Copies text to the clipboard. Falls back to selecting a hidden field where the clipboard API is unavailable. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* denied or unavailable: try the fallback */
  }
  try {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(field);
    return ok;
  } catch {
    return false;
  }
}
