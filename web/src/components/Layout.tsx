import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

export function Layout({ children }: { children: ReactNode }) {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    api<{ unread: number }>('/notifications').then((r) => setUnread(r.unread)).catch(() => {});
  }, []);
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
