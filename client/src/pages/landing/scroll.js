import { useEffect, useRef, useState } from 'react';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
/** CSS custom properties in inline styles. */
export const vars = (o) => o;
/**
 * CSS expression for "0 → 1 as --p moves from a to b". Used in inline styles so scroll
 * progress drives opacity/transform with zero React re-renders:
 *   style={{ opacity: ramp(0.2, 0.3) }}
 */
export const ramp = (a, b) => `clamp(0, calc((var(--p) - ${a}) / ${(b - a).toFixed(4)}), 1)`;
/**
 * One scroll loop for the whole landing page. It:
 *  - writes --p (0..1) on every [data-scene] element:
 *      data-scene="pin"  → progress through a tall pinned section
 *      data-scene="pass" → progress of an element crossing the viewport
 *  - sets data-step on scenes with data-steps="n"
 *  - moves [data-parallax="0.2"] vertically and [data-drift="-0.3"] horizontally
 *    (measured from the parent's box, so the element's own transform never feeds back)
 *  - smooths wheel and trackpad scrolling with Lenis. Touch stays native, and Lenis
 *    turns smoothing off for prefers-reduced-motion.
 * Returns scrollTo(y) for anchor links.
 */
export function useLandingScroll(rootRef) {
  const api = useRef({
    scrollTo: (y) => window.scrollTo({ top: y, behavior: 'smooth' }),
  });
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const doc = document.documentElement;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const small = window.innerWidth < 768;
    const scenes = [...el.querySelectorAll('[data-scene]')];
    const pars = [...el.querySelectorAll('[data-parallax]')];
    const drifts = [...el.querySelectorAll('[data-drift]')];
    let frame = 0;
    const update = () => {
      frame = 0;
      const vh = window.innerHeight;
      const y = window.scrollY;
      el.style.setProperty('--page', clamp(y / Math.max(1, doc.scrollHeight - vh)).toFixed(4));
      el.dataset.scrolled = y > 24 ? 'true' : 'false';
      for (const s of scenes) {
        const r = s.getBoundingClientRect();
        let p;
        if (s.dataset.scene === 'pin') {
          const total = r.height - vh;
          p = total > 0 ? clamp(-r.top / total) : 0;
        } else {
          p = clamp((vh - r.top) / (vh + r.height));
        }
        s.style.setProperty('--p', p.toFixed(4));
        const n = Number(s.dataset.steps);
        if (n) s.dataset.step = String(Math.min(n - 1, Math.floor(p * n)));
      }
      if (reduce) return;
      const k = small ? 0.45 : 1;
      for (const p of pars) {
        const box = (p.parentElement ?? p).getBoundingClientRect();
        const center = box.top + box.height / 2 - vh / 2;
        p.style.setProperty('--py', `${(-center * Number(p.dataset.parallax) * k).toFixed(1)}px`);
      }
      for (const d of drifts) {
        const box = (d.parentElement ?? d).getBoundingClientRect();
        const center = box.top + box.height / 2 - vh / 2;
        d.style.setProperty('--px', `${(center * Number(d.dataset.drift) * k).toFixed(1)}px`);
      }
    };
    const request = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    // Lenis moves the real page scroll, so sticky sections and the listener below keep working.
    const lenis = new Lenis({ autoRaf: true, lerp: 0.1 });
    api.current.scrollTo = (y) => lenis.scrollTo(y);
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request);
    update();
    // Layout settles after fonts load; re-measure once.
    document.fonts?.ready.then(request);
    return () => {
      lenis.destroy();
      api.current.scrollTo = (y) => window.scrollTo({ top: y, behavior: 'smooth' });
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', request);
      window.removeEventListener('resize', request);
    };
  }, [rootRef]);
  return (y) => api.current.scrollTo(y);
}
/** True while the element is on screen. `once` keeps it true after the first sighting. */
export function useInView(threshold = 0.35, once = false) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setSeen(true);
          if (once) io.disconnect();
        } else if (!once) setSeen(false);
      },
      { threshold },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [threshold, once]);
  return [ref, seen];
}
/** Types `text` out when `active` flips true. Returns the visible slice and whether it finished. */
export function useTyped(text, active, speed = 28, delay = 0) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!active) return;
    setN(0);
    let i = 0;
    let iv;
    const start = setTimeout(() => {
      iv = setInterval(() => {
        i++;
        setN(i);
        if (i >= text.length) clearInterval(iv);
      }, speed);
    }, delay);
    return () => {
      clearTimeout(start);
      clearInterval(iv);
    };
  }, [active, text, speed, delay]);
  return { shown: text.slice(0, n), done: n >= text.length && active };
}