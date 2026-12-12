import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { rpcError } from '@/lib/api';
import { useMe } from '@/hooks/useAuth';
import { useReviewers } from '@/hooks/useMembers';
import { personName } from '@/lib/format';
import { Icon } from '../Icon';
import { Button, Select, StatusBadge, Textarea } from '../ui';
/** Submit-for-review (owner/admin) and approve/reject (assigned reviewer/admin). */
export function ReviewControls({ doc, reviewerOnly }) {
  const { me, isAdmin } = useMe();
  const qc = useQueryClient();
  const reviewers = useReviewers();
  const [reviewerId, setReviewerId] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(null);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['document', doc.id] });
    qc.invalidateQueries({ queryKey: ['activity', doc.id] });
    qc.invalidateQueries({ queryKey: ['comments', doc.id] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['review'] });
    qc.invalidateQueries({ queryKey: ['documents'] });
  };
  const submit = async () => {
    if (!reviewerId) return toast.error('Choose who should review this document');
    setBusy('submit');
    const { error } = await supabase.rpc('submit_for_review', {
      p_document_id: doc.id,
      p_reviewer_id: reviewerId,
    });
    setBusy(null);
    if (error) return toast.error(rpcError(error).message);
    toast.success('Submitted for review');
    refresh();
  };
  const decide = async (decision) => {
    if (decision === 'rejected' && !comment.trim())
      return toast.error('Say why you are rejecting, so the owner knows what to fix');
    setBusy(decision);
    const { error } = await supabase.rpc('review_document', {
      p_document_id: doc.id,
      p_decision: decision,
      p_comment: comment || null,
    });
    setBusy(null);
    if (error) return toast.error(rpcError(error).message);
    toast.success(decision === 'approved' ? 'Approved' : 'Rejected');
    setComment('');
    refresh();
  };
  const canDecide = doc.status === 'pending' && (isAdmin || doc.reviewer_id === me.id);
  if (reviewerOnly && !canDecide) return null;
  return (
    <div className="card-edge border-t-[3px] border-t-margin p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-bold">
          <Icon name="stamp" size={19} /> Review
        </p>
        <StatusBadge status={doc.status} />
      </div>

      {doc.status === 'pending' && (
        <p className="mt-2 text-steel">
          Waiting for {doc.reviewer_id === me.id ? 'you' : personName(doc.reviewer, 'a reviewer')} to approve
          or reject.
        </p>
      )}
      {doc.status === 'approved' && <p className="mt-2 text-steel">This document was approved.</p>}
      {doc.status === 'rejected' && (
        <p className="mt-2 text-steel">
          This document was rejected. Check the comments, fix it, then submit it again.
        </p>
      )}
      {doc.status === 'draft' && !reviewerOnly && (
        <p className="mt-2 text-steel">Draft. Submit it when it's ready for someone to approve.</p>
      )}

      {canDecide && (
        <div className="mt-3 space-y-3">
          <Textarea
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Comment (required when rejecting)"
            aria-label="Review comment"
            maxLength={1900}
          />
          <div className="flex gap-2">
            <Button
              variant="primary"
              icon="check"
              loading={busy === 'approved'}
              onClick={() => decide('approved')}
            >
              Approve
            </Button>
            <Button
              variant="danger"
              icon="x"
              loading={busy === 'rejected'}
              onClick={() => decide('rejected')}
            >
              Reject
            </Button>
          </div>
        </div>
      )}

      {!reviewerOnly && doc.status !== 'pending' && (
        <div className="mt-3 flex flex-wrap gap-2">
          <div className="min-w-[12rem] flex-1">
            <Select aria-label="Reviewer" value={reviewerId} onChange={(e) => setReviewerId(e.target.value)}>
              <option value="">Choose a reviewer…</option>
              {reviewers.data
                ?.filter((r) => r.id !== doc.owner_id)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.full_name || r.email} ({r.role})
                  </option>
                ))}
            </Select>
          </div>
          <Button
            variant="primary"
            loading={busy === 'submit'}
            onClick={submit}
            disabled={!doc.current_version_id}
          >
            {doc.status === 'draft' ? 'Submit for review' : 'Submit again'}
          </Button>
        </div>
      )}
    </div>
  );
}
