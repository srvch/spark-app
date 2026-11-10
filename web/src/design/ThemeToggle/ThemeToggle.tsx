import { useColorScheme } from '../../lib/media';
import { setThemeWithWipe } from '../../lib/theme';
import { Icon } from '../Icon/Icon';
import './ThemeToggle.css';

export function ThemeToggle({ floating = false }: { floating?: boolean }) {
  const scheme = useColorScheme();
  const next = scheme === 'dark' ? 'light' : 'dark';
  return (
    <button type="button" className={`sp-theme${floating ? ' sp-theme--float' : ''}`} aria-label={`Switch to ${next} mode`} onClick={(e) => setThemeWithWipe(next, e.currentTarget.getBoundingClientRect())}>
      <Icon name={scheme === 'dark' ? 'sun' : 'moon'} size={18} />
    </button>
  );
}
