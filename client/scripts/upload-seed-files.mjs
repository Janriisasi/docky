// Uploads supabase/seed-files/* to the private `documents` bucket at the exact
// paths seed.sql expects. Run once after seeding:  npm run seed:files
// Needs VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (in .env or the shell).
// The service role key is used ONLY by this local script — never in the app.
import { readFileSync, existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}
const url = process.env.VITE_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Set VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first.');
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false } });
const manifest = JSON.parse(readFileSync('supabase/seed-files/manifest.json', 'utf8'));

let failed = 0;
for (const { file, path, mime } of manifest) {
  const body = readFileSync(`supabase/seed-files/${file}`);
  const { error } = await supabase.storage
    .from('documents')
    .upload(path, body, { contentType: mime, upsert: true });
  if (error) {
    failed++;
    console.error(`✗ ${file}: ${error.message}`);
  } else console.log(`✓ ${file} → ${path}`);
}
console.log(failed ? `\n${failed} file(s) failed.` : `\nAll ${manifest.length} sample files uploaded.`);
process.exit(failed ? 1 : 0);
