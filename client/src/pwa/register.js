import { toast } from 'sonner';
import { registerSW } from 'virtual:pwa-register';

/**
 * Registers the service worker, offers updates, and tells people when they lose connection.
 * Called once from main.jsx after the first render (the toasts need <Toaster /> to exist).
 */
export function initPwa() {
  watchConnection();
  if (!('serviceWorker' in navigator)) return;

  const updateSW = registerSW({
    immediate: true,
    // A new deployment has been downloaded and is waiting. Never swap it in silently:
    // someone may be in the middle of editing a document's details.
    onNeedRefresh() {
      toast('A new version of DocKy is ready', {
        id: 'pwa-update',
        duration: Infinity,
        action: { label: 'Reload', onClick: () => updateSW(true) },
      });
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      const check = () => registration.update().catch(() => {});
      setInterval(check, 60 * 60 * 1000); // hourly while the app stays open
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check(); // and when you come back to it
      });
    },
    onRegisterError(error) {
      console.warn('DocKy: service worker registration failed', error);
    },
  });
}

/** One persistent toast while offline. Documents and sign-in are never cached on the device. */
function watchConnection() {
  const goOffline = () =>
    toast.warning("You're offline", {
      id: 'offline',
      duration: Infinity,
      description: "DocKy can't load or save documents until you're back online.",
    });
  const goOnline = () => {
    toast.dismiss('offline');
    toast.success('Back online', { id: 'online', duration: 2500 });
  };
  window.addEventListener('offline', goOffline);
  window.addEventListener('online', goOnline);
  if (!navigator.onLine) setTimeout(goOffline, 1200); // opened the app with no connection
}
