import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Icon } from '@/components/Icon';
import { Button } from '@/components/ui';
import { useInstall } from './install';

const DISMISS_KEY = 'docky:install-dismissed';

/**
 * Dismissible install modal/sheet for mobile & desktop browsers.
 * Shows when the browser fires `beforeinstallprompt` (Android/desktop) or on iOS Safari.
 */
export function InstallPromptModal() {
  const { canPrompt, install, standalone, ios } = useInstall();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [visible, setVisible] = useState(false);

  const eligible = !standalone && !dismissed && (canPrompt || ios);

  useEffect(() => {
    if (!eligible) {
      setVisible(false);
      return;
    }
    const timer = setTimeout(() => setVisible(true), 1200);
    return () => clearTimeout(timer);
  }, [eligible]);

  if (!visible) return null;

  const dismiss = () => {
    setVisible(false);
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  return (
    <div
      className="fixed inset-x-0 bottom-4 z-50 mx-auto w-[calc(100%-2rem)] max-w-md"
      role="dialog"
      aria-labelledby="pwa-install-title"
    >
      <div className="card-edge relative p-4 shadow-xl">
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss install prompt"
          className="absolute right-3 top-3 rounded-md p-1 text-steel hover:bg-black/5 dark:hover:bg-white/10"
        >
          <Icon name="x" size={18} />
        </button>

        <div className="flex items-start gap-3 pr-6">
          <img
            src="/pwa-192x192.png"
            alt="DocKy"
            className="h-11 w-11 shrink-0 rounded-xl"
          />
          <div>
            <h2 id="pwa-install-title" className="text-base font-extrabold">
              Install DocKy
            </h2>
            {canPrompt ? (
              <p className="mt-1 text-sm text-steel">
                Add DocKy to your home screen for quick access and full-screen scanning.
              </p>
            ) : (
              <p className="mt-1 text-sm text-steel">
                Tap Safari&apos;s <b>Share</b> button, then <b>Add to Home Screen</b> to install DocKy.
              </p>
            )}
          </div>
        </div>

        <div className="mt-4 flex items-center justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={dismiss}>
            Not now
          </Button>
          {canPrompt && (
            <Button
              variant="primary"
              size="sm"
              icon="download"
              onClick={async () => {
                const outcome = await install();
                if (outcome === 'accepted') {
                  toast.success('DocKy is installing');
                  setVisible(false);
                } else {
                  dismiss();
                }
              }}
            >
              Install app
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
