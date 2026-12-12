import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { rpcError } from '@/lib/api';
import { exportAll } from '@/lib/exportAll';
import { useMe } from '@/hooks/useAuth';
import { Icon } from '@/components/Icon';
import { Button, Field, Input, PageHeader } from '@/components/ui';
const schema = z.object({
  full_name: z.string().trim().min(2, 'Enter your full name').max(120),
  mobile_number: z
    .string()
    .trim()
    .regex(/^$|^\+?[0-9\s-]{7,16}$/, 'Enter a mobile number like +63 917 123 4567'),
});
export default function Settings() {
  const { me, companyName, isAdmin, refreshProfile } = useMe();
  const [progress, setProgress] = useState(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { full_name: me.full_name, mobile_number: me.mobile_number ?? '' },
  });
  const save = handleSubmit(async (v) => {
    const { error } = await supabase
      .from('profiles')
      .update({ full_name: v.full_name, mobile_number: v.mobile_number || null })
      .eq('id', me.id);
    if (error) return toast.error(rpcError(error).message);
    await refreshProfile();
    reset(v);
    toast.success('Profile saved');
  });
  const runExport = async () => {
    setProgress({ pct: 0, label: 'Starting' });
    try {
      const { blob, files, documents } = await exportAll((d, t, label) =>
        setProgress({ pct: Math.round((d / Math.max(t, 1)) * 100), label }),
      );
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `docky-export-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      toast.success(`Exported ${documents} documents and ${files} files`);
    } catch (e) {
      toast.error(`Export failed: ${e.message}`);
    } finally {
      setProgress(null);
    }
  };
  const slug = (companyName ?? 'company')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return (
    <div className="max-w-2xl space-y-8">
      <PageHeader title="Settings" />

      <section className="card-edge border-t-[3px] border-t-margin p-5" aria-labelledby="prof">
        <h2 id="prof" className="text-lg font-extrabold">
          Your profile
        </h2>
        <form onSubmit={save} className="mt-4 space-y-4" noValidate>
          <Field label="Full name" htmlFor="full_name" error={errors.full_name?.message}>
            <Input id="full_name" {...register('full_name')} />
          </Field>
          <Field label="Mobile number" htmlFor="mobile" error={errors.mobile_number?.message}>
            <Input id="mobile" type="tel" {...register('mobile_number')} />
          </Field>
          <Field label="Email" hint="Your email can't be changed here.">
            <Input value={me.email} readOnly disabled />
          </Field>
          <div className="flex items-center gap-4">
            <Button type="submit" variant="primary" loading={isSubmitting} disabled={!isDirty}>
              Save profile
            </Button>
            <p className="text-steel">
              <span className="capitalize">{me.role}</span> at {companyName}
            </p>
          </div>
        </form>
      </section>

      <section className="card-edge p-5 opacity-90" aria-labelledby="mail">
        <div className="flex items-center justify-between gap-3">
          <h2 id="mail" className="flex items-center gap-2 text-lg font-extrabold">
            <Icon name="mail" /> Email ingestion
          </h2>
          <span className="rounded-sm border border-warn/40 px-2 py-0.5 text-[13px] font-bold text-warn">
            Coming soon
          </span>
        </div>
        <p className="mt-2 text-steel">
          Soon you'll forward invoices and receipts to your company's inbox and they'll be filed
          automatically.
        </p>
        <p
          className="mt-3 break-all rounded border border-dashed border-rule bg-desk px-3 py-2 font-mono text-[14px] text-steel"
          aria-label="Planned address"
        >
          docs@{slug}.docky.app
        </p>
      </section>

      {isAdmin && (
        <section className="card-edge p-5" aria-labelledby="exp">
          <h2 id="exp" className="flex items-center gap-2 text-lg font-extrabold">
            <Icon name="box" /> Export everything
          </h2>
          <p className="mt-2 text-steel">
            Download a zip with every file in every version, a metadata.json of all documents, comments and
            shares, and the full audit log. Keep it as a local backup.
          </p>
          <Button className="mt-4" icon="download" onClick={runExport} loading={!!progress}>
            {progress ? `${progress.label}… ${progress.pct}%` : 'Export all'}
          </Button>
          {progress && (
            <div className="mt-3 h-1.5 rounded-full bg-rule">
              <div
                className="h-full rounded-full bg-cabinet transition-[width]"
                style={{ width: `${progress.pct}%` }}
              />
            </div>
          )}
        </section>
      )}
    </div>
  );
}
