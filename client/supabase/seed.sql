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
