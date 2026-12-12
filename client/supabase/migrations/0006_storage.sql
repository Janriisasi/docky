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
