import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { Brand } from '@/components/Brand';
import { ButtonLink } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { Hero } from './Hero';
import { Story } from './Story';
import { SearchDemo } from './SearchDemo';
import { History } from './History';
import { Roles } from './Roles';
import { Security } from './Security';
import { AssistantDemo } from './Assistant';
import { Marquee } from './Marquee';
import { useLandingScroll } from './scroll';
import './landing.css';
const LINKS = [
  { id: 'how', label: 'How it works' },
  { id: 'search', label: 'Search' },
  { id: 'history', label: 'History' },
  { id: 'security', label: 'Security' },
];
export default function Landing() {
  const root = useRef(null);
  const scrollTo = useLandingScroll(root);
  const { session } = useAuth();
  const go = (id) => {
    const el = document.getElementById(id);
    if (el) scrollTo(el.getBoundingClientRect().top + window.scrollY - (id === 'how' ? 0 : 64));
  };
  return (
    <div ref={root} className="relative" data-scrolled="false">
      <header className="fixed inset-x-0 top-0 z-50 border-b border-transparent transition-[background-color,border-color,backdrop-filter] duration-300 [[data-scrolled=true]_&]:border-rule [[data-scrolled=true]_&]:bg-desk/85 [[data-scrolled=true]_&]:backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <button onClick={() => scrollTo(0)} aria-label="DocKy, back to top">
            <Brand />
          </button>
          <nav className="hidden items-center gap-7 md:flex" aria-label="Page sections">
            {LINKS.map((l) => (
              <button
                key={l.id}
                onClick={() => go(l.id)}
                className="link-underline text-[15px] font-medium text-steel hover:text-ink"
              >
                {l.label}
              </button>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            {session ? (
              <ButtonLink to="/" variant="primary" size="sm">
                Open DocKy
              </ButtonLink>
            ) : (
              <>
                <Link
                  to="/onboarding"
                  className="hidden h-8 items-center px-3 text-[15px] font-medium text-steel hover:text-ink sm:inline-flex"
                >
                  I have an invitation
                </Link>
                <ButtonLink to="/login" variant="primary" size="sm">
                  Log in
                </ButtonLink>
              </>
            )}
          </div>
        </div>
        {/* the red heading line of an index card, filling as you read down the page */}
        <div className="h-[3px] bg-transparent">
          <div className="h-full origin-left bg-margin" style={{ transform: 'scaleX(var(--page, 0))' }} />
        </div>
      </header>

      <main>
        <Hero onNav={go} signedIn={!!session} />
        <Story />
        <SearchDemo />
        <History />
        <Roles />
        <Marquee />
        <Security />
        <AssistantDemo />

        <section className="relative overflow-hidden py-28 sm:py-40">
          <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
            <h2 className="text-[2.5rem] font-extrabold leading-[1.02] tracking-[-0.04em] sm:text-[5rem]">
              Your first document is ten seconds away.
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-[1.1rem] text-steel">
              Log in with the email your company invited, and point your phone at the nearest invoice.
            </p>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <ButtonLink
                to={session ? '/' : '/login'}
                variant="primary"
                size="lg"
                icon={session ? 'home' : undefined}
              >
                {session ? 'Open DocKy' : 'Log in'}
              </ButtonLink>
              {!session && (
                <ButtonLink to="/onboarding" size="lg">
                  I have an invitation
                </ButtonLink>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-rule">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-[15px] text-steel sm:px-6 lg:px-8">
          <Brand />
          <p>© {new Date().getFullYear()} DocKy. All rights reserved.</p>
          <nav className="flex gap-5" aria-label="Footer">
            <Link to="/login" className="hover:text-ink">
              Log in
            </Link>
            <Link to="/signup" className="hover:text-ink">
              Create account
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}