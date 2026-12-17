-- DocKy · 0008 · upload rejection status, rejection reason, needs_review flag

alter type public.processing_status add value if not exists 'rejected';

alter table public.documents
  add column if not exists rejection_reason text,
  add column if not exists needs_review boolean not null default false;

grant insert (needs_review) on public.documents to authenticated;

drop function if exists public.search_documents(
  text, text, public.doc_status, uuid, date, date, int, text
);

create or replace function public.search_documents(
  p_query    text default null,
  p_doc_type text default null,
  p_status   public.doc_status default null,
  p_owner    uuid default null,
  p_from     date default null,
  p_to       date default null,
  p_limit    int  default 50,
  p_format   text default null      -- 'pdf' | 'image'
)
returns table (
  id uuid, index_no text, title text, doc_type text, tags text[], status public.doc_status,
  source public.doc_source, processing_status public.processing_status, needs_review boolean,
  owner_id uuid, owner_name text, mime_type text, file_name text, summary text,
  created_at timestamptz, updated_at timestamptz, rank real, snippet text
)
language plpgsql stable security invoker set search_path = public as $$
#variable_conflict use_column
declare
  q   text := nullif(btrim(coalesce(p_query, '')), '');
  tsq tsquery;
begin
  if q is not null then
    tsq := websearch_to_tsquery('simple', q);
  end if;

  return query
  select d.id, d.index_no, d.title, d.doc_type, d.tags, d.status, d.source, d.processing_status,
         d.needs_review, d.owner_id, coalesce(nullif(p.full_name, ''), p.email), v.mime_type,
         v.file_name, d.summary, d.created_at, d.updated_at,
         case when tsq is null then 0::real
              else ts_rank(d.search_vector, tsq)
                   + case when d.index_no ilike '%' || q || '%' then 1 else 0 end
                   + case when d.title ilike '%' || q || '%' then 0.5 else 0 end end::real,
         case when tsq is null or d.ocr_text is null then null
              else ts_headline('simple', d.ocr_text, tsq,
                     'StartSel="⟦", StopSel="⟧", MaxWords=26, MinWords=12, MaxFragments=2, FragmentDelimiter=" … "') end
  from public.documents d
  left join public.profiles p on p.id = d.owner_id
  left join public.document_versions v on v.id = d.current_version_id
  where d.deleted_at is null
    and d.processing_status::text <> 'rejected'
    and (q is null
         or d.search_vector @@ tsq
         or d.index_no ilike '%' || q || '%'
         or d.title ilike '%' || q || '%')
    and (p_doc_type is null or d.doc_type = p_doc_type)
    and (p_status   is null or d.status = p_status)
    and (p_owner    is null or d.owner_id = p_owner)
    and (p_from     is null or d.created_at >= p_from)
    and (p_to       is null or d.created_at <  p_to + 1)
    and (p_format   is null
         or (p_format = 'pdf'   and v.mime_type = 'application/pdf')
         or (p_format = 'image' and v.mime_type like 'image/%'))
  order by 17 desc, d.updated_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

revoke execute on function public.search_documents(
  text, text, public.doc_status, uuid, date, date, int, text
) from public, anon;
grant execute on function public.search_documents(
  text, text, public.doc_status, uuid, date, date, int, text
) to authenticated, service_role;
