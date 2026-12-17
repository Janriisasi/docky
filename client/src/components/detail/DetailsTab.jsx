import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useLocation } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { callFunction, rpcError } from '@/lib/api';
import { DOC_TYPES, fmtDate, fmtMoney, typeLabel } from '@/lib/format';
import { Icon } from '../Icon';
import { Button, Field, Input, Select, Textarea, Tag } from '../ui';
import { ReviewControls } from './ReviewControls';
const isoDate = z
  .string()
  .trim()
  .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Use YYYY-MM-DD');
const schema = z.object({
  title: z.string().trim().max(200, 'Keep the title under 200 characters'),
  doc_type: z.string(),
  summary: z.string().trim().max(1000),
  vendor: z.string().trim().max(200),
  customer: z.string().trim().max(200),
  document_number: z.string().trim().max(80),
  date: isoDate,
  due_date: isoDate,
  total_amount: z
    .string()
    .trim()
    .refine((v) => v === '' || !Number.isNaN(Number(v.replace(/,/g, ''))), 'Enter a number'),
  currency: z.string().trim().max(8),
});
const toForm = (d) => ({
  title: d.title ?? '',
  doc_type: d.doc_type ?? '',
  summary: d.summary ?? '',
  vendor: d.fields.vendor ?? '',
  customer: d.fields.customer ?? '',
  document_number: d.fields.document_number ?? '',
  date: d.fields.date ?? '',
  due_date: d.fields.due_date ?? '',
  total_amount: d.fields.total_amount != null ? String(d.fields.total_amount) : '',
  currency: d.fields.currency ?? '',
});
export function DetailsTab({ doc, canEdit, canManage }) {
  const qc = useQueryClient();
  const [tags, setTags] = useState(doc.tags);
  const [tagText, setTagText] = useState('');
  const [showOcr, setShowOcr] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: toForm(doc),
  });
  // Fresh AI results arrive via polling; reset the form unless the person is mid-edit.
  useEffect(() => {
    if (!isDirty) {
      reset(toForm(doc));
      setTags(doc.tags);
    }
  }, [doc.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const tagsDirty = tags.join('|') !== doc.tags.join('|');
  const save = useMutation({
    mutationFn: async (v) => {
      const fields = {
        vendor: v.vendor || null,
        customer: v.customer || null,
        document_number: v.document_number || null,
        date: v.date || null,
        due_date: v.due_date || null,
        total_amount: v.total_amount ? Number(v.total_amount.replace(/,/g, '')) : null,
        currency: v.currency ? v.currency.toUpperCase() : null,
      };
      const { error } = await supabase
        .from('documents')
        .update({
          title: v.title || null,
          doc_type: v.doc_type || null,
          summary: v.summary || null,
          tags,
          fields,
        })
        .eq('id', doc.id);
      if (error) throw rpcError(error);
    },
    onSuccess: () => {
      toast.success('Details saved');
      qc.invalidateQueries({ queryKey: ['document', doc.id] });
      qc.invalidateQueries({ queryKey: ['activity', doc.id] });
      qc.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (e) => toast.error(e.message),
  });
  // The upload screen hands over the AI error it saw, so the reason is still here after navigation.
  const uploadError = useLocation().state?.aiError ?? null;
  const retry = useMutation({
    mutationFn: () =>
      callFunction('process-document', { document_id: doc.id, version_id: doc.current_version_id }),
    onMutate: () => qc.setQueryData(['document', doc.id], { ...doc, processing_status: 'processing' }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['document', doc.id] });
      qc.invalidateQueries({ queryKey: ['activity', doc.id] });
    },
    onError: (e) => toast.error(`AI reading failed: ${e.message}`, { duration: 15000 }),
  });
  const addTag = (raw) => {
    const t = raw.trim().toLowerCase().slice(0, 40);
    if (t && !tags.includes(t) && tags.length < 20) setTags([...tags, t]);
    setTagText('');
  };
  const onTagKey = (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(tagText);
    } else if (e.key === 'Backspace' && !tagText && tags.length) setTags(tags.slice(0, -1));
  };
  const needsAi = doc.processing_status === 'failed' || doc.processing_status === 'queued';
  const readOnly = !canEdit;
  const hasVendorAndNo = Boolean(doc.fields?.vendor?.trim()) && Boolean(doc.fields?.document_number?.trim());
  const possibleDuplicates = useQuery({
    queryKey: ['possible-duplicates', doc.id, doc.updated_at],
    enabled: !doc.deleted_at && doc.processing_status !== 'rejected' && hasVendorAndNo,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('find_possible_duplicates', {
        p_document_id: doc.id,
      });
      if (error) throw rpcError(error);
      return data ?? [];
    },
  });
  const dismissDuplicate = useMutation({
    mutationFn: async (otherId) => {
      const { error } = await supabase.rpc('dismiss_possible_duplicate', {
        p_document_id: doc.id,
        p_other_document_id: otherId,
      });
      if (error) throw rpcError(error);
    },
    onSuccess: () => {
      toast.success('Duplicate warning dismissed');
      qc.invalidateQueries({ queryKey: ['possible-duplicates', doc.id] });
      qc.invalidateQueries({ queryKey: ['activity', doc.id] });
      qc.invalidateQueries({ queryKey: ['documents'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <div className="space-y-8">
      {(possibleDuplicates.data?.length ?? 0) > 0 && (
        <div className="card-edge border-l-[3px] border-l-warn bg-warn/5 p-4" role="status">
          <div className="flex items-start gap-2.5">
            <Icon name="alert" size={18} className="mt-0.5 text-warn" />
            <div className="flex-1 space-y-2">
              <p className="font-bold text-ink">Possible duplicate</p>
              <ul className="space-y-2">
                {possibleDuplicates.data.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 text-[15px]">
                    <span>
                      This looks like{' '}
                      <Link
                        to={`/documents/${m.id}`}
                        className="font-mono font-bold text-cabinet underline underline-offset-2 hover:text-ink"
                      >
                        {m.index_no}
                      </Link>{' '}
                      (same vendor and invoice number)
                    </span>
                    <div className="flex items-center gap-2">
                      <Link
                        to={`/documents/${m.id}`}
                        className="inline-flex h-8 items-center rounded border border-rule bg-card px-2.5 text-sm font-medium text-ink hover:border-steel/60"
                      >
                        Open {m.index_no}
                      </Link>
                      {canEdit && (
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={dismissDuplicate.isPending && dismissDuplicate.variables === m.id}
                          onClick={() => dismissDuplicate.mutate(m.id)}
                        >
                          Not a duplicate
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
      {doc.processing_status === 'processing' && (
        <p className="flex items-center gap-2 rounded bg-cabinet/10 px-3 py-2 text-cabinet" role="status">
          <Icon name="refresh" className="animate-spin" /> AI is reading this document. Details will fill in
          on their own.
        </p>
      )}
      {needsAi && canEdit && doc.current_version_id && (
        <div className="card-edge border-l-[3px] border-l-bad p-4" role="alert">
          <p className="font-bold">
            {doc.processing_status === 'failed' ? 'AI reading failed' : 'AI hasn’t read this version yet'}
          </p>
          {(retry.error?.message || doc.processing_error || uploadError) && (
            <p className="mt-1 break-words text-[15px] text-steel">
              {retry.error?.message || doc.processing_error || uploadError}
            </p>
          )}
          <Button
            className="mt-3"
            size="sm"
            icon="refresh"
            loading={retry.isPending}
            onClick={() => retry.mutate()}
          >
            {doc.processing_status === 'failed' ? 'Retry' : 'Read with AI'}
          </Button>
        </div>
      )}

      {canManage && !doc.deleted_at && <ReviewControls doc={doc} />}
      {!canManage && !doc.deleted_at && <ReviewControls doc={doc} reviewerOnly />}

      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-5" noValidate>
        <Field label="Title" htmlFor="title" error={errors.title?.message}>
          <Input id="title" disabled={readOnly} placeholder="Untitled document" {...register('title')} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Document type" htmlFor="doc_type">
            <Select id="doc_type" disabled={readOnly} {...register('doc_type')}>
              <option value="">Unclassified</option>
              {DOC_TYPES.map((t) => (
                <option key={t} value={t}>
                  {typeLabel(t)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Document number" htmlFor="document_number">
            <Input id="document_number" disabled={readOnly} {...register('document_number')} />
          </Field>
          <Field label="Vendor" htmlFor="vendor">
            <Input id="vendor" disabled={readOnly} {...register('vendor')} />
          </Field>
          <Field label="Customer" htmlFor="customer">
            <Input id="customer" disabled={readOnly} {...register('customer')} />
          </Field>
          <Field label="Date" htmlFor="date" error={errors.date?.message}>
            <Input id="date" type="date" disabled={readOnly} {...register('date')} />
          </Field>
          <Field label="Due date" htmlFor="due_date" error={errors.due_date?.message}>
            <Input id="due_date" type="date" disabled={readOnly} {...register('due_date')} />
          </Field>
          <Field label="Total amount" htmlFor="total_amount" error={errors.total_amount?.message}>
            <Input id="total_amount" inputMode="decimal" disabled={readOnly} {...register('total_amount')} />
          </Field>
          <Field label="Currency" htmlFor="currency">
            <Input
              id="currency"
              placeholder="PHP"
              maxLength={8}
              disabled={readOnly}
              {...register('currency')}
            />
          </Field>
        </div>

        <Field label="Tags" hint={readOnly ? undefined : 'Press Enter or comma to add a tag.'}>
          <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded border border-rule bg-card px-2 py-1.5 focus-within:border-cabinet focus-within:ring-2 focus-within:ring-cabinet/20">
            {tags.map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-1 rounded-sm bg-rule/45 py-px pl-1.5 pr-0.5 text-[14px]"
              >
                {t}
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => setTags(tags.filter((x) => x !== t))}
                    className="rounded p-0.5 text-steel hover:text-bad"
                    aria-label={`Remove tag ${t}`}
                  >
                    <Icon name="x" size={13} />
                  </button>
                )}
              </span>
            ))}
            {!readOnly && (
              <input
                value={tagText}
                onChange={(e) => setTagText(e.target.value)}
                onKeyDown={onTagKey}
                onBlur={() => addTag(tagText)}
                className="min-w-[8ch] flex-1 bg-transparent py-0.5 outline-none"
                placeholder={tags.length ? '' : 'Add a tag'}
                aria-label="Add a tag"
              />
            )}
            {readOnly && tags.length === 0 && <span className="text-steel">No tags</span>}
          </div>
        </Field>

        <Field label="Summary" htmlFor="summary">
          <Textarea id="summary" rows={3} disabled={readOnly} {...register('summary')} />
        </Field>

        {canEdit && (
          <div className="flex items-center gap-3">
            <Button
              type="submit"
              variant="primary"
              loading={save.isPending}
              disabled={!isDirty && !tagsDirty}
            >
              Save changes
            </Button>
            {(isDirty || tagsDirty) && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  reset(toForm(doc));
                  setTags(doc.tags);
                }}
              >
                Discard
              </Button>
            )}
          </div>
        )}
      </form>

      <div>
        <button
          onClick={() => setShowOcr((s) => !s)}
          className="flex items-center gap-1.5 font-bold"
          aria-expanded={showOcr}
        >
          <Icon name={showOcr ? 'chevronDown' : 'chevronRight'} size={18} /> Text read from the document
        </button>
        {showOcr && (
          <div className="mt-2">
            {doc.ocr_text ? (
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded border border-rule bg-card p-3 font-sans text-[14px] leading-relaxed">
                {doc.ocr_text}
              </pre>
            ) : (
              <p className="text-steel">No text yet.</p>
            )}
          </div>
        )}
      </div>

      <dl className="grid grid-cols-[8rem_1fr] gap-y-1 border-t border-rule pt-4 text-[15px]">
        <dt className="text-steel">Source</dt>
        <dd className="capitalize">{doc.source === 'scan' ? 'Phone scan' : doc.source}</dd>
        <dt className="text-steel">Added</dt>
        <dd>{fmtDate(doc.created_at)}</dd>
        <dt className="text-steel">Last changed</dt>
        <dd>{fmtDate(doc.updated_at)}</dd>
        {doc.fields.total_amount != null && (
          <>
            <dt className="text-steel">Total</dt>
            <dd className="font-bold">{fmtMoney(doc.fields.total_amount, doc.fields.currency)}</dd>
          </>
        )}
        {doc.tags.length > 0 && (
          <>
            <dt className="text-steel">Saved tags</dt>
            <dd className="flex flex-wrap gap-1">
              {doc.tags.map((t) => (
                <Tag key={t}>{t}</Tag>
              ))}
            </dd>
          </>
        )}
      </dl>
    </div>
  );
}
