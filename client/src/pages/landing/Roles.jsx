import { useEffect, useRef } from 'react';
import { Icon } from '@/components/Icon';
import { Button, Select, StatusBadge, Textarea } from '@/components/ui';
import { MockCard } from './mocks';
import { vars } from './scroll';
const Panel = ({ title, role, lead, children }) => (
  <article className="card-edge flex w-[min(86vw,36rem)] shrink-0 flex-col border-t-[3px] border-t-margin p-6 sm:p-8">
    <p className="text-[15px] font-bold text-steel">{role}</p>
    <h3 className="mt-1 text-[1.6rem] font-extrabold leading-tight tracking-[-0.02em] sm:text-[2rem]">
      {title}
    </h3>
    <p className="mt-2 text-steel">{lead}</p>
    <div className="mt-6 flex-1">{children}</div>
  </article>
);
const Line = ({ icon, children }) => (
  <li className="flex items-start gap-3">
    <Icon name={icon} size={19} className="mt-0.5 text-cabinet" />
    <span>{children}</span>
  </li>
);
export function Roles() {
  const track = useRef(null);
  const stage = useRef(null);
  // How far the track has to travel = its width minus the visible area between the margins.
  useEffect(() => {
    const measure = () => {
      if (!track.current || !stage.current) return;
      stage.current.style.setProperty(
        '--dist',
        `${Math.max(0, track.current.scrollWidth - track.current.parentElement.clientWidth)}px`,
      );
    };
    measure();
    window.addEventListener('resize', measure);
    document.fonts?.ready.then(measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  return (
    <section id="roles" data-scene="pin" className="relative h-[320vh]">
      <div
        ref={stage}
        className="sticky top-0 flex h-svh flex-col justify-center overflow-hidden"
        style={vars({ '--dist': '0px' })}
      >
        <div className="mx-auto w-full max-w-6xl px-4 pt-14 sm:px-6 lg:px-8">
          <h2 className="max-w-3xl text-[2rem] font-extrabold leading-[1.08] tracking-[-0.025em] sm:text-[3rem]">
            Everyone gets the part they need.
          </h2>
          <p className="mt-3 max-w-xl text-steel">
            Permissions are enforced in the database, not just hidden in the screens.
          </p>
        </div>

        {/* Same width and padding as the heading, so cards are cut off at the margins, not the screen edges. */}
        <div className="mx-auto mt-8 w-full max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="overflow-x-clip">
            <div
              ref={track}
              className="flex w-max items-stretch gap-5 will-change-transform"
              style={{ transform: 'translate3d(calc(var(--p) * var(--dist) * -1), 0, 0)' }}
            >
              <Panel
                role="Employee"
                title="Capture and share"
                lead="Put paper in, find it again, and hand it to the right person."
              >
                <ul className="space-y-3.5">
                  <Line icon="camera">Scan with the phone camera or upload a PDF.</Line>
                  <Line icon="edit">Fix what the AI got wrong. Every edit is logged.</Line>
                  <Line icon="share">Share a document as view-only or editable.</Line>
                  <Line icon="lock">Other people's documents stay invisible until shared.</Line>
                </ul>
                <div className="mt-6 rounded border border-rule bg-desk p-3.5">
                  <p className="text-[13px] font-bold text-steel">Share with a coworker</p>
                  <div className="mt-2 flex gap-2">
                    <div className="flex-1">
                      <Select aria-label="Person" defaultValue="" disabled>
                        <option>Liza Tan</option>
                      </Select>
                    </div>
                    <div className="w-28">
                      <Select aria-label="Access" disabled>
                        <option>Can view</option>
                      </Select>
                    </div>
                  </div>
                </div>
              </Panel>

              <Panel
                role="Reviewer"
                title="Approve with a reason"
                lead="A queue of what's waiting for you, and a decision that's recorded."
              >
                <MockCard type="Purchase order" no="DOC-2026-00003">
                  <p className="truncate font-bold">Purchase order PO-0088 Panay Tech</p>
                  <p className="text-steel">Total PHP 221,960.00, from Paolo Reyes</p>
                  <div className="py-1">
                    <Textarea
                      rows={1}
                      readOnly
                      value="Supplier confirmed stock. Approved."
                      aria-label="Comment"
                      className="!py-1.5 text-[15px]"
                    />
                  </div>
                  <div className="flex gap-2 pb-1">
                    <Button size="sm" variant="primary" icon="check">
                      Approve
                    </Button>
                    <Button size="sm" variant="danger" icon="x">
                      Reject
                    </Button>
                  </div>
                </MockCard>
                <div className="mt-4 flex items-center gap-3 text-[15px]">
                  <StatusBadge status="pending" />
                  <span className="text-steel">becomes</span>
                  <StatusBadge status="approved" />
                </div>
              </Panel>

              <Panel
                role="Admin"
                title="See everything. Change nothing silently."
                lead="Invite people, set roles, and read the full company audit log."
              >
                <ul className="space-y-3.5">
                  <Line icon="users">Invite by email as an employee or reviewer.</Line>
                  <Line icon="ledger">Company-wide audit log with filters by person, action and date.</Line>
                  <Line icon="box">Export all files, metadata and the log as one zip.</Line>
                </ul>
                <ol className="mt-6 border-l-2 border-rule text-[15px]">
                  {[
                    ['restored version 1 as version 4', '14:21'],
                    ['approved PO-0088', '14:02'],
                    ['invited ramon@geco-demo.com', '09:40'],
                  ].map(([t, h]) => (
                    <li key={t} className="relative flex justify-between gap-3 border-b border-rule/60 py-2 pl-4">
                      <span className="absolute -left-[7px] top-3.5 h-3 w-3 rounded-full bg-steel" />
                      <span>{t}</span>
                      <time className="font-mono text-[12px] text-steel">{h}</time>
                    </li>
                  ))}
                </ol>
              </Panel>
            </div>
          </div>
        </div>

        <div className="mx-auto mt-6 flex w-full max-w-6xl gap-2 px-4 sm:px-6 lg:px-8" aria-hidden>
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-1 flex-1 rounded-full bg-rule">
              <span
                className="block h-full rounded-full bg-margin"
                style={{ width: `clamp(0%, calc((var(--p) * 3 - ${i}) * 100%), 100%)` }}
              />
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}