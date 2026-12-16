import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useMe } from '@/hooks/useAuth';
import { supabase } from '@/lib/supabase';
import { personName } from '@/lib/format';
import { Brand } from './Brand';
import { Icon } from './Icon';
import { NotificationBell } from './NotificationBell';
import PillNav from './PillNav';
import { Avatar, cx } from './ui';
import { useInstall } from '@/pwa/install';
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
// PillNav passes `href`, but React Router's Link expects `to`
function RouterLink({ href, ...props }) {
  return <Link to={href} {...props} />;
}
export function AppLayout() {
  const { me, companyName, isAdmin, signOut } = useMe();
  const canReview = isAdmin || me.role === 'reviewer';
  const reviewCount = useReviewCount(me.id, isAdmin, canReview).data ?? 0;
  const [menuOpen, setMenuOpen] = useState(false);
  const loc = useLocation();
  const { canPrompt, install } = useInstall(); // true only when the browser is ready to install DocKy
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);
  // close the profile menu on an outside click or Escape
  useEffect(() => {
    if (!profileOpen) return undefined;
    const onPointerDown = (e) => {
      if (!profileRef.current?.contains(e.target)) setProfileOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setProfileOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [profileOpen]);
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
  // order of the links in the desktop nav
  const order = ['/', '/documents/new', '/documents', '/review', '/assistant', '/admin/users', '/admin/audit', '/trash'];
  const desktopItems = [...main, ...admin].sort((a, b) => order.indexOf(a.to) - order.indexOf(b.to));
  const pillItems = desktopItems.map((i) => ({
    href: i.to,
    ariaLabel: i.badge ? `${i.label}, ${i.badge} pending` : undefined,
    label: i.badge ? (
      <>
        {i.label}
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-margin text-[11px] font-bold leading-none text-card">{i.badge > 9 ? '9+' : i.badge}</span>
      </>
    ) : (
      i.label
    ),
  }));
  // Same matching as before: `end` items need an exact path, the rest also match sub-pages
  const activeHref =
    [...main, ...admin].find(
      (i) => loc.pathname === i.to || (!i.end && loc.pathname.startsWith(`${i.to}/`)),
    )?.to ?? '';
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
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-margin text-[11px] font-bold leading-none text-card">{item.badge > 9 ? '9+' : item.badge}</span>
      )}
    </NavLink>
  );
  return (
    <div className="min-h-dvh">
      <div className="flex min-w-0 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 border-b border-rule bg-desk/90 backdrop-blur supports-[backdrop-filter]:bg-desk/75">
          <div className="mx-auto flex h-[76px] max-w-6xl items-center gap-4 px-4 sm:px-6 lg:px-8">
            <NavLink to="/" className="shrink-0">
              <Brand />
            </NavLink>
            {/* Desktop navigation fills the space between the logo and the user */}
            <div className="hidden min-w-0 flex-1 lg:block">
              <PillNav
                items={pillItems}
                activeHref={activeHref}
                linkComponent={RouterLink}
                size="sm"
                theme="light"
                surface="solid"
                itemStyle="plain"
                indicator="pill"
                barColor="rgb(var(--card))"
                textColor="rgb(var(--ink))"
                highlightColor="rgb(var(--cabinet))"
                highlightTextColor="rgb(var(--card))"
                // stretch the bar and its links across the full width
                className="w-full [&>div:first-child]:flex-1 [&>div:first-child>div]:w-full [&>div:first-child_ul]:w-full [&>div:first-child_li]:flex-auto [&>div:first-child_li>*]:flex-1"
                style={{
                  '--pn-text': 'rgb(var(--ink))', // full-strength text when not hovering
                  '--pn-edge': 'rgb(var(--rule))',
                  '--pn-rim': 'transparent',
                  '--pn-shadow': 'none',
                  '--pn-h': '44px', // outer height of the nav
                  '--pn-inner': '38px', // height of each pill (outer minus 3px padding per side)
                }}
              />
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-1">
              <NotificationBell userId={me.id} />
              <div ref={profileRef} className="relative -mr-2 ml-2 hidden border-l border-rule pl-2 lg:block">
                <button
                  type="button"
                  onClick={() => setProfileOpen((open) => !open)}
                  aria-expanded={profileOpen}
                  className="flex items-center gap-3 rounded px-2 py-1 text-left hover:bg-card"
                >
                  <Avatar person={me} size={34} />
                  <span className="block max-w-40">
                    <span className="block truncate text-[15px] font-bold">{personName(me)}</span>
                    <span className="block text-sm capitalize text-steel">{me.role}</span>
                  </span>
                </button>
                {profileOpen && (
                  <div className="absolute right-0 top-full z-50 mt-2 w-48 rounded border border-rule bg-card p-1 shadow-lg">
                    <Link
                      to={settings.to}
                      onClick={() => setProfileOpen(false)}
                      className="flex h-10 items-center gap-3 rounded px-3 text-[15px] text-ink hover:bg-desk"
                    >
                      <Icon name={settings.icon} size={19} /> {settings.label}
                    </Link>
                    {canPrompt && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          install();
                        }}
                        className="flex h-10 w-full items-center gap-3 rounded px-3 text-[15px] text-ink hover:bg-desk"
                      >
                        <Icon name="download" size={19} /> Install app
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={signOut}
                      className="flex h-10 w-full items-center gap-3 rounded px-3 text-[15px] text-margin hover:bg-desk"
                    >
                      <Icon name="logout" size={19} /> Log out
                    </button>
                  </div>
                )}
              </div>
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
              <Avatar person={me} size={36} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{personName(me)}</p>
                <p className="truncate text-sm text-steel">
                  <span className="capitalize">{me.role}</span> at {companyName}
                </p>
              </div>
            </div>
            <nav className="mt-2 space-y-0.5">
              {[...main.slice(3).filter((i) => i.to !== '/trash'), ...admin, main.at(-1), settings].map((i) => link(i, () => setMenuOpen(false)))}
              {canPrompt && (
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    install();
                  }}
                  className="flex h-10 w-full items-center gap-3 rounded px-3 text-[15px] text-steel hover:text-ink"
                >
                  <Icon name="download" size={19} /> Install app
                </button>
              )}
              <button
                onClick={signOut}
                className="flex h-10 w-full items-center gap-3 rounded px-3 text-[15px] text-margin"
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