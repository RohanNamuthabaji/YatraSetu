import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell, Bot, Compass, Home, LifeBuoy, LogOut, Map, Menu, MessagesSquare, Route, Settings, Shield, ShieldCheck, User, WifiOff, X,
} from 'lucide-react';
import { useAuth, type Role } from '../lib/auth';
import { api } from '../lib/api';
import { useOnline } from '../lib/hooks';
import { cx, fmtDate } from '../lib/utils';
import { Spinner } from './ui';
import { APP_NAME } from '../lib/brand';

const MAIN_NAV = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/explore', label: 'Explore', icon: Compass },
  { to: '/map', label: 'Map', icon: Map },
  { to: '/plan', label: 'Plan Yatra', icon: Route },
  { to: '/ai', label: 'Yatra AI', icon: Bot },
  { to: '/my-yatra', label: 'My Yatra', icon: User },
];

const TOOLS = [
  { to: '/talk', label: 'Talk to Driver' },
  { to: '/translate', label: 'Translator' },
  { to: '/scan', label: 'Scan & Understand' },
  { to: '/festivals', label: 'Festival calendar' },
  { to: '/lost-found', label: 'Lost & Found' },
  { to: '/payment-help', label: 'Payment help' },
  { to: '/food', label: 'Food helper' },
  { to: '/offline', label: 'Offline mode' },
  { to: '/safety', label: 'Safety & emergency' },
];

function Logo() {
  return (
    <Link to="/" className="group flex items-center gap-2.5" aria-label={`${APP_NAME} home`}>
      <span className="grid h-9 w-9 place-items-center rounded-[12px] bg-ink text-[#F5F1E9] shadow-sm transition-transform duration-300 group-hover:-rotate-3 group-hover:scale-105">
        <svg viewBox="0 0 40 40" className="h-7 w-7" fill="none" aria-hidden="true">
          <path d="M20 4.5a15.5 15.5 0 1 0 0 31a15.5 15.5 0 0 0 0-31Z" stroke="#E7B39A" strokeWidth="1.15" strokeDasharray="2 2.5"/>
          <path d="M9 28.5c2.5-6.1 6.2-9.2 11-9.2s8.5 3.1 11 9.2" stroke="#F5F1E9" strokeWidth="2" strokeLinecap="round"/>
          <path d="M12.5 26V17l7.5-7 7.5 7v9" stroke="#F5F1E9" strokeWidth="1.8" strokeLinejoin="round"/>
          <path d="M16 27c1.3-2 2.6-3 4-3s2.7 1 4 3" stroke="#E7B39A" strokeWidth="1.8" strokeLinecap="round"/>
          <path d="M20 5.5c-2 2-2 3.8 0 5.2c2-1.4 2-3.2 0-5.2Z" fill="#E7B39A"/>
        </svg>
      </span>
      <span className="font-display text-[25px] tracking-tight text-ink">{APP_NAME}</span>
    </Link>
  );
}

