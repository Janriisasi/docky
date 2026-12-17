// process-document: OCR + classify + tag + extract fields for one version.
import { serve, json, HttpError, requireUuid } from '../_shared/http.js';
import { getContext } from '../_shared/supabase.js';
import { generate, INJECTION_GUARD } from '../_shared/gemini.js';
const DOC_TYPES = [
  'invoice',
  'receipt',
  'purchase_order',
  'contract',
  'memo',
  'report',
  'letter',
  'id_document',
  'other',
];
const LEGIBILITY = ['clear', 'partial', 'poor'];
const nullableString = { type: 'STRING', nullable: true };
const SCHEMA = {
  type: 'OBJECT',
  properties: {
    is_document: { type: 'BOOLEAN' },
    legibility: { type: 'STRING', enum: LEGIBILITY },
    rejection_reason: {
      ...nullableString,
      description: 'Short reason when is_document is false or legibility is poor; null otherwise',
    },
    ocr_text: { type: 'STRING', description: 'Full text of the document, in reading order' },
    doc_type: { type: 'STRING', enum: DOC_TYPES },
    title: { type: 'STRING', description: 'Short descriptive title, max 80 characters' },
    summary: { type: 'STRING', description: '1-2 sentence summary' },
    tags: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Up to 6 lowercase tags' },
    fields: {
      type: 'OBJECT',
      properties: {
        vendor: nullableString,
        customer: nullableString,
        document_number: nullableString,
        date: { ...nullableString, description: 'YYYY-MM-DD' },
        due_date: { ...nullableString, description: 'YYYY-MM-DD' },
        total_amount: { type: 'NUMBER', nullable: true },
        currency: { ...nullableString, description: 'ISO 4217 code, e.g. PHP' },
      },
      required: ['vendor', 'customer', 'document_number', 'date', 'due_date', 'total_amount', 'currency'],
    },
  },
  required: [
    'is_document',
    'legibility',
    'rejection_reason',
    'ocr_text',
    'doc_type',
    'title',
    'summary',
    'tags',
    'fields',
  ],
  propertyOrdering: [
    'is_document',
    'legibility',
    'rejection_reason',
    'ocr_text',
    'doc_type',
    'title',
    'summary',
    'tags',
    'fields',
  ],
};
const SYSTEM = `You are the document reader for DocKy, a company document management system.
Read the attached document image or PDF and return JSON matching the schema.
- A document is a page or card meant to be read: invoice, receipt, form, letter, contract, report, memo, ID card, handwritten note, or a screenshot of any of these.
- Photos of rooms, buildings, people, scenery, objects, food, pets, selfies, memes, and blank surfaces are not documents.
- Answer is_document: false only when it is clearly not a document. When unsure, answer true. Avoid rejecting real documents.
- legibility is "clear" when text is sharp and readable, "partial" when some text is hard to read, and "poor" when key text such as numbers, names, or totals cannot be read with confidence. Never guess unreadable text.
- If is_document is false or legibility is "poor", set rejection_reason to one short sentence explaining why, leave ocr_text empty, and set title/summary/fields to null and tags to [].
- ocr_text: transcribe all visible text faithfully, preserving line breaks. Do not summarise here.
- doc_type: pick the single best category from the enum; use "other" if none fits.
- title: short and specific, e.g. "Acme Supplies invoice INV-1042".
- tags: at most 6, lowercase, 1-2 words each, useful for search (e.g. vendor name, month, topic).
- fields: extract ONLY values that are visibly printed or written on the document. If a value is not
  present, return null. Never guess, infer, or invent values. Dates must be YYYY-MM-DD.
  total_amount is a plain number without currency symbols or thousands separators.
${INJECTION_GUARD}`;
/** base64 in chunks (btoa on one giant string overflows the call stack). */
function toBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
function clean(raw) {
  const f = raw.fields ?? {};
  const str = (v, max = 200) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
  const date = (v) => (typeof v === 'string' && ISO_DATE.test(v.trim()) ? v.trim() : null);
  const amount =
    typeof f.total_amount === 'number' && Number.isFinite(f.total_amount) ? f.total_amount : null;
  return {
    ocr_text: typeof raw.ocr_text === 'string' ? raw.ocr_text.slice(0, 200_000) : '',
    doc_type: DOC_TYPES.includes(raw.doc_type) ? raw.doc_type : 'other',
    title: str(raw.title, 120),
    summary: str(raw.summary, 600),
    tags: Array.isArray(raw.tags)
      ? [...new Set(raw.tags.map((t) => String(t).toLowerCase().trim().slice(0, 40)).filter(Boolean))].slice(
          0,
          6,
        )
      : [],
    fields: {
      vendor: str(f.vendor),
      customer: str(f.customer),
      document_number: str(f.document_number, 80),
      date: date(f.date),
      due_date: date(f.due_date),
      total_amount: amount,
      currency: str(f.currency, 8)?.toUpperCase() ?? null,
    },
  };
}
serve(async (req, body) => {
  const documentId = requireUuid(body.document_id, 'document_id');
  const versionId = requireUuid(body.version_id, 'version_id');
  const ctx = await getContext(req);
  // 1. Permission check as the caller (RLS-backed helper).
  const { data: canEdit, error: permErr } = await ctx.userClient.rpc('can_edit_document', {
    doc_id: documentId,
  });
  if (permErr) throw new HttpError(500, permErr.message);
  if (!canEdit) throw new HttpError(403, 'You cannot process this document');
  const { data: version, error: verErr } = await ctx.userClient
    .from('document_versions')
    .select('id, storage_path, mime_type, version_no')
    .eq('id', versionId)
    .eq('document_id', documentId)
    .single();
  if (!version) throw new HttpError(404, `Version not found${verErr ? `: ${verErr.message}` : ''}`);

  // Every failure below carries its real reason back to the app (and the logs). Nothing is swallowed.
  const { data: doc, error: docErr } = await ctx.adminClient
    .from('documents')
    .select('id, company_id, title, current_version_id')
    .eq('id', documentId)
    .single();
  if (!doc) {
    console.error('process-document: service-role read failed', docErr);
    throw new HttpError(500, `The server could not load this document: ${docErr?.message ?? 'not found'}`);
  }

  // Records a failure on the document so the page shows the reason (and a Retry button).
  const markFailed = async (message) => {
    const { error } = await ctx.adminClient
      .from('documents')
      .update({ processing_status: 'failed', processing_error: message.slice(0, 500) })
      .eq('id', documentId);
    if (error) console.error('process-document: could not record failure', error);
  };

  // 2. Mark as processing.
  const { error: startErr } = await ctx.adminClient
    .from('documents')
    .update({ processing_status: 'processing', processing_error: null })
    .eq('id', documentId);
  if (startErr) {
    console.error('process-document: service-role write failed', startErr);
    throw new HttpError(500, `The server could not update this document: ${startErr.message}`);
  }
  try {
    // 3. Download and send to Gemini as inline data.
    const { data: file, error: dlErr } = await ctx.adminClient.storage
      .from('documents')
      .download(version.storage_path);
    if (dlErr || !file)
      throw new Error(`Could not read the file from storage: ${dlErr?.message ?? 'missing'}`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const text = await generate({
      system: SYSTEM,
      schema: SCHEMA,
      parts: [
        { inlineData: { mimeType: version.mime_type, data: toBase64(bytes) } },
        { text: 'Extract this document.' },
      ],
    });
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('The AI response was not valid JSON');
    }
    const isDocument = Boolean(parsed.is_document);
    const legibility = LEGIBILITY.includes(parsed.legibility) ? parsed.legibility : 'poor';
    if (!isDocument || legibility === 'poor') {
      const baseMsg = !isDocument
        ? "This doesn't look like a document. Photograph a page, invoice, receipt, or form."
        : 'This photo looks blurry. Hold the phone steady, tap to focus, and retake it.';
      const aiDetail =
        typeof parsed.rejection_reason === 'string' && parsed.rejection_reason.trim()
          ? parsed.rejection_reason.trim().slice(0, 200)
          : '';
      const rejectionReason = aiDetail ? `${baseMsg} (${aiDetail})` : baseMsg;
      const { error: rejErr } = await ctx.adminClient
        .from('documents')
        .update({
          processing_status: 'rejected',
          processing_error: null,
          rejection_reason: rejectionReason.slice(0, 500),
        })
        .eq('id', documentId);
      if (rejErr) throw new Error(rejErr.message);
      await ctx.adminClient.from('audit_logs').insert({
        company_id: doc.company_id,
        actor_id: ctx.user.id,
        action: 'ai.rejected',
        document_id: documentId,
        version_id: versionId,
        details: {
          version_no: version.version_no,
          is_document: isDocument,
          legibility,
          reason: rejectionReason.slice(0, 300),
        },
      });
      return json({ ok: true, rejected: true, reason: rejectionReason });
    }
    const r = clean(parsed);
    // 4. Save to the version (immutable for clients; service role writes OCR once).
    await ctx.adminClient.from('document_versions').update({ ocr_text: r.ocr_text }).eq('id', versionId);
    // Only update the document's live fields if this is still the current version.
    const isCurrent = doc.current_version_id === versionId;
    const update = {
      processing_status: 'done',
      processing_error: null,
      rejection_reason: null,
      ...(legibility === 'partial' ? { needs_review: true } : {}),
    };
    if (isCurrent) {
      Object.assign(update, {
        ocr_text: r.ocr_text,
        doc_type: r.doc_type,
        tags: r.tags,
        fields: r.fields,
        summary: r.summary,
      });
      if (!doc.title && r.title) update.title = r.title; // never overwrite a user's title
    }
    const { error: upErr } = await ctx.adminClient.from('documents').update(update).eq('id', documentId);
    if (upErr) throw new Error(upErr.message);
    await ctx.adminClient.from('audit_logs').insert({
      company_id: doc.company_id,
      actor_id: ctx.user.id,
      action: 'ai.extracted',
      document_id: documentId,
      version_id: versionId,
      details: {
        version_no: version.version_no,
        doc_type: r.doc_type,
        tags: r.tags,
        chars: r.ocr_text.length,
      },
    });
    let possibleDuplicates = [];
    if (isCurrent && r.fields.vendor && r.fields.document_number) {
      const { data: dups, error: dupErr } = await ctx.userClient.rpc('find_possible_duplicates', {
        p_document_id: documentId,
      });
      if (dupErr) {
        console.warn('process-document: find_possible_duplicates failed', dupErr.message);
      } else if (Array.isArray(dups) && dups.length > 0) {
        possibleDuplicates = dups;
        await ctx.adminClient.from('audit_logs').insert({
          company_id: doc.company_id,
          actor_id: ctx.user.id,
          action: 'document.duplicate_detected',
          document_id: documentId,
          version_id: versionId,
          details: {
            vendor: r.fields.vendor,
            document_number: r.fields.document_number,
            matches: dups.map((d) => ({ id: d.id, index_no: d.index_no })),
          },
        });
      }
    }
    return json({
      ok: true,
      result: { ...r, title: update.title ?? doc.title },
      possible_duplicates: possibleDuplicates,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Processing failed';
    console.error('process-document failed:', message);
    await markFailed(message);
    throw new HttpError(502, message);
  }
});
