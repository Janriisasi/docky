import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { useMe } from '@/hooks/useAuth';
import { captureFile } from '@/lib/api';
import { ACCEPT } from '@/lib/files';
import { Icon } from '@/components/Icon';
import { Button, PageHeader, Spinner, cx } from '@/components/ui';
const STEPS = [
  { id: 'preparing', label: 'Preparing the image' },
  { id: 'uploading', label: 'Uploading to your private storage' },
  { id: 'reading', label: 'AI is reading your document…' },
];
export default function NewDocument() {
  const { me } = useMe();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const scanInput = useRef(null);
  const fileInput = useRef(null);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState('preparing');
  const [pct, setPct] = useState(0);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);
  const [dragging, setDragging] = useState(false);
  useEffect(
    () => () => {
      if (preview?.url) URL.revokeObjectURL(preview.url);
    },
    [preview],
  );
  const start = async (file, source) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    setStage('preparing');
    setPct(0);
    setPreview({ url: file.type.startsWith('image/') ? URL.createObjectURL(file) : null, name: file.name });
    try {
      const res = await captureFile({
        file,
        source,
        companyId: me.company_id,
        userId: me.id,
        onStage: setStage,
        onProgress: setPct,
      });
      qc.invalidateQueries({ queryKey: ['documents'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      if (res.aiError) toast.warning(`Saved, but AI reading failed: ${res.aiError}`, { duration: 15000 });
      else toast.success('Document filed');
      navigate(`/documents/${res.documentId}`, { replace: true, state: { aiError: res.aiError ?? null } });
    } catch (e) {
      setBusy(false);
      setPreview(null);
      setError(e.message);
    }
  };
  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    if (!busy) start(e.dataTransfer.files?.[0], 'upload');
  };
  if (busy && preview) {
    const current = STEPS.findIndex((s) => s.id === stage);
    return (
      <div className="mx-auto max-w-xl">
        <PageHeader title="Filing your document" />
        <div className="card-edge overflow-hidden">
          <div className="relative mx-auto flex h-[22rem] items-center justify-center overflow-hidden bg-ink/[0.06]">
            {preview.url ? (
              <img src={preview.url} alt="" className="h-full w-full object-contain p-4" />
            ) : (
              <Icon name="pdf" size={72} className="text-steel" />
            )}
            {/* Scan line sweeps while the AI reads */}
            {stage === 'reading' && (
              <div className="pointer-events-none absolute inset-x-0 animate-scan" aria-hidden>
                <div className="h-[3px] bg-margin shadow-[0_0_18px_4px_rgb(var(--margin)/0.55)]" />
              </div>
            )}
          </div>
          <div className="h-[3px] bg-rule">
            <div
              className="h-full bg-margin transition-[width] duration-200"
              style={{ width: stage === 'uploading' ? `${pct}%` : stage === 'preparing' ? '4%' : '100%' }}
            />
          </div>
          <ol className="space-y-2.5 p-5" aria-live="polite">
            {STEPS.map((s, i) => (
              <li key={s.id} className={cx('flex items-center gap-3', i > current && 'text-steel/60')}>
                {i < current ? (
                  <Icon name="check" className="text-ok" />
                ) : i === current ? (
                  <Spinner className="text-cabinet" />
                ) : (
                  <span className="h-[18px] w-[18px] rounded-full border border-rule" />
                )}
                <span className={cx(i === current && 'font-bold')}>
                  {s.label}
                  {s.id === 'uploading' && stage === 'uploading' ? ` ${pct}%` : ''}
                </span>
              </li>
            ))}
          </ol>
        </div>
        <p className="mt-3 truncate text-center text-sm text-steel">{preview.name}</p>
      </div>
    );
  }
  const mode = params.get('mode');
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Add a document"
        description="DocKy will read the text, classify it, and file it with an index number."
      />
      {error && (
        <div role="alert" className="mb-5 flex gap-3 rounded border border-bad/30 bg-bad/5 p-4 text-bad">
          <Icon name="alert" /> <p>{error}</p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <button
          onClick={() => scanInput.current?.click()}
          className={cx(
            'flex min-h-[14rem] flex-col items-center justify-center gap-3 rounded-card border-2 p-6 text-center transition-colors',
            'border-cabinet bg-cabinet text-card hover:bg-cabinet/90',
            mode === 'upload' && 'sm:order-2',
          )}
        >
          <Icon name="camera" size={44} strokeWidth={1.5} />
          <span className="text-xl font-extrabold">Scan with camera</span>
          <span className="max-w-[16rem] text-card/80">
            Lay the page flat in good light. Your phone's camera opens right away.
          </span>
        </button>

        <button
          onClick={() => fileInput.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cx(
            'flex min-h-[14rem] flex-col items-center justify-center gap-3 rounded-card border-2 border-dashed p-6 text-center transition-colors',
            dragging ? 'border-cabinet bg-cabinet/10' : 'border-steel/40 bg-card hover:border-cabinet',
          )}
        >
          <Icon name="upload" size={44} strokeWidth={1.5} className="text-cabinet" />
          <span className="text-xl font-extrabold">Upload a file</span>
          <span className="max-w-[16rem] text-steel">
            Choose a PDF, JPG or PNG up to 10 MB, or drop it here.
          </span>
        </button>
      </div>

      {/* capture="environment" opens the rear camera on phones */}
      <input
        ref={scanInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          start(e.target.files?.[0], 'scan');
          e.target.value = '';
        }}
      />
      <input
        ref={fileInput}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          start(e.target.files?.[0], 'upload');
          e.target.value = '';
        }}
      />

      <div className="card-edge mt-8 p-5">
        <p className="font-bold">Tips for a readable scan</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-steel">
          <li>Fill the frame with the page and keep the edges square.</li>
          <li>Avoid shadows and glare from the lights above.</li>
          <li>Multi-page? Upload a PDF, or add pages as new versions later.</li>
        </ul>
        <Button className="mt-4" variant="ghost" size="sm" onClick={() => navigate('/documents')}>
          Cancel
        </Button>
      </div>
    </div>
  );
}