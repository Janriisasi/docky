// check-upload: pre-upload AI check for document images (document vs non-document, legibility).
import { serve, json, HttpError, requireString } from '../_shared/http.js';
import { getContext } from '../_shared/supabase.js';
import { generate, INJECTION_GUARD, safeText } from '../_shared/gemini.js';

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png']);
const LEGIBILITY = ['clear', 'partial', 'poor'];

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    is_document: { type: 'BOOLEAN' },
    legibility: { type: 'STRING', enum: LEGIBILITY },
    reason: { type: 'STRING', description: 'Short explanation of the classification and legibility' },
  },
  required: ['is_document', 'legibility', 'reason'],
  propertyOrdering: ['is_document', 'legibility', 'reason'],
};

const SYSTEM = `You are the upload gatekeeper for DocKy, a company document management system.
Inspect the attached image and decide if it is a readable document. Return JSON matching the schema.
- A document is a page or card meant to be read: invoice, receipt, form, letter, contract, report, memo, ID card, handwritten note, or a screenshot of any of these.
- Photos of rooms, buildings, people, scenery, objects, food, pets, selfies, memes, and blank surfaces are not documents.
- Answer is_document: false only when it is clearly not a document. When unsure, answer true. Avoid rejecting real documents.
- legibility is "clear" when text is sharp and readable, "partial" when some text is hard to read but key details are mostly legible, and "poor" when key text such as numbers, names, or totals cannot be read with confidence. Never guess unreadable text.
- reason: one short sentence explaining your decision.
${INJECTION_GUARD}`;

function approxDecodedBytes(b64) {
  const clean = b64.replace(/\s+/g, '');
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.floor((clean.length * 3) / 4) - padding;
}

serve(async (req, body) => {
  await getContext(req);

  const mimeType = requireString(body.mime_type, 'mime_type', 64);
  if (!ALLOWED_MIMES.has(mimeType)) {
    throw new HttpError(400, 'Only JPG and PNG images are checked by check-upload');
  }

  const rawImage = requireString(body.image, 'image', 4_500_000);
  const base64 = rawImage.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  if (!base64 || !/^[A-Za-z0-9+/=]+$/.test(base64)) {
    throw new HttpError(400, 'image must be valid base64');
  }
  if (approxDecodedBytes(base64) > MAX_IMAGE_BYTES) {
    throw new HttpError(413, 'Image exceeds the 3 MB check limit');
  }

  const fileLabel = typeof body.file_name === 'string' ? safeText(body.file_name).slice(0, 120) : 'upload';

  const text = await generate({
    system: SYSTEM,
    schema: SCHEMA,
    maxOutputTokens: 256,
    parts: [
      { inlineData: { mimeType, data: base64 } },
      { text: `Check whether "${fileLabel}" is a readable document.` },
    ],
  });

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new HttpError(502, 'The AI response was not valid JSON');
  }

  const isDocument = Boolean(parsed.is_document);
  const legibility = LEGIBILITY.includes(parsed.legibility) ? parsed.legibility : 'poor';
  const reason = typeof parsed.reason === 'string' ? parsed.reason.trim().slice(0, 300) : '';

  return json({
    is_document: isDocument,
    legibility,
    reason,
  });
});
