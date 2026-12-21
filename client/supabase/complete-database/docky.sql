-- DocKy · 0001 · enums, tables, indexes
-- Every table gets RLS enabled in 0005; nothing is readable until policies exist.

create type public.user_role         as enum ('admin', 'employee', 'reviewer');
create type public.doc_status        as enum ('draft', 'pending', 'approved', 'rejected');
create type public.doc_source        as enum ('upload', 'scan', 'email');
create type public.share_permission  as enum ('view', 'edit');
create type public.invite_status     as enum ('pending', 'accepted', 'revoked', 'expired');
create type public.processing_status as enum ('queued', 'processing', 'done', 'failed');

create table public.companies (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  company_id    uuid references public.companies (id),
  full_name     text not null default '',
  email         text not null,
  mobile_number text,
  role          public.user_role not null default 'employee',
  created_at    timestamptz not null default now()
);
create index profiles_company_idx on public.profiles (company_id);

create table public.invitations (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  email       text not null,
  role        public.user_role not null,
  -- 64 hex chars of randomness without needing pgcrypto
  token       text not null unique
              default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  invited_by  uuid references public.profiles (id),
  status      public.invite_status not null default 'pending',
  expires_at  timestamptz not null default now() + interval '7 days',
  created_at  timestamptz not null default now(),
  constraint invitations_role_not_admin check (role <> 'admin')
);
create index invitations_company_idx on public.invitations (company_id);
create unique index invitations_one_pending_per_email
  on public.invitations (company_id, lower(email)) where status = 'pending';

create sequence public.document_index_seq;

