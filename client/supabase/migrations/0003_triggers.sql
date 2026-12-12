-- DocKy · 0003 · triggers: profiles from auth, index numbers, search vector,
-- versioning, audit trail and notifications.
-- Postgres fires same-timing triggers alphabetically, hence the a_/b_ prefixes.

------------------------------------------------------------------ new users
-- Profile row for every auth user. A valid invitation token in the signup
-- metadata assigns company + role; otherwise company_id stays null.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare inv public.invitations;
begin
  select * into inv from public.invitations
  where token = new.raw_user_meta_data ->> 'invite_token'
    and lower(email) = lower(new.email)
    and status = 'pending'
    and expires_at > now()
  limit 1;

  insert into public.profiles (id, email, full_name, mobile_number, company_id, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.raw_user_meta_data ->> 'mobile_number',
    inv.company_id,
    coalesce(inv.role, 'employee')
  );

  if inv.id is not null then
    update public.invitations set status = 'accepted' where id = inv.id;
  end if;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.audit_profile()
returns trigger language plpgsql security definer set search_path = public as $$
declare admin_id uuid;
begin
  if tg_op = 'INSERT' and new.company_id is not null
     or tg_op = 'UPDATE' and old.company_id is null and new.company_id is not null then
    perform public.write_audit(new.company_id, 'user.joined', null, null,
      jsonb_build_object('user_id', new.id, 'email', new.email, 'role', new.role), new.id);
    for admin_id in select id from public.profiles
                    where company_id = new.company_id and role = 'admin' and id <> new.id loop
      perform public.notify(admin_id, 'user_joined', null,
        coalesce(nullif(new.full_name, ''), new.email) || ' joined as ' || new.role);
    end loop;
  elsif tg_op = 'UPDATE' and old.role is distinct from new.role and new.company_id is not null then
    perform public.write_audit(new.company_id, 'user.role_changed', null, null,
      jsonb_build_object('user_id', new.id, 'email', new.email, 'from', old.role, 'to', new.role));
    perform public.notify(new.id, 'role_changed', null, 'Your role is now ' || new.role);
  end if;
  return new;
end $$;

create trigger audit_profile after insert or update on public.profiles
  for each row execute function public.audit_profile();

------------------------------------------------------------------ invitations
create or replace function public.audit_invitation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.write_audit(new.company_id, 'user.invited', null, null,
      jsonb_build_object('email', new.email, 'role', new.role));
  elsif old.status is distinct from new.status and new.status = 'revoked' then
    perform public.write_audit(new.company_id, 'user.invite_revoked', null, null,
      jsonb_build_object('email', new.email));
  end if;
  return new;
end $$;

create trigger audit_invitation after insert or update on public.invitations
  for each row execute function public.audit_invitation();

------------------------------------------------------------------ documents
create or replace function public.a_document_defaults()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.index_no := 'DOC-' || to_char(now(), 'YYYY') || '-' ||
                    lpad(nextval('public.document_index_seq')::text, 5, '0');
  else
    new.updated_at := now();
    new.index_no := old.index_no;   -- index numbers are permanent
  end if;
  -- keep tags tidy: lowercase, trimmed, unique, non-empty
  new.tags := coalesce((
    select array_agg(distinct t) from (
      select lower(btrim(x)) t from unnest(new.tags) x
    ) s where t <> ''
  ), '{}');
  return new;
end $$;

create trigger a_document_defaults before insert or update on public.documents
  for each row execute function public.a_document_defaults();

-- Weights: title A; tags + type + index number B; OCR text C.
create or replace function public.b_document_search_vector()
returns trigger language plpgsql set search_path = public as $$
begin
  new.search_vector :=
      setweight(to_tsvector('simple', coalesce(new.title, '')), 'A')
   || setweight(to_tsvector('simple',
        coalesce(array_to_string(new.tags, ' '), '') || ' ' ||
        coalesce(replace(new.doc_type, '_', ' '), '') || ' ' ||
        coalesce(new.index_no, '')), 'B')
   || setweight(to_tsvector('simple', coalesce(new.ocr_text, '')), 'C');
  return new;
end $$;

create trigger b_document_search_vector before insert or update on public.documents
  for each row execute function public.b_document_search_vector();

create or replace function public.audit_document()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  label text := coalesce(nullif(new.title, ''), new.index_no);
  share_user uuid;
