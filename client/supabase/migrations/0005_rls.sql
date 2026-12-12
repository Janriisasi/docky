-- DocKy · 0005 · Row Level Security, column grants, function privileges.
-- Rule of thumb: clients may only write the columns listed in the grants below;
-- everything else (status, ownership, deletion, AI output) goes through
-- security-definer RPCs or the Edge Functions.

alter table public.companies         enable row level security;
alter table public.profiles          enable row level security;
alter table public.invitations       enable row level security;
alter table public.documents         enable row level security;
alter table public.document_versions enable row level security;
alter table public.document_shares   enable row level security;
alter table public.comments          enable row level security;
alter table public.notifications     enable row level security;
alter table public.audit_logs        enable row level security;

-- Start from nothing for client roles, then grant precisely.
revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to anon, authenticated;

------------------------------------------------------------------ companies
grant select on public.companies to authenticated;
create policy "companies: members read their company" on public.companies
  for select to authenticated using (id = public.auth_company_id());

------------------------------------------------------------------ profiles
grant select on public.profiles to authenticated;
grant update (full_name, mobile_number) on public.profiles to authenticated;
create policy "profiles: read self and coworkers" on public.profiles
  for select to authenticated
  using (id = auth.uid() or (company_id is not null and company_id = public.auth_company_id()));
create policy "profiles: update self" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

------------------------------------------------------------------ invitations
grant select, insert on public.invitations to authenticated;
create policy "invitations: admins read" on public.invitations
  for select to authenticated
  using (company_id = public.auth_company_id() and public.auth_role() = 'admin');
create policy "invitations: admins create" on public.invitations
  for insert to authenticated
  with check (company_id = public.auth_company_id() and public.auth_role() = 'admin'
              and invited_by = auth.uid() and status = 'pending');

------------------------------------------------------------------ documents
grant select on public.documents to authenticated;
grant insert (company_id, owner_id, title, source) on public.documents to authenticated;
grant update (title, doc_type, tags, fields, summary) on public.documents to authenticated;

create policy "documents: read if viewable" on public.documents
  for select to authenticated using (public.can_view_document(id));
create policy "documents: create own" on public.documents
  for insert to authenticated
  with check (company_id = public.auth_company_id() and owner_id = auth.uid() and source in ('upload', 'scan'));
create policy "documents: edit if editable" on public.documents
  for update to authenticated
  using (public.can_edit_document(id)) with check (public.can_edit_document(id));
-- no DELETE policy: deletion is soft, via soft_delete_document()

------------------------------------------------------------------ versions (immutable)
grant select on public.document_versions to authenticated;
grant insert (document_id, storage_path, file_name, mime_type, size_bytes, note)
  on public.document_versions to authenticated;
create policy "versions: read if doc viewable" on public.document_versions
  for select to authenticated using (public.can_view_document(document_id));
create policy "versions: add if doc editable" on public.document_versions
  for insert to authenticated
  with check (
    public.can_edit_document(document_id)
    -- the file must live under this document's own folder in this company
    and storage_path like public.auth_company_id()::text || '/' || document_id::text || '/%'
  );
-- no UPDATE / DELETE policies: versions are immutable

------------------------------------------------------------------ shares
grant select, insert, update (permission), delete on public.document_shares to authenticated;
create policy "shares: read if doc viewable" on public.document_shares
  for select to authenticated using (public.can_view_document(document_id));
create policy "shares: managers add coworkers" on public.document_shares
  for insert to authenticated
  with check (
    public.can_manage_document(document_id)
    and granted_by = auth.uid()
    and user_id <> auth.uid()
    and exists (select 1 from public.profiles p where p.id = user_id and p.company_id = public.auth_company_id())
  );
create policy "shares: managers change permission" on public.document_shares
  for update to authenticated
  using (public.can_manage_document(document_id)) with check (public.can_manage_document(document_id));
create policy "shares: managers remove" on public.document_shares
  for delete to authenticated using (public.can_manage_document(document_id));

------------------------------------------------------------------ comments
grant select, insert (document_id, author_id, body) on public.comments to authenticated;
create policy "comments: read if doc viewable" on public.comments
  for select to authenticated using (public.can_view_document(document_id));
create policy "comments: write if doc viewable" on public.comments
  for insert to authenticated
  with check (author_id = auth.uid() and public.can_view_document(document_id));

------------------------------------------------------------------ notifications
grant select, update (read_at) on public.notifications to authenticated;
create policy "notifications: read own" on public.notifications
  for select to authenticated using (user_id = auth.uid());
create policy "notifications: mark own read" on public.notifications
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

------------------------------------------------------------------ audit log (append-only)
grant select on public.audit_logs to authenticated;
create policy "audit: admins read company, others read viewable docs" on public.audit_logs
  for select to authenticated
  using (
    company_id = public.auth_company_id()
    and (public.auth_role() = 'admin'
         or (document_id is not null and public.can_view_document(document_id)))
  );
-- Deliberately no INSERT / UPDATE / DELETE policy for anyone. Belt and braces:
revoke insert, update, delete, truncate on public.audit_logs from anon, authenticated;

-- Even privileged roles can't rewrite history through normal DML.
create or replace function public.audit_logs_immutable()
returns trigger language plpgsql as $$
begin
  raise exception 'audit_logs is append-only';
end $$;
create trigger audit_logs_no_update before update or delete on public.audit_logs
  for each row execute function public.audit_logs_immutable();
create trigger audit_logs_no_truncate before truncate on public.audit_logs
  for each statement execute function public.audit_logs_immutable();

------------------------------------------------------------------ function privileges
-- PUBLIC holds EXECUTE by default, so reset it and grant explicitly.
revoke execute on all functions in schema public from public, anon;
grant  execute on all functions in schema public to authenticated, service_role;

-- Internal writers: never callable from the API.
revoke execute on function public.write_audit(uuid, text, uuid, uuid, jsonb, uuid) from authenticated;
revoke execute on function public.notify(uuid, text, uuid, text) from authenticated;
revoke execute on function public.handle_new_user() from authenticated;

-- Only the invite lookup is available before login.
grant execute on function public.get_invitation(text) to anon;
