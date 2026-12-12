import { supabase } from './supabase';
/** Admin backup: every file (all versions) + metadata.json + audit-log.json in one zip. */
export async function exportAll(onProgress) {
  onProgress(0, 1, 'Collecting document records');
  const { data: docs, error } = await supabase
    .from('documents')
    .select(
      '*, versions:document_versions!document_versions_document_id_fkey(*), shares:document_shares(*), comments(*)',
    )
    .order('index_no');
  if (error) throw error;
  const { default: JSZip } = await import('jszip'); // only loaded when an admin exports
  const zip = new JSZip();
  const versions = (docs ?? []).flatMap((d) => d.versions.map((v) => ({ doc: d, v })));
  const paths = [...new Set(versions.map(({ v }) => v.storage_path))];
  // Signed URLs in batches, then download a few files at a time.
  const urlByPath = new Map();
  for (let i = 0; i < paths.length; i += 50) {
    const { data, error: e } = await supabase.storage
      .from('documents')
      .createSignedUrls(paths.slice(i, i + 50), 600);
    if (e) throw e;
    for (const r of data ?? []) if (r.path && r.signedUrl) urlByPath.set(r.path, r.signedUrl);
  }
  const blobs = new Map();
  let done = 0;
  const queue = [...paths];
  const worker = async () => {
    while (queue.length) {
      const path = queue.shift();
      const url = urlByPath.get(path);
      if (url) {
        const res = await fetch(url);
        if (res.ok) blobs.set(path, await res.blob());
      }
      onProgress(++done, paths.length, 'Downloading files');
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  let files = 0;
  for (const { doc, v } of versions) {
    const blob = blobs.get(v.storage_path);
    if (!blob) continue;
    const safe = String(v.file_name).replace(/[^\w.\- ]+/g, '_');
    zip.file(`files/${doc.index_no}/v${v.version_no}-${safe}`, blob);
    files++;
  }
  zip.file(
    'metadata.json',
    JSON.stringify(
      {
        exported_at: new Date().toISOString(),
        documents: (docs ?? []).map(({ search_vector: _sv, ...d }) => d),
      },
      null,
      2,
    ),
  );
  // Audit log, paged.
  onProgress(done, paths.length, 'Adding the audit log');
  const audit = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error: e } = await supabase
      .from('audit_logs')
      .select('*')
      .order('id')
      .range(from, from + 999);
    if (e) throw e;
    audit.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) break;
  }
  zip.file('audit-log.json', JSON.stringify(audit, null, 2));
  onProgress(paths.length, paths.length, 'Compressing');
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return { blob, files, documents: docs?.length ?? 0 };
}
