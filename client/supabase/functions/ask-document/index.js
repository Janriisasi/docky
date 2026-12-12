// ask-document: answer a question using one document only.
import { serve, json, HttpError, requireString, requireUuid } from '../_shared/http.js';
import { getContext } from '../_shared/supabase.js';
import { generate, INJECTION_GUARD } from '../_shared/gemini.js';
const SYSTEM = `You answer questions about a single company document for DocKy users.
- Answer ONLY from the document text and extracted fields provided between <document> tags.
- If the answer is not in the document, say exactly that it isn't in this document. Do not guess.
- Be concise: one short paragraph or a few short lines. Quote numbers and dates exactly as written.
- Reply in plain text. Do not use Markdown formatting.
${INJECTION_GUARD}`;
serve(async (req, body) => {
  const documentId = requireUuid(body.document_id, 'document_id');
  const question = requireString(body.question, 'question', 1000);
  const ctx = await getContext(req);
  // RLS decides visibility; an unviewable document is indistinguishable from a missing one.
  const { data: doc } = await ctx.userClient
    .from('documents')
    .select('id, index_no, title, doc_type, fields, ocr_text, processing_status')
    .eq('id', documentId)
    .is('deleted_at', null)
    .maybeSingle();
  if (!doc) throw new HttpError(404, 'Document not found');
  if (!doc.ocr_text) {
    throw new HttpError(
      409,
      doc.processing_status === 'failed'
        ? 'This document has no readable text yet. Retry AI processing first.'
        : 'This document is still being read. Try again in a moment.',
    );
  }
  const answer = await generate({
    system: SYSTEM,
    parts: [
      {
        text:
          `<document index_no="${doc.index_no}" title="${(doc.title ?? '').replace(/"/g, "'")}" type="${doc.doc_type ?? 'unknown'}">\n` +
          `<fields>${JSON.stringify(doc.fields ?? {})}</fields>\n` +
          `<text>\n${doc.ocr_text.slice(0, 60_000)}\n</text>\n</document>\n\n` +
          `Question: ${question}`,
      },
    ],
  });
  return json({ answer: answer.trim() });
});
