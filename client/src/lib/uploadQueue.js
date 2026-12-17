// Upload & AI extraction queue lives outside NewDocument so navigating away
// and coming back keeps in-flight progress, index numbers, and Retry buttons.
import { useSyncExternalStore } from 'react';
import { supabase } from './supabase';
import { callFunction, captureFile, DuplicateUploadError, UploadRejectedError } from './api';

const CONCURRENCY = 3;

let state = {
  items: [],
  pages: [],
  pdfName: '',
};

let currentUserId = null;
let qc = null;
const activeIds = new Set();
const listeners = new Set();

function emit() {
  listeners.forEach((notify) => notify());
}

function setState(patch) {
  state = { ...state, ...patch };
  emit();
}

function updateItem(id, patch) {
  state = {
    ...state,
    items: state.items.map((it) => (it.id === id ? { ...it, ...patch } : it)),
  };
  emit();
}

function invalidateLists(documentId) {
  if (!qc) return;
  qc.invalidateQueries({ queryKey: ['documents'] });
  qc.invalidateQueries({ queryKey: ['dashboard'] });
  if (documentId) {
    qc.invalidateQueries({ queryKey: ['document', documentId] });
    qc.invalidateQueries({ queryKey: ['versions', documentId] });
    qc.invalidateQueries({ queryKey: ['activity', documentId] });
  }
}

function waitForHashRelease(otherId) {
  return new Promise((resolve) => {
    const check = () => {
      const other = state.items.find((it) => it.id === otherId);
      if (!other || !other.hashClaimed) {
        listeners.delete(check);
        resolve();
      }
    };
    listeners.add(check);
    check();
  });
}

async function claimBatchHash(itemId, hash) {
  updateItem(itemId, { fileHash: hash });
  while (true) {
    const match = state.items.find(
      (it) =>
        it.id !== itemId &&
        it.fileHash === hash &&
        (it.hashClaimed ||
          (it.stage === 'done' && it.documentId) ||
          (it.stage === 'duplicate' && it.duplicate)),
    );
    if (!match) {
      updateItem(itemId, { fileHash: hash, hashClaimed: true });
      return;
    }
    if (match.hashClaimed) {
      await waitForHashRelease(match.id);
      continue;
    }
    if (match.stage === 'duplicate' && match.duplicate) {
      throw new DuplicateUploadError(match.duplicate);
    }
    if (match.stage === 'done' && match.documentId) {
      throw new DuplicateUploadError({
        id: match.documentId,
        index_no: match.indexNo,
        title: match.name,
        created_at: match.createdAt ?? new Date().toISOString(),
        can_edit: true,
      });
    }
  }
}

// Reset queue on logout or user switch so one user never sees another's files.
supabase.auth.onAuthStateChange((_event, session) => {
  const id = session?.user?.id ?? null;
  if (id === currentUserId) return;
  currentUserId = id;
  for (const it of state.items) {
    if (it.previewUrl) URL.revokeObjectURL(it.previewUrl);
  }
  for (const p of state.pages) {
    if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
  }
  activeIds.clear();
  setState({ items: [], pages: [], pdfName: '' });
});

async function processItem(item) {
  try {
    if (item.errorKind === 'ai' && item.documentId && item.versionId) {
      updateItem(item.id, { stage: 'reading', error: null, errorKind: null });
      await callFunction('process-document', {
        document_id: item.documentId,
        version_id: item.versionId,
      });
      updateItem(item.id, { stage: 'done' });
      invalidateLists(item.documentId);
      return;
    }

    updateItem(item.id, { stage: 'preparing', pct: 0, error: null, errorKind: null, duplicate: null });
    const res = await captureFile({
      file: item.file,
      source: item.source,
      companyId: item.companyId,
      userId: item.userId,
      documentId: item.targetDocumentId ?? undefined,
      indexNo: item.targetIndexNo ?? undefined,
      beforeCreate: item.targetDocumentId ? undefined : (hash) => claimBatchHash(item.id, hash),
      onCreated: ({ documentId, indexNo }) => updateItem(item.id, { documentId, indexNo }),
      onStage: (stage) => updateItem(item.id, { stage }),
      onProgress: (pct) => updateItem(item.id, { pct }),
    });

    invalidateLists(item.targetDocumentId ?? res.documentId);

    if (res.rejected) {
      updateItem(item.id, {
        stage: 'rejected',
        hashClaimed: false,
        documentId: res.documentId,
        versionId: res.versionId,
        indexNo: res.indexNo,
        error: res.rejectionReason,
        errorKind: 'rejected',
      });
    } else if (res.aiError) {
      updateItem(item.id, {
        stage: 'error',
        hashClaimed: false,
        documentId: res.documentId,
        versionId: res.versionId,
        indexNo: res.indexNo,
        error: `Saved, but AI reading failed: ${res.aiError}`,
        errorKind: 'ai',
      });
    } else {
      updateItem(item.id, {
        stage: 'done',
        hashClaimed: false,
        createdAt: new Date().toISOString(),
        documentId: res.documentId,
        versionId: res.versionId,
        indexNo: res.indexNo,
      });
    }
  } catch (e) {
    if (e instanceof DuplicateUploadError) {
      updateItem(item.id, {
        stage: 'duplicate',
        hashClaimed: false,
        duplicate: e.duplicate,
        error: null,
        errorKind: 'duplicate',
      });
      return;
    }
    if (e instanceof UploadRejectedError) {
      updateItem(item.id, {
        stage: 'rejected',
        hashClaimed: false,
        error: e.message,
        errorKind: 'rejected',
      });
      return;
    }
    updateItem(item.id, {
      stage: 'error',
      hashClaimed: false,
      error: e.message || 'Upload failed',
      errorKind: item.errorKind === 'ai' ? 'ai' : 'upload',
    });
  }
}

