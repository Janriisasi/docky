import imageCompression from 'browser-image-compression';

const enc = new TextEncoder();

/** Reads width, height, and color components from a JPEG SOF marker. */
function parseJpegHeader(bytes) {
  let i = 2; // skip SOI (0xFF 0xD8)
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) break;
    const marker = bytes[i + 1];
    if (marker === 0xff) {
      i += 1;
      continue;
    }
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      i += 2;
      continue;
    }
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = (bytes[i + 5] << 8) | bytes[i + 6];
      const width = (bytes[i + 7] << 8) | bytes[i + 8];
      const components = bytes[i + 9];
      return { width, height, components };
    }
    i += 2 + len;
  }
  throw new Error('Could not read JPEG dimensions.');
}

/** Normalizes any image (orientation + compression) to a JPEG byte array. */
async function toJpegBytes(file, maxSizeMB) {
  const compressed = await imageCompression(file, {
    maxSizeMB,
    maxWidthOrHeight: 2200,
    useWebWorker: true,
    fileType: 'image/jpeg',
    initialQuality: 0.85,
  });
  const buf = await compressed.arrayBuffer();
  return new Uint8Array(buf);
}

/**
 * Combines an ordered list of image Files into a single multi-page PDF File.
 * Uses native PDF /DCTDecode JPEG streams so no heavy PDF-writer dependency is needed.
 */
export async function imagesToPdf(files, filename) {
  if (!files.length) throw new Error('Add at least one page before combining.');

  // Keep total PDF well under the 10 MB upload limit.
  const perPageBudgetMB = Math.max(0.35, Math.min(1.5, 8 / files.length));
  const pages = await Promise.all(
    files.map(async (file) => {
      const bytes = await toJpegBytes(file, perPageBudgetMB);
      const { width, height, components } = parseJpegHeader(bytes);
      return { bytes, width, height, components };
    }),
  );

  const chunks = [];
  let offset = 0;
  const pushBytes = (u8) => {
    chunks.push(u8);
    offset += u8.length;
  };
  const pushStr = (s) => pushBytes(enc.encode(s));

  // PDF 1.4 header with binary comment
  pushStr('%PDF-1.4\n');
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const totalObjs = 2 + pages.length * 3;
  const offsets = new Array(totalObjs + 1).fill(0);

  // 1: Catalog
  offsets[1] = offset;
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  const kids = pages.map((_, idx) => `${3 + idx * 3} 0 R`).join(' ');
  offsets[2] = offset;
  pushStr(`2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>\nendobj\n`);

  pages.forEach((p, idx) => {
    const pageObj = 3 + idx * 3;
    const contentObj = 4 + idx * 3;
    const imgObj = 5 + idx * 3;

    // Consistent A4 width (595.28 pt) with proportional height
    const pageW = 595.28;
    const pageH = Number((pageW * (p.height / p.width)).toFixed(2));
    const colorSpace =
      p.components === 1 ? '/DeviceGray' : p.components === 4 ? '/DeviceCMYK' : '/DeviceRGB';

    const streamStr = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;

    // Page object
    offsets[pageObj] = offset;
    pushStr(
      `${pageObj} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] ` +
        `/Resources << /XObject << /Im0 ${imgObj} 0 R >> >> /Contents ${contentObj} 0 R >>\n` +
        `endobj\n`,
    );

    // Content stream object
    offsets[contentObj] = offset;
    pushStr(
      `${contentObj} 0 obj\n<< /Length ${streamStr.length} >>\nstream\n${streamStr}endstream\nendobj\n`,
    );

    // Image XObject
    offsets[imgObj] = offset;
    pushStr(
      `${imgObj} 0 obj\n` +
        `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} ` +
        `/ColorSpace ${colorSpace} /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>\n` +
        `stream\n`,
    );
    pushBytes(p.bytes);
    pushStr('\nendstream\nendobj\n');
  });

  // Cross-reference table
  const xrefOffset = offset;
  pushStr(`xref\n0 ${totalObjs + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i <= totalObjs; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  pushStr(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  const blob = new Blob(chunks, { type: 'application/pdf' });
  const safeName = (filename?.trim() || `scan-${new Date().toISOString().slice(0, 10)}`).replace(/\.pdf$/i, '');
  return new File([blob], `${safeName}.pdf`, { type: 'application/pdf' });
}
