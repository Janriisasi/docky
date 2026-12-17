import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { extForMime, prepareFile, uploadWithProgress, validateFile } from './files';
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
  const file = await prepareFile(opts.file);
  if (file.size > 10 * 1024 * 1024) throw new Error('This file is still over 10 MB after compression.');
  let documentId = opts.documentId;
  let indexNo = opts.indexNo ?? null;
  let createdHere = false;
  if (!documentId) {
    const { data, error } = await supabase
      .from('documents')
      .insert({ company_id: opts.companyId, owner_id: opts.userId, source: opts.source })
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
    try {
      await callFunction('process-document', { document_id: documentId, version_id: version.id });
    } catch (e) {
      aiError = e.message; // file is safe; the detail page offers Retry
    }
    opts.onStage('done');
    return { documentId, indexNo, versionId: version.id, aiError };
  } catch (e) {
    // Don't leave an empty, file-less document behind.
    if (createdHere) await supabase.rpc('soft_delete_document', { p_document_id: documentId });
    throw e;
  }
}
