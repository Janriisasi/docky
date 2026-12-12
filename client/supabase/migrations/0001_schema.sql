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
