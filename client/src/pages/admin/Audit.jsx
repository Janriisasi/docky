import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { fetchAudit } from '@/lib/audit';
import { ACTION_LABELS, AUDIT_ACTIONS } from '@/lib/format';
import { useMembers } from '@/hooks/useMembers';
import { ActivityTimeline } from '@/components/ActivityTimeline';
import { Button, EmptyState, ErrorState, Input, PageHeader, Select, Skeleton } from '@/components/ui';
const PAGE = 50;
export default function Audit() {
  const members = useMembers();
  const [actor, setActor] = useState('');
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const q = useInfiniteQuery({
    queryKey: ['audit', actor, action, from, to],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      fetchAudit({
        actorId: actor || undefined,
        action: action || undefined,
        from: from || undefined,
        to: to || undefined,
        limit: PAGE,
        offset: pageParam,
      }),
    getNextPageParam: (last, all) => (last.length === PAGE ? all.length * PAGE : undefined),
  });
  const rows = q.data?.pages.flat() ?? [];
  const filtered = !!(actor || action || from || to);
  return (
    <>
      <PageHeader
        title="Audit log"
        description="Everything that happens in your company, in order. Entries are append-only and can't be changed."
      />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Select aria-label="Person" value={actor} onChange={(e) => setActor(e.target.value)}>
          <option value="">Anyone</option>
          {members.data?.map((m) => (
            <option key={m.id} value={m.id}>
              {m.full_name || m.email}
            </option>
          ))}
        </Select>
        <Select aria-label="Action" value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="">Any action</option>
          {AUDIT_ACTIONS.map((a) => (
            <option key={a} value={a}>
              {ACTION_LABELS[a] ?? a}
            </option>
          ))}
        </Select>
        <Input type="date" aria-label="From date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input type="date" aria-label="To date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      {filtered && (
        <button
          className="mb-4 text-[15px] font-bold text-cabinet hover:underline"
          onClick={() => {
            setActor('');
            setAction('');
            setFrom('');
            setTo('');
          }}
        >
          Clear filters
        </button>
      )}

      {q.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-11" />
          ))}
        </div>
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon="ledger"
          title="No matching entries"
          body="Try widening the dates or clearing a filter."
        />
      ) : (
        <div className="card-edge p-4 sm:p-5">
          <ActivityTimeline rows={rows} showDocument />
          {q.hasNextPage && (
            <Button className="mt-5" loading={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>
              Load older entries
            </Button>
          )}
        </div>
      )}
    </>
  );
}
