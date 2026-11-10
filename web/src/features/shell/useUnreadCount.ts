import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../../api';

export function useUnreadCount(): number {
  const { pathname } = useLocation();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let cancelled = false;
    api<{ unread: number }>('/notifications')
      .then((r) => {
        if (!cancelled) setUnread(r.unread);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pathname]);
  return unread;
}
