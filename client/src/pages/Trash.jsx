import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, MoreHorizontal, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { rpcError } from '@/lib/api';
import { daysLeftInTrash, fmtDate } from '@/lib/format';
import { Button, EmptyState, ErrorState, IndexNo, PageHeader, Skeleton, Spinner, TypeLabel, cx } from '@/components/ui';

const MENU_WIDTH = 192; // w-48
const MENU_ITEM = 'flex w-full items-center gap-2 px-3 py-2 text-left text-[14px] hover:bg-rule/40';

/** Files go first: the storage policy needs the document row to still exist. */
async function purgeDocument(id) {
  const { data: versions, error: listError } = await supabase
    .from('document_versions')
    .select('storage_path')
    .eq('document_id', id);
  if (listError) throw listError;

  // Restored versions reuse the same file, so remove duplicates.
  const paths = [...new Set(versions.map((v) => v.storage_path))];
  if (paths.length) {
    const { error } = await supabase.storage.from('documents').remove(paths);
    if (error) throw error;
  }

  const { error } = await supabase.rpc('purge_document', { p_document_id: id });
  if (error) throw rpcError(error);
}

function ConfirmPurge({ label, onCancel, onConfirm }) {
  const ref = useRef(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="purge-title"
      onCancel={(e) => {
        e.preventDefault(); // Esc
        if (!deleting) onCancel();
      }}
      onClick={(e) => e.target === ref.current && !deleting && onCancel()}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-rule bg-card p-0 text-center text-ink shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <div className="p-6 sm:p-8">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-bad/15 text-bad">
          <AlertCircle size={32} aria-hidden />
        </div>
        <h2 id="purge-title" className="mt-5 text-xl font-extrabold">
          Delete permanently?
        </h2>
        <p className="mt-2 break-words text-steel">
          {label} and its files, versions and comments will be deleted. This can't be undone.
        </p>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <Button size="lg" className="!rounded-lg" disabled={deleting} onClick={onCancel}>
            Cancel
          </Button>
          <Button
            variant="danger"
            size="lg"
            className="!rounded-lg !border-bad !bg-bad !text-card hover:!bg-bad/90"
            loading={deleting}
            onClick={() => {
              setDeleting(true);
              onConfirm();
            }}
          >
            <Trash2 size={18} aria-hidden /> Delete
          </Button>
        </div>
      </div>
    </dialog>
  );
}

function TrashRow({ doc }) {
  const qc = useQueryClient();
  const [menu, setMenu] = useState(null); // screen position while open
  const [confirming, setConfirming] = useState(false);
  const dots = useRef(null);
  const panel = useRef(null);

  const refresh = () => {
    for (const k of ['trash', 'documents', 'dashboard']) qc.invalidateQueries({ queryKey: [k] });
  };

  const restore = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('restore_from_trash', { p_document_id: doc.id });
      if (error) throw rpcError(error);
    },
    onSuccess: () => {
      toast.success('Restored');
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });

  const purge = useMutation({
    mutationFn: () => purgeDocument(doc.id),
    onSuccess: () => {
      toast.success('Deleted permanently');
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });

  const busy = restore.isPending || purge.isPending;

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onDown = (e) => {
      if (!panel.current?.contains(e.target) && !dots.current?.contains(e.target)) close();
    };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      close();
      dots.current?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [menu]);

  const toggleMenu = () => {
    if (menu) return setMenu(null);
    const r = dots.current.getBoundingClientRect();
    const openUp = window.innerHeight - r.bottom < 100;
    setMenu({
      left: Math.max(8, r.right - MENU_WIDTH),
      ...(openUp ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
    });
  };

  const closeConfirm = () => {
    setConfirming(false);
    dots.current?.focus();
  };

  const title = doc.title || 'Untitled document';
  const left = daysLeftInTrash(doc.deleted_at);

  return (
    <li className="card-edge flex flex-wrap items-center gap-4 p-4">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-3">
          <IndexNo value={doc.index_no} />
          <TypeLabel type={doc.doc_type} />
        </div>
        <Link to={`/documents/${doc.id}`} className="block truncate text-[17px] font-bold hover:underline">
          {title}
        </Link>
        <p className="text-[13px] text-steel">Deleted {fmtDate(doc.deleted_at)}</p>
      </div>
      <div className="w-32">
        <p className={cx('text-[15px] font-bold', left <= 5 && 'text-bad')}>
          {left} {left === 1 ? 'day' : 'days'} left
        </p>
        <div className="mt-1 h-1.5 rounded-full bg-rule">
          <div
            className={cx('h-full rounded-full', left <= 5 ? 'bg-bad' : 'bg-steel')}
            style={{ width: `${(left / 30) * 100}%` }}
          />
        </div>
      </div>
      <button
        ref={dots}
        type="button"
        onClick={toggleMenu}
        disabled={busy}
        aria-expanded={!!menu}
        aria-label={`Options for ${title}, ${doc.index_no}`}
        className="shrink-0 rounded p-2 text-steel hover:bg-rule/40 hover:text-ink"
      >
        {busy ? <Spinner size={20} /> : <MoreHorizontal size={20} aria-hidden />}
      </button>
      {menu &&
        createPortal(
          <div
            ref={panel}
            style={menu}
            className="fixed z-50 w-48 overflow-hidden rounded border border-rule bg-card py-1 text-ink shadow-lg"
          >
            <button
              type="button"
              autoFocus
              onClick={() => {
                setMenu(null);
                restore.mutate();
              }}
              className={MENU_ITEM}
            >
              <RotateCcw size={15} aria-hidden /> Restore
            </button>
            <button
              type="button"
              onClick={() => {
                setMenu(null);
                setConfirming(true);
              }}
              className={cx(MENU_ITEM, 'text-bad')}
            >
              <Trash2 size={15} aria-hidden /> Delete permanently
            </button>
          </div>,
          document.body,
        )}
      {confirming && (
        <ConfirmPurge
          label={`“${title}” (${doc.index_no})`}
          onCancel={closeConfirm}
          onConfirm={() => purge.mutate(undefined, { onSettled: closeConfirm })}
        />
      )}
    </li>
  );
}

export default function Trash() {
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
          {q.data.map((d) => (
            <TrashRow key={d.id} doc={d} />
          ))}
        </ul>
      )}
    </>
  );
}