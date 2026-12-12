import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { rpcError } from '@/lib/api';
import { daysLeftInTrash, fmtDate } from '@/lib/format';
import { Button, EmptyState, ErrorState, IndexNo, PageHeader, Skeleton, TypeLabel } from '@/components/ui';
import { Link } from 'react-router-dom';
export default function Trash() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['trash'],
    queryFn: async () => {
      const cutoff = new Date(Date.now() - 30 * 86400000).toISOString();
      const { data, error } = await supabase
        .from('documents')
        .select('*')
        .not('deleted_at', 'is', null)
        .gte('deleted_at', cutoff)
        .order('deleted_at', { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const restore = useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.rpc('restore_from_trash', { p_document_id: id });
      if (error) throw rpcError(error);
    },
    onSuccess: () => {
      toast.success('Restored');
      for (const k of ['trash', 'documents', 'dashboard']) qc.invalidateQueries({ queryKey: [k] });
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <>
      <PageHeader
        title="Trash"
        description="Deleted documents stay here for 30 days, then drop out of reach."
      />
      {q.isLoading ? (
        <div className="space-y-3">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : q.data.length === 0 ? (
        <EmptyState
          icon="trash"
          title="Trash is empty"
          body="Documents you delete will wait here in case you change your mind."
        />
      ) : (
        <ul className="space-y-3">
          {q.data.map((d) => {
            const left = daysLeftInTrash(d.deleted_at);
            return (
              <li key={d.id} className="card-edge flex flex-wrap items-center gap-4 p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-3">
                    <IndexNo value={d.index_no} />
                    <TypeLabel type={d.doc_type} />
                  </div>
                  <Link
                    to={`/documents/${d.id}`}
                    className="block truncate text-[17px] font-bold hover:underline"
                  >
                    {d.title || 'Untitled document'}
                  </Link>
                  <p className="text-[13px] text-steel">Deleted {fmtDate(d.deleted_at)}</p>
                </div>
                <div className="w-32">
                  <p className={`text-[15px] font-bold ${left <= 5 ? 'text-bad' : ''}`}>
                    {left} {left === 1 ? 'day' : 'days'} left
                  </p>
                  <div className="mt-1 h-1.5 rounded-full bg-rule">
                    <div
                      className={`h-full rounded-full ${left <= 5 ? 'bg-bad' : 'bg-steel'}`}
                      style={{ width: `${(left / 30) * 100}%` }}
                    />
                  </div>
                </div>
                <Button
                  icon="restore"
                  loading={restore.isPending && restore.variables === d.id}
                  onClick={() => restore.mutate(d.id)}
                >
                  Restore
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
