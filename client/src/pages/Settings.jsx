import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { rpcError } from "@/lib/api";
import { exportAll } from "@/lib/exportAll";
import { useMe } from "@/hooks/useAuth";
import { Icon } from "@/components/Icon";
import { Avatar, Button, Field, Input, PageHeader, cx } from "@/components/ui";
import { avatarSeed, randomSeed } from "@/lib/avatar";
 import { InstallCard } from '@/pwa/InstallCard';
const NAME_MAX = 50;
const MOBILE_DIGITS = 10;

/** Letters (any language, including accents) and single spaces only. */
const cleanName = (v) =>
  v
    .replace(/[^\p{L}\p{M} ]/gu, "")
    .replace(/^ +/, "")
    .replace(/ {2,}/g, " ")
    .slice(0, NAME_MAX);

/** Digits only, without the +63 / 63 / 0 prefix, so pasted numbers like 0917… or +63917… still work. */
const cleanMobile = (v) => {
  let d = (v ?? "").replace(/\D/g, "");
  if (d.startsWith("63") && d.length > MOBILE_DIGITS) d = d.slice(2);
  else if (d.startsWith("0")) d = d.slice(1);
  return d.slice(0, MOBILE_DIGITS);
};

const schema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Enter your full name")
    .max(NAME_MAX, `Use ${NAME_MAX} characters or fewer`)
    .regex(/^[\p{L}\p{M}]+(?: [\p{L}\p{M}]+)*$/u, "Use letters only"),
  // Optional here: leave it empty to remove your number.
  mobile_number: z
    .string()
    .regex(
      /^$|^9\d{9}$/,
      "Enter 10 digits starting with 9, like 917 123 4567",
    ),
});
/** Pick a face: eight options at a time, shuffle for more. Saved as profiles.avatar_seed. */
function AvatarPicker({ me, onSaved }) {
  const current = avatarSeed(me);
  const [picked, setPicked] = useState(current);
  const [options, setOptions] = useState(() => [
    current,
    ...Array.from({ length: 7 }, randomSeed),
  ]);
  const [saving, setSaving] = useState(false);
  const shuffle = () =>
    setOptions([picked, ...Array.from({ length: 7 }, randomSeed)]); // keeps your pick first
  const reset = () => {
    setPicked(me.id);
    setOptions([me.id, ...Array.from({ length: 7 }, randomSeed)]);
  };
  const save = async () => {
    setSaving(true);
    // The default face (drawn from your user id) is stored as null.
    const { error } = await supabase
      .from("profiles")
      .update({ avatar_seed: picked === me.id ? null : picked })
      .eq("id", me.id);
    setSaving(false);
    if (error) return toast.error(rpcError(error).message);
    await onSaved();
    toast.success("Avatar saved");
  };
  return (
    <section className="card-edge p-5" aria-labelledby="avatar">
      <h2 id="avatar" className="text-lg font-extrabold">
        Your avatar
      </h2>
      <div className="mt-4 flex flex-wrap items-start gap-6">
        <Avatar
          seed={picked}
          name={me.full_name || me.email}
          size={96}
          className="border-2"
        />
        <div className="min-w-0 flex-1" style={{ minWidth: "15rem" }}>
          <div
            role="group"
            aria-label="Avatar choices"
            className="grid grid-cols-4 gap-2.5 sm:grid-cols-8"
          >
            {options.map((seed, i) => (
              <button
                key={seed}
                type="button"
                onClick={() => setPicked(seed)}
                aria-pressed={picked === seed}
                aria-label={`Avatar option ${i + 1}${seed === current ? " (current)" : ""}`}
                className={cx(
                  "rounded-full p-0.5 transition-shadow",
                  picked === seed
                    ? "ring-2 ring-cabinet ring-offset-2 ring-offset-card"
                    : "hover:ring-2 hover:ring-rule",
                )}
              >
                <Avatar seed={seed} name={me.full_name || me.email} size={44} />
              </button>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button icon="refresh" size="sm" onClick={shuffle}>
              Shuffle
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={reset}
              disabled={picked === me.id && current === me.id}
            >
              Use my default
            </Button>
            <Button
              variant="primary"
              size="sm"
              className="ml-auto"
              loading={saving}
              disabled={picked === current}
              onClick={save}
            >
              Save avatar
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
export default function Settings() {
  const { me, companyName, isAdmin, refreshProfile } = useMe();
  const qc = useQueryClient();
  const [progress, setProgress] = useState(null);
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isDirty, isSubmitting, isSubmitted },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      full_name: me.full_name,
      mobile_number: cleanMobile(me.mobile_number),
    },
  });
  // Filter what people type or paste as it happens, so disallowed characters never appear.
  const filtered = (name, clean) =>
    register(name, {
      onChange: (e) =>
        setValue(name, clean(e.target.value), {
          shouldValidate: isSubmitted,
          shouldDirty: true,
        }),
    });

  const save = handleSubmit(async (v) => {
    const { error } = await supabase
      .from("profiles")
      .update({
        full_name: v.full_name,
        mobile_number: v.mobile_number ? `+63${v.mobile_number}` : null,
      })
      .eq("id", me.id);
    if (error) return toast.error(rpcError(error).message);
    await refreshProfile();
    reset(v);
    toast.success("Profile saved");
  });
  const runExport = async () => {
    setProgress({ pct: 0, label: "Starting" });
    try {
      const { blob, files, documents } = await exportAll((d, t, label) =>
        setProgress({ pct: Math.round((d / Math.max(t, 1)) * 100), label }),
      );
      const a = document.createElement("a");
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
  return (
    <div className="w-full space-y-8">
      <PageHeader title="Settings" />

      <AvatarPicker
        key={me.avatar_seed ?? "default"}
        me={me}
        onSaved={async () => {
          await refreshProfile();
          for (const k of ["members", "comments", "shares-full"])
            qc.invalidateQueries({ queryKey: [k] });
        }}
      />

      <section
        className="card-edge border-t-[3px] border-t-margin p-5"
        aria-labelledby="prof"
      >
        <h2 id="prof" className="text-lg font-extrabold">
          Your profile
        </h2>
        <form onSubmit={save} className="mt-4 space-y-4" noValidate>
          <Field
            label="Full name"
            htmlFor="full_name"
            error={errors.full_name?.message}
          >
            <Input
              id="full_name"
              autoComplete="name"
              maxLength={NAME_MAX}
              {...filtered("full_name", cleanName)}
            />
          </Field>
          <Field
            label="Mobile number"
            htmlFor="mobile"
            error={errors.mobile_number?.message}
          >
            <div className="relative">
              <span
                aria-hidden
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-steel"
              >
                +63
              </span>
              <Input
                id="mobile"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={MOBILE_DIGITS}
                placeholder="917 123 4567"
                style={{ paddingLeft: "3rem" }}
                {...filtered("mobile_number", cleanMobile)}
              />
            </div>
          </Field>
          <Field label="Email" hint="Your email can't be changed here.">
            <Input value={me.email} readOnly disabled />
          </Field>
          <div className="flex items-center justify-end gap-4">
            <p className="text-steel">
              <span className="capitalize">{me.role}</span> at {companyName}
            </p>
            <Button
              type="submit"
              variant="primary"
              loading={isSubmitting}
              disabled={!isDirty}
            >
              Save profile
            </Button>
          </div>
        </form>
      </section>

      <InstallCard />

      {isAdmin && (
        <section className="card-edge p-5" aria-labelledby="exp">
          <h2
            id="exp"
            className="flex items-center gap-2 text-lg font-extrabold"
          >
            <Icon name="box" /> Export everything
          </h2>
          <p className="mt-2 text-steel">
            Download a zip with every file in every version, a metadata.json of
            all documents, comments and shares, and the full audit log. Keep it
            as a local backup.
          </p>
          <div className="mt-4 flex justify-end">
            <Button icon="download" onClick={runExport} loading={!!progress}>
              {progress ? `${progress.label}… ${progress.pct}%` : "Export all"}
            </Button>
          </div>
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