create table public.documents (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null references public.companies (id),
  index_no           text unique,                         -- DOC-YYYY-##### (trigger)
  title              text,                                -- null = user hasn't named it; AI may fill
  doc_type           text,
  tags               text[] not null default '{}',
  fields             jsonb not null default '{}'::jsonb,
  summary            text,
  ocr_text           text,
  status             public.doc_status not null default 'draft',
  source             public.doc_source not null default 'upload',
  processing_status  public.processing_status not null default 'queued',
  processing_error   text,
  owner_id           uuid not null references public.profiles (id),
  reviewer_id        uuid references public.profiles (id),
  current_version_id uuid,                                -- FK added below (circular)
  search_vector      tsvector,
  deleted_at         timestamptz,
  deleted_by         uuid references public.profiles (id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint documents_title_len check (title is null or char_length(title) <= 200),
  constraint documents_tags_len  check (cardinality(tags) <= 20)
);
create index documents_company_idx   on public.documents (company_id, updated_at desc);
create index documents_owner_idx     on public.documents (owner_id);
create index documents_reviewer_idx  on public.documents (reviewer_id) where status = 'pending';
create index documents_deleted_idx   on public.documents (deleted_at) where deleted_at is not null;
create index documents_search_idx    on public.documents using gin (search_vector);

create table public.document_versions (
  id                        uuid primary key default gen_random_uuid(),
  document_id               uuid not null references public.documents (id) on delete cascade,
  version_no                int not null,                 -- set by trigger
  storage_path              text not null,
  file_name                 text not null,
  mime_type                 text not null,
  size_bytes                bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  ocr_text                  text,
  uploaded_by               uuid references public.profiles (id),
  restored_from_version_id  uuid references public.document_versions (id),
  note                      text check (note is null or char_length(note) <= 500),
  created_at                timestamptz not null default now(),
  unique (document_id, version_no),
  constraint versions_mime check (mime_type in ('application/pdf', 'image/jpeg', 'image/png'))
);
create index versions_document_idx on public.document_versions (document_id, version_no desc);

alter table public.documents
  add constraint documents_current_version_fk
  foreign key (current_version_id) references public.document_versions (id) on delete set null;

create table public.document_shares (
  document_id uuid not null references public.documents (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  permission  public.share_permission not null default 'view',
  granted_by  uuid references public.profiles (id),
  created_at  timestamptz not null default now(),
  primary key (document_id, user_id)
);
create index shares_user_idx on public.document_shares (user_id);

create table public.comments (
  id          uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  author_id   uuid not null references public.profiles (id),
  body        text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at  timestamptz not null default now()
);
create index comments_document_idx on public.comments (document_id, created_at);

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  type        text not null,
  document_id uuid references public.documents (id) on delete cascade,
  message     text not null,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

create table public.audit_logs (
  id          bigint generated always as identity primary key,
  company_id  uuid not null references public.companies (id),
  actor_id    uuid references public.profiles (id),
  action      text not null,
  -- no FK cascade: audit rows must outlive anything they describe
  document_id uuid,
  version_id  uuid,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index audit_company_idx  on public.audit_logs (company_id, created_at desc);
create index audit_document_idx on public.audit_logs (document_id, created_at desc);
create index audit_actor_idx    on public.audit_logs (actor_id);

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

-- DocKy · 0006 · private storage bucket + policies.
-- Path: {company_id}/{document_id}/v{n}-{uuid}.{ext}
-- Files are only ever served through 60-second signed URLs.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "docky: read files of viewable documents" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'documents'
    and split_part(name, '/', 1) = public.auth_company_id()::text
    and public.can_view_document(public.storage_doc_id(name))
  );

create policy "docky: upload into editable documents" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'documents'
    and split_part(name, '/', 1) = public.auth_company_id()::text
    and public.can_edit_document(public.storage_doc_id(name))
  );
-- No update/delete policies: stored files are immutable, like versions.

-- DocKy · 0007 · stream notifications to the bell icon (RLS still applies).
alter publication supabase_realtime add table public.notifications;

-- DocKy · seed data. Run AFTER the migrations (supabase db reset does this automatically).
-- Demo password for every account: DocKy-Demo-2026!
-- Then upload the sample files: npm run seed:files  (see README).
-- `act as` lines set the JWT claim so triggers record realistic actors in the audit log.

begin;

insert into public.companies (id, name) values ('11111111-1111-4111-8111-111111111111', 'GECO Demo Corp');

-- Auth users (the on_auth_user_created trigger creates their profiles)
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
values ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'admin@geco-demo.com',
  extensions.crypt('DocKy-Demo-2026!', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', '{"full_name":"Maria Santos","mobile_number":"+639171110001"}', now(), now(), '', '', '', '');
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
values ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'paolo@geco-demo.com',
  extensions.crypt('DocKy-Demo-2026!', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', '{"full_name":"Paolo Reyes","mobile_number":"+639171110002"}', now(), now(), '', '', '', '');
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
values ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'liza@geco-demo.com',
  extensions.crypt('DocKy-Demo-2026!', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', '{"full_name":"Liza Tan","mobile_number":"+639171110003"}', now(), now(), '', '', '', '');
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
values ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'ramon@geco-demo.com',
  extensions.crypt('DocKy-Demo-2026!', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', '{"full_name":"Ramon Cruz","mobile_number":"+639171110004"}', now(), now(), '', '', '', '');
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text,
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now(), now()
from auth.users u where u.email like '%@geco-demo.com';

-- Put everyone in the company (admin first so later joins notify her)
update public.profiles set company_id = '11111111-1111-4111-8111-111111111111', role = 'admin' where id = 'a0000000-0000-4000-8000-000000000001';
update public.profiles set company_id = '11111111-1111-4111-8111-111111111111', role = 'employee' where id = 'a0000000-0000-4000-8000-000000000002';
update public.profiles set company_id = '11111111-1111-4111-8111-111111111111', role = 'employee' where id = 'a0000000-0000-4000-8000-000000000003';
update public.profiles set company_id = '11111111-1111-4111-8111-111111111111', role = 'reviewer' where id = 'a0000000-0000-4000-8000-000000000004';

-- Visayan Office Supply invoice INV-2026-0412
do $$ begin perform set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', false); end $$;  -- act as paolo
insert into public.documents (id, company_id, owner_id, title, doc_type, tags, fields, summary, source, created_at)
values ('d0000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'a0000000-0000-4000-8000-000000000002', 'Visayan Office Supply invoice INV-2026-0412', 'invoice',
  array['visayan office supply', 'office supplies', 'november', 'toner']::text[], '{"vendor": "Visayan Office Supply Co.", "customer": "GECO Demo Corp", "document_number": "INV-2026-0412", "date": "2026-11-03", "due_date": "2026-12-03", "total_amount": 21790.0, "currency": "PHP"}'::jsonb, 'Invoice from Visayan Office Supply Co. for paper, toner, archive boxes and ballpens, total PHP 21,790.00, due 3 Dec 2026.', 'scan', '2026-11-04 09:12+08');
insert into public.document_versions (document_id, version_no, storage_path, file_name, mime_type, size_bytes, ocr_text, uploaded_by, note, created_at)
values ('d0000000-0000-4000-8000-000000000001', 0, '11111111-1111-4111-8111-111111111111/d0000000-0000-4000-8000-000000000001/v1-seed.png', '01-invoice-v1.png', 'image/png', 91393, 'Visayan Office Supply Co.
Ledesma St., Iloilo City  |  TIN 004-882-117-000

SALES INVOICE
Invoice No.  INV-2026-0412
Date  2026-11-03
Due date  2026-12-03
Bill to  GECO Demo Corp
Unit 5, Atrium Building, Iloilo Business Park, Iloilo City

A4 bond paper, ream x40  PHP 9,400.00
Toner cartridge TN-2380 x6  PHP 8,700.00
Archive boxes x25  PHP 2,450.00
TOTAL DUE  PHP 20,550.00

Payment terms: 30 days. Please pay via bank transfer to BPI 0123-4567-89. Thank you for your business!', 'a0000000-0000-4000-8000-000000000002', 'Phone scan', '2026-11-04 09:12+08');
insert into public.document_versions (document_id, version_no, storage_path, file_name, mime_type, size_bytes, ocr_text, uploaded_by, note, created_at)
values ('d0000000-0000-4000-8000-000000000001', 0, '11111111-1111-4111-8111-111111111111/d0000000-0000-4000-8000-000000000001/v2-seed.png', '01-invoice-v2.png', 'image/png', 92750, 'Visayan Office Supply Co.
Ledesma St., Iloilo City  |  TIN 004-882-117-000

SALES INVOICE
Invoice No.  INV-2026-0412
Date  2026-11-03
Due date  2026-12-03
Bill to  GECO Demo Corp
Unit 5, Atrium Building, Iloilo Business Park, Iloilo City

A4 bond paper, ream x40  PHP 9,400.00
Toner cartridge TN-2380 x6  PHP 8,700.00
Archive boxes x25  PHP 2,450.00
Ballpen, black (box of 50) x4  PHP 1,240.00
TOTAL DUE  PHP 21,790.00

REVISED: added ballpens per PO-0088 amendment. Payment terms: 30 days.', 'a0000000-0000-4000-8000-000000000002', 'Supplier sent revised invoice', '2026-11-06 14:40+08');
insert into public.document_versions (document_id, version_no, storage_path, file_name, mime_type, size_bytes, ocr_text, uploaded_by, note, created_at)
values ('d0000000-0000-4000-8000-000000000001', 0, '11111111-1111-4111-8111-111111111111/d0000000-0000-4000-8000-000000000001/v3-seed.png', '01-invoice-v3.png', 'image/png', 103114, 'Visayan Office Supply Co.
Ledesma St., Iloilo City  |  TIN 004-882-117-000

SALES INVOICE
Invoice No.  INV-2026-0412
Date  2026-11-03
Due date  2026-12-03
Bill to  GECO Demo Corp
Unit 5, Atrium Building, Iloilo Business Park, Iloilo City

A4 bond paper, ream x40  PHP 9,400.00
Toner cartridge TN-2380 x6  PHP 8,700.00
Archive boxes x25  PHP 2,450.00
Ballpen, black (box of 50) x4  PHP 1,240.00
TOTAL DUE  PHP 21,790.00

REVISED: added ballpens per PO-0088 amendment. 5% discount for payment before Nov 30 (WRONG COPY - unsigned).', 'a0000000-0000-4000-8000-000000000002', 'Re-scanned copy', '2026-11-07 10:05+08');
update public.documents set status = 'pending', reviewer_id = 'a0000000-0000-4000-8000-000000000004' where id = 'd0000000-0000-4000-8000-000000000001';
do $$ begin perform set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}', false); end $$;  -- act as ramon
update public.documents set status = 'approved' where id = 'd0000000-0000-4000-8000-000000000001';

-- Molo Hardware receipt 118204
do $$ begin perform set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}', false); end $$;  -- act as liza
insert into public.documents (id, company_id, owner_id, title, doc_type, tags, fields, summary, source, created_at)
values ('d0000000-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'a0000000-0000-4000-8000-000000000003', 'Molo Hardware receipt 118204', 'receipt',
  array['molo hardware', 'electrical', 'office repairs']::text[], '{"vendor": "Molo Hardware & Construction Supply", "customer": "GECO Demo Corp", "document_number": "118204", "date": "2026-11-18", "due_date": null, "total_amount": 2315.5, "currency": "PHP"}'::jsonb, 'Cash receipt from Molo Hardware for extension cords, LED bulbs and cable ties, total PHP 2,315.50.', 'scan', '2026-11-18 16:30+08');
insert into public.document_versions (document_id, version_no, storage_path, file_name, mime_type, size_bytes, ocr_text, uploaded_by, note, created_at)
values ('d0000000-0000-4000-8000-000000000002', 0, '11111111-1111-4111-8111-111111111111/d0000000-0000-4000-8000-000000000002/v1-seed.png', '02-receipt.png', 'image/png', 58506, 'Molo Hardware & Construction Supply
M.H. del Pilar St., Molo, Iloilo City

OFFICIAL RECEIPT No. 118204
Date  2026-11-18
Sold to  GECO Demo Corp
Extension cord 10m x2  PHP 1,180.00
LED bulb 12W x6  PHP 714.00
Cable ties pack x3  PHP 421.50
TOTAL  PHP 2,315.50
Cash payment received. VAT included.', 'a0000000-0000-4000-8000-000000000003', null, '2026-11-18 16:30+08');

-- Purchase order PO-0088 Panay Tech laptops
do $$ begin perform set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', false); end $$;  -- act as paolo
insert into public.documents (id, company_id, owner_id, title, doc_type, tags, fields, summary, source, created_at)
values ('d0000000-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', 'a0000000-0000-4000-8000-000000000002', 'Purchase order PO-0088 Panay Tech laptops', 'purchase_order',
  array['panay tech', 'laptops', 'it equipment', 'q4']::text[], '{"vendor": "Panay Tech Distributors", "customer": "GECO Demo Corp", "document_number": "PO-0088", "date": "2026-11-20", "due_date": "2026-12-05", "total_amount": 221960, "currency": "PHP"}'::jsonb, 'Purchase order to Panay Tech Distributors for four laptops, docks and mice, total PHP 221,960.00, delivery by 5 Dec 2026.', 'upload', '2026-11-20 11:02+08');
insert into public.document_versions (document_id, version_no, storage_path, file_name, mime_type, size_bytes, ocr_text, uploaded_by, note, created_at)
values ('d0000000-0000-4000-8000-000000000003', 0, '11111111-1111-4111-8111-111111111111/d0000000-0000-4000-8000-000000000003/v1-seed.png', '03-purchase-order.png', 'image/png', 73690, 'GECO Demo Corp
Unit 5, Atrium Building, Iloilo Business Park, Iloilo City

PURCHASE ORDER PO-0088
Date  2026-11-20
Supplier  Panay Tech Distributors
Deliver by  2026-12-05
Laptop, 14in i5 16GB x4  PHP 196,000.00
USB-C dock x4  PHP 22,400.00
Wireless mouse x4  PHP 3,560.00
TOTAL  PHP 221,960.00
Approved budget: IT equipment refresh, Q4 2026. Requested by Paolo Reyes.', 'a0000000-0000-4000-8000-000000000002', null, '2026-11-20 11:02+08');
update public.documents set status = 'pending', reviewer_id = 'a0000000-0000-4000-8000-000000000004' where id = 'd0000000-0000-4000-8000-000000000003';

-- Memo: updated travel and per diem policy
do $$ begin perform set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', false); end $$;  -- act as admin
insert into public.documents (id, company_id, owner_id, title, doc_type, tags, fields, summary, source, created_at)
values ('d0000000-0000-4000-8000-000000000004', '11111111-1111-4111-8111-111111111111', 'a0000000-0000-4000-8000-000000000001', 'Memo: updated travel and per diem policy', 'memo',
  array['policy', 'travel', 'per diem', 'reimbursement']::text[], '{"vendor": null, "customer": null, "document_number": null, "date": "2026-10-28", "due_date": null, "total_amount": null, "currency": null}'::jsonb, 'Operations memo setting per diem rates from 1 Nov 2026 and requiring receipts to be scanned into DocKy within 5 working days.', 'upload', '2026-10-28 08:45+08');
insert into public.document_versions (document_id, version_no, storage_path, file_name, mime_type, size_bytes, ocr_text, uploaded_by, note, created_at)
values ('d0000000-0000-4000-8000-000000000004', 0, '11111111-1111-4111-8111-111111111111/d0000000-0000-4000-8000-000000000004/v1-seed.pdf', '04-memo.pdf', 'application/pdf', 102452, 'MEMORANDUM
To  All staff
From  Maria Santos, Operations
Date  2026-10-28
Subject  Updated travel and per diem policy
Effective 1 November 2026, the per diem for travel within Panay is PHP 1,200 per day and PHP 2,000 per day for travel to Manila or Cebu.

Receipts must be scanned into DocKy within 5 working days of return. Claims without a scanned receipt will not be reimbursed.

Taxi and ride-hailing fares are reimbursable up to PHP 600 per day. Questions go to the operations team.', 'a0000000-0000-4000-8000-000000000001', null, '2026-10-28 08:45+08');
do $$ begin perform set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', false); end $$;  -- act as admin
update public.documents set status = 'approved' where id = 'd0000000-0000-4000-8000-000000000004';

-- Bacolod Print Works invoice INV-7781
do $$ begin perform set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}', false); end $$;  -- act as liza
insert into public.documents (id, company_id, owner_id, title, doc_type, tags, fields, summary, source, created_at)
values ('d0000000-0000-4000-8000-000000000005', '11111111-1111-4111-8111-111111111111', 'a0000000-0000-4000-8000-000000000003', 'Bacolod Print Works invoice INV-7781', 'invoice',
  array['bacolod print works', 'marketing', 'printing']::text[], '{"vendor": "Bacolod Print Works", "customer": "GECO Demo Corp", "document_number": "INV-7781", "date": "2026-11-25", "due_date": "2026-12-10", "total_amount": 17150.0, "currency": "PHP"}'::jsonb, 'Invoice from Bacolod Print Works for brochures, business cards and banners, total PHP 17,150.00.', 'scan', '2026-11-26 13:20+08');
insert into public.document_versions (document_id, version_no, storage_path, file_name, mime_type, size_bytes, ocr_text, uploaded_by, note, created_at)
values ('d0000000-0000-4000-8000-000000000005', 0, '11111111-1111-4111-8111-111111111111/d0000000-0000-4000-8000-000000000005/v1-seed.png', '05-invoice.png', 'image/png', 86837, 'Bacolod Print Works
Lacson St., Bacolod City  |  TIN 213-554-090-000

SALES INVOICE
Invoice No.  INV-7781
Date  2026-11-25
Due date  2026-12-10
Bill to  GECO Demo Corp
Unit 5, Atrium Building, Iloilo Business Park, Iloilo City

Company brochures, full colour x500  PHP 9,250.00
Business cards, box x12  PHP 4,200.00
Roll-up banner x2  PHP 3,700.00
TOTAL DUE  PHP 17,150.00

Payment terms: 30 days. Please pay via bank transfer to BPI 0123-4567-89. Thank you for your business!', 'a0000000-0000-4000-8000-000000000003', null, '2026-11-26 13:20+08');
update public.documents set status = 'pending', reviewer_id = 'a0000000-0000-4000-8000-000000000004' where id = 'd0000000-0000-4000-8000-000000000005';

-- Taxi fare receipt, airport trip
do $$ begin perform set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', false); end $$;  -- act as paolo
insert into public.documents (id, company_id, owner_id, title, doc_type, tags, fields, summary, source, created_at)
values ('d0000000-0000-4000-8000-000000000006', '11111111-1111-4111-8111-111111111111', 'a0000000-0000-4000-8000-000000000002', 'Taxi fare receipt, airport trip', 'receipt',
  array['taxi', 'travel', 'reimbursement']::text[], '{"vendor": "Iloilo City Taxi Cooperative", "customer": null, "document_number": null, "date": "2026-11-12", "due_date": null, "total_amount": 850, "currency": "PHP"}'::jsonb, 'Taxi fare from the airport to Iloilo Business Park on 12 Nov 2026, PHP 850.00.', 'scan', '2026-11-13 08:10+08');
insert into public.document_versions (document_id, version_no, storage_path, file_name, mime_type, size_bytes, ocr_text, uploaded_by, note, created_at)
values ('d0000000-0000-4000-8000-000000000006', 0, '11111111-1111-4111-8111-111111111111/d0000000-0000-4000-8000-000000000006/v1-seed.png', '06-taxi.png', 'image/png', 27391, 'Iloilo City Taxi Cooperative
FARE RECEIPT
Date  2026-11-12
Trip  Airport - Iloilo Business Park
Plate no.  GAB 4471
FARE  PHP 850.00', 'a0000000-0000-4000-8000-000000000002', null, '2026-11-13 08:10+08');
update public.documents set status = 'pending', reviewer_id = 'a0000000-0000-4000-8000-000000000004' where id = 'd0000000-0000-4000-8000-000000000006';
do $$ begin perform set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}', false); end $$;  -- act as ramon
update public.documents set status = 'rejected' where id = 'd0000000-0000-4000-8000-000000000006';

-- CloudHost PH invoice CH-2026-11-3321
do $$ begin perform set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', false); end $$;  -- act as admin
insert into public.documents (id, company_id, owner_id, title, doc_type, tags, fields, summary, source, created_at)
values ('d0000000-0000-4000-8000-000000000007', '11111111-1111-4111-8111-111111111111', 'a0000000-0000-4000-8000-000000000001', 'CloudHost PH invoice CH-2026-11-3321', 'invoice',
  array['cloudhost', 'hosting', 'it services', 'december']::text[], '{"vendor": "CloudHost PH Inc.", "customer": "GECO Demo Corp", "document_number": "CH-2026-11-3321", "date": "2026-12-01", "due_date": "2026-12-15", "total_amount": 6190.0, "currency": "PHP"}'::jsonb, 'Monthly hosting and storage invoice from CloudHost PH, total PHP 6,190.00, auto-debited on 15 Dec 2026.', 'email', '2026-12-01 07:00+08');
insert into public.document_versions (document_id, version_no, storage_path, file_name, mime_type, size_bytes, ocr_text, uploaded_by, note, created_at)
values ('d0000000-0000-4000-8000-000000000007', 0, '11111111-1111-4111-8111-111111111111/d0000000-0000-4000-8000-000000000007/v1-seed.png', '07-email-invoice.png', 'image/png', 73099, 'CloudHost PH Inc.
BGC, Taguig City  |  billing@cloudhost.example

SALES INVOICE
Invoice No.  CH-2026-11-3321
Date  2026-12-01
Due date  2026-12-15
Bill to  GECO Demo Corp
Unit 5, Atrium Building, Iloilo Business Park, Iloilo City

Business hosting plan, monthly x1  PHP 4,990.00
Extra storage 200GB x1  PHP 1,200.00
TOTAL DUE  PHP 6,190.00

This invoice was sent by email. Auto-debit will run on the due date.', 'a0000000-0000-4000-8000-000000000001', 'Received by email', '2026-12-01 07:00+08');

-- Office lease contract, Atrium Building
do $$ begin perform set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', false); end $$;  -- act as admin
insert into public.documents (id, company_id, owner_id, title, doc_type, tags, fields, summary, source, created_at)
values ('d0000000-0000-4000-8000-000000000008', '11111111-1111-4111-8111-111111111111', 'a0000000-0000-4000-8000-000000000001', 'Office lease contract, Atrium Building', 'contract',
  array['lease', 'atrium properties', 'office', 'contract']::text[], '{"vendor": "Atrium Properties Inc.", "customer": "GECO Demo Corp", "document_number": null, "date": "2026-01-15", "due_date": null, "total_amount": 95000, "currency": "PHP"}'::jsonb, 'Two-year office lease for Unit 5, Atrium Building at PHP 95,000 per month from 1 Feb 2026 to 31 Jan 2028.', 'upload', '2026-01-15 10:00+08');
insert into public.document_versions (document_id, version_no, storage_path, file_name, mime_type, size_bytes, ocr_text, uploaded_by, note, created_at)
values ('d0000000-0000-4000-8000-000000000008', 0, '11111111-1111-4111-8111-111111111111/d0000000-0000-4000-8000-000000000008/v1-seed.pdf', '08-lease.pdf', 'application/pdf', 108817, 'CONTRACT OF LEASE
This lease is entered into on 2026-01-15 between Atrium Properties Inc. (Lessor) and GECO Demo Corp (Lessee).

Premises: Unit 5, Atrium Building, Iloilo Business Park, Iloilo City, with a floor area of 180 square meters.

Term: two (2) years from 1 February 2026 to 31 January 2028. Monthly rent: PHP 95,000.00, payable on or before the 5th of each month.

Security deposit: PHP 190,000.00 equivalent to two months rent, refundable at the end of the term less any unpaid charges.

Either party may terminate with ninety (90) days written notice.', 'a0000000-0000-4000-8000-000000000001', null, '2026-01-15 10:00+08');

-- Sharing
do $$ begin perform set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', false); end $$;  -- act as paolo
insert into public.document_shares (document_id, user_id, permission, granted_by) values ('d0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000003', 'view', 'a0000000-0000-4000-8000-000000000002');
do $$ begin perform set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', false); end $$;  -- act as admin
insert into public.document_shares (document_id, user_id, permission, granted_by) values ('d0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000002', 'view', 'a0000000-0000-4000-8000-000000000001'), ('d0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000003', 'view', 'a0000000-0000-4000-8000-000000000001'), ('d0000000-0000-4000-8000-000000000008', 'a0000000-0000-4000-8000-000000000004', 'edit', 'a0000000-0000-4000-8000-000000000001');

-- Comments
do $$ begin perform set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}', false); end $$;  -- act as ramon
insert into public.comments (document_id, author_id, body) values ('d0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000004', 'Totals match the delivery receipt. Approved.');
do $$ begin perform set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}', false); end $$;  -- act as liza
insert into public.comments (document_id, author_id, body) values ('d0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000003', 'I have the signed delivery receipt for this one if accounting needs it.');
do $$ begin perform set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}', false); end $$;  -- act as ramon
insert into public.comments (document_id, author_id, body) values ('d0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000004', 'Rejected: the memo caps taxi fares at PHP 600 per day. Please resubmit with the PHP 250 difference noted.');
do $$ begin perform set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', false); end $$;  -- act as paolo
insert into public.comments (document_id, author_id, body) values ('d0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000002', 'Supplier confirmed stock. Delivery can be moved earlier if approved this week.');
do $$ begin perform set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', false); end $$;  -- act as admin
insert into public.comments (document_id, author_id, body) values ('d0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', 'Pinned for all staff. Shared with the team.');

-- Paolo looked at the memo (view logs normally come from the app)
do $$ begin perform set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', false); end $$;  -- act as paolo
do $$ begin perform public.log_document_view('d0000000-0000-4000-8000-000000000004'); end $$;

do $$ begin perform set_config('request.jwt.claims', '', false); end $$;
commit;

-- DocKy · 0008 · private chat history for Ask DocKy.

create table public.chat_history (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  question   text not null check (char_length(question) <= 1000),
  answer     text not null,
  sources    jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index chat_history_user_idx on public.chat_history (user_id, id desc);

alter table public.chat_history enable row level security;

revoke all on public.chat_history from anon, authenticated;
grant select, delete on public.chat_history to authenticated;
grant insert (question, answer, sources) on public.chat_history to authenticated;

create policy "chat: read own" on public.chat_history
  for select to authenticated using (user_id = auth.uid());
create policy "chat: add own" on public.chat_history
  for insert to authenticated with check (user_id = auth.uid());
create policy "chat: delete own" on public.chat_history
  for delete to authenticated using (user_id = auth.uid());
  
  for each row execute function public.touch_chat_conversation();

-- DocKy · 0010 · let users rename their own conversations (RLS from 0009 still applies).
grant update (title) on public.chat_conversations to authenticated;

-- DocKy · 0008 · two upload fixes.
--   1. "permission denied for sequence document_index_seq"
--   2. "new row violates row-level security policy for table documents" (insert ... returning)
-- The trigger that assigns DOC-YYYY-##### ran with the caller's privileges, and signed-in users
-- (rightly) have no access to the sequence. Run it as the function owner instead.
-- Safe to run on a project that already has 0001–0007 applied; fresh installs get the same
-- definition from 0003.

create or replace function public.a_document_defaults()
returns trigger language plpgsql security definer set search_path = public as $$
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

-- Re-assert the lock-down from 0005 (create or replace keeps grants, but be explicit).
revoke execute on function public.a_document_defaults() from public, anon, authenticated;

-- And keep clients away from the sequence itself.
revoke all on sequence public.document_index_seq from public, anon, authenticated;


-- Fix 2: let the owner see their own new row inside the same statement (see 0005 for why).
drop policy if exists "documents: read if viewable" on public.documents;
create policy "documents: read if viewable" on public.documents
  for select to authenticated
  using (
    (owner_id = auth.uid() and company_id = public.auth_company_id())
    or public.can_view_document(id)
  );
  
-- DocKy · 0009 · let the Edge Functions' server-side key (service_role) use the tables.
-- Fixes: "permission denied for table documents" (code 42501) inside process-document.
-- Newer Supabase projects no longer auto-grant table access to service_role, and 0001-0008
-- never granted it, so every Edge Function write (AI results, audit rows) was refused.
-- This only affects the server-side key. Browser users (anon/authenticated) are untouched.

grant usage on schema public to service_role;
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Tables created by later migrations get the same access automatically.
alter default privileges in schema public grant all on tables    to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;

-- DocKy · 0011 · permanently delete documents that are already in Trash.

-- Files: removable only while the document is in Trash, by its owner or an admin.
create policy "docky: delete files of trashed documents" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'documents'
    and split_part(name, '/', 1) = public.auth_company_id()::text
    and exists (
      select 1 from public.documents d
      where d.id = public.storage_doc_id(name)
        and d.deleted_at is not null
        and public.can_manage_document(d.id)
    )
  );

-- Rows: versions, shares, comments and notifications cascade. Audit logs stay.
create or replace function public.purge_document(p_document_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare d public.documents;
begin
  if not public.can_manage_document(p_document_id) then
    raise exception 'Only the owner or an admin can delete this document' using errcode = '42501';
  end if;
  select * into d from public.documents
   where id = p_document_id and deleted_at is not null
   for update;
  if d.id is null then
    raise exception 'Only documents in Trash can be permanently deleted';
  end if;
  perform public.write_audit(d.company_id, 'document.purged', d.id, null,
    jsonb_build_object('index_no', d.index_no, 'title', d.title));
  delete from public.documents where id = d.id;
end $$;

revoke execute on function public.purge_document(uuid) from public, anon;
grant execute on function public.purge_document(uuid) to authenticated;

-- DocKy · 0010 · company onboarding.
-- A new account can (a) create its own company and become its admin, or
-- (b) ask to join an existing company; an admin of that company approves or declines.
-- Invitations (0001) keep working and skip this step entirely.

------------------------------------------------------------------ duplicate-name guard
-- "Acme  Corp", "acme corp" and " ACME CORP " are the same company.
create or replace function public.normalize_company_name(p text)
returns text language sql immutable as $$
  select lower(regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g'));
$$;

create unique index companies_name_unique on public.companies (public.normalize_company_name(name));

------------------------------------------------------------------ join requests
create table public.join_requests (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  message    text check (message is null or char_length(message) <= 300),
  status     text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'cancelled')),
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index join_requests_one_pending on public.join_requests (user_id) where status = 'pending';
create index join_requests_company_idx on public.join_requests (company_id, status);

alter table public.join_requests enable row level security;
revoke all on public.join_requests from anon, authenticated;
grant select on public.join_requests to authenticated;
grant all on public.join_requests to service_role;
create policy "join_requests: the requester, or admins of that company" on public.join_requests
  for select to authenticated
  using (user_id = auth.uid() or (company_id = public.auth_company_id() and public.auth_role() = 'admin'));
-- all writes go through the functions below

------------------------------------------------------------------ create a company
create or replace function public.create_company(p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me    public.profiles;
  clean text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  cid   uuid;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null then raise exception 'Log in first'; end if;
  if me.company_id is not null then raise exception 'You already belong to a company'; end if;
  if char_length(clean) < 2 or char_length(clean) > 80 then
    raise exception 'Company name must be 2 to 80 characters';
  end if;
  if exists (select 1 from public.companies
             where public.normalize_company_name(name) = public.normalize_company_name(clean)) then
    raise exception 'COMPANY_EXISTS: A company named “%” already exists', clean;
  end if;

  begin
    insert into public.companies (name) values (clean) returning id into cid;
  exception when unique_violation then   -- someone created it a moment ago
    raise exception 'COMPANY_EXISTS: A company named “%” already exists', clean;
  end;

  -- audit_profile (0003) records user.joined and the role
  update public.profiles set company_id = cid, role = 'admin' where id = me.id;
  update public.join_requests set status = 'cancelled', decided_at = now()
   where user_id = me.id and status = 'pending';
  perform public.write_audit(cid, 'company.created', null, null, jsonb_build_object('name', clean), me.id);
  return cid;
end $$;

------------------------------------------------------------------ find + ask to join
-- Only people without a company can look; 3+ characters; at most 5 names back.
create or replace function public.search_companies(p_query text)
returns table (id uuid, name text)
language plpgsql stable security definer set search_path = public as $$
declare q text := public.normalize_company_name(p_query);
begin
  if auth.uid() is null or char_length(q) < 3 then return; end if;
  if (select company_id from public.profiles where profiles.id = auth.uid()) is not null then return; end if;
  return query
    select c.id, c.name from public.companies c
    where position(q in public.normalize_company_name(c.name)) > 0
    order by c.name limit 5;
end $$;

create or replace function public.request_to_join(p_company_id uuid, p_message text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare me public.profiles; req uuid; admin_id uuid;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null then raise exception 'Log in first'; end if;
  if me.company_id is not null then raise exception 'You already belong to a company'; end if;
  if not exists (select 1 from public.companies where id = p_company_id) then
    raise exception 'Company not found';
  end if;

  begin
    insert into public.join_requests (company_id, user_id, message)
    values (p_company_id, me.id, nullif(left(btrim(coalesce(p_message, '')), 300), ''))
    returning id into req;
  exception when unique_violation then
    raise exception 'You already have a pending request. Cancel it first to ask another company.';
  end;

  perform public.write_audit(p_company_id, 'user.join_requested', null, null,
    jsonb_build_object('email', me.email, 'name', me.full_name), me.id);
  for admin_id in select id from public.profiles where company_id = p_company_id and role = 'admin' loop
    perform public.notify(admin_id, 'join_request', null,
      coalesce(nullif(me.full_name, ''), me.email) || ' asked to join your company');
  end loop;
  return req;
end $$;

create or replace function public.my_join_request()
returns table (id uuid, company_name text, status text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, c.name, r.status, r.created_at
  from public.join_requests r join public.companies c on c.id = r.company_id
  where r.user_id = auth.uid() and r.status = 'pending';
$$;

create or replace function public.cancel_join_request()
returns void language sql security definer set search_path = public as $$
  update public.join_requests set status = 'cancelled', decided_at = now()
   where user_id = auth.uid() and status = 'pending';
$$;

------------------------------------------------------------------ admins decide
create or replace function public.list_join_requests()
returns table (id uuid, user_id uuid, full_name text, email text, mobile_number text, message text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if public.auth_role() is distinct from 'admin' then
    raise exception 'Only admins can see join requests' using errcode = '42501';
  end if;
  return query
    select r.id, r.user_id, p.full_name, p.email, p.mobile_number, r.message, r.created_at
    from public.join_requests r join public.profiles p on p.id = r.user_id
    where r.company_id = public.auth_company_id() and r.status = 'pending'
    order by r.created_at;
end $$;

create or replace function public.approve_join_request(p_request_id uuid, p_role public.user_role)
returns void language plpgsql security definer set search_path = public as $$
declare r public.join_requests;
begin
  if public.auth_role() is distinct from 'admin' then
    raise exception 'Only admins can approve requests' using errcode = '42501';
  end if;
  if p_role not in ('employee', 'reviewer') then
    raise exception 'Choose employee or reviewer';
  end if;
  select * into r from public.join_requests
   where id = p_request_id and company_id = public.auth_company_id() and status = 'pending';
  if r.id is null then raise exception 'Request not found or already handled'; end if;
  if exists (select 1 from public.profiles where id = r.user_id and company_id is not null) then
    update public.join_requests set status = 'cancelled', decided_at = now() where id = r.id;
    raise exception 'That person already joined a company';
  end if;

  update public.profiles set company_id = r.company_id, role = p_role where id = r.user_id;  -- audit_profile logs user.joined
  update public.join_requests set status = 'approved', decided_by = auth.uid(), decided_at = now() where id = r.id;
end $$;

create or replace function public.decline_join_request(p_request_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.auth_role() is distinct from 'admin' then
    raise exception 'Only admins can decline requests' using errcode = '42501';
  end if;
  update public.join_requests set status = 'declined', decided_by = auth.uid(), decided_at = now()
   where id = p_request_id and company_id = public.auth_company_id() and status = 'pending';
  if not found then raise exception 'Request not found or already handled'; end if;
end $$;

------------------------------------------------------------------ who may call what
revoke execute on function public.normalize_company_name(text) from public, anon;
revoke execute on function public.create_company(text) from public, anon;
revoke execute on function public.search_companies(text) from public, anon;
revoke execute on function public.request_to_join(uuid, text) from public, anon;
revoke execute on function public.my_join_request() from public, anon;
revoke execute on function public.cancel_join_request() from public, anon;
revoke execute on function public.list_join_requests() from public, anon;
revoke execute on function public.approve_join_request(uuid, public.user_role) from public, anon;
revoke execute on function public.decline_join_request(uuid) from public, anon;

grant execute on function public.normalize_company_name(text) to authenticated, service_role;
grant execute on function public.create_company(text) to authenticated, service_role;
grant execute on function public.search_companies(text) to authenticated, service_role;
grant execute on function public.request_to_join(uuid, text) to authenticated, service_role;
grant execute on function public.my_join_request() to authenticated, service_role;
grant execute on function public.cancel_join_request() to authenticated, service_role;
grant execute on function public.list_join_requests() to authenticated, service_role;
grant execute on function public.approve_join_request(uuid, public.user_role) to authenticated, service_role;
grant execute on function public.decline_join_request(uuid) to authenticated, service_role;

-- DocKy · 0011 · hand the admin role to someone else.
-- One atomic step: the chosen person becomes admin and the current admin steps down to
-- employee or reviewer. The new admin is promoted first, so the company can never be left
-- without an admin, even if something fails half way.

create or replace function public.transfer_admin(
  p_user_id uuid,
  p_my_new_role public.user_role default 'employee'
) returns void language plpgsql security definer set search_path = public as $$
declare me public.profiles; target public.profiles;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null or me.role <> 'admin' or me.company_id is null then
    raise exception 'Only an admin can hand over the admin role' using errcode = '42501';
  end if;
  if p_my_new_role = 'admin' then
    raise exception 'Choose employee or reviewer as your new role';
  end if;
  if p_user_id = me.id then
    raise exception 'Choose someone other than yourself';
  end if;
  select * into target from public.profiles where id = p_user_id and company_id = me.company_id;
  if target.id is null then
    raise exception 'That person is not in your company';
  end if;

  -- audit_profile (0003) records a user.role_changed row and notifies the new admin
  update public.profiles set role = 'admin' where id = target.id;
  update public.profiles set role = p_my_new_role where id = me.id;

  perform public.write_audit(me.company_id, 'company.admin_transferred', null, null,
    jsonb_build_object('from', me.email, 'to', target.email, 'previous_admin_is_now', p_my_new_role), me.id);
end $$;

revoke execute on function public.transfer_admin(uuid, public.user_role) from public, anon;
grant execute on function public.transfer_admin(uuid, public.user_role) to authenticated, service_role;

-- DocKy · 0012 · profile avatars.
-- Each person's avatar is drawn from a seed. No seed saved = the face for their user id.
-- People can change their own seed (and only their own) from Settings.

alter table public.profiles
  add column if not exists avatar_seed text;

alter table public.profiles drop constraint if exists profiles_avatar_seed_format;
alter table public.profiles
  add constraint profiles_avatar_seed_format
  check (avatar_seed is null or avatar_seed ~ '^[A-Za-z0-9_-]{1,64}$');

-- 0005 allowed clients to update only full_name and mobile_number; add this one column.
grant update (avatar_seed) on public.profiles to authenticated;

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

-- DocKy · approved documents are visible to everyone in the same company.
-- Run once in the Supabase SQL editor. Safe to re-run.
--
-- Why this fixes it: can_view_document() is the single gatekeeper for documents, versions,
-- the stored files, comments, shares, activity log and duplicate checks. It only let in
-- admins, the owner, the assigned reviewer and people the document was shared with.
-- Nothing else changes: editing, sharing and deleting stay owner/admin only.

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
            -- NEW: once approved, every member of the company can see it (not while in Trash)
            or (d.status = 'approved' and d.processing_status::text <> 'rejected')
          )
        )
      )
  );
$$;

-- DocKy · block identical re-uploads of the current version, enforced in the database.
-- Run once in the Supabase SQL editor. Safe to re-run.
--
-- DEPLOY ORDER: ship the updated Versions tab first (or at the same time). From now on the
-- database refuses any new version (v2 and up) that arrives without a SHA-256 file_hash.

-- 1. Restores must carry the hash of the version they copy. Without it, the version created
--    by a restore has no fingerprint and the next identical upload slips past the check.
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
     uploaded_by, restored_from_version_id, note, file_hash)
  values
    (p_document_id, 0, old_v.storage_path, old_v.file_name, old_v.mime_type, old_v.size_bytes,
     old_v.ocr_text, auth.uid(), old_v.id, 'Restored from version ' || old_v.version_no, old_v.file_hash)
  returning id into new_id;   -- version_no and current_version_id handled by triggers
  return new_id;
end $$;

-- 2. The check itself. It runs as a BEFORE INSERT trigger, so it covers every way a version
--    can be created (browser, RPC, Edge Function). It is named "b_..." so it fires AFTER
--    a_version_number, which has already locked the document row (FOR UPDATE). That lock is
--    what makes this race-safe: two simultaneous uploads take turns, and the second one sees
--    the first one as the current version.
create or replace function public.b_version_identical_check()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  h   text := nullif(lower(btrim(coalesce(new.file_hash, ''))), '');
  cur public.document_versions;
begin
  if new.restored_from_version_id is not null then
    return new;                       -- restores copy older content on purpose
  end if;

  if h is not null and h !~ '^[0-9a-f]{64}$' then
    raise exception 'The file fingerprint is not valid, so nothing was uploaded.' using errcode = '22023';
  end if;
  new.file_hash := h;

  if new.version_no = 1 then
    return new;                       -- first file of a document: nothing to compare with
  end if;

  if h is null then
    raise exception 'The file fingerprint is missing, so nothing was uploaded.' using errcode = '22023';
  end if;

  select v.* into cur
  from public.documents d
  join public.document_versions v on v.id = d.current_version_id
  where d.id = new.document_id;

  -- Only the CURRENT version blocks. An older version's hash does not (re-uploading it is fine).
  if cur.id is not null and cur.file_hash = h then
    raise exception 'This file is identical to the current version (v%). Nothing was uploaded.', cur.version_no
      using errcode = 'DK409', detail = 'identical_version';
  end if;

  return new;
end $$;

drop trigger if exists b_version_identical_check on public.document_versions;
create trigger b_version_identical_check before insert on public.document_versions
  for each row execute function public.b_version_identical_check();

revoke execute on function public.b_version_identical_check() from public, anon, authenticated;