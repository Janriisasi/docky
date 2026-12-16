import { toast } from 'sonner';
import { Icon } from '@/components/Icon';
import { Button } from '@/components/ui';
import { useInstall } from './install';

/** Settings card: installs DocKy on this device, or explains how on browsers that can't prompt. */
export function InstallCard() {
  const { canPrompt, install, standalone, ios } = useInstall();

  return (
    <section className="card-edge p-5" aria-labelledby="install">
      <h2 id="install" className="flex items-center gap-2 text-lg font-extrabold">
        <Icon name="download" /> Install DocKy
      </h2>

      {standalone ? (
        <p className="mt-2 flex items-center gap-2 text-steel">
          <Icon name="check" size={18} className="text-ok" /> DocKy is installed on this device. You're using it now.
        </p>
      ) : canPrompt ? (
        <>
          <p className="mt-2 text-steel">
            Add DocKy to your home screen or desktop. It opens in its own window, and the camera button is one tap away.
          </p>
          <Button
            className="mt-4"
            variant="primary"
            icon="download"
            onClick={async () => {
              const outcome = await install();
              if (outcome === 'accepted') toast.success('DocKy is installing');
            }}
          >
            Install app
          </Button>
        </>
      ) : ios ? (
        <>
          <p className="mt-2 text-steel">On iPhone and iPad, install it from Safari:</p>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5">
            <li>Tap the <b>Share</b> button in Safari's toolbar.</li>
            <li>Scroll down and tap <b>Add to Home Screen</b>.</li>
            <li>Tap <b>Add</b>.</li>
          </ol>
          <p className="mt-3 text-sm text-steel">Other iOS browsers can't install apps. Open DocKy in Safari first.</p>
        </>
      ) : (
        <p className="mt-2 text-steel">
          Open your browser's menu and choose <b>Install app</b> or <b>Add to Home screen</b>. If you don't see it,
          your browser may not support installing, or DocKy is already installed here.
        </p>
      )}
    </section>
  );
}
