-- DocKy · 0002 · security-definer helpers used by RLS policies.
-- They run as the owner, so they read tables without re-entering RLS (no recursion).

create or replace function public.auth_company_id()
returns uuid language sql stable security definer set search_path = public as $$
  select company_id from public.profiles where id = auth.uid();
$$;

create or replace function public.auth_role()
returns public.user_role language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid();
$$;

-- Trashed documents are visible only to their owner and admins (so Trash works
-- but sharing a deleted doc leaks nothing).
create or replace function public.can_view_document(doc_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.documents d
    where d.id = doc_id
      and d.company_id = public.auth_company_id()
      and (
        public.auth_role() = 'admin'
        or d.owner_id = auth.uid()
        or (
          d.deleted_at is null
          and (
            d.reviewer_id = auth.uid()
            or exists (select 1 from public.document_shares s
                       where s.document_id = d.id and s.user_id = auth.uid())
          )
        )
      )
  );
$$;

create or replace function public.can_edit_document(doc_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.documents d
    where d.id = doc_id
      and d.deleted_at is null
      and d.company_id = public.auth_company_id()
      and (
        public.auth_role() = 'admin'
        or d.owner_id = auth.uid()
        or exists (select 1 from public.document_shares s
                   where s.document_id = d.id and s.user_id = auth.uid() and s.permission = 'edit')
      )
  );
$$;

-- Share / delete / submit: admin for all, everyone else only their own.
create or replace function public.can_manage_document(doc_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.documents d
    where d.id = doc_id
      and d.company_id = public.auth_company_id()
      and (public.auth_role() = 'admin' or d.owner_id = auth.uid())
  );
$$;

-- Storage object names look like {company_id}/{document_id}/v{n}-{uuid}.{ext}.
-- Returns null for anything malformed so a bad path fails closed.
create or replace function public.storage_doc_id(object_name text)
returns uuid language plpgsql immutable set search_path = public as $$
declare part text := split_part(object_name, '/', 2);
begin
  if part ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return part::uuid;
  end if;
  return null;
end $$;

-- Internal writers. Not callable by clients (execute revoked in 0005).
create or replace function public.write_audit(
  p_company_id uuid, p_action text, p_document_id uuid default null,
  p_version_id uuid default null, p_details jsonb default '{}'::jsonb, p_actor uuid default auth.uid()
) returns void language sql security definer set search_path = public as $$
  insert into public.audit_logs (company_id, actor_id, action, document_id, version_id, details)
  values (p_company_id, p_actor, p_action, p_document_id, p_version_id, coalesce(p_details, '{}'::jsonb));
$$;

create or replace function public.notify(p_user uuid, p_type text, p_document_id uuid, p_message text)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, type, document_id, message)
  select p_user, p_type, p_document_id, p_message
  where p_user is not null and p_user is distinct from auth.uid();  -- never notify yourself
$$;

create or replace function public.display_name(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(full_name, ''), email, 'Someone') from public.profiles where id = p_user;
$$;

create or replace function public.doc_label(p_doc uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(title, ''), index_no) from public.documents where id = p_doc;
$$;
