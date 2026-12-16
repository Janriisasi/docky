// Install support. Imported from main.jsx for its side effect: the browser fires
// `beforeinstallprompt` once, early, so the listener must exist before React mounts.
import { useSyncExternalStore } from 'react';

let deferred = null; // the browser's install prompt, kept until the person asks for it
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // stop the browser's own mini-bar; we show our own button
    deferred = e;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    emit();
  });
}

const subscribe = (cb) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true);

// iPhones and iPads never fire beforeinstallprompt: installing is Share → Add to Home Screen.
export const isIos = () =>
  typeof navigator !== 'undefined' &&
  (/iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)); // iPadOS reports as a Mac

export function useInstall() {
  const canPrompt = useSyncExternalStore(subscribe, () => deferred !== null, () => false);
  const install = async () => {
    if (!deferred) return 'unavailable';
    deferred.prompt();
    const { outcome } = await deferred.userChoice; // 'accepted' | 'dismissed'
    deferred = null; // a prompt can only be used once
    emit();
    return outcome;
  };
  return { canPrompt, install, standalone: isStandalone(), ios: isIos() };
}
