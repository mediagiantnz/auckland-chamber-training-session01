import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import clsx from 'clsx';

export function TopBar() {
  const email = useAuth((s) => s.email);
  const logout = useAuth((s) => s.logout);
  const navigate = useNavigate();

  const onLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <header className="sticky top-0 z-30 bg-paper-50/85 backdrop-blur border-b border-line">
      <div className="grid-page h-14 flex items-center justify-between">
        <div className="flex items-center gap-8">
          <Link to="/workspaces" className="flex items-center gap-2 group">
            <Mark />
            <span className="font-display text-[17px] text-ink-950 tracking-tight display-tight">
              ContentForge
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            <NavTab to="/workspaces">Workspaces</NavTab>
            <NavTab to="/stats">Stats</NavTab>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-2 text-xs text-ink-500">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500/80" />
            <span>Connected</span>
          </div>
          <div className="hidden sm:block h-5 w-px bg-line" aria-hidden />
          {email && (
            <span className="text-xs text-ink-500 max-w-[180px] truncate">{email}</span>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="text-xs font-medium text-ink-500 hover:text-ink-950 px-2 py-1 rounded-md hover:bg-paper-100"
          >
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}

function NavTab({ to, children }: { to: string; children: string }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        clsx(
          'relative h-9 px-3 inline-flex items-center text-sm rounded-md transition-colors',
          isActive ? 'text-ink-950 bg-paper-100' : 'text-ink-500 hover:text-ink-950 hover:bg-paper-100',
        )
      }
    >
      {children}
    </NavLink>
  );
}

function Mark() {
  return (
    <span className="inline-flex items-center justify-center h-7 w-7 rounded-md bg-ink-950 text-paper-50">
      <svg width="14" height="14" viewBox="0 0 20 20" fill="none" aria-hidden>
        <path d="M4 5.5C4 4.7 4.7 4 5.5 4h6L16 8.5v6c0 .8-.7 1.5-1.5 1.5h-9C4.7 16 4 15.3 4 14.5v-9z" stroke="currentColor" strokeWidth="1.3" />
        <path d="M11 4v3.5c0 .6.4 1 1 1H16" stroke="currentColor" strokeWidth="1.3" />
        <path d="M7 11h5M7 13h3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    </span>
  );
}
