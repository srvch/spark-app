import { NavLink } from 'react-router-dom';
import { Icon } from '../../design';
import { useUnreadCount } from './useUnreadCount';

export function TabBar() {
  const unread = useUnreadCount();
  const cls = ({ isActive }: { isActive: boolean }) => `sp-tab${isActive ? ' sp-tab--active' : ''}`;
  return (
    <nav className="sp-tabbar" aria-label="Main">
      <NavLink to="/" end className={cls}>
        <Icon name="compass" size={22} />
        <span>Explore</span>
      </NavLink>
      <NavLink to="/create" className={cls}>
        <span className="sp-tab__plus">
          <Icon name="plus" size={22} strokeWidth={2.2} />
        </span>
        <span>Create</span>
      </NavLink>
      <NavLink to="/inbox" className={cls}>
        <span className="sp-tab__icon">
          <Icon name="bell" size={22} />
          {unread > 0 && <span className="sp-top__badge">{unread}</span>}
        </span>
        <span>Inbox</span>
      </NavLink>
    </nav>
  );
}
