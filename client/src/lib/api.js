import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { extForMime, prepareFile, uploadWithProgress, validateFile } from './files';
import { checkImageQuality, REJECTION_MESSAGES } from './uploadChecks';

export class UploadRejectedError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'UploadRejectedError';
    this.code = code;
  }
}

export class DuplicateUploadError extends Error {
  constructor(duplicate) {
    super(`Already uploaded as ${duplicate.index_no}`);
    this.name = 'DuplicateUploadError';
    this.duplicate = duplicate;
  }
}

/** The file matches the document's current version, so nothing was uploaded. */
export class IdenticalVersionError extends Error {
  constructor(message) {
    super(message);
    this.name = 'IdenticalVersionError';
  }
}

const identicalMessage = (versionNo) =>
  `This file is identical to the current version (v${versionNo}). Nothing was uploaded.`;

/**
 * Compares the file's hash with the CURRENT version of this document (read fresh, not from the
 * screen, so a version added by someone else a moment ago still counts). Older versions never
 * block: restoring or re-uploading an earlier file is legitimate. The database enforces the same
 * rule, so if this lookup fails we let the upload continue and the database decides.
 */
async function assertNotIdenticalToCurrent(documentId, fileHash) {
  const { data, error } = await supabase
    .from('documents')
    .select('current_version:document_versions!documents_current_version_fk(version_no, file_hash)')
    .eq('id', documentId)
    .maybeSingle();
  if (error) return;
  const cur = data?.current_version;
  if (cur?.file_hash && cur.file_hash === fileHash) {
    throw new IdenticalVersionError(identicalMessage(cur.version_no));
  }
}

export async function computeFileHash(file) {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Could not read compressed image.'));
    reader.readAsDataURL(file);
  });
}
/** Invoke an Edge Function and surface its JSON `error` message on failure. */
export async function callFunction(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const payload = await error.context.json().catch(() => null);
      throw new Error(payload?.error ?? error.message);
    }
    throw new Error(error.message);
  }
  return data;
}
/** Turns Postgres RPC errors into readable messages. */
export function rpcError(e) {
  return new Error(e?.message?.replace(/^.*?ERROR:\s*/, '') || 'Something went wrong');
}
/**
 * Layer 2 (images only): compresses and sends to `check-upload` Edge Function.
 * Throws UploadRejectedError if not a document or illegible.
 */
export async function checkImageUpload(file, { preparedFile } = {}) {
  if (!file?.type?.startsWith('image/')) {
    return { needsReview: false, preparedFile: file };
  }
  const prepared = preparedFile ?? (await prepareFile(file));
  if (prepared.size > 10 * 1024 * 1024) {
    throw new Error('This file is still over 10 MB after compression.');
  }
  const base64 = await fileToBase64(prepared);
  const check = await callFunction('check-upload', {
    image: base64,
    mime_type: prepared.type,
    file_name: file.name || prepared.name,
  });
  if (!check?.is_document) {
    throw new UploadRejectedError(REJECTION_MESSAGES.not_document, 'not_document');
  }
  if (check.legibility === 'poor') {
    throw new UploadRejectedError(REJECTION_MESSAGES.blurry, 'blurry');
  }
  return { needsReview: check.legibility === 'partial', preparedFile: prepared };
}
/**
 * Upload pipeline shared by "new document" and "new version":
 * validate → layer 1 → compress → layer 2 → (create doc) → upload to Storage → version row → AI.
 */
export async function captureFile(opts) {
  const invalid = validateFile(opts.file);
  if (invalid) throw new Error(invalid);
  opts.onStage('preparing');
  // Hash the original bytes before any image compression.
  const fileHash = opts.fileHash ?? (await computeFileHash(opts.file));
  // New version of an existing document: stop here if it is the same file, before any
  // compression, AI check or upload is spent on it.
  if (opts.documentId) await assertNotIdenticalToCurrent(opts.documentId, fileHash);
  if (opts.file.type.startsWith('image/')) {
    const l1 = await checkImageQuality(opts.file);
    if (!l1.ok) throw new UploadRejectedError(l1.message, l1.code);
  }
  const file = await prepareFile(opts.file);
  if (file.size > 10 * 1024 * 1024) throw new Error('This file is still over 10 MB after compression.');
  let needsReview = false;
  if (file.type.startsWith('image/')) {
    opts.onStage('checking');
    const l2 = await checkImageUpload(opts.file, { preparedFile: file });
    needsReview = l2.needsReview;
  }
  let documentId = opts.documentId;
  let indexNo = opts.indexNo ?? null;
  let createdHere = false;
  if (!documentId) {
    if (opts.beforeCreate) await opts.beforeCreate(fileHash);
    const { data: dupRows, error: dupErr } = await supabase.rpc('find_duplicate_upload', {
      p_hash: fileHash,
    });
    if (dupErr) throw rpcError(dupErr);
    if (dupRows?.length > 0) throw new DuplicateUploadError(dupRows[0]);

    const { data, error } = await supabase
      .from('documents')
      .insert({
        company_id: opts.companyId,
        owner_id: opts.userId,
        source: opts.source,
        needs_review: needsReview,
      })
      .select('id, index_no')
      .single();
    if (error) throw rpcError(error);
    documentId = data.id;
    indexNo = data.index_no;
    createdHere = true;
    opts.onCreated?.({ documentId, indexNo });
  }
  try {
    opts.onStage('uploading');
    let nextVersionNo = opts.nextVersionNo;
    if (!nextVersionNo && opts.documentId) {
      const { data: latest } = await supabase
        .from('document_versions')
        .select('version_no')
        .eq('document_id', documentId)
        .order('version_no', { ascending: false })
        .limit(1)
        .maybeSingle();
      nextVersionNo = (latest?.version_no ?? 0) + 1;
    }
    // Check again right before the upload: compression and the AI check take a few seconds,
    // and someone else may have added a version in the meantime.
    if (opts.documentId) await assertNotIdenticalToCurrent(documentId, fileHash);
    const path = `${opts.companyId}/${documentId}/v${nextVersionNo ?? 1}-${crypto.randomUUID()}.${extForMime(file.type)}`;
    await uploadWithProgress(path, file, opts.onProgress);
    const { data: version, error: vErr } = await supabase
      .from('document_versions')
      .insert({
        document_id: documentId,
        storage_path: path,
        file_name: opts.file.name || file.name,
        mime_type: file.type,
        size_bytes: file.size,
        file_hash: fileHash,
        note: opts.note?.trim() || (opts.source === 'scan' ? 'Phone scan' : null),
      })
      .select('id')
      .single();
    if (vErr) {
      // DK409 = the database's own "identical to the current version" refusal (a race or a bypass).
      if (vErr.code === 'DK409') throw new IdenticalVersionError(rpcError(vErr).message);
      throw rpcError(vErr);
    }
    opts.onStage('reading');
    let aiError;
    let rejected = false;
    let rejectionReason = null;
    try {
      const proc = await callFunction('process-document', {
        document_id: documentId,
        version_id: version.id,
      });
      if (proc?.rejected) {
        rejected = true;
        rejectionReason = proc.reason || REJECTION_MESSAGES.not_document;
      }
    } catch (e) {
      aiError = e.message; // file is safe; the detail page offers Retry
    }
    opts.onStage(rejected ? 'rejected' : 'done');
    return { documentId, indexNo, versionId: version.id, aiError, rejected, rejectionReason };
  } catch (e) {
    // Don't leave an empty, file-less document behind.
    if (createdHere) await supabase.rpc('soft_delete_document', { p_document_id: documentId });
    throw e;
  }
}