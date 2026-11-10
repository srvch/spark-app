import { Link } from 'react-router-dom';
import { Icon, LinkButton, ThemeToggle } from '../../design';
import { useUnreadCount } from './useUnreadCount';

export function TopActions() {
  const unread = useUnreadCount();
  return (
    <div className="sp-top">
      <ThemeToggle />
      <Link to="/inbox" className="sp-top__bell" aria-label={unread > 0 ? `Inbox, ${unread} unread` : 'Inbox'}>
        <Icon name="bell" size={20} />
        {unread > 0 && <span className="sp-top__badge">{unread}</span>}
      </Link>
      <LinkButton to="/create" icon="plus" size="sm">
        Create Spark
      </LinkButton>
    </div>
  );
}
