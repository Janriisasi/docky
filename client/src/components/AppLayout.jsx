import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useMe } from '@/hooks/useAuth';
import { supabase } from '@/lib/supabase';
import { personName } from '@/lib/format';
import { Brand } from './Brand';
import { Icon } from './Icon';
import { NotificationBell } from './NotificationBell';
import { Avatar, cx } from './ui';
function useReviewCount(userId, isAdmin, canReview) {
  return useQuery({
    queryKey: ['dashboard', 'review-count', userId],
    enabled: canReview,
    refetchInterval: 60_000,
    queryFn: async () => {
      let q = supabase
        .from('documents')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending')
        .is('deleted_at', null);
      if (!isAdmin) q = q.eq('reviewer_id', userId);
      const { count } = await q;
      return count ?? 0;
    },
  });
}
export function AppLayout() {
  const { me, companyName, isAdmin, signOut } = useMe();
  const canReview = isAdmin || me.role === 'reviewer';
  const reviewCount = useReviewCount(me.id, isAdmin, canReview).data ?? 0;
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();
  const loc = useLocation();
  const [q, setQ] = useState('');
  const main = [
    { to: '/', label: 'Home', icon: 'home', end: true },
    { to: '/documents', label: 'Documents', icon: 'files', end: true },
    { to: '/documents/new', label: 'Add document', icon: 'camera' },
    ...(canReview ? [{ to: '/review', label: 'Review', icon: 'stamp', badge: reviewCount }] : []),
    { to: '/assistant', label: 'Ask DocKy', icon: 'ask' },
    { to: '/trash', label: 'Trash', icon: 'trash' },
  ];
  const admin = isAdmin
    ? [
        { to: '/admin/users', label: 'People', icon: 'users' },
        { to: '/admin/audit', label: 'Audit log', icon: 'ledger' },
      ]
    : [];
  const settings = { to: '/settings', label: 'Settings', icon: 'gear' };
  const search = (e) => {
    e.preventDefault();
    navigate(q.trim() ? `/documents?q=${encodeURIComponent(q.trim())}` : '/documents');
  };
  const link = (item, onClick) => (
    <NavLink
      key={item.to}
      to={item.to}
      end={item.end}
      onClick={onClick}
      className={({ isActive }) =>
        cx(
          'group relative flex h-10 items-center gap-3 rounded px-3 text-[15px] transition-colors',
          isActive
            ? 'bg-card font-bold text-ink shadow-[inset_3px_0_0_rgb(var(--margin))]'
            : 'text-steel hover:bg-card/60 hover:text-ink',
        )
      }
    >
      <Icon name={item.icon} size={19} />
      <span className="flex-1">{item.label}</span>
      {!!item.badge && (
        <span className="rounded-full bg-margin px-1.5 text-[12px] font-bold text-card">{item.badge}</span>
      )}
    </NavLink>
  );
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[256px_1fr]">
      {/* Desktop rail */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-rule px-4 py-5 lg:flex">
        <NavLink to="/" className="px-2">
          <Brand />
        </NavLink>
        <p className="mt-1 truncate px-2 text-sm text-steel">{companyName}</p>
        <nav className="mt-8 space-y-0.5" aria-label="Main">
          {main.map((i) => link(i))}
        </nav>
        {admin.length > 0 && (
          <nav className="mt-6 space-y-0.5" aria-label="Admin">
            <p className="px-3 pb-1 text-sm font-bold text-steel">Admin</p>
            {admin.map((i) => link(i))}
          </nav>
        )}
        <div className="mt-auto space-y-0.5">
          {link(settings)}
          <div className="mt-3 flex items-center gap-3 border-t border-rule px-2 pt-4">
            <Avatar name={personName(me)} size={34} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-bold">{personName(me)}</p>
              <p className="text-sm capitalize text-steel">{me.role}</p>
            </div>
            <button
              onClick={signOut}
              className="rounded p-2 text-steel hover:bg-card hover:text-ink"
              aria-label="Log out"
              title="Log out"
            >
              <Icon name="logout" size={19} />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 border-b border-rule bg-desk/90 backdrop-blur supports-[backdrop-filter]:bg-desk/75">
          <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6 lg:px-8">
            <NavLink to="/" className="lg:hidden">
              <Brand />
            </NavLink>
            {loc.pathname !== '/documents' && (
              <form onSubmit={search} className="relative hidden flex-1 sm:block lg:max-w-xl" role="search">
                <Icon
                  name="search"
                  size={18}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-steel"
                />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  type="search"
                  placeholder="Search words, index numbers, vendors…"
                  aria-label="Search documents"
                  className="h-10 w-full rounded border border-rule bg-card pl-10 pr-3 placeholder:text-steel/70 focus:border-cabinet focus:outline-none focus:ring-2 focus:ring-cabinet/20"
                />
              </form>
            )}
            <div className="ml-auto flex items-center gap-1">
              <NotificationBell userId={me.id} />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-6 sm:px-6 sm:pt-8 lg:px-8 lg:pb-12">
          <Outlet />
        </main>
      </div>

      {/* Mobile tab bar: the scan button sits in the middle, where a thumb lands */}
      <nav
        className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-rule bg-card lg:hidden"
        aria-label="Main"
      >
        <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center">
          {[main[0], main[1]].map((i) => (
            <TabLink key={i.to} item={i} />
          ))}
          <NavLink to="/documents/new" className="flex justify-center" aria-label="Add document">
            <span className="-mt-7 flex h-14 w-14 items-center justify-center rounded-full border-4 border-desk bg-cabinet text-card shadow-[0_6px_16px_-6px_rgb(var(--cabinet)/0.7)]">
              <Icon name="camera" size={24} />
            </span>
          </NavLink>
          <TabLink item={canReview ? main[3] : main.find((i) => i.to === '/assistant')} />
          <button
            onClick={() => setMenuOpen(true)}
            className="flex flex-col items-center gap-0.5 text-[11px] text-steel"
          >
            <Icon name="more" size={22} strokeWidth={3} /> More
          </button>
        </div>
      </nav>

      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal aria-label="Menu">
          <button
            className="absolute inset-0 bg-ink/40"
            onClick={() => setMenuOpen(false)}
            aria-label="Close menu"
          />
          <div className="safe-bottom absolute inset-x-0 bottom-0 animate-file rounded-t-lg border-t-[3px] border-margin bg-card px-4 pb-4 pt-3">
            <div className="flex items-center gap-3 border-b border-rule px-2 pb-3">
              <Avatar name={personName(me)} size={36} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{personName(me)}</p>
                <p className="truncate text-sm text-steel">
                  <span className="capitalize">{me.role}</span> at {companyName}
                </p>
              </div>
            </div>
            <nav className="mt-2 space-y-0.5">
              {[...main.slice(3), ...admin, settings].map((i) => link(i, () => setMenuOpen(false)))}
              <button
                onClick={signOut}
                className="flex h-10 w-full items-center gap-3 rounded px-3 text-[15px] text-steel hover:text-ink"
              >
                <Icon name="logout" size={19} /> Log out
              </button>
            </nav>
          </div>
        </div>
      )}
    </div>
  );
}
function TabLink({ item }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        cx(
          'relative flex flex-col items-center gap-0.5 text-[11px]',
          isActive ? 'font-bold text-ink' : 'text-steel',
        )
      }
    >
      <Icon name={item.icon} size={22} />
      {item.label === 'Add document' ? 'Add' : item.label.replace('Ask DocKy', 'Ask')}
      {!!item.badge && <span className="absolute -top-1 right-3 h-2 w-2 rounded-full bg-margin" />}
    </NavLink>
  );
}
