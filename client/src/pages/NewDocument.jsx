import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { useMe } from '@/hooks/useAuth';
import { ACCEPT, MAX_BYTES, validateFile } from '@/lib/files';
import { checkImageUpload } from '@/lib/api';
import { fmtBytes, fmtDate } from '@/lib/format';
import { imagesToPdf } from '@/lib/pdf';
import { checkImageQuality } from '@/lib/uploadChecks';
import {
  addStagedPages,
  clearFinished,
  clearStagedPages,
  enqueueFiles,
  moveStagedPage,
  removeStagedPage,
  replaceItem,
  retryItem,
  setStagedPdfName,
  skipDuplicate,
  uploadAsNewVersion,
  useUploadQueue,
} from '@/lib/uploadQueue';
import { Icon } from '@/components/Icon';
import { Button, IndexNo, Input, PageHeader, Spinner, cx } from '@/components/ui';

const STAGE_LABEL = {
  queued: 'Waiting in queue…',
  preparing: 'Preparing…',
  checking: 'Checking photo…',
  uploading: 'Uploading…',
  reading: 'AI is reading…',
  done: 'Filed',
  duplicate: 'Duplicate',
  rejected: 'Not accepted',
  error: 'Failed',
};

export default function NewDocument() {
  const { me } = useMe();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const scanInput = useRef(null);
  const fileInput = useRef(null);
  const pageScanInput = useRef(null);
  const pageFileInput = useRef(null);
  const replaceScanInput = useRef(null);
  const replaceFileInput = useRef(null);
  const replaceTargetId = useRef(null);

  const [scanMode, setScanMode] = useState('single'); // 'single' | 'pages'
  const [dragging, setDragging] = useState(false);
  const [checkingPages, setCheckingPages] = useState(false);
  const [combining, setCombining] = useState(false);
  const [pageError, setPageError] = useState(null);

  const { items, pages, pdfName } = useUploadQueue();

  const queueFiles = (fileList, source) =>
    enqueueFiles(fileList, source, {
      companyId: me.company_id,
      userId: me.id,
      queryClient: qc,
    });

  // Multi-page paper scan helpers
  const addPages = async (fileList) => {
    setPageError(null);
    const files = Array.from(fileList || []).filter(Boolean);
    if (!files.length) return;
    setCheckingPages(true);
    const valid = [];
    const errors = [];
    try {
      for (const f of files) {
        if (!f.type.startsWith('image/')) {
          errors.push('Only JPG and PNG photos can be combined into a multi-page PDF.');
          continue;
        }
        const err = validateFile(f);
        if (err) {
          errors.push(`${f.name}: ${err}`);
          continue;
        }
        const l1 = await checkImageQuality(f);
        if (!l1.ok) {
          errors.push(`${f.name}: ${l1.message}`);
          continue;
        }
        try {
          await checkImageUpload(f);
        } catch (e) {
          errors.push(`${f.name}: ${e.message || 'Could not verify photo.'}`);
          continue;
        }
        valid.push({
          id: crypto.randomUUID(),
          file: f,
          name: f.name || `Page ${pages.length + valid.length + 1}`,
          size: f.size,
          previewUrl: URL.createObjectURL(f),
        });
      }
      if (valid.length) addStagedPages(valid);
      if (errors.length) setPageError(errors.join(' '));
    } finally {
      setCheckingPages(false);
    }
  };

  const combineAndUpload = async () => {
    if (!pages.length || combining) return;
    setPageError(null);
    setCombining(true);
    try {
      const pageCount = pages.length;
      const pdfFile = await imagesToPdf(
        pages.map((p) => p.file),
        pdfName,
      );
      if (pdfFile.size > MAX_BYTES) {
        throw new Error(
          `Combined PDF is ${(pdfFile.size / 1048576).toFixed(1)} MB, which exceeds the 10 MB limit. Try fewer pages.`,
        );
      }
      clearStagedPages();
      queueFiles([pdfFile], 'scan');
      toast.success(`Combined ${pageCount} ${pageCount === 1 ? 'page' : 'pages'} into ${pdfFile.name}`);
    } catch (e) {
      setPageError(e.message || 'Could not combine pages into a PDF.');
    } finally {
      setCombining(false);
    }
  };

  const onDropSingle = (e) => {
    e.preventDefault();
    setDragging(false);
    queueFiles(e.dataTransfer.files, 'upload');
  };

  const onDropPages = (e) => {
    e.preventDefault();
    setDragging(false);
    addPages(e.dataTransfer.files);
  };

  const mode = params.get('mode');
  const doneCount = items.filter((it) => it.stage === 'done').length;
  const duplicateCount = items.filter((it) => it.stage === 'duplicate').length;
  const rejectedCount = items.filter((it) => it.stage === 'rejected').length;
  const activeCount = items.filter((it) =>
    ['queued', 'preparing', 'checking', 'uploading', 'reading'].includes(it.stage),
  ).length;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Add documents"
        description="DocKy will read the text, classify it, and file each document with its own index number."
      />

      {/* Mode switcher */}
      <div className="mb-5 inline-flex rounded-card border border-rule bg-card p-1">
        <button
          type="button"
          onClick={() => setScanMode('single')}
          className={cx(
            'rounded px-3.5 py-1.5 text-sm font-bold transition-colors',
            scanMode === 'single' ? 'bg-cabinet text-card' : 'text-steel hover:text-ink',
          )}
        >
          One document per file
        </button>
        <button
          type="button"
          onClick={() => setScanMode('pages')}
          className={cx(
            'rounded px-3.5 py-1.5 text-sm font-bold transition-colors',
            scanMode === 'pages' ? 'bg-cabinet text-card' : 'text-steel hover:text-ink',
          )}
        >
          Add pages to one document
        </button>
      </div>

      {scanMode === 'single' ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <button
            type="button"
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
              Lay the page flat in good light. Each photo becomes its own document.
            </span>
          </button>

          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDropSingle}
            className={cx(
              'flex min-h-[14rem] flex-col items-center justify-center gap-3 rounded-card border-2 border-dashed p-6 text-center transition-colors',
              dragging ? 'border-cabinet bg-cabinet/10' : 'border-steel/40 bg-card hover:border-cabinet',
            )}
          >
            <Icon name="upload" size={44} strokeWidth={1.5} className="text-cabinet" />
            <span className="text-xl font-extrabold">Upload files</span>
            <span className="max-w-[16rem] text-steel">
              Choose one or more PDF, JPG or PNG files up to 10 MB each, or drop them here.
            </span>
          </button>
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDropPages}
          className={cx(
            'card-edge border-2 border-dashed p-5 transition-colors',
            dragging ? 'border-cabinet bg-cabinet/5' : 'border-rule',
          )}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold">Combine paper scan pages into one PDF</h2>
              <p className="text-sm text-steel">
                Snap or drop multiple page photos in order. DocKy will combine them into a single multi-page
                PDF.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                size="sm"
                icon="camera"
                disabled={checkingPages || combining}
                onClick={() => pageScanInput.current?.click()}
              >
                Take photo
              </Button>
              <Button
                size="sm"
                icon="upload"
                loading={checkingPages}
                disabled={combining}
                onClick={() => pageFileInput.current?.click()}
              >
                {checkingPages ? 'Checking…' : 'Choose photos'}
              </Button>
            </div>
          </div>

          {pageError && (
            <div
              role="alert"
              className="mt-4 flex items-center gap-2 rounded border border-bad/30 bg-bad/5 p-3 text-sm text-bad"
            >
              <Icon name="alert" size={16} />
              <span>{pageError}</span>
            </div>
          )}

          {pages.length === 0 ? (
            <div className="mt-4 flex min-h-[9rem] flex-col items-center justify-center rounded border border-dashed border-steel/30 bg-desk/50 p-6 text-center text-steel">
              <Icon name="image" size={32} className="mb-2 text-steel/70" />
              <p className="font-medium">No pages added yet</p>
              <p className="text-sm">Take photos or drop JPG / PNG images here.</p>
            </div>
          ) : (
            <>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {pages.map((p, idx) => (
                  <div
                    key={p.id}
                    className="group relative overflow-hidden rounded border border-rule bg-desk"
                  >
                    <div className="aspect-[3/4] w-full overflow-hidden bg-ink/[0.05]">
                      <img
                        src={p.previewUrl}
                        alt={`Page ${idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <span className="absolute left-1.5 top-1.5 rounded bg-ink/80 px-1.5 py-0.5 text-xs font-bold text-card">
                      Page {idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeStagedPage(p.id)}
                      aria-label={`Remove page ${idx + 1}`}
                      className="absolute right-1.5 top-1.5 rounded bg-ink/80 p-1 text-card hover:bg-bad"
                    >
                      <Icon name="x" size={14} />
                    </button>
                    <div className="flex items-center justify-between gap-1 border-t border-rule bg-card px-2 py-1 text-xs">
                      <span className="truncate text-steel">{fmtBytes(p.size)}</span>
                      <div className="flex gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveStagedPage(idx, -1)}
                          aria-label={`Move page ${idx + 1} earlier`}
                          className="rounded p-0.5 text-steel hover:bg-rule/50 hover:text-ink disabled:opacity-30"
                        >
                          <Icon name="chevronLeft" size={14} />
                        </button>
                        <button
                          type="button"
                          disabled={idx === pages.length - 1}
                          onClick={() => moveStagedPage(idx, 1)}
                          aria-label={`Move page ${idx + 1} later`}
                          className="rounded p-0.5 text-steel hover:bg-rule/50 hover:text-ink disabled:opacity-30"
                        >
                          <Icon name="chevronRight" size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
                <div className="min-w-[12rem] flex-1">
                  <Input
                    value={pdfName}
                    onChange={(e) => setStagedPdfName(e.target.value)}
                    placeholder={`scan-${new Date().toISOString().slice(0, 10)}.pdf`}
                    aria-label="Combined PDF file name"
                    className="h-9 text-sm"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="ghost" disabled={combining} onClick={clearStagedPages}>
                    Clear pages
                  </Button>
                  <Button variant="primary" icon="files" loading={combining} onClick={combineAndUpload}>
                    Combine {pages.length} {pages.length === 1 ? 'page' : 'pages'} &amp; upload
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Hidden file inputs */}
      <input
        ref={scanInput}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        className="hidden"
        onChange={(e) => {
          queueFiles(e.target.files, 'scan');
          e.target.value = '';
        }}
      />
      <input
        ref={fileInput}
        type="file"
        accept={ACCEPT}
        multiple
        className="hidden"
        onChange={(e) => {
          queueFiles(e.target.files, 'upload');
          e.target.value = '';
        }}
      />
      <input
        ref={pageScanInput}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        className="hidden"
        onChange={(e) => {
          addPages(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={pageFileInput}
        type="file"
        accept="image/jpeg,image/png,.jpg,.jpeg,.png"
        multiple
        className="hidden"
        onChange={(e) => {
          addPages(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={replaceScanInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && replaceTargetId.current) replaceItem(replaceTargetId.current, f, qc);
          replaceTargetId.current = null;
          e.target.value = '';
        }}
      />
      <input
        ref={replaceFileInput}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && replaceTargetId.current) replaceItem(replaceTargetId.current, f, qc);
          replaceTargetId.current = null;
          e.target.value = '';
        }}
      />

      {/* Per-file progress list */}
      {items.length > 0 && (
        <section className="mt-6" aria-label="Upload and extraction progress">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-extrabold">
              Filing queue ({doneCount} added
              {duplicateCount > 0 ? `, ${duplicateCount} duplicate` : ''}
              {rejectedCount > 0 ? `, ${rejectedCount} not accepted` : ''}
              {activeCount > 0 ? ` · ${activeCount} active` : ''})
            </h2>
            <div className="flex items-center gap-2">
              {(doneCount > 0 || duplicateCount > 0 || rejectedCount > 0) && (
                <Button size="sm" variant="ghost" onClick={clearFinished}>
                  Clear finished
                </Button>
              )}
              {doneCount > 0 && (
                <Button size="sm" onClick={() => navigate('/documents')}>
                  View documents
                </Button>
              )}
            </div>
          </div>

          <ul className="card-edge divide-y divide-rule overflow-hidden">
            {items.map((item) => {
              const isWorking = ['preparing', 'checking', 'uploading', 'reading'].includes(item.stage);
              const progressPct =
                item.stage === 'done'
                  ? 100
                  : item.stage === 'reading'
                    ? 100
                    : item.stage === 'uploading'
                      ? item.pct
                      : item.stage === 'checking'
                        ? 20
                        : item.stage === 'preparing'
                          ? 5
                          : 0;

              return (
                <li key={item.id} className="p-3.5 sm:px-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded border border-rule bg-ink/[0.05]">
                      {item.previewUrl ? (
                        <img src={item.previewUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <Icon name="pdf" size={20} className="text-steel" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <p className="truncate font-bold text-ink">{item.name}</p>
                        {item.indexNo && <IndexNo value={item.indexNo} />}
                        <span className="text-xs text-steel">{fmtBytes(item.size)}</span>
                      </div>

                      <div className="mt-1 flex items-center gap-2 text-sm">
                        {item.stage === 'done' ? (
                          <span className="inline-flex items-center gap-1 font-bold text-ok">
                            <Icon name="check" size={15} /> {STAGE_LABEL.done}
                          </span>
                        ) : item.stage === 'duplicate' && item.duplicate ? (
                          <span className="inline-flex items-center gap-1 text-warn" role="alert">
                            <Icon name="alert" size={15} /> Already uploaded as {item.duplicate.index_no} on{' '}
                            {fmtDate(item.duplicate.created_at)}
                          </span>
                        ) : item.stage === 'rejected' ? (
                          <span className="inline-flex items-center gap-1 text-bad" role="alert">
                            <Icon name="alert" size={15} /> {item.error}
                          </span>
                        ) : item.stage === 'error' ? (
                          <span className="inline-flex items-center gap-1 text-bad" role="alert">
                            <Icon name="alert" size={15} /> {item.error}
                          </span>
                        ) : isWorking ? (
                          <span className="inline-flex items-center gap-1.5 text-cabinet">
                            <Spinner size={14} />
                            {item.stage === 'uploading' ? `Uploading ${item.pct}%` : STAGE_LABEL[item.stage]}
                          </span>
                        ) : (
                          <span className="text-steel">{STAGE_LABEL.queued}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {item.stage === 'duplicate' && item.duplicate && (
                        <>
                          <Link
                            to={`/documents/${item.duplicate.id}`}
                            className="inline-flex h-8 items-center rounded border border-rule bg-card px-3 text-sm font-medium text-ink hover:border-steel/60"
                          >
                            Open existing
                          </Link>
                          {item.duplicate.can_edit && (
                            <Button size="sm" onClick={() => uploadAsNewVersion(item.id, qc)}>
                              Add as new version
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" onClick={() => skipDuplicate(item.id)}>
                            Skip
                          </Button>
                        </>
                      )}
                      {item.stage === 'rejected' && (
                        <Button
                          size="sm"
                          icon={item.source === 'scan' ? 'camera' : 'upload'}
                          onClick={() => {
                            replaceTargetId.current = item.id;
                            (item.source === 'scan' ? replaceScanInput : replaceFileInput).current?.click();
                          }}
                        >
                          {item.source === 'scan' ? 'Retake' : 'Choose another'}
                        </Button>
                      )}
                      {item.stage === 'error' && (
                        <Button size="sm" icon="refresh" onClick={() => retryItem(item.id, qc)}>
                          Retry
                        </Button>
                      )}
                      {item.documentId &&
                        (item.stage === 'done' || item.stage === 'rejected' || item.errorKind === 'ai') && (
                          <Link
                            to={`/documents/${item.documentId}`}
                            className="inline-flex h-8 items-center rounded border border-rule bg-card px-3 text-sm font-medium text-ink hover:border-steel/60"
                          >
                            Open
                          </Link>
                        )}
                    </div>
                  </div>

                  {isWorking && (
                    <div className="mt-2.5 h-[3px] overflow-hidden rounded-full bg-rule">
                      <div
                        className="h-full bg-margin transition-[width] duration-200"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="card-edge mt-8 p-5">
        <p className="font-bold">Tips for a readable scan</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-steel">
          <li>Fill the frame with the page and keep the edges square.</li>
          <li>Avoid shadows and glare from the lights above.</li>
          <li>
            Multi-page paper document? Switch to <strong>Add pages to one document</strong> above to combine
            photos into one PDF.
          </li>
        </ul>
        <Button className="mt-4" variant="ghost" size="sm" onClick={() => navigate('/documents')}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
