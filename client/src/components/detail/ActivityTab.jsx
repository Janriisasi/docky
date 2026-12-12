import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchAudit } from '@/lib/audit';
import { ActivityTimeline } from '../ActivityTimeline';
import { Button, EmptyState, ErrorState, Skeleton } from '../ui';
export function ActivityTab({ docId }) {
  const [limit, setLimit] = useState(60);
  const q = useQuery({
    queryKey: ['activity', docId, limit],
    queryFn: () => fetchAudit({ documentId: docId, limit }),
  });
  if (q.isLoading)
    return (
      <div className="space-y-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-10" />
        ))}
      </div>
    );
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data.length) return <EmptyState icon="clock" title="No activity yet" />;
  return (
    <div>
      <p className="mb-4 text-[15px] text-steel">
        Every action on this document, newest first. Entries can't be edited or deleted.
      </p>
      <ActivityTimeline rows={q.data} />
      {q.data.length >= limit && (
        <Button className="mt-4" onClick={() => setLimit(limit + 60)}>
          Show older activity
        </Button>
      )}
    </div>
  );
}
