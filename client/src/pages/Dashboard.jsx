import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useMe } from '@/hooks/useAuth';
import { supabase } from '@/lib/supabase';
import { fetchAudit } from '@/lib/audit';
import { ActivityTimeline } from '@/components/ActivityTimeline';
import { Icon } from '@/components/Icon';
import { IndexCard, IndexCardSkeleton } from '@/components/IndexCard';
import { ButtonLink, EmptyState, ErrorState } from '@/components/ui';
const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};
export default function Dashboard() {
  const { me, isAdmin } = useMe();
  const canReview = isAdmin || me.role === 'reviewer';
  const first = (me.full_name || me.email).split(' ')[0];
  const recent = useQuery({
    queryKey: ['dashboard', 'recent'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('search_documents', { p_limit: 6 });
      if (error) throw error;
      return data;
    },
  });
  const mine = useQuery({
    queryKey: ['dashboard', 'mine-pending', me.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('search_documents', {
        p_owner: me.id,
        p_status: 'pending',
        p_limit: 5,
      });
      if (error) throw error;
      return data;
    },
  });
  const queue = useQuery({
    queryKey: ['dashboard', 'review-count', me.id],
    enabled: canReview,
    queryFn: async () => {
      let q = supabase
        .from('documents')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending')
        .is('deleted_at', null);
      if (!isAdmin) q = q.eq('reviewer_id', me.id);
      return (await q).count ?? 0;
    },
  });
  const activity = useQuery({
    queryKey: ['dashboard', 'activity'],
    queryFn: () => fetchAudit({ limit: 8, excludeActions: ['document.viewed', 'document.downloaded'] }),
  });
  return (
    <div className="space-y-10">
      {/* The first thing a person does here is put a document in. */}
      <section aria-labelledby="hello">
        <h1 id="hello" className="text-[1.75rem] font-extrabold tracking-[-0.015em] sm:text-[2.25rem]">
          {greeting()}, {first}
        </h1>
        <p className="mt-1 text-steel">Put a paper document in, and DocKy reads it for you.</p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <CaptureTile
            to="/documents/new?mode=scan"
            icon="camera"
            title="Scan with camera"
            body="Photograph a paper invoice, receipt or letter."
            primary
          />
          <CaptureTile
            to="/documents/new?mode=upload"
            icon="upload"
            title="Upload a file"
            body="PDF, JPG or PNG up to 10 MB."
          />
        </div>
      </section>

      {(canReview || (mine.data?.length ?? 0) > 0) && (
        <section className="grid gap-4 sm:grid-cols-2">
          {canReview && (
            <Link
              to="/review"
              className="card-edge flex items-center gap-4 border-l-[3px] border-l-margin p-4 hover:bg-desk/50"
            >
              <Icon name="stamp" size={26} className="text-margin" />
              <div className="flex-1">
                <p className="text-[1.75rem] font-extrabold leading-none">{queue.data ?? '–'}</p>
                <p className="text-steel">
                  {queue.data === 1 ? 'document is' : 'documents are'} waiting for your review
                </p>
              </div>
              <Icon name="chevronRight" className="text-steel" />
            </Link>
          )}
          {(mine.data?.length ?? 0) > 0 && (
            <div className="card-edge p-4">
              <p className="font-bold">Your submissions in review</p>
              <ul className="mt-2 divide-y divide-rule/60">
                {mine.data.map((d) => (
                  <li key={d.id}>
                    <Link
                      to={`/documents/${d.id}`}
                      className="flex items-center justify-between gap-3 py-2 hover:text-cabinet"
                    >
                      <span className="truncate">{d.title || d.file_name || d.index_no}</span>
                      <span className="shrink-0 font-mono text-[12px] text-steel">{d.index_no}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <section aria-labelledby="recent">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 id="recent" className="text-xl font-extrabold">
            Recent documents
          </h2>
          <Link to="/documents" className="text-[15px] font-bold text-cabinet hover:underline">
            See all
          </Link>
        </div>
        {recent.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <IndexCardSkeleton key={i} />
            ))}
          </div>
        ) : recent.error ? (
          <ErrorState error={recent.error} onRetry={() => recent.refetch()} />
        ) : recent.data.length === 0 ? (
          <EmptyState
            icon="camera"
            title="No documents yet"
            body="Scan your first paper document. It takes about ten seconds."
            action={
              <ButtonLink to="/documents/new" variant="primary" icon="camera">
                Add a document
              </ButtonLink>
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {recent.data.map((d) => (
              <IndexCard key={d.id} doc={d} />
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="activity">
        <h2 id="activity" className="mb-3 text-xl font-extrabold">
          Recent activity
        </h2>
        {activity.isLoading ? (
          <div className="h-40 animate-pulse rounded bg-rule/40" />
        ) : activity.error ? (
          <ErrorState error={activity.error} onRetry={() => activity.refetch()} />
        ) : activity.data.length === 0 ? (
          <p className="text-steel">Nothing has happened yet.</p>
        ) : (
          <div className="card-edge p-4">
            <ActivityTimeline rows={activity.data} showDocument compact />
          </div>
        )}
      </section>
    </div>
  );
}
function CaptureTile({ to, icon, title, body, primary }) {
  return (
    <Link
      to={to}
      className={`group flex items-center gap-4 rounded-card border p-5 transition-colors ${primary ? 'border-cabinet bg-cabinet text-card hover:bg-cabinet/90' : 'card-edge hover:border-steel/60'}`}
    >
      <span
        className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full ${primary ? 'bg-card/15' : 'bg-cabinet/10 text-cabinet'}`}
      >
        <Icon name={icon} size={28} />
      </span>
      <span>
        <span className="block text-lg font-extrabold">{title}</span>
        <span className={primary ? 'text-card/80' : 'text-steel'}>{body}</span>
      </span>
    </Link>
  );
}
