import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../api';

export function Layout({ children }: { children: ReactNode }) {
  const [unread, setUnread] = useState(0);
  const { pathname } = useLocation();
  useEffect(() => {
    let cancelled = false;
    api<{ unread: number }>('/notifications')
      .then((r) => { if (!cancelled) setUnread(r.unread); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [pathname]);
  return (
    <>
      <main className="page">{children}</main>
      <nav className="tabbar" aria-label="Main">
        <Link to="/">Browse</Link>
        <Link to="/create">Create</Link>
        <Link to="/inbox">
          Inbox{unread > 0 && <span className="badge">{unread}</span>}
        </Link>
      </nav>
    </>
  );
}
