import { supabase } from './supabase';
/** Audit rows (RLS decides which) with actor names and document labels attached. */
export async function fetchAudit(f) {
  const limit = f.limit ?? 50;
  const offset = f.offset ?? 0;
  let q = supabase
    .from('audit_logs')
    .select('*, actor:profiles!audit_logs_actor_id_fkey(full_name, email)')
    .order('id', { ascending: false })
    .range(offset, offset + limit - 1);
  if (f.documentId) q = q.eq('document_id', f.documentId);
  if (f.actorId) q = q.eq('actor_id', f.actorId);
  if (f.action) q = q.eq('action', f.action);
  if (f.from) q = q.gte('created_at', f.from);
  if (f.to) q = q.lt('created_at', new Date(new Date(f.to).getTime() + 86400000).toISOString().slice(0, 10));
  if (f.excludeActions?.length) q = q.not('action', 'in', `(${f.excludeActions.join(',')})`);
  const { data, error } = await q;
  if (error) throw error;
  const rows = data ?? [];
  const ids = [...new Set(rows.map((r) => r.document_id).filter(Boolean))];
  if (ids.length) {
    const { data: docs } = await supabase.from('documents').select('id, index_no, title').in('id', ids);
    const byId = new Map((docs ?? []).map((d) => [d.id, d]));
    for (const r of rows) r.document = r.document_id ? (byId.get(r.document_id) ?? null) : null;
  }
  return rows;
}
