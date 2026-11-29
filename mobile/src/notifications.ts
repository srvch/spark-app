import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { useSession } from './session';
import type { NotificationItem } from './types';

export interface NotificationSection {
  title: 'Today' | 'Yesterday' | 'Earlier';
  data: NotificationItem[];
}

/** Splits notifications into Today, Yesterday and Earlier, in the viewer's local calendar. Empty groups are dropped. */
export function groupNotifications(items: NotificationItem[], now = new Date()): NotificationSection[] {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const groups: Record<NotificationSection['title'], NotificationItem[]> = { Today: [], Yesterday: [], Earlier: [] };
  for (const item of items) {
    const t = new Date(item.createdAt).getTime();
    if (t >= startOfToday) groups.Today.push(item);
    else if (t >= startOfYesterday) groups.Yesterday.push(item);
    else groups.Earlier.push(item);
  }
  return (['Today', 'Yesterday', 'Earlier'] as const)
    .filter((title) => groups[title].length > 0)
    .map((title) => ({ title, data: groups[title] }));
}

export interface NotificationsState {
  items: NotificationItem[];
  unread: number;
  loading: boolean;
  error: string;
  reload: () => Promise<void>;
}

/** Every mounted notifications hook (the tab badge, the Inbox, Browse's bell) reloads when one of them changes data. */
const subscribers = new Set<() => void>();
export function notifyNotificationsChanged(): void {
  subscribers.forEach((fn) => fn());
}

/** Loads the viewer's notifications. Used by the Inbox list, the tab badge and Browse's bell. */
export function useNotifications(): NotificationsState {
  const { me } = useSession();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    if (!me) return;
    try {
      const res = await api<{ items: NotificationItem[] }>('/notifications');
      setItems(res.items);
      setError('');
    } catch {
      setError('Could not load notifications.');
    } finally {
      setLoading(false);
    }
  }, [me]);

  useEffect(() => {
    void reload();
    subscribers.add(reload);
    return () => {
      subscribers.delete(reload);
    };
  }, [reload]);

  return { items, unread: items.filter((i) => !i.read).length, loading, error, reload };
}
