-- DocKy · 0004 · RPCs called from the app.

------------------------------------------------------------------ search
-- SECURITY INVOKER: runs with the caller's RLS, so results are only documents
-- they can view. Headline markers ⟦ ⟧ are split client-side into <mark> nodes
-- (no HTML is ever injected).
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
  source public.doc_source, processing_status public.processing_status, owner_id uuid,
  owner_name text, mime_type text, file_name text, summary text,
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
         d.owner_id, coalesce(nullif(p.full_name, ''), p.email), v.mime_type, v.file_name, d.summary,
         d.created_at, d.updated_at,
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
  order by 16 desc, d.updated_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

------------------------------------------------------------------ versions
-- Restore = append a NEW version that points at the old file. History is
-- never rewritten; the old row stays exactly as it was.
create or replace function public.restore_version(p_document_id uuid, p_version_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare old_v public.document_versions; new_id uuid;
begin
  if not public.can_edit_document(p_document_id) then
    raise exception 'You do not have permission to edit this document' using errcode = '42501';
  end if;
  select * into old_v from public.document_versions
   where id = p_version_id and document_id = p_document_id;
  if old_v.id is null then
    raise exception 'Version not found' using errcode = 'P0002';
  end if;

  insert into public.document_versions
    (document_id, version_no, storage_path, file_name, mime_type, size_bytes, ocr_text,
     uploaded_by, restored_from_version_id, note)
  values
    (p_document_id, 0, old_v.storage_path, old_v.file_name, old_v.mime_type, old_v.size_bytes,
     old_v.ocr_text, auth.uid(), old_v.id, 'Restored from version ' || old_v.version_no)
  returning id into new_id;   -- version_no and current_version_id handled by triggers
  return new_id;
end $$;

------------------------------------------------------------------ review
create or replace function public.submit_for_review(p_document_id uuid, p_reviewer_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare d public.documents;
begin
  select * into d from public.documents where id = p_document_id and deleted_at is null;
  if d.id is null or not public.can_manage_document(p_document_id) then
    raise exception 'Only the owner or an admin can submit this document' using errcode = '42501';
  end if;
  if d.status = 'pending' then
    raise exception 'This document is already waiting for review';
  end if;
  if p_reviewer_id = d.owner_id then
    raise exception 'Pick a reviewer other than the document owner';
  end if;
  if not exists (select 1 from public.profiles
                 where id = p_reviewer_id and company_id = d.company_id and role in ('reviewer', 'admin')) then
    raise exception 'That person cannot review documents';
  end if;
  update public.documents set status = 'pending', reviewer_id = p_reviewer_id where id = p_document_id;
end $$;

create or replace function public.review_document(p_document_id uuid, p_decision public.doc_status, p_comment text default null)
returns void language plpgsql security definer set search_path = public as $$
declare d public.documents;
begin
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected';
  end if;
  select * into d from public.documents where id = p_document_id and deleted_at is null;
  if d.id is null or d.company_id is distinct from public.auth_company_id() then
    raise exception 'Document not found' using errcode = 'P0002';
  end if;
  if d.status <> 'pending' then
    raise exception 'This document is not waiting for review';
  end if;
  if not (public.auth_role() = 'admin' or d.reviewer_id = auth.uid()) then
    raise exception 'Only the assigned reviewer or an admin can decide' using errcode = '42501';
  end if;

  update public.documents set status = p_decision where id = p_document_id;

  if nullif(btrim(coalesce(p_comment, '')), '') is not null then
    insert into public.comments (document_id, author_id, body)
    values (p_document_id, auth.uid(),
            case when p_decision = 'approved' then 'Approved: ' else 'Rejected: ' end || left(btrim(p_comment), 1980));
  end if;
end $$;

------------------------------------------------------------------ trash
create or replace function public.soft_delete_document(p_document_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_manage_document(p_document_id) then
    raise exception 'Only the owner or an admin can delete this document' using errcode = '42501';
  end if;
  update public.documents set deleted_at = now(), deleted_by = auth.uid()
   where id = p_document_id and deleted_at is null;
end $$;

create or replace function public.restore_from_trash(p_document_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_manage_document(p_document_id) then
    raise exception 'Only the owner or an admin can restore this document' using errcode = '42501';
  end if;
  update public.documents set deleted_at = null, deleted_by = null
   where id = p_document_id and deleted_at > now() - interval '30 days';
  if not found then
    raise exception 'This document is past the 30-day recovery window';
  end if;
end $$;

------------------------------------------------------------------ access logs
create or replace function public.log_document_view(p_document_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_view_document(p_document_id) then
    raise exception 'Document not found' using errcode = 'P0002';
  end if;
  perform public.write_audit((select company_id from public.documents where id = p_document_id),
                             'document.viewed', p_document_id, null, '{}'::jsonb);
end $$;

create or replace function public.log_document_download(p_document_id uuid, p_version_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_view_document(p_document_id) then
    raise exception 'Document not found' using errcode = 'P0002';
  end if;
  perform public.write_audit((select company_id from public.documents where id = p_document_id),
    'document.downloaded', p_document_id, p_version_id,
    jsonb_build_object('version_no',
      (select version_no from public.document_versions where id = p_version_id and document_id = p_document_id)));
end $$;

------------------------------------------------------------------ invitations & users
-- Public lookup for the /invite/:token screen (works before login).
create or replace function public.get_invitation(p_token text)
returns table (company_name text, email text, role public.user_role, status public.invite_status, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.name, i.email, i.role,
         case when i.status = 'pending' and i.expires_at <= now() then 'expired'::public.invite_status else i.status end,
         i.expires_at
  from public.invitations i join public.companies c on c.id = i.company_id
  where i.token = p_token;
$$;

-- For people who already had an account (or signed up without the token).
create or replace function public.accept_invitation(p_token text)
returns void language plpgsql security definer set search_path = public as $$
declare inv public.invitations; me public.profiles;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null then raise exception 'Log in first'; end if;
  select * into inv from public.invitations where token = p_token;
  if inv.id is null then raise exception 'Invitation not found'; end if;
  if inv.status <> 'pending' or inv.expires_at <= now() then
    raise exception 'This invitation is no longer valid';
  end if;
  if lower(inv.email) <> lower(me.email) then
    raise exception 'This invitation was sent to %, but you are logged in as %', inv.email, me.email;
  end if;
  if me.company_id is not null and me.company_id <> inv.company_id then
    raise exception 'Your account already belongs to another company';
  end if;
  update public.profiles set company_id = inv.company_id, role = inv.role where id = me.id;
  update public.invitations set status = 'accepted' where id = inv.id;
end $$;

create or replace function public.admin_set_role(p_user_id uuid, p_role public.user_role)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.auth_role() is distinct from 'admin' then
    raise exception 'Only admins can change roles' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'You cannot change your own role';
  end if;
  update public.profiles set role = p_role
   where id = p_user_id and company_id = public.auth_company_id();
  if not found then raise exception 'User not found'; end if;
end $$;

create or replace function public.revoke_invitation(p_invitation_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.auth_role() is distinct from 'admin' then
    raise exception 'Only admins can revoke invitations' using errcode = '42501';
  end if;
  update public.invitations set status = 'revoked'
   where id = p_invitation_id and company_id = public.auth_company_id() and status = 'pending';
end $$;
