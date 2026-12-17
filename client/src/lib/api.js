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
 * Upload pipeline shared by "new document" and "new version":
 * validate → compress → (create doc) → upload to Storage → version row → AI.
 */
export async function captureFile(opts) {
  const invalid = validateFile(opts.file);
  if (invalid) throw new Error(invalid);
  opts.onStage('preparing');
  if (opts.file.type.startsWith('image/')) {
    const l1 = await checkImageQuality(opts.file);
    if (!l1.ok) throw new UploadRejectedError(l1.message, l1.code);
  }
  const file = await prepareFile(opts.file);
  if (file.size > 10 * 1024 * 1024) throw new Error('This file is still over 10 MB after compression.');
  let needsReview = false;
  if (file.type.startsWith('image/')) {
    opts.onStage('checking');
    const base64 = await fileToBase64(file);
    const check = await callFunction('check-upload', {
      image: base64,
      mime_type: file.type,
      file_name: opts.file.name || file.name,
    });
    if (!check?.is_document) {
      throw new UploadRejectedError(REJECTION_MESSAGES.not_document, 'not_document');
    }
    if (check.legibility === 'poor') {
      throw new UploadRejectedError(REJECTION_MESSAGES.blurry, 'blurry');
    }
    if (check.legibility === 'partial') {
      needsReview = true;
    }
  }
  let documentId = opts.documentId;
  let indexNo = opts.indexNo ?? null;
  let createdHere = false;
  if (!documentId) {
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
    const path = `${opts.companyId}/${documentId}/v${opts.nextVersionNo ?? 1}-${crypto.randomUUID()}.${extForMime(file.type)}`;
    await uploadWithProgress(path, file, opts.onProgress);
    const { data: version, error: vErr } = await supabase
      .from('document_versions')
      .insert({
        document_id: documentId,
        storage_path: path,
        file_name: opts.file.name || file.name,
        mime_type: file.type,
        size_bytes: file.size,
        note: opts.note?.trim() || (opts.source === 'scan' ? 'Phone scan' : null),
      })
      .select('id')
      .single();
    if (vErr) throw rpcError(vErr);
    opts.onStage('reading');
    let aiError;
    let rejected = false;
    let rejectionReason = null;
    try {
      const proc = await callFunction('process-document', { document_id: documentId, version_id: version.id });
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
