import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';

const unread = vi.hoisted(() => ({ n: 0 }));
vi.mock('./useUnreadCount', () => ({ useUnreadCount: () => unread.n }));

import { TabBar } from './TabBar';

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <TabBar />
    </MemoryRouter>,
  );
const indicator = () => document.querySelector('.sp-tabbar__ind') as HTMLElement;

afterEach(() => (unread.n = 0));

describe('TabBar', () => {
  it('has Explore, Create and Inbox links in a labelled nav', () => {
    at('/');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(nav).toContainElement(screen.getByRole('link', { name: 'Explore' }));
    expect(screen.getByRole('link', { name: 'Create' })).toHaveAttribute('href', '/create');
    expect(screen.getByRole('link', { name: 'Inbox' })).toHaveAttribute('href', '/inbox');
    expect(screen.getByRole('link', { name: 'Profile' })).toHaveAttribute('href', '/profile');
  });

  it.each([
    ['/', 'explore'],
    ['/inbox', 'inbox'],
    ['/profile', 'profile'],
    ['/create', 'none'],
    ['/sparks/abc', 'none'],
  ])('puts the sliding indicator for %s on "%s"', (path, pos) => {
    at(path);
    expect(indicator()).toHaveAttribute('data-pos', pos);
  });

  it('marks the current page for assistive tech', () => {
    at('/inbox');
    expect(screen.getByRole('link', { name: 'Inbox' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Explore' })).not.toHaveAttribute('aria-current');
  });

  it('shows an unread count on Inbox, announced in its name', () => {
    unread.n = 3;
    at('/');
    expect(screen.getByRole('link', { name: 'Inbox, 3 unread' })).toBeInTheDocument();
  });
});
