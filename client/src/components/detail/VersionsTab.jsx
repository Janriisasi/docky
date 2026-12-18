import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { captureFile, IdenticalVersionError, rpcError } from '@/lib/api';
import { ACCEPT, signedUrl } from '@/lib/files';
import { fmtBytes, fmtDateTime, personName } from '@/lib/format';
import { Icon } from '../Icon';
import { Button, EmptyState, ErrorState, Modal, Skeleton, cx } from '../ui';
const STAGE_TEXT = {
  preparing: 'Preparing…',
  checking: 'Checking photo…',
  uploading: 'Uploading…',
  reading: 'AI is reading the new version…',
  done: 'Done',
  rejected: 'Not accepted',
};
export function VersionsTab({ doc, me, canEdit, onPreview, previewId }) {
  const qc = useQueryClient();
  const input = useRef(null);
  const [stage, setStage] = useState(null);
  const [pct, setPct] = useState(0);
  const [restoring, setRestoring] = useState(null);
  const versions = useQuery({
    queryKey: ['versions', doc.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('document_versions')
        .select('*, uploader:profiles!document_versions_uploaded_by_fkey(full_name, email)')
        .eq('document_id', doc.id)
        .order('version_no', { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const refresh = () => {
    for (const k of [['document', doc.id], ['versions', doc.id], ['activity', doc.id], ['documents']])
      qc.invalidateQueries({ queryKey: k });
  };
  const upload = async (file) => {
    if (!file) return;
    setStage('preparing');
    setPct(0);
    try {
      const res = await captureFile({
        file,
        source: 'upload',
        companyId: me.company_id,
        userId: me.id,
        documentId: doc.id,
        nextVersionNo: (versions.data?.[0]?.version_no ?? 0) + 1,
        onStage: setStage,
        onProgress: setPct,
      });
      if (res.rejected) {
        toast.error(res.rejectionReason || 'This file was not accepted as a readable document.');
      } else if (res.aiError) {
        toast.warning(`New version saved, but AI reading failed: ${res.aiError}`, { duration: 15000 });
      } else {
        toast.success('New version added');
      }
    } catch (e) {
      if (e instanceof IdenticalVersionError) toast.warning(e.message);
      else toast.error(e.message);
    } finally {
      setStage(null);
      refresh();
    }
  };
  const restore = useMutation({
    mutationFn: async (v) => {
      const { error } = await supabase.rpc('restore_version', { p_document_id: doc.id, p_version_id: v.id });
      if (error) throw rpcError(error);
    },
    onSuccess: () => {
      toast.success('Version restored as a new version');
      setRestoring(null);
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });
  const download = async (v) => {
    try {
      const url = await signedUrl(v.storage_path, v.file_name);
      const a = document.createElement('a');
      a.href = url;
      a.download = v.file_name;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      await supabase.rpc('log_document_download', { p_document_id: doc.id, p_version_id: v.id });
      qc.invalidateQueries({ queryKey: ['activity', doc.id] });
    } catch (e) {
      toast.error(e.message);
    }
  };
  const nextNo = (versions.data?.[0]?.version_no ?? 0) + 1;
  return (
    <div className="space-y-4">
      {canEdit && (
        <div className="card-edge flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <p className="font-bold">Upload a new version</p>
            <p className="text-[15px] text-steel">Earlier versions are kept. Nothing is overwritten.</p>
          </div>
          <Button variant="primary" icon="upload" loading={!!stage} onClick={() => input.current?.click()}>
            {stage ? `${STAGE_TEXT[stage]}${stage === 'uploading' ? ` ${pct}%` : ''}` : 'Choose file'}
          </Button>
          <input
            ref={input}
            type="file"
            accept={ACCEPT}
            className="hidden"
            onChange={(e) => {
              upload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
      )}

      {versions.isLoading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      ) : versions.error ? (
        <ErrorState error={versions.error} onRetry={() => versions.refetch()} />
      ) : versions.data.length === 0 ? (
        <EmptyState icon="restore" title="No versions yet" body="The first upload becomes version 1." />
      ) : (
        <ol className="space-y-3">
          {versions.data.map((v) => {
            const current = v.id === doc.current_version_id;
            const restoredFrom = v.restored_from_version_id
              ? versions.data.find((x) => x.id === v.restored_from_version_id)
              : null;
            return (
              <li key={v.id} className={cx('card-edge p-4', current && 'border-l-[3px] border-l-cabinet')}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[15px] font-bold">v{v.version_no}</span>
                      {current && (
                        <span className="rounded-sm bg-cabinet/10 px-1.5 text-[13px] font-bold text-cabinet">
                          Current
                        </span>
                      )}
                      {restoredFrom && (
                        <span className="inline-flex items-center gap-1 text-[13px] font-bold text-margin">
                          <Icon name="restore" size={13} /> Restored from v{restoredFrom.version_no}
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 break-all text-[15px]">{v.file_name}</p>
                    <p className="text-[13px] text-steel">
                      {personName(v.uploader, 'Unknown')}, {fmtDateTime(v.created_at)},{' '}
                      {fmtBytes(v.size_bytes)}
                    </p>
                    {v.note && <p className="mt-1 text-[14px] text-steel">{v.note}</p>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      size="sm"
                      icon="eye"
                      variant={previewId === v.id ? 'primary' : 'secondary'}
                      onClick={() => onPreview(v)}
                    >
                      Preview
                    </Button>
                    <Button size="sm" icon="download" onClick={() => download(v)}>
                      Download
                    </Button>
                    {canEdit && !current && (
                      <Button size="sm" icon="restore" onClick={() => setRestoring(v)}>
                        Restore
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <Modal
        open={!!restoring}
        onClose={() => setRestoring(null)}
        title={`Restore version ${restoring?.version_no}?`}
        footer={
          <>
            <Button onClick={() => setRestoring(null)}>Cancel</Button>
            <Button
              variant="primary"
              icon="restore"
              loading={restore.isPending}
              onClick={() => restoring && restore.mutate(restoring)}
            >
              Restore as v{nextNo}
            </Button>
          </>
        }
      >
        <p>
          This adds version {nextNo} using the file from version {restoring?.version_no}. The versions in
          between stay in the list, and the restore is recorded in Activity.
        </p>
      </Modal>
    </div>
  );
}