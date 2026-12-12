import { createClient } from 'npm:@supabase/supabase-js@2';
import { HttpError } from './http.js';
const URL = Deno.env.get('SUPABASE_URL');
const ANON = Deno.env.get('SUPABASE_ANON_KEY');
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
export async function getContext(req) {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) throw new HttpError(401, 'Missing bearer token');
  const userClient = createClient(URL, ANON, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await userClient.auth.getUser(authHeader.slice(7));
  if (error || !data.user) throw new HttpError(401, 'Your session has expired. Log in again.');
  const adminClient = createClient(URL, SERVICE, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { userClient, adminClient, user: data.user };
}
export async function getProfile(ctx) {
  const { data, error } = await ctx.userClient
    .from('profiles')
    .select('id, company_id, role, full_name, email')
    .eq('id', ctx.user.id)
    .single();
  if (error || !data) throw new HttpError(403, 'Profile not found');
  if (!data.company_id) throw new HttpError(403, 'You are not part of a company yet');
  return data;
}
