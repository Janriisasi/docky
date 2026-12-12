import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Button } from '@/components/ui';
const START_V = [
  { no: 3, file: 'invoice-rescan.png', who: 'Paolo Reyes', note: 'Re-scanned copy' },
  { no: 2, file: 'invoice-revised.png', who: 'Paolo Reyes', note: 'Supplier sent revised invoice' },
  { no: 1, file: 'invoice-scan.png', who: 'Paolo Reyes', note: 'Phone scan' },
];
const START_L = [
  {
    id: 'seed1',
    icon: 'upload',
    who: 'Paolo Reyes',
    text: 'uploaded version 3 (invoice-rescan.png)',
    time: '10:05',
  },
  {
    id: 'seed2',
    icon: 'files',
    who: 'DocKy',
    text: 'ran AI reading on version 3, classified as invoice',
    time: '10:05',
  },
  {
    id: 'seed3',
    icon: 'upload',
    who: 'Paolo Reyes',
    text: 'uploaded version 2 (invoice-revised.png)',
    time: '14:40',
  },
  { id: 'seed4', icon: 'plus', who: 'Paolo Reyes', text: 'created the document (phone scan)', time: '09:12' },
];
export function History() {
  const [versions, setVersions] = useState(START_V);
  const [log, setLog] = useState(START_L);
  const next = versions[0].no + 1;
  const restore = (v) => {
    setVersions([
      { no: next, file: v.file, who: 'Maria Santos', note: `Restored from version ${v.no}`, from: v.no },
      ...versions,
    ]);
    setLog([
      {
        id: `r${next}`,
        icon: 'restore',
        who: 'Maria Santos',
        text: `restored version ${v.no} as version ${next}`,
        time: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
        hot: true,
      },
      ...log,
    ]);
  };
  const reset = () => {
    setVersions(START_V);
    setLog(START_L);
  };
  return (
    <section id="history" className="relative py-24 sm:py-32">
      <div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6 lg:grid-cols-[minmax(0,24rem)_1fr] lg:gap-16 lg:px-8">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <h2 className="text-[2rem] font-extrabold leading-[1.08] tracking-[-0.025em] sm:text-[3rem]">
            Nothing is overwritten.
          </h2>
          <p className="mt-4 text-[1.1rem] text-steel">
            Upload a corrected scan and it becomes the next version. Restore an old one and DocKy adds it as a
            new version on top. The earlier ones, and the record of who did what, stay exactly as they were.
          </p>
          <p className="mt-4 text-steel">
            Deleted documents wait in Trash for 30 days. Admins can export everything as a zip any time.
          </p>
          <Button
            className="-ml-[13px] mt-6 !px-3"
            icon="refresh"
            size="sm"
            variant="ghost"
            onClick={reset}
            disabled={versions.length === 3}
          >
            Start over
          </Button>
        </div>

        <div className="space-y-8">
          <div>
            <p className="mb-3 font-bold">
              Versions of INV-2026-0412 <span className="font-normal text-steel">Try restoring one.</span>
            </p>
            <ol className="space-y-2.5">
              {versions.map((v, i) => (
                <li
                  key={v.no}
                  className={`card-edge row-in flex flex-wrap items-center gap-3 p-3.5 ${i === 0 ? 'border-l-[3px] border-l-cabinet' : ''}`}
                >
                  <span className="font-mono text-[15px] font-bold">v{v.no}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px]">{v.file}</p>
                    <p className="truncate text-[13px] text-steel">
                      {v.who}, {v.note}
                    </p>
                  </div>
                  {i === 0 ? (
                    <span className="rounded-sm bg-cabinet/10 px-1.5 text-[13px] font-bold text-cabinet">
                      Current
                    </span>
                  ) : (
                    <Button size="sm" icon="restore" onClick={() => restore(v)}>
                      Restore
                    </Button>
                  )}
                </li>
              ))}
            </ol>
          </div>

          <div>
            <p className="mb-3 font-bold">Activity</p>
            <ol className="border-l-2 border-rule">
              {log.map((r) => (
                <li
                  key={r.id}
                  className={`row-in relative flex gap-3 border-b border-rule/60 py-2.5 pl-4 ${r.hot ? 'bg-margin/[0.07]' : ''}`}
                >
                  <span
                    className={`absolute -left-[9px] top-3.5 h-4 w-4 rounded-full border-2 border-desk ${r.hot ? 'bg-margin' : 'bg-steel'}`}
                  />
                  <Icon
                    name={r.icon}
                    size={17}
                    className={`mt-0.5 ${r.hot ? 'text-margin' : 'text-steel'}`}
                  />
                  <p className="min-w-0 flex-1 text-[15px] leading-snug">
                    <b>{r.who}</b> {r.text}
                  </p>
                  <time className="shrink-0 pt-0.5 font-mono text-[12px] text-steel">{r.time}</time>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}