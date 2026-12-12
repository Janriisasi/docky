import imageCompression from 'browser-image-compression';
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase';
export const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = {
  'application/pdf': ['pdf'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
};
export const ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';
const extOf = (name) => name.split('.').pop()?.toLowerCase() ?? '';
/** Checks both MIME type and extension. Returns an error message or null. */
export function validateFile(file) {
  const exts = ALLOWED[file.type];
  // Some phone cameras omit the extension; trust the MIME type for camera images.
  const ext = extOf(file.name);
  if (!exts) return 'Only PDF, JPG and PNG files can be added.';
  if (ext && file.name.includes('.') && !exts.includes(ext)) {
    return `The file extension .${ext} doesn't match its type. Rename it or export it again.`;
  }
  if (file.size > MAX_BYTES)
    return `This file is ${(file.size / 1048576).toFixed(1)} MB. The limit is 10 MB.`;
  if (file.size === 0) return 'This file is empty.';
  return null;
}
/** Shrinks phone photos before upload; PDFs pass through untouched. */
export async function prepareFile(file) {
  if (!file.type.startsWith('image/')) return file;
  const out = await imageCompression(file, {
    maxSizeMB: 2,
    maxWidthOrHeight: 2400,
    useWebWorker: true,
    fileType: file.type === 'image/png' ? 'image/png' : 'image/jpeg',
    initialQuality: 0.85,
  });
  const ext = out.type === 'image/png' ? 'png' : 'jpg';
  const base = file.name.replace(/\.[^.]+$/, '') || 'scan';
  return new File([out], `${base}.${ext}`, { type: out.type });
}
export const extForMime = (mime) =>
  mime === 'application/pdf' ? 'pdf' : mime === 'image/png' ? 'png' : 'jpg';
/** Direct Storage REST upload so we can show real progress (supabase-js has no progress callback). */
export async function uploadWithProgress(path, file, onProgress) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Your session has expired. Log in again.');
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${SUPABASE_URL}/storage/v1/object/documents/${encoded}`);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('apikey', SUPABASE_ANON_KEY);
    xhr.setRequestHeader('Content-Type', file.type);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let msg = `Upload failed (${xhr.status})`;
      try {
        msg = JSON.parse(xhr.responseText).message ?? msg;
      } catch {
        /* keep default */
      }
      reject(new Error(msg));
    };
    xhr.onerror = () => reject(new Error('Upload failed. Check your connection and try again.'));
    xhr.send(file);
  });
}
/** 60-second signed URL — files are never public. */
export async function signedUrl(path, download) {
  const { data, error } = await supabase.storage
    .from('documents')
    .createSignedUrl(path, 60, download ? { download } : undefined);
  if (error || !data) throw new Error(error?.message ?? 'Could not open the file');
  return data.signedUrl;
}
