// ask-documents (RAG-lite): full-text retrieve → top 5 → grounded answer with citations.
import { serve, json, requireString } from '../_shared/http.js';
import { getContext } from '../_shared/supabase.js';
import { generate, INJECTION_GUARD } from '../_shared/gemini.js';
const SYSTEM = `You answer questions using a set of company documents retrieved by DocKy.
- Use ONLY the documents provided between <document> tags. Do not use outside knowledge.
- Cite every fact inline with the document's index number in square brackets, e.g. [DOC-2026-00042].
- If the documents do not contain the answer, say clearly that you couldn't find it in the available documents.
- Be concise. Reply in plain text without Markdown formatting (no asterisks, no headings).
${INJECTION_GUARD}`;
const STOPWORDS = new Set(
  (
    'a an and are as at be by can could did do does for from had has have how i in is it its me my of on or ' +
    'our show tell that the their there these this those to was we were what when where which who why will ' +
    'with you your about any all much many find give list documents document please latest recent last'
  ).split(' '),
);
/** "What's the total on the Acme invoice?" → "total or acme or invoice" */
function keywordQuery(q) {
  const words = q
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
  return [...new Set(words)].slice(0, 8).join(' or ');
}
serve(async (req, body) => {
  const question = requireString(body.question, 'question', 1000);
  const ctx = await getContext(req);
  // search_documents is SECURITY INVOKER: results are limited to what the caller can view.
  const search = async (q) => {
    const { data, error } = await ctx.userClient.rpc('search_documents', { p_query: q, p_limit: 8 });
    if (error) throw new Error(error.message);
    return data ?? [];
  };
  let hits = await search(question);
  if (hits.length < 3) {
    const kw = keywordQuery(question);
    if (kw) {
      const more = await search(kw);
      const seen = new Set(hits.map((h) => h.id));
      hits = [...hits, ...more.filter((h) => !seen.has(h.id))];
    }
  }
  const top = hits.slice(0, 5);
  if (top.length === 0) {
    return json({
      answer:
        "I couldn't find any documents you have access to that relate to this question. Try different keywords, or check that the document has finished processing.",
      sources: [],
    });
  }
  const { data: docs } = await ctx.userClient
    .from('documents')
    .select('id, index_no, title, doc_type, fields, ocr_text')
    .in(
      'id',
      top.map((d) => d.id),
    );
  const byId = new Map((docs ?? []).map((d) => [d.id, d]));
  const ordered = top.map((t) => byId.get(t.id)).filter(Boolean);
  const context = ordered
    .map(
      (d) =>
        `<document index_no="${d.index_no}" title="${(d.title ?? 'Untitled').replace(/"/g, "'")}" type="${d.doc_type ?? 'unknown'}">\n` +
        `<fields>${JSON.stringify(d.fields ?? {})}</fields>\n` +
        `<text>\n${(d.ocr_text ?? '').slice(0, 3000)}\n</text>\n</document>`,
    )
    .join('\n\n');
  const answer = await generate({
    system: SYSTEM,
    parts: [{ text: `${context}\n\nQuestion: ${question}` }],
  });
  return json({
    answer: answer.trim(),
    sources: ordered.map((d) => ({ id: d.id, index_no: d.index_no, title: d.title })),
  });
});
