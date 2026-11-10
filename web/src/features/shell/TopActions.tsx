import { Link } from 'react-router-dom';
import { Icon, LinkButton, ThemeToggle } from '../../design';
import { useAuth } from '../../auth';
import { useUnreadCount } from './useUnreadCount';

export function TopActions() {
  const unread = useUnreadCount();
  const { user } = useAuth();
  const initial = user?.displayName?.trim().charAt(0).toUpperCase();
  return (
    <div className="sp-top">
      <ThemeToggle />
      <Link to="/inbox" className="sp-top__bell" aria-label={unread > 0 ? `Inbox, ${unread} unread` : 'Inbox'}>
        <Icon name="bell" size={20} />
        {unread > 0 && <span className="sp-top__badge">{unread}</span>}
      </Link>
      <Link to="/profile" className="sp-top__avatar" aria-label="My profile">
        {initial || <Icon name="user" size={18} />}
      </Link>
      <LinkButton to="/create" icon="plus" size="sm">
        Create Spark
      </LinkButton>
    </div>
  );
}