function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ notifications: any[]; unread: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const load = () => api('/me/notifications').then(setData).catch(() => undefined);
  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  return (
    <div className="relative" ref={ref}>
      <button className="btn-ghost relative p-2" aria-label={`Notifications${data?.unread ? `, ${data.unread} unread` : ''}`} onClick={() => setOpen((o) => !o)}>
        <Bell className="h-5 w-5" />
        {!!data?.unread && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-kumkum" />}
      </button>
      {open && (
        <div className="absolute right-0 z-[600] mt-2 w-80 rounded-xl border border-stone bg-white p-2 shadow-xl">
          <div className="flex items-center justify-between px-2 py-1">
            <span className="font-semibold">Notifications</span>
            {!!data?.unread && (
              <button className="text-sm text-ink-3 hover:underline" onClick={() => api('/me/notifications/read-all', { method: 'POST' }).then(load)}>
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {!data?.notifications.length && <p className="px-2 py-4 text-sm text-muted">You’re all caught up.</p>}
            {data?.notifications.map((n) => (
              <Link
                key={n.id}
                to={n.link ?? '#'}
                onClick={() => {
                  setOpen(false);
                  if (!n.is_read) api(`/me/notifications/${n.id}/read`, { method: 'POST' }).then(load);
                }}
                className={cx('block rounded-lg px-2 py-2 hover:bg-surface', !n.is_read && 'bg-marigold-soft/40')}
              >
                <div className="text-[15px] font-medium">{n.title}</div>
                {n.body && <div className="text-sm text-muted">{n.body}</div>}
                <div className="text-xs text-muted">{fmtDate(n.created_at)}</div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  if (!user) return null;
  return (
    <div className="relative">
      <button className="flex items-center gap-2 rounded-full border border-stone bg-white py-1 pl-1 pr-3 text-sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="grid h-7 w-7 place-items-center rounded-full bg-ink text-xs font-semibold text-white">{user.full_name[0]}</span>
        <span className="hidden max-w-28 truncate lg:inline">{user.full_name.split(' ')[0]}</span>
      </button>
      {open && (
        <div className="absolute right-0 z-[600] mt-2 w-56 rounded-xl border border-stone bg-white p-1.5 shadow-xl" onMouseLeave={() => setOpen(false)}>
          <Link className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-surface" to="/my-yatra" onClick={() => setOpen(false)}><User className="h-4 w-4" /> My Yatra</Link>
          <Link className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-surface" to="/profile" onClick={() => setOpen(false)}><Settings className="h-4 w-4" /> Profile & preferences</Link>
          {(user.role === 'TEMPLE_ADMIN' || user.role === 'SUPER_ADMIN') && (
            <Link className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-surface" to="/admin" onClick={() => setOpen(false)}><Shield className="h-4 w-4" /> Temple admin portal</Link>
          )}
          {user.role === 'SUPER_ADMIN' && (
            <Link className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-surface" to="/super-admin" onClick={() => setOpen(false)}><ShieldCheck className="h-4 w-4" /> Super admin</Link>
          )}
          <button
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-surface"
            onClick={async () => {
              await logout();
              nav('/');
            }}
          >
            <LogOut className="h-4 w-4" /> Log out
          </button>
        </div>
      )}
    </div>
  );
}

export function Layout() {
  const { user } = useAuth();
  const online = useOnline();
  const loc = useLocation();
  const [drawer, setDrawer] = useState(false);
  useEffect(() => {
    setDrawer(false);
    window.scrollTo({ top: 0 });
  }, [loc.pathname]);

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[2000] focus:rounded focus:bg-white focus:p-2">Skip to content</a>
      {!online && (
        <div className="flex items-center justify-center gap-2 bg-ink px-4 py-1.5 text-sm text-white">
          <WifiOff className="h-4 w-4" /> You are offline. Downloaded content is available in <Link to="/offline" className="underline">Offline mode</Link>.
        </div>
      )}
      <header className="sticky top-0 z-[500] border-b border-stone/80 bg-[#F5F1E9]/95 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4">
          <Logo />
          <nav className="ml-6 hidden items-center gap-1 md:flex" aria-label="Main">
            {MAIN_NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cx('rounded-lg px-3 py-2 text-[15px] font-medium', isActive ? 'bg-white text-ink ring-1 ring-stone' : 'text-ink-2 hover:bg-white/70 hover:text-ink')}>
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Link to="/safety" className="hidden items-center gap-1.5 rounded-lg bg-kumkum px-3 py-2 text-sm font-semibold text-white hover:bg-[#a72c22] sm:flex">
              <LifeBuoy className="h-4 w-4" /> Help
            </Link>
            {user ? (
              <>
                <NotificationBell />
                <UserMenu />
              </>
            ) : (
              <Link to="/login" className="btn-ink btn-sm">Log in</Link>
            )}
            <button className="btn-ghost p-2" aria-label="All tools" onClick={() => setDrawer(true)}>
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {drawer && (
        <div className="fixed inset-0 z-[900] bg-ink/40" onClick={() => setDrawer(false)}>
          <aside className="absolute right-0 top-0 flex h-full w-80 max-w-[85vw] flex-col bg-white p-5" onClick={(e) => e.stopPropagation()} aria-label="All tools">
            <div className="mb-4 flex items-center justify-between">
              <span className="font-display text-lg font-semibold">Travel tools</span>
              <button className="btn-ghost p-2" onClick={() => setDrawer(false)} aria-label="Close menu"><X className="h-5 w-5" /></button>
            </div>
            <nav className="flex flex-col">
              {[...MAIN_NAV.slice(1), ...TOOLS].map((t) => (
                <NavLink key={t.to} to={t.to} className={({ isActive }) => cx('rounded-lg px-3 py-2.5 text-[16px]', isActive ? 'bg-surface font-semibold' : 'hover:bg-surface')}>
                  {t.label}
                </NavLink>
              ))}
            </nav>
          </aside>
        </div>
      )}

      <main key={loc.pathname} id="main" className="page-enter mx-auto w-full max-w-7xl flex-1 px-4 pb-28 pt-6 md:pb-16">
        <Outlet />
      </main>

      <footer className="hidden border-t border-stone bg-[#FBF9F4] md:block">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 md:grid-cols-4">
          <div>
            <Logo />
            <p className="mt-3 text-sm text-muted">Your companion throughout your pilgrimage. Discover sacred places and plan the practical details of your journey. Check official temple sources for time-sensitive information before you travel.</p>
          </div>
          <div>
            <h4 className="mb-2 text-sm font-semibold">Discover</h4>
            <ul className="space-y-1 text-sm text-muted">
              <li><Link to="/explore">Temples</Link></li>
              <li><Link to="/states">Browse by state</Link></li>
              <li><Link to="/festivals">Festivals</Link></li>
              <li><Link to="/map">Map</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="mb-2 text-sm font-semibold">Travel tools</h4>
            <ul className="space-y-1 text-sm text-muted">
              {TOOLS.slice(0, 6).map((t) => <li key={t.to}><Link to={t.to}>{t.label}</Link></li>)}
            </ul>
          </div>
          <div>
            <h4 className="mb-2 text-sm font-semibold">In an emergency</h4>
            <p className="text-sm text-muted">Dial <a className="font-semibold text-kumkum" href="tel:112">112</a> (all emergencies). Tourist helpline <a className="font-semibold text-ink" href="tel:1363">1363</a> / 1800-11-1363.</p>
            <p className="mt-2 text-xs text-muted">{APP_NAME} cannot contact emergency services for you.</p>
          </div>
        </div>
      </footer>

      {/* Mobile bottom navigation */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-[500] border-t border-stone bg-white md:hidden" aria-label="Mobile">
        <div className="grid grid-cols-5">
          {[MAIN_NAV[0], MAIN_NAV[1], MAIN_NAV[4], MAIN_NAV[3], MAIN_NAV[5]].map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cx('flex flex-col items-center gap-0.5 py-2 text-[11.5px]', isActive ? 'text-ink' : 'text-muted')}>
              {({ isActive }) => (
                <>
                  <n.icon className={cx('h-5 w-5', isActive && 'text-marigold-deep')} />
                  {n.label}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
      {/* Always-reachable assistance on mobile */}
      <Link to="/safety" className="fixed bottom-20 right-4 z-[500] grid h-12 w-12 place-items-center rounded-full bg-kumkum text-white shadow-lg md:hidden" aria-label="Emergency help">
        <LifeBuoy className="h-6 w-6" />
      </Link>
      <Link to="/talk" className="fixed bottom-20 left-4 z-[500] grid h-12 w-12 place-items-center rounded-full bg-ink text-white shadow-lg md:hidden" aria-label="Talk to Driver">
        <MessagesSquare className="h-6 w-6" />
      </Link>
    </div>
  );
}

export function RequireAuth({ children, roles }: { children: ReactNode; roles?: Role[] }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (roles && !roles.includes(user.role)) {
    return (
      <div className="panel p-6">
        <h1 className="text-2xl">You don’t have access to this page</h1>
        <p className="mt-2 text-muted">This area is for {roles.map((r) => r.replace('_', ' ').toLowerCase()).join(' or ')} accounts.</p>
        <Link to="/" className="btn-outline mt-4">Go home</Link>
      </div>
    );
  }
  return <>{children}</>;
}
