-- DocKy · 0009 · exact & likely duplicate detection

------------------------------------------------------------------ 1. file_hash on document_versions
alter table public.document_versions
  add column if not exists file_hash text;

create index if not exists versions_file_hash_idx
  on public.document_versions (file_hash);

-- Only add the insert grant needed by the upload pipeline; versions remain immutable.
grant insert (file_hash) on public.document_versions to authenticated;

------------------------------------------------------------------ 2. find_duplicate_upload (exact SHA-256)
-- SECURITY INVOKER: caller's RLS applies, so unviewable documents are invisible.
create or replace function public.find_duplicate_upload(p_hash text)
returns table (
  id         uuid,
  index_no   text,
  title      text,
  owner      text,
  created_at timestamptz,
  can_edit   boolean
)
language plpgsql stable security invoker set search_path = public as $$
declare
  h text := nullif(lower(btrim(coalesce(p_hash, ''))), '');
begin
  if h is null then
    return;
  end if;

  return query
  select d.id,
         d.index_no,
         d.title,
         coalesce(nullif(p.full_name, ''), p.email) as owner,
         d.created_at,
         public.can_edit_document(d.id) as can_edit
  from public.document_versions v
  join public.documents d on d.id = v.document_id
  left join public.profiles p on p.id = d.owner_id
  where v.file_hash = h
    and d.deleted_at is null
    and d.processing_status::text <> 'rejected'
  order by d.created_at asc, v.created_at asc
  limit 1;
end $$;

revoke execute on function public.find_duplicate_upload(text) from public, anon;
grant execute on function public.find_duplicate_upload(text) to authenticated, service_role;

------------------------------------------------------------------ 3. duplicate_dismissals table + RLS
create table if not exists public.duplicate_dismissals (
  doc_a        uuid not null references public.documents (id) on delete cascade,
  doc_b        uuid not null references public.documents (id) on delete cascade,
  dismissed_by uuid not null references public.profiles (id),
  created_at   timestamptz not null default now(),
  primary key (doc_a, doc_b),
  constraint duplicate_dismissals_order check (doc_a < doc_b)
);

alter table public.duplicate_dismissals enable row level security;
revoke all on public.duplicate_dismissals from anon, authenticated;
grant select, insert on public.duplicate_dismissals to authenticated;

create policy "duplicate_dismissals: read if both viewable"
  on public.duplicate_dismissals
  for select to authenticated
  using (public.can_view_document(doc_a) and public.can_view_document(doc_b));

create policy "duplicate_dismissals: insert if one editable and both viewable"
  on public.duplicate_dismissals
  for insert to authenticated
  with check (
    dismissed_by = auth.uid()
    and public.can_view_document(doc_a)
    and public.can_view_document(doc_b)
    and (public.can_edit_document(doc_a) or public.can_edit_document(doc_b))
  );

------------------------------------------------------------------ 4. find_possible_duplicates (vendor + document_number)
create or replace function public.find_possible_duplicates(p_document_id uuid)
returns table (
  id         uuid,
  index_no   text,
  title      text,
  created_at timestamptz
)
language plpgsql stable security invoker set search_path = public as $$
begin
  return query
  select d.id, d.index_no, d.title, d.created_at
  from public.documents d0
  join public.documents d
    on d.company_id = d0.company_id
   and d.id <> d0.id
  where d0.id = p_document_id
    and d0.deleted_at is null
    and d0.processing_status::text <> 'rejected'
    and d.deleted_at is null
    and d.processing_status::text <> 'rejected'
    and nullif(btrim(coalesce(d0.fields ->> 'vendor', '')), '') is not null
    and nullif(btrim(coalesce(d0.fields ->> 'document_number', '')), '') is not null
    and lower(btrim(coalesce(d.fields ->> 'vendor', ''))) = lower(btrim(d0.fields ->> 'vendor'))
    and lower(btrim(coalesce(d.fields ->> 'document_number', ''))) = lower(btrim(d0.fields ->> 'document_number'))
    and not exists (
      select 1
      from public.duplicate_dismissals dd
      where dd.doc_a = least(d0.id, d.id)
        and dd.doc_b = greatest(d0.id, d.id)
    )
  order by d.created_at asc;
end $$;

revoke execute on function public.find_possible_duplicates(uuid) from public, anon;
grant execute on function public.find_possible_duplicates(uuid) to authenticated, service_role;

------------------------------------------------------------------ 5. dismiss_possible_duplicate RPC + audit log
create or replace function public.dismiss_possible_duplicate(
  p_document_id uuid,
  p_other_document_id uuid
)
returns void
language plpgsql security definer set search_path = public as $$
declare
  d_company uuid;
  other_idx text;
begin
  if p_document_id is null or p_other_document_id is null or p_document_id = p_other_document_id then
    raise exception 'Invalid document pair';
  end if;

  if not public.can_edit_document(p_document_id) or not public.can_view_document(p_other_document_id) then
    raise exception 'You do not have permission to dismiss this duplicate warning' using errcode = '42501';
  end if;

  select company_id into d_company from public.documents where id = p_document_id;
  select index_no into other_idx from public.documents where id = p_other_document_id;

  insert into public.duplicate_dismissals (doc_a, doc_b, dismissed_by)
  values (least(p_document_id, p_other_document_id), greatest(p_document_id, p_other_document_id), auth.uid())
  on conflict (doc_a, doc_b) do nothing;

  perform public.write_audit(
    d_company,
    'document.duplicate_dismissed',
    p_document_id,
    null,
    jsonb_build_object('other_document_id', p_other_document_id, 'other_index_no', other_idx)
  );
end $$;

revoke execute on function public.dismiss_possible_duplicate(uuid, uuid) from public, anon;
grant execute on function public.dismiss_possible_duplicate(uuid, uuid) to authenticated, service_role;

------------------------------------------------------------------ 6. search_documents: expose has_possible_duplicate for cards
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
  created_at timestamptz, updated_at timestamptz, rank real, snippet text,
  has_possible_duplicate boolean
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
                     'StartSel="⟦", StopSel="⟧", MaxWords=26, MinWords=12, MaxFragments=2, FragmentDelimiter=" … "') end,
         exists (
           select 1
           from public.documents d2
           where d2.id <> d.id
             and d2.company_id = d.company_id
             and d2.deleted_at is null
             and d2.processing_status::text <> 'rejected'
             and public.can_view_document(d2.id)
             and nullif(btrim(coalesce(d.fields ->> 'vendor', '')), '') is not null
             and nullif(btrim(coalesce(d.fields ->> 'document_number', '')), '') is not null
             and lower(btrim(coalesce(d2.fields ->> 'vendor', ''))) = lower(btrim(d.fields ->> 'vendor'))
             and lower(btrim(coalesce(d2.fields ->> 'document_number', ''))) = lower(btrim(d.fields ->> 'document_number'))
             and not exists (
               select 1
               from public.duplicate_dismissals dd
               where dd.doc_a = least(d.id, d2.id)
                 and dd.doc_b = greatest(d.id, d2.id)
             )
         ) as has_possible_duplicate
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
