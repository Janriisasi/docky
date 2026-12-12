import { useEffect, useRef, useState } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import { signedUrl } from '@/lib/files';
import { Icon } from './Icon';
import { Button, Spinner } from './ui';
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();
/** Fetches a fresh 60-second signed URL for the given version and renders it. */
export function DocumentPreview({ version }) {
  const [url, setUrl] = useState(null);
  const [err, setErr] = useState(null);
  const [pages, setPages] = useState(0);
  const [width, setWidth] = useState(600);
  const box = useRef(null);
  const load = () => {
    setErr(null);
    setUrl(null);
    signedUrl(version.storage_path)
      .then(setUrl)
      .catch((e) => setErr(e.message));
  };
  useEffect(load, [version.storage_path]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.min(900, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const isPdf = version.mime_type === 'application/pdf';
  return (
    <div ref={box} className="w-full">
      {err ? (
        <div className="flex flex-col items-center gap-3 py-16 text-center text-steel">
          <Icon name="alert" size={28} className="text-bad" />
          <p>The file didn't load: {err}</p>
          <Button size="sm" icon="refresh" onClick={load}>
            Try again
          </Button>
        </div>
      ) : !url ? (
        <div className="flex h-72 items-center justify-center text-steel">
          <Spinner />
        </div>
      ) : isPdf ? (
        <Document
          file={url}
          onLoadSuccess={({ numPages }) => setPages(numPages)}
          onLoadError={(e) => setErr(e.message)}
          loading={
            <div className="flex h-72 items-center justify-center text-steel">
              <Spinner />
            </div>
          }
          className="space-y-3"
        >
          {Array.from({ length: Math.min(pages, 20) }, (_, i) => (
            <Page
              key={i}
              pageNumber={i + 1}
              width={width}
              renderTextLayer={false}
              renderAnnotationLayer={false}
              className="overflow-hidden rounded-sm shadow-[0_1px_3px_rgb(var(--ink)/0.25)]"
            />
          ))}
          {pages > 20 && (
            <p className="text-center text-sm text-steel">
              Showing the first 20 of {pages} pages. Download to see the rest.
            </p>
          )}
        </Document>
      ) : (
        <img
          src={url}
          alt={version.file_name}
          onError={() => setErr('image could not be displayed')}
          className="mx-auto max-h-[80vh] w-auto max-w-full rounded-sm bg-white shadow-[0_1px_3px_rgb(var(--ink)/0.25)]"
        />
      )}
    </div>
  );
}
