import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { rpcError } from '@/lib/api';
import { useMe } from '@/hooks/useAuth';
import { fmtDate, fmtMoney, personName, typeLabel } from '@/lib/format';
import {
  Button,
  EmptyState,
  ErrorState,
  IndexNo,
  Modal,
  PageHeader,
  Skeleton,
  Textarea,
} from '@/components/ui';
export default function Review() {
  const { me, isAdmin } = useMe();
  const qc = useQueryClient();
  const [target, setTarget] = useState(null);
  const [comment, setComment] = useState('');
  const q = useQuery({
    queryKey: ['review', me.id],
    queryFn: async () => {
      let req = supabase
        .from('documents')
        .select(
          `*, owner:profiles!documents_owner_id_fkey(full_name, email), reviewer:profiles!documents_reviewer_id_fkey(full_name, email)`,
        )
        .eq('status', 'pending')
        .is('deleted_at', null)
        .order('updated_at');
      if (!isAdmin) req = req.eq('reviewer_id', me.id);
      const { data, error } = await req;
      if (error) throw error;
      return data;
    },
  });
  const decide = useMutation({
    mutationFn: async () => {
      if (!target) return;
      const { error } = await supabase.rpc('review_document', {
        p_document_id: target.doc.id,
        p_decision: target.decision,
        p_comment: comment.trim() || null,
      });
      if (error) throw rpcError(error);
    },
    onSuccess: () => {
      toast.success(target?.decision === 'approved' ? 'Approved' : 'Rejected');
      setTarget(null);
      setComment('');
      for (const k of ['review', 'dashboard', 'documents']) qc.invalidateQueries({ queryKey: [k] });
    },
    onError: (e) => toast.error(e.message),
  });
  const needComment = target?.decision === 'rejected' && !comment.trim();
  return (
    <>
      <PageHeader
        title="Review queue"
        description={
          isAdmin ? 'Every document waiting for a decision in your company.' : 'Documents assigned to you.'
        }
      />

      {q.isLoading ? (
        <div className="space-y-3">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : q.data.length === 0 ? (
        <EmptyState
          icon="stamp"
          title="You're all caught up"
          body="When someone submits a document to you, it will wait here for your decision."
        />
      ) : (
        <ul className="space-y-4">
          {q.data.map((d) => (
            <li key={d.id} className="card-edge">
              <div className="flex items-center justify-between px-4 pb-1.5 pt-3">
                <span className="text-[13px] font-bold text-steel">{typeLabel(d.doc_type)}</span>
                <IndexNo value={d.index_no} />
              </div>
              <div className="h-[2px] bg-margin/80" />
              <div className="p-4">
                <Link to={`/documents/${d.id}`} className="text-lg font-bold hover:underline">
                  {d.title || 'Untitled document'}
                </Link>
                {d.summary && <p className="mt-1 text-steel">{d.summary}</p>}
                <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-1 text-[15px]">
                  <div>
                    <dt className="inline text-steel">From </dt>
                    <dd className="inline font-bold">{personName(d.owner)}</dd>
                  </div>
                  {d.fields.vendor && (
                    <div>
                      <dt className="inline text-steel">Vendor </dt>
                      <dd className="inline font-bold">{d.fields.vendor}</dd>
                    </div>
                  )}
                  {d.fields.total_amount != null && (
                    <div>
                      <dt className="inline text-steel">Total </dt>
                      <dd className="inline font-bold">
                        {fmtMoney(d.fields.total_amount, d.fields.currency)}
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt className="inline text-steel">Submitted </dt>
                    <dd className="inline">{fmtDate(d.updated_at)}</dd>
                  </div>
                  {isAdmin && d.reviewer_id !== me.id && (
                    <div>
                      <dt className="inline text-steel">Assigned to </dt>
                      <dd className="inline">{personName(d.reviewer)}</dd>
                    </div>
                  )}
                </dl>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    variant="primary"
                    icon="check"
                    onClick={() => {
                      setComment('');
                      setTarget({ doc: d, decision: 'approved' });
                    }}
                  >
                    Approve
                  </Button>
                  <Button
                    variant="danger"
                    icon="x"
                    onClick={() => {
                      setComment('');
                      setTarget({ doc: d, decision: 'rejected' });
                    }}
                  >
                    Reject
                  </Button>
                  <Link
                    to={`/documents/${d.id}`}
                    className="inline-flex h-10 items-center px-2 font-bold text-cabinet hover:underline"
                  >
                    Open document
                  </Link>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={!!target}
        onClose={() => setTarget(null)}
        title={target?.decision === 'approved' ? 'Approve this document?' : 'Reject this document?'}
        footer={
          <>
            <Button onClick={() => setTarget(null)}>Cancel</Button>
            <Button
              variant={target?.decision === 'approved' ? 'primary' : 'danger'}
              loading={decide.isPending}
              disabled={needComment}
              onClick={() => decide.mutate()}
            >
              {target?.decision === 'approved' ? 'Approve' : 'Reject'}
            </Button>
          </>
        }
      >
        <p className="mb-3 font-bold">{target?.doc.title || target?.doc.index_no}</p>
        <Textarea
          rows={3}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={1900}
          aria-label="Comment"
          placeholder={
            target?.decision === 'rejected'
              ? 'Say what needs to change (required)'
              : 'Add a comment (optional)'
          }
        />
      </Modal>
    </>
  );
}
