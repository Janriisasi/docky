import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

// Polyfill browser FileReader for api.js image base64 conversion in Node.
globalThis.FileReader = class FileReader {
  readAsDataURL(blob) {
    blob
      .arrayBuffer()
      .then((buf) => {
        this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(buf).toString('base64')}`;
        this.onload?.();
      })
      .catch((e) => {
        this.error = e;
        this.onerror?.();
      });
  }
};

// In-memory Supabase simulator mirroring 0001..0009 RLS, RPCs, triggers, and Edge Functions.
function createSimDb() {
  let seq = 12; // next document will be DOC-2026-00013
  let currentUser = { id: 'user-alice', company_id: 'comp-1', role: 'employee' };
  const docs = [];
  const versions = [];
  const shares = [];
  const dismissals = [];
  const auditLogs = [];
  const storage = new Map();
  let failNextDuplicateLookup = false;

  const canView = (d, uid = currentUser.id) => {
    if (d.company_id !== currentUser.company_id) return false;
    if (currentUser.role === 'admin' || d.owner_id === uid) return true;
    if (d.deleted_at) return false;
    return d.reviewer_id === uid || shares.some((s) => s.document_id === d.id && s.user_id === uid);
  };

  const canEdit = (d, uid = currentUser.id) => {
    if (d.deleted_at || d.company_id !== currentUser.company_id) return false;
    if (currentUser.role === 'admin' || d.owner_id === uid) return true;
    return shares.some((s) => s.document_id === d.id && s.user_id === uid && s.permission === 'edit');
  };

  const isDismissed = (a, b) => {
    const [da, db] = a < b ? [a, b] : [b, a];
    return dismissals.some((x) => x.doc_a === da && x.doc_b === db);
  };

  const rpcs = {
    find_duplicate_upload({ p_hash }) {
      if (failNextDuplicateLookup) {
        failNextDuplicateLookup = false;
        return { data: null, error: { message: 'connection timeout' } };
      }
      const h = (p_hash ?? '').trim().toLowerCase();
      if (!h) return { data: [], error: null };
      const match = versions
        .filter((v) => v.file_hash === h)
        .map((v) => ({ v, d: docs.find((x) => x.id === v.document_id) }))
        .filter(({ d }) => d && canView(d) && !d.deleted_at && d.processing_status !== 'rejected')
        .sort((a, b) => a.d.created_at.localeCompare(b.d.created_at))[0];
      if (!match) return { data: [], error: null };
      return {
        data: [
          {
            id: match.d.id,
            index_no: match.d.index_no,
            title: match.d.title,
            owner: match.d.owner_id,
            created_at: match.d.created_at,
            can_edit: canEdit(match.d),
          },
        ],
        error: null,
      };
    },
    find_possible_duplicates({ p_document_id }) {
      const d0 = docs.find((x) => x.id === p_document_id);
      if (!d0 || !canView(d0) || d0.deleted_at || d0.processing_status === 'rejected') {
        return { data: [], error: null };
      }
      const v0 = (d0.fields?.vendor ?? '').trim().toLowerCase();
      const n0 = (d0.fields?.document_number ?? '').trim().toLowerCase();
      if (!v0 || !n0) return { data: [], error: null };
      const out = docs
        .filter(
          (d) =>
            d.id !== d0.id &&
            d.company_id === d0.company_id &&
            canView(d) &&
            !d.deleted_at &&
            d.processing_status !== 'rejected' &&
            !isDismissed(d0.id, d.id) &&
            (d.fields?.vendor ?? '').trim().toLowerCase() === v0 &&
            (d.fields?.document_number ?? '').trim().toLowerCase() === n0,
        )
        .map((d) => ({
          id: d.id,
          index_no: d.index_no,
          title: d.title,
          created_at: d.created_at,
        }));
      return { data: out, error: null };
    },
    dismiss_possible_duplicate({ p_document_id, p_other_document_id }) {
      const d0 = docs.find((x) => x.id === p_document_id);
      const d1 = docs.find((x) => x.id === p_other_document_id);
      if (!d0 || !d1 || !canEdit(d0) || !canView(d1)) {
        return { data: null, error: { message: 'Permission denied' } };
      }
      const [da, db] = d0.id < d1.id ? [d0.id, d1.id] : [d1.id, d0.id];
      if (!isDismissed(da, db)) {
        dismissals.push({ doc_a: da, doc_b: db, dismissed_by: currentUser.id });
      }
      auditLogs.push({
        action: 'document.duplicate_dismissed',
        document_id: d0.id,
        details: { other_document_id: d1.id, other_index_no: d1.index_no },
      });
      return { data: null, error: null };
    },
    soft_delete_document({ p_document_id }) {
      const d = docs.find((x) => x.id === p_document_id);
      if (d) d.deleted_at = new Date().toISOString();
      return { data: null, error: null };
    },
  };

  const supabase = {
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      getSession: async () => ({ data: { session: { access_token: 'tok', user: { id: currentUser.id } } } }),
    },
    rpc: async (name, args) => rpcs[name](args),
    from(table) {
      if (table === 'documents') {
        return {
          insert(row) {
            seq += 1;
            const d = {
              id: crypto.randomUUID(),
              index_no: `DOC-2026-${String(seq).padStart(5, '0')}`,
              title: null,
              fields: {},
              processing_status: 'queued',
              deleted_at: null,
              created_at: new Date().toISOString(),
              ...row,
            };
            docs.push(d);
            return {
              select: () => ({
                single: async () => ({ data: { id: d.id, index_no: d.index_no }, error: null }),
              }),
            };
          },
        };
      }
      if (table === 'document_versions') {
        return {
          insert(row) {
            const existing = versions.filter((v) => v.document_id === row.document_id);
            const v = {
              id: crypto.randomUUID(),
              version_no: existing.length + 1,
              created_at: new Date().toISOString(),
              ...row,
            };
            versions.push(v);
            return {
              select: () => ({
                single: async () => ({ data: { id: v.id }, error: null }),
              }),
            };
          },
          select() {
            let docId = null;
            const chain = {
              eq(_col, val) {
                docId = val;
                return chain;
              },
              order() {
                return chain;
              },
              limit() {
                return chain;
              },
              maybeSingle: async () => {
                const list = versions
                  .filter((v) => v.document_id === docId)
                  .sort((a, b) => b.version_no - a.version_no);
                return { data: list[0] ? { version_no: list[0].version_no } : null, error: null };
              },
            };
            return chain;
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
    functions: {
      async invoke(name, { body }) {
        if (name === 'check-upload') {
          if (body.file_name?.includes('blurry')) {
            return { data: { is_document: true, legibility: 'poor' }, error: null };
          }
          if (body.file_name?.includes('selfie')) {
            return { data: { is_document: false, legibility: 'clear' }, error: null };
          }
          return { data: { is_document: true, legibility: 'clear' }, error: null };
        }
        if (name === 'process-document') {
          const d = docs.find((x) => x.id === body.document_id);
          const v = versions.find((x) => x.id === body.version_id);
          if (v?.file_name?.includes('cedar')) {
            d.fields = { vendor: 'Cedar & Coast', document_number: 'CC-INV-2026-0418' };
          } else {
            d.fields = { vendor: 'Other Vendor', document_number: `INV-${d.index_no}` };
          }
          d.processing_status = 'done';
          auditLogs.push({ action: 'ai.extracted', document_id: d.id, version_id: v.id });
          const { data: dups } = rpcs.find_possible_duplicates({ p_document_id: d.id });
          if (dups.length > 0) {
            auditLogs.push({
              action: 'document.duplicate_detected',
              document_id: d.id,
              version_id: v.id,
              details: { matches: dups.map((x) => ({ id: x.id, index_no: x.index_no })) },
            });
          }
          return { data: { ok: true, possible_duplicates: dups }, error: null };
        }
        throw new Error(`Unknown function ${name}`);
      },
    },
  };

  return {
    supabase,
    docs,
    versions,
    shares,
    dismissals,
    auditLogs,
    storage,
    setUser(u) {
      currentUser = u;
    },
    failNextLookup() {
      failNextDuplicateLookup = true;
    },
    resetSeq(n) {
      seq = n;
    },
  };
}

const sim = createSimDb();

await mock.module('../src/lib/supabase.js', {
  namedExports: { supabase: sim.supabase },
});

await mock.module('../src/lib/files.js', {
  namedExports: {
    MAX_BYTES: 10 * 1024 * 1024,
    ACCEPT: 'application/pdf,image/jpeg,image/png',
    validateFile: (f) => (f ? null : 'Missing file'),
    extForMime: (m) => (m === 'application/pdf' ? 'pdf' : 'jpg'),
    // Simulate compression changing image bytes on every call.
    prepareFile: async (f) =>
      f.type.startsWith('image/')
        ? new File([Buffer.from(`compressed-${Math.random()}-${f.name}`)], f.name, { type: f.type })
        : f,
    uploadWithProgress: async (path, file, onProgress) => {
      onProgress?.(100);
      sim.storage.set(path, file);
    },
  },
});

await mock.module('../src/lib/uploadChecks.js', {
  namedExports: {
    REJECTION_MESSAGES: {
      not_document: "This doesn't look like a document.",
      blurry: 'This photo looks blurry.',
    },
    checkImageQuality: async () => ({ ok: true }),
  },
});

const { captureFile, computeFileHash, DuplicateUploadError } = await import('../src/lib/api.js');
const { enqueueFiles, uploadAsNewVersion, skipDuplicate, getQueueSnapshot, clearFinished } =
  await import('../src/lib/uploadQueue.js');

function waitForQueueIdle() {
  return new Promise((resolve) => {
    const tick = () => {
      const snap = getQueueSnapshot();
      const busy = snap.items.some((it) =>
        ['queued', 'preparing', 'checking', 'uploading', 'reading'].includes(it.stage),
      );
      if (!busy) return resolve(snap);
      setTimeout(tick, 10);
    };
    tick();
  });
}

test('1. Uploading the same PDF twice blocks the second attempt without creating a doc or index number', async () => {
  const pdf = new File([Buffer.from('%PDF-1.4 cedar-invoice-0418')], 'cedar-0418.pdf', {
    type: 'application/pdf',
  });
  const first = await captureFile({
    file: pdf,
    source: 'upload',
    companyId: 'comp-1',
    userId: 'user-alice',
    onStage: () => {},
    onProgress: () => {},
  });
  assert.equal(first.indexNo, 'DOC-2026-00013');
  const docsBefore = sim.docs.length;
  const storageBefore = sim.storage.size;

  await assert.rejects(
    () =>
      captureFile({
        file: pdf,
        source: 'upload',
        companyId: 'comp-1',
        userId: 'user-alice',
        onStage: () => {},
        onProgress: () => {},
      }),
    (err) => {
      assert.ok(err instanceof DuplicateUploadError);
      assert.equal(err.duplicate.index_no, 'DOC-2026-00013');
      return true;
    },
  );
  assert.equal(sim.docs.length, docsBefore);
  assert.equal(sim.storage.size, storageBefore);
});

test('2. Uploading the same photo again is blocked (hash is of original file, before compression)', async () => {
  const photo = new File([Buffer.from('RAW_CAMERA_BYTES_INVOICE_1')], 'scan1.jpg', {
    type: 'image/jpeg',
  });
  const first = await captureFile({
    file: photo,
    source: 'scan',
    companyId: 'comp-1',
    userId: 'user-alice',
    onStage: () => {},
    onProgress: () => {},
  });
  assert.ok(first.documentId);

  // Even though prepareFile produces different compressed bytes each time, original hash matches.
  await assert.rejects(
    () =>
      captureFile({
        file: photo,
        source: 'scan',
        companyId: 'comp-1',
        userId: 'user-alice',
        onStage: () => {},
        onProgress: () => {},
      }),
    (err) => err instanceof DuplicateUploadError && err.duplicate.id === first.documentId,
  );
});

test('3. Choosing Add as new version adds version 2 to the existing document and nothing else', async () => {
  const existing = sim.docs[0];
  const docsBefore = sim.docs.length;
  const pdf = new File([Buffer.from('%PDF-1.4 cedar-invoice-0418')], 'cedar-0418.pdf', {
    type: 'application/pdf',
  });
  const res = await captureFile({
    file: pdf,
    source: 'upload',
    companyId: 'comp-1',
    userId: 'user-alice',
    documentId: existing.id,
    indexNo: existing.index_no,
    onStage: () => {},
    onProgress: () => {},
  });
  assert.equal(res.documentId, existing.id);
  assert.equal(sim.docs.length, docsBefore);
  const docVersions = sim.versions.filter((v) => v.document_id === existing.id);
  assert.equal(docVersions.length, 2);
  assert.equal(docVersions[1].version_no, 2);
  assert.equal(docVersions[1].file_hash, await computeFileHash(pdf));
});

test('4. Duplicate lookup failure throws an error (never silently accepts)', async () => {
  sim.failNextLookup();
  const uniquePdf = new File([Buffer.from('%PDF-1.4 unique-failure-test')], 'unique.pdf', {
    type: 'application/pdf',
  });
  const docsBefore = sim.docs.length;
  await assert.rejects(
    () =>
      captureFile({
        file: uniquePdf,
        source: 'upload',
        companyId: 'comp-1',
        userId: 'user-alice',
        onStage: () => {},
        onProgress: () => {},
      }),
    /connection timeout/,
  );
  assert.equal(sim.docs.length, docsBefore);
});

test('5. Duplicate of a document the user cannot view is NOT blocked and reveals nothing', async () => {
  // Bob uploads a private document in the same company.
  sim.setUser({ id: 'user-bob', company_id: 'comp-1', role: 'employee' });
  const secretPdf = new File([Buffer.from('%PDF-1.4 bobs-private-doc')], 'secret.pdf', {
    type: 'application/pdf',
  });
  const bobDoc = await captureFile({
    file: secretPdf,
    source: 'upload',
    companyId: 'comp-1',
    userId: 'user-bob',
    onStage: () => {},
    onProgress: () => {},
  });

  // Alice cannot view Bob's document, so uploading the same bytes is allowed.
  sim.setUser({ id: 'user-alice', company_id: 'comp-1', role: 'employee' });
  const aliceDoc = await captureFile({
    file: secretPdf,
    source: 'upload',
    companyId: 'comp-1',
    userId: 'user-alice',
    onStage: () => {},
    onProgress: () => {},
  });
  assert.notEqual(aliceDoc.documentId, bobDoc.documentId);
});

test('6. Re-saved copy (different bytes, same vendor & invoice number) warns and Not a duplicate dismisses it', async () => {
  const copyPdf = new File([Buffer.from('%PDF-1.4 cedar-resaved-bytes-different')], 'cedar-resaved.pdf', {
    type: 'application/pdf',
  });
  const uploaded = await captureFile({
    file: copyPdf,
    source: 'upload',
    companyId: 'comp-1',
    userId: 'user-alice',
    onStage: () => {},
    onProgress: () => {},
  });
  assert.ok(uploaded.documentId);

  const { data: possible } = await sim.supabase.rpc('find_possible_duplicates', {
    p_document_id: uploaded.documentId,
  });
  assert.equal(possible.length, 1);
  assert.equal(possible[0].index_no, 'DOC-2026-00013');
  assert.ok(
    sim.auditLogs.some(
      (l) => l.action === 'document.duplicate_detected' && l.document_id === uploaded.documentId,
    ),
  );

  // Dismiss the warning
  const { error: disErr } = await sim.supabase.rpc('dismiss_possible_duplicate', {
    p_document_id: uploaded.documentId,
    p_other_document_id: possible[0].id,
  });
  assert.equal(disErr, null);
  assert.ok(
    sim.auditLogs.some(
      (l) => l.action === 'document.duplicate_dismissed' && l.document_id === uploaded.documentId,
    ),
  );

  const { data: afterDismiss } = await sim.supabase.rpc('find_possible_duplicates', {
    p_document_id: uploaded.documentId,
  });
  assert.equal(afterDismiss.length, 0);
});

test('7. Trashed documents do not count as exact or possible duplicates', async () => {
  const trashPdf = new File([Buffer.from('%PDF-1.4 trashed-doc-bytes')], 'trashed-cedar.pdf', {
    type: 'application/pdf',
  });
  const res = await captureFile({
    file: trashPdf,
    source: 'upload',
    companyId: 'comp-1',
    userId: 'user-alice',
    onStage: () => {},
    onProgress: () => {},
  });
  await sim.supabase.rpc('soft_delete_document', { p_document_id: res.documentId });

  // Re-uploading the exact same bytes now succeeds because the original is trashed.
  const res2 = await captureFile({
    file: trashPdf,
    source: 'upload',
    companyId: 'comp-1',
    userId: 'user-alice',
    onStage: () => {},
    onProgress: () => {},
  });
  assert.notEqual(res2.documentId, res.documentId);
});

test('8. Existing behaviour: blurry/non-document rejections still reject before duplicate/doc creation', async () => {
  const docsBefore = sim.docs.length;
  const blurry = new File([Buffer.from('blurry-bytes')], 'blurry-photo.jpg', { type: 'image/jpeg' });
  await assert.rejects(
    () =>
      captureFile({
        file: blurry,
        source: 'scan',
        companyId: 'comp-1',
        userId: 'user-alice',
        onStage: () => {},
        onProgress: () => {},
      }),
    (err) => err.name === 'UploadRejectedError' && err.code === 'blurry',
  );
  assert.equal(sim.docs.length, docsBefore);
});

test('4b. Batch of 5 containing 1 DB duplicate and the same file picked twice: both flagged, others upload normally', async () => {
  clearFinished();
  const existingPdf = new File([Buffer.from('%PDF-1.4 cedar-invoice-0418')], 'existing.pdf', {
    type: 'application/pdf',
  });
  const samePickedTwiceA = new File([Buffer.from('%PDF-1.4 batch-same-file')], 'twice-1.pdf', {
    type: 'application/pdf',
  });
  const samePickedTwiceB = new File([Buffer.from('%PDF-1.4 batch-same-file')], 'twice-2.pdf', {
    type: 'application/pdf',
  });
  const fresh1 = new File([Buffer.from('%PDF-1.4 batch-fresh-1')], 'fresh-1.pdf', {
    type: 'application/pdf',
  });
  const fresh2 = new File([Buffer.from('%PDF-1.4 batch-fresh-2')], 'fresh-2.pdf', {
    type: 'application/pdf',
  });

  enqueueFiles([existingPdf, samePickedTwiceA, fresh1, samePickedTwiceB, fresh2], 'upload', {
    companyId: 'comp-1',
    userId: 'user-alice',
  });

  const snap = await waitForQueueIdle();
  assert.equal(snap.items.length, 5);
  const doneItems = snap.items.filter((it) => it.stage === 'done');
  const dupItems = snap.items.filter((it) => it.stage === 'duplicate');
  assert.equal(doneItems.length, 3);
  assert.equal(dupItems.length, 2);

  // Test Add as new version from queue on one duplicate, and Skip on the other.
  const firstDup = dupItems[0];
  const secondDup = dupItems[1];
  uploadAsNewVersion(firstDup.id);
  const afterNewVer = await waitForQueueIdle();
  assert.equal(afterNewVer.items.find((it) => it.id === firstDup.id).stage, 'done');

  skipDuplicate(secondDup.id);
  assert.equal(
    getQueueSnapshot().items.some((it) => it.id === secondDup.id),
    false,
  );
});