function pumpQueue() {
  while (activeIds.size < CONCURRENCY) {
    const next = state.items.find((it) => it.stage === 'queued' && !activeIds.has(it.id));
    if (!next) break;
    activeIds.add(next.id);
    processItem(next).finally(() => {
      activeIds.delete(next.id);
      pumpQueue();
    });
  }
}

export function enqueueFiles(fileList, source, { companyId, userId, queryClient }) {
  const files = Array.from(fileList || []).filter(Boolean);
  if (!files.length) return;
  if (queryClient) qc = queryClient;

  const added = files.map((file) => ({
    id: crypto.randomUUID(),
    file,
    source,
    companyId,
    userId,
    name: file.name || 'scan',
    size: file.size,
    previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
    stage: 'queued',
    pct: 0,
    documentId: null,
    versionId: null,
    indexNo: null,
    fileHash: null,
    hashClaimed: false,
    duplicate: null,
    targetDocumentId: null,
    targetIndexNo: null,
    error: null,
    errorKind: null,
  }));

  setState({ items: [...state.items, ...added] });
  pumpQueue();
}

export function retryItem(id, queryClient) {
  if (queryClient) qc = queryClient;
  const target = state.items.find((it) => it.id === id);
  if (!target || activeIds.has(id)) return;
  updateItem(id, { stage: 'queued', error: null });
  pumpQueue();
}

export function replaceItem(id, file, queryClient) {
  if (!file) return;
  if (queryClient) qc = queryClient;
  const target = state.items.find((it) => it.id === id);
  if (!target || activeIds.has(id)) return;
  if (target.previewUrl) URL.revokeObjectURL(target.previewUrl);
  updateItem(id, {
    file,
    name: file.name || 'scan',
    size: file.size,
    previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
    stage: 'queued',
    pct: 0,
    documentId: null,
    versionId: null,
    indexNo: null,
    error: null,
    errorKind: null,
  });
  pumpQueue();
}

export function uploadAsNewVersion(id, queryClient) {
  if (queryClient) qc = queryClient;
  const target = state.items.find((it) => it.id === id);
  if (!target || activeIds.has(id) || !target.duplicate?.can_edit) return;
  updateItem(id, {
    stage: 'queued',
    pct: 0,
    targetDocumentId: target.duplicate.id,
    targetIndexNo: target.duplicate.index_no,
    duplicate: null,
    hashClaimed: false,
    error: null,
    errorKind: null,
  });
  pumpQueue();
}

export function skipDuplicate(id) {
  const target = state.items.find((it) => it.id === id);
  if (!target || activeIds.has(id)) return;
  if (target.previewUrl) URL.revokeObjectURL(target.previewUrl);
  setState({ items: state.items.filter((it) => it.id !== id) });
}

export function clearFinished() {
  const kept = [];
  for (const it of state.items) {
    if (it.stage === 'done' || it.stage === 'rejected' || it.stage === 'duplicate') {
      if (it.previewUrl) URL.revokeObjectURL(it.previewUrl);
    } else {
      kept.push(it);
    }
  }
  setState({ items: kept });
}

export function addStagedPages(newPages) {
  if (!newPages.length) return;
  setState({ pages: [...state.pages, ...newPages] });
}

export function moveStagedPage(idx, dir) {
  const target = idx + dir;
  if (target < 0 || target >= state.pages.length) return;
  const next = [...state.pages];
  [next[idx], next[target]] = [next[target], next[idx]];
  setState({ pages: next });
}

export function removeStagedPage(id) {
  const removed = state.pages.find((p) => p.id === id);
  if (removed?.previewUrl) URL.revokeObjectURL(removed.previewUrl);
  setState({ pages: state.pages.filter((p) => p.id !== id) });
}

export function clearStagedPages() {
  for (const p of state.pages) {
    if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
  }
  setState({ pages: [], pdfName: '' });
}

export function setStagedPdfName(pdfName) {
  setState({ pdfName });
}

export function getQueueSnapshot() {
  return state;
}

export function useUploadQueue() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
}