begin
  if tg_op = 'INSERT' then
    perform public.write_audit(new.company_id, 'document.created', new.id, null,
      jsonb_build_object('index_no', new.index_no, 'source', new.source),
      coalesce(auth.uid(), new.owner_id));
    return new;
  end if;

  -- Human metadata edits only. AI writes (service role, no auth.uid()) are
  -- recorded separately as ai.extracted by the Edge Function.
  if auth.uid() is not null and (
       old.title    is distinct from new.title    or
       old.doc_type is distinct from new.doc_type or
       old.tags     is distinct from new.tags     or
       old.fields   is distinct from new.fields   or
       old.summary  is distinct from new.summary) then
    perform public.write_audit(new.company_id, 'document.metadata_updated', new.id, null,
      jsonb_build_object(
        'before', jsonb_strip_nulls(jsonb_build_object(
          'title',    case when old.title    is distinct from new.title    then to_jsonb(old.title) end,
          'doc_type', case when old.doc_type is distinct from new.doc_type then to_jsonb(old.doc_type) end,
          'tags',     case when old.tags     is distinct from new.tags     then to_jsonb(old.tags) end,
          'fields',   case when old.fields   is distinct from new.fields   then old.fields end,
          'summary',  case when old.summary  is distinct from new.summary  then to_jsonb(old.summary) end)),
        'after', jsonb_strip_nulls(jsonb_build_object(
          'title',    case when old.title    is distinct from new.title    then to_jsonb(new.title) end,
          'doc_type', case when old.doc_type is distinct from new.doc_type then to_jsonb(new.doc_type) end,
          'tags',     case when old.tags     is distinct from new.tags     then to_jsonb(new.tags) end,
          'fields',   case when old.fields   is distinct from new.fields   then new.fields end,
          'summary',  case when old.summary  is distinct from new.summary  then to_jsonb(new.summary) end))));
  end if;

  if old.status is distinct from new.status then
    if new.status = 'pending' then
      perform public.write_audit(new.company_id, 'document.submitted', new.id, null,
        jsonb_build_object('reviewer_id', new.reviewer_id, 'reviewer', public.display_name(new.reviewer_id)));
      perform public.notify(new.reviewer_id, 'review_requested', new.id,
        coalesce(public.display_name(auth.uid()), 'Someone') || ' asked you to review ' || label);
    elsif new.status in ('approved', 'rejected') then
      perform public.write_audit(new.company_id, 'document.' || new.status::text, new.id, null, '{}'::jsonb);
      perform public.notify(new.owner_id, 'review_' || new.status::text, new.id,
        label || ' was ' || new.status::text || ' by ' || coalesce(public.display_name(auth.uid()), 'a reviewer'));
    end if;
  end if;

  if old.deleted_at is null and new.deleted_at is not null then
    perform public.write_audit(new.company_id, 'document.deleted', new.id, null, '{}'::jsonb);
  elsif old.deleted_at is not null and new.deleted_at is null then
    perform public.write_audit(new.company_id, 'document.restored_from_trash', new.id, null, '{}'::jsonb);
  end if;

  return new;
end $$;

create trigger audit_document after insert or update on public.documents
  for each row execute function public.audit_document();

------------------------------------------------------------------ versions
-- Version numbers are assigned here (row lock on the parent prevents races).
create or replace function public.a_version_number()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.documents where id = new.document_id for update;
  select coalesce(max(version_no), 0) + 1 into new.version_no
  from public.document_versions where document_id = new.document_id;
  new.uploaded_by := coalesce(new.uploaded_by, auth.uid());
  return new;
end $$;

create trigger a_version_number before insert on public.document_versions
  for each row execute function public.a_version_number();

-- Every new version becomes current. Fresh uploads queue for AI; restores and
-- seeded versions that already carry OCR text are ready immediately.
create or replace function public.after_version_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare d public.documents;
begin
  update public.documents
     set current_version_id = new.id,
         ocr_text           = new.ocr_text,
         processing_status  = case when new.ocr_text is null then 'queued' else 'done' end::public.processing_status,
         processing_error   = null
   where id = new.document_id
  returning * into d;

  if new.restored_from_version_id is null then
    perform public.write_audit(d.company_id, 'document.version_uploaded', d.id, new.id,
      jsonb_build_object('version_no', new.version_no, 'file_name', new.file_name, 'size_bytes', new.size_bytes),
      coalesce(auth.uid(), new.uploaded_by));
  else
    perform public.write_audit(d.company_id, 'document.version_restored', d.id, new.id,
      jsonb_build_object('version_no', new.version_no,
        'restored_from_version_no', (select version_no from public.document_versions where id = new.restored_from_version_id)),
      coalesce(auth.uid(), new.uploaded_by));
  end if;
  return new;
end $$;

create trigger after_version_insert after insert on public.document_versions
  for each row execute function public.after_version_insert();

------------------------------------------------------------------ shares
create or replace function public.audit_share()
returns trigger language plpgsql security definer set search_path = public as $$
declare d public.documents;
begin
  select * into d from public.documents where id = coalesce(new.document_id, old.document_id);
  if d.id is null then return null; end if;  -- parent being deleted
  if tg_op = 'INSERT' then
    perform public.write_audit(d.company_id, 'document.shared', d.id, null,
      jsonb_build_object('user_id', new.user_id, 'user', public.display_name(new.user_id), 'permission', new.permission));
    perform public.notify(new.user_id, 'shared', d.id,
      coalesce(public.display_name(auth.uid()), 'Someone') || ' shared ' ||
      coalesce(nullif(d.title, ''), d.index_no) || ' with you (' || new.permission || ')');
  elsif tg_op = 'UPDATE' and old.permission is distinct from new.permission then
    perform public.write_audit(d.company_id, 'document.shared', d.id, null,
      jsonb_build_object('user_id', new.user_id, 'user', public.display_name(new.user_id),
                         'permission', new.permission, 'changed_from', old.permission));
  elsif tg_op = 'DELETE' then
    perform public.write_audit(d.company_id, 'document.unshared', d.id, null,
      jsonb_build_object('user_id', old.user_id, 'user', public.display_name(old.user_id)));
  end if;
  return null;
end $$;

create trigger audit_share after insert or update or delete on public.document_shares
  for each row execute function public.audit_share();

------------------------------------------------------------------ comments
create or replace function public.audit_comment()
returns trigger language plpgsql security definer set search_path = public as $$
declare d public.documents; uid uuid;
begin
  select * into d from public.documents where id = new.document_id;
  perform public.write_audit(d.company_id, 'comment.added', d.id, null,
    jsonb_build_object('comment_id', new.id, 'excerpt', left(new.body, 140)), new.author_id);
  -- owner + everyone it's shared with (notify() skips the author)
  for uid in
    select d.owner_id union select user_id from public.document_shares where document_id = d.id
  loop
    perform public.notify(uid, 'comment', d.id,
      coalesce(public.display_name(new.author_id), 'Someone') || ' commented on ' ||
      coalesce(nullif(d.title, ''), d.index_no));
  end loop;
  return new;
end $$;

create trigger audit_comment after insert on public.comments
  for each row execute function public.audit_comment();
