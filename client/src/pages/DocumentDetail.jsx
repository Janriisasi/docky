import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useMe } from '@/hooks/useAuth';
import { supabase } from '@/lib/supabase';
import { rpcError } from '@/lib/api';
import { signedUrl } from '@/lib/files';
import { fmtDate } from '@/lib/format';
import { DocumentPreview } from '@/components/DocumentPreview';
import { Icon } from '@/components/Icon';
import {
  Button,
  EmptyState,
  ErrorState,
  IndexNo,
  Modal,
  PageLoader,
  ProcessingBadge,
  StatusBadge,
  Tabs,
  TypeLabel,
} from '@/components/ui';
import { DetailsTab } from '@/components/detail/DetailsTab';
import { VersionsTab } from '@/components/detail/VersionsTab';
import { ActivityTab } from '@/components/detail/ActivityTab';
import { CommentsTab } from '@/components/detail/CommentsTab';
import { ShareTab } from '@/components/detail/ShareTab';
import { AskTab } from '@/components/detail/AskTab';
export default function DocumentDetail() {
  const { id = '' } = useParams();
  const { me, isAdmin } = useMe();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [tab, setTab] = useState('details');
  const [previewVersion, setPreviewVersion] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showPreviewMobile, setShowPreviewMobile] = useState(true);
  const docQ = useQuery({
    queryKey: ['document', id],
    // Poll while the AI is working so the fields appear on their own.
    refetchInterval: (q) =>
      ['queued', 'processing'].includes(q.state.data?.processing_status ?? '') ? 2500 : false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('documents')
        .select(
          `*,
          owner:profiles!documents_owner_id_fkey(full_name, email),
          reviewer:profiles!documents_reviewer_id_fkey(full_name, email),
          current_version:document_versions!documents_current_version_fk(*)`,
        )
        .eq('id', id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const doc = docQ.data;
  // Record the view exactly once per visit (StrictMode double-invokes effects in dev).
  const logged = useRef(null);
  useEffect(() => {
    if (!doc || logged.current === doc.id) return;
    logged.current = doc.id;
    supabase
      .rpc('log_document_view', { p_document_id: doc.id })
      .then(() => qc.invalidateQueries({ queryKey: ['activity', doc.id] }));
  }, [doc?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setPreviewVersion(null), [doc?.current_version_id]);
  const sharesQ = useQuery({
    queryKey: ['shares', id],
    enabled: !!doc,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('document_shares')
        .select('permission, user_id')
        .eq('document_id', id);
      if (error) throw error;
      return data;
    },
  });
  if (docQ.isLoading) return <PageLoader label="Opening document" />;
  if (docQ.error) return <ErrorState error={docQ.error} onRetry={() => docQ.refetch()} />;
  if (!doc) {
    return (
      <EmptyState
        icon="lock"
        title="This document isn't available"
        body="It may have been deleted, or it hasn't been shared with you."
        action={<Button onClick={() => navigate('/documents')}>Back to documents</Button>}
      />
    );
  }
  const isOwner = doc.owner_id === me.id;
  const canManage = isAdmin || isOwner;
  const shareEdit = sharesQ.data?.some((s) => s.user_id === me.id && s.permission === 'edit');
  const canEdit = !doc.deleted_at && (canManage || !!shareEdit);
  const shownVersion = previewVersion ?? doc.current_version ?? null;
  const download = async () => {
    if (!shownVersion) return;
    try {
      const url = await signedUrl(shownVersion.storage_path, shownVersion.file_name);
      const a = document.createElement('a');
      a.href = url;
      a.download = shownVersion.file_name;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      await supabase.rpc('log_document_download', { p_document_id: doc.id, p_version_id: shownVersion.id });
      qc.invalidateQueries({ queryKey: ['activity', doc.id] });
    } catch (e) {
      toast.error(e.message);
    }
  };
  const remove = async () => {
    setDeleting(true);
    const { error } = await supabase.rpc('soft_delete_document', { p_document_id: doc.id });
    setDeleting(false);
    if (error) return toast.error(rpcError(error).message);
    toast.success('Moved to Trash. You have 30 days to restore it.');
    qc.invalidateQueries({ queryKey: ['documents'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    navigate('/documents', { replace: true });
  };
  const props = { doc, me, canEdit, canManage };
  return (
    <div>
      <button
        onClick={() => navigate(-1)}
        className="mb-3 inline-flex items-center gap-1 text-sm text-steel hover:text-ink"
      >
        <Icon name="arrowLeft" size={16} /> Back
      </button>

      <header className="mb-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <IndexNo value={doc.index_no} className="text-[15px]" />
          <TypeLabel type={doc.doc_type} />
          <StatusBadge status={doc.status} />
          <ProcessingBadge status={doc.processing_status} />
          {doc.needs_review && doc.processing_status !== 'rejected' && (
            <span className="inline-flex items-center gap-1 rounded-sm border border-warn/40 px-2 py-0.5 text-[13px] font-bold text-warn">
              Needs review
            </span>
          )}
          {doc.deleted_at && <span className="text-[13px] font-bold text-bad">In Trash</span>}
        </div>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
          <h1 className="min-w-0 flex-1 break-words text-[1.75rem] font-extrabold leading-tight tracking-[-0.015em] sm:text-[2.125rem]">
            {doc.title || doc.current_version?.file_name || 'Untitled document'}
          </h1>
          <div className="flex gap-2">
            <Button icon="download" onClick={download} disabled={!shownVersion}>
              Download
            </Button>
            {canManage && !doc.deleted_at && (
              <Button variant="danger" icon="trash" onClick={() => setConfirmDelete(true)}>
                Delete
              </Button>
            )}
          </div>
        </div>
        <p className="mt-1 text-steel">
          Added by {doc.owner?.full_name || doc.owner?.email} on {fmtDate(doc.created_at)}
        </p>
      </header>

      {doc.processing_status === 'rejected' && (
        <div
          className="card-edge mb-6 flex flex-wrap items-center justify-between gap-3 border-l-[3px] border-l-bad p-4"
          role="alert"
        >
          <div className="min-w-0 flex-1">
            <p className="font-bold text-bad">This file was not accepted as a readable document</p>
            {doc.rejection_reason && <p className="mt-1 text-[15px] text-steel">{doc.rejection_reason}</p>}
          </div>
          {canManage && !doc.deleted_at && (
            <Button variant="danger" size="sm" icon="trash" onClick={() => setConfirmDelete(true)}>
              Delete
            </Button>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start">
        {/* Preview sits on a "light table" so pale scans stay legible in dark mode too */}
        <section aria-label="Document preview" className="lg:sticky lg:top-24">
          <div className="mb-2 flex items-center justify-between lg:hidden">
            <p className="font-bold">Preview</p>
            <button
              onClick={() => setShowPreviewMobile((s) => !s)}
              className="text-sm font-bold text-cabinet"
            >
              {showPreviewMobile ? 'Hide' : 'Show'}
            </button>
          </div>
          <div className={showPreviewMobile ? '' : 'hidden lg:block'}>
            <div className="max-h-[70vh] overflow-auto rounded-card border border-rule bg-ink/[0.07] p-3 sm:p-5 lg:max-h-[calc(100dvh-9rem)]">
              {shownVersion ? (
                <DocumentPreview version={shownVersion} />
              ) : (
                <p className="py-16 text-center text-steel">No file has been attached to this document.</p>
              )}
            </div>
            {previewVersion && previewVersion.id !== doc.current_version_id && (
              <p className="mt-2 flex items-center justify-between gap-3 rounded bg-warn/10 px-3 py-2 text-[15px] text-warn">
                <span>Previewing version {previewVersion.version_no}, not the current one.</span>
                <button className="font-bold underline" onClick={() => setPreviewVersion(null)}>
                  Back to current
                </button>
              </p>
            )}
          </div>
        </section>

        <section aria-label="Document details" className="min-w-0">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'details', label: 'Details', icon: 'files' },
              { id: 'versions', label: 'Versions', icon: 'restore', count: doc.current_version?.version_no },
              { id: 'activity', label: 'Activity', icon: 'clock' },
              { id: 'comments', label: 'Comments', icon: 'comment' },
              { id: 'share', label: 'Share', icon: 'share', count: sharesQ.data?.length },
              { id: 'ask', label: 'Ask AI', icon: 'ask' },
            ]}
          />
          <div className="pt-5">
            {tab === 'details' && <DetailsTab {...props} />}
            {tab === 'versions' && (
              <VersionsTab
                {...props}
                onPreview={(v) => {
                  setPreviewVersion(v);
                  setShowPreviewMobile(true);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                previewId={shownVersion?.id}
              />
            )}
            {tab === 'activity' && <ActivityTab docId={doc.id} />}
            {tab === 'comments' && <CommentsTab {...props} />}
            {tab === 'share' && <ShareTab {...props} />}
            {tab === 'ask' && <AskTab {...props} />}
          </div>
        </section>
      </div>

      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Move to Trash?"
        footer={
          <>
            <Button onClick={() => setConfirmDelete(false)}>Keep it</Button>
            <Button variant="danger" loading={deleting} onClick={remove}>
              Move to Trash
            </Button>
          </>
        }
      >
        <p>
          {doc.index_no} will disappear from search and shared lists. You can restore it from Trash for 30
          days.
        </p>
      </Modal>
    </div>
  );
}
