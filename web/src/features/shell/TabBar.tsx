import { NavLink, useLocation } from 'react-router-dom';
import { Icon } from '../../design';
import { useUnreadCount } from './useUnreadCount';

type Pos = 'explore' | 'inbox' | 'profile' | 'none';

/** Which tab the sliding indicator sits under. Create is a button, and detail pages belong to no tab. */
function indicatorPos(pathname: string): Pos {
  if (pathname === '/') return 'explore';
  if (pathname === '/inbox' || pathname.startsWith('/inbox/')) return 'inbox';
  if (pathname === '/profile') return 'profile';
  return 'none';
}

export function TabBar() {
  const unread = useUnreadCount();
  const { pathname } = useLocation();
  const cls = ({ isActive }: { isActive: boolean }) => `sp-tab${isActive ? ' sp-tab--active' : ''}`;
  return (
    <nav className="sp-tabbar" aria-label="Main">
      <span className="sp-tabbar__ind" data-pos={indicatorPos(pathname)} aria-hidden="true" />
      <NavLink to="/" end className={cls}>
        <Icon name="compass" size={22} />
        <span>Explore</span>
      </NavLink>
      <NavLink to="/create" className={({ isActive }) => `${cls({ isActive })} sp-tab--create`}>
        <Icon name="plus" size={22} strokeWidth={2.2} />
        <span className="sp-sr-only">Create</span>
      </NavLink>
      <NavLink to="/inbox" className={cls} aria-label={unread > 0 ? `Inbox, ${unread} unread` : undefined}>
        <span className="sp-tab__icon">
          <Icon name="bell" size={22} />
          {unread > 0 && <span className="sp-top__badge">{unread}</span>}
        </span>
        <span>Inbox</span>
      </NavLink>
      <NavLink to="/profile" className={cls}>
        <Icon name="user" size={22} />
        <span>Profile</span>
      </NavLink>
    </nav>
  );
}
