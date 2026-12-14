import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase, APP_URL } from "@/lib/supabase";
import { callFunction, rpcError } from "@/lib/api";
import { useMe } from "@/hooks/useAuth";
import { useMembers } from "@/hooks/useMembers";
import { fmtDate, personName } from "@/lib/format";
import { Icon } from "@/components/Icon";
import {
  Avatar,
  Button,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Skeleton,
} from "@/components/ui";
const schema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  role: z.enum(["employee", "reviewer"]),
});
export default function Users() {
  const { me, refreshProfile } = useMe();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const members = useMembers();
  const [last, setLast] = useState(null);
  const invites = useQuery({
    queryKey: ["invitations"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invitations")
        .select("*")
        .eq("status", "pending")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { role: "employee" },
  });
  const invite = useMutation({
    mutationFn: (v) => callFunction("send-invite", v),
    onSuccess: (r, v) => {
      setLast({ ...r, email: v.email });
      r.email_sent
        ? toast.success(`Invitation emailed to ${v.email}`)
        : toast.warning(r.warning ?? "Invitation created");
      reset({ email: "", role: v.role });
      qc.invalidateQueries({ queryKey: ["invitations"] });
    },
    onError: (e) => toast.error(e.message),
  });
  const setRole = useMutation({
    mutationFn: async ({ id, role }) => {
      const { error } = await supabase.rpc("admin_set_role", {
        p_user_id: id,
        p_role: role,
      });
      if (error) throw rpcError(error);
    },
    onSuccess: () => {
      toast.success("Role updated");
      qc.invalidateQueries({ queryKey: ["members"] });
      qc.invalidateQueries({ queryKey: ["reviewers"] });
    },
    onError: (e) => toast.error(e.message),
  });
  const revoke = useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.rpc("revoke_invitation", {
        p_invitation_id: id,
      });
      if (error) throw rpcError(error);
    },
    onSuccess: () => {
      toast.success("Invitation revoked");
      qc.invalidateQueries({ queryKey: ["invitations"] });
    },
    onError: (e) => toast.error(e.message),
  });
  // People who found the company by name and asked to join.
  const requests = useQuery({
    queryKey: ["join-requests"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("list_join_requests");
      if (error) throw rpcError(error);
      return data ?? [];
    },
  });
  const [roleFor, setRoleFor] = useState({});
  const decide = useMutation({
    mutationFn: async ({ id, approve }) => {
      const { error } = approve
        ? await supabase.rpc("approve_join_request", {
            p_request_id: id,
            p_role: roleFor[id] ?? "employee",
          })
        : await supabase.rpc("decline_join_request", { p_request_id: id });
      if (error) throw rpcError(error);
      return approve;
    },
    onSuccess: (approved) => {
      toast.success(
        approved
          ? "Approved. They can sign in to your company now."
          : "Request declined",
      );
      qc.invalidateQueries({ queryKey: ["join-requests"] });
      qc.invalidateQueries({ queryKey: ["members"] });
    },
    onError: (e) => toast.error(e.message),
  });

  // ---- hand the admin role to someone else (one atomic step in the database)
  const [handover, setHandover] = useState(false);
  const [heir, setHeir] = useState("");
  const [myNewRole, setMyNewRole] = useState("employee");
  const [understood, setUnderstood] = useState(false);
  const heirPerson = members.data?.find((m) => m.id === heir);
  const closeHandover = () => {
    setHandover(false);
    setHeir("");
    setMyNewRole("employee");
    setUnderstood(false);
  };
  const transfer = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("transfer_admin", {
        p_user_id: heir,
        p_my_new_role: myNewRole,
      });
      if (error) throw rpcError(error);
    },
    onSuccess: async () => {
      toast.success(
        `${personName(heirPerson)} is now the admin. You are now ${myNewRole === "reviewer" ? "a reviewer" : "an employee"}.`,
      );
      closeHandover();
      await refreshProfile(); // this page is admin-only, so the app sends you home
      qc.invalidateQueries();
      navigate("/", { replace: true });
    },
    onError: (e) => toast.error(e.message),
  });

  const copy = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Copy failed. Select the link and copy it manually.");
    }
  };
  const pending =
    invites.data?.filter((i) => new Date(i.expires_at) > new Date()) ?? [];
  return (
    <>
      <PageHeader
        title="People"
        description="Invite coworkers and set what they can do."
        actions={
          <Button icon="stamp" onClick={() => setHandover(true)}>
            Hand over admin role
          </Button>
        }
      />

      <section
        className="card-edge mb-8 border-t-[3px] border-t-margin p-5"
        aria-labelledby="inv"
      >
        <h2 id="inv" className="text-lg font-extrabold">
          Invite someone
        </h2>
        <form
          onSubmit={handleSubmit((v) => invite.mutate(v))}
          className="mt-3 grid gap-3 sm:grid-cols-[1fr_11rem_auto] sm:items-start"
          noValidate
        >
          <Field
            label="Email"
            htmlFor="invite-email"
            error={errors.email?.message}
          >
            <Input
              id="invite-email"
              type="email"
              placeholder="name@company.com"
              {...register("email")}
            />
          </Field>
          <Field label="Role" htmlFor="invite-role">
            <Select id="invite-role" {...register("role")}>
              <option value="employee">Employee</option>
              <option value="reviewer">Reviewer</option>
            </Select>
          </Field>
          <div className="sm:pt-[1.65rem]">
            <Button
              type="submit"
              variant="primary"
              icon="mail"
              loading={invite.isPending}
              className="w-full"
            >
              Send invitation
            </Button>
          </div>
        </form>
        {last && (
          <div className="mt-4 rounded border border-rule bg-desk p-3 text-[15px]">
            <p className="font-bold">
              {last.email_sent
                ? "Email sent. You can also share this link:"
                : last.warning}
            </p>
            <div className="mt-2 flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded bg-card px-2 py-1 font-mono text-[13px]">
                {last.invite_url}
              </code>
              <Button
                size="sm"
                icon="copy"
                onClick={() => copy(last.invite_url)}
              >
                Copy
              </Button>
            </div>
          </div>
        )}
      </section>

      {requests.data?.length > 0 && (
        <section className="mb-8" aria-labelledby="reqs">
          <h2
            id="reqs"
            className="mb-3 flex items-center gap-2 text-lg font-extrabold"
          >
            Asking to join
            <span className="rounded-full bg-margin px-2 text-[13px] font-bold text-card">
              {requests.data.length}
            </span>
          </h2>
          <ul className="divide-y divide-rule/60 rounded border border-rule border-l-[3px] border-l-margin bg-card">
            {requests.data.map((r) => (
              <li key={r.id} className="space-y-3 p-3.5">
                <div className="flex items-center gap-3">
                  <Avatar
                    seed={r.user_id}
                    name={r.full_name || r.email}
                    size={36}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">
                      {r.full_name || r.email}
                    </p>
                    <p className="truncate text-[14px] text-steel">
                      {r.email}
                      {r.mobile_number ? `  ${r.mobile_number}` : ""}, asked{" "}
                      {fmtDate(r.created_at)}
                    </p>
                  </div>
                </div>
                {r.message && (
                  <p className="rounded bg-desk px-3 py-2 text-[15px]">
                    “{r.message}”
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-36">
                    <Select
                      aria-label={`Role for ${r.full_name || r.email}`}
                      value={roleFor[r.id] ?? "employee"}
                      onChange={(e) =>
                        setRoleFor({ ...roleFor, [r.id]: e.target.value })
                      }
                    >
                      <option value="employee">Employee</option>
                      <option value="reviewer">Reviewer</option>
                    </Select>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    icon="check"
                    loading={
                      decide.isPending &&
                      decide.variables?.id === r.id &&
                      decide.variables?.approve
                    }
                    onClick={() => decide.mutate({ id: r.id, approve: true })}
                  >
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    icon="x"
                    disabled={decide.isPending}
                    onClick={() => decide.mutate({ id: r.id, approve: false })}
                  >
                    Decline
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {pending.length > 0 && (
        <section className="mb-8" aria-labelledby="pend">
          <h2 id="pend" className="mb-3 text-lg font-extrabold">
            Waiting to join
          </h2>
          <ul className="divide-y divide-rule/60 rounded border border-rule bg-card">
            {pending.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 p-3">
                <Icon name="mail" className="text-steel" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{i.email}</p>
                  <p className="text-[13px] text-steel">
                    <span className="capitalize">{i.role}</span>, expires{" "}
                    {fmtDate(i.expires_at)}
                  </p>
                </div>
                <Button
                  size="sm"
                  icon="copy"
                  onClick={() => copy(`${APP_URL}/invite/${i.token}`)}
                >
                  Copy link
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  loading={revoke.isPending && revoke.variables === i.id}
                  onClick={() => revoke.mutate(i.id)}
                >
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="team">
        <h2 id="team" className="mb-3 text-lg font-extrabold">
          Team
        </h2>
        {members.isLoading ? (
          <Skeleton className="h-40" />
        ) : members.error ? (
          <ErrorState error={members.error} onRetry={() => members.refetch()} />
        ) : (
          <ul className="divide-y divide-rule/60 rounded border border-rule bg-card">
            {members.data.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 p-3">
                <Avatar person={m} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">
                    {personName(m)}{" "}
                    {m.id === me.id && (
                      <span className="font-normal text-steel">(you)</span>
                    )}
                  </p>
                  <p className="truncate text-[14px] text-steel">
                    {m.email}
                    {m.mobile_number ? `  ${m.mobile_number}` : ""}
                  </p>
                </div>
                <div className="w-36">
                  {m.id === me.id ? (
                    <span className="px-3 capitalize text-steel">{m.role}</span>
                  ) : (
                    <Select
                      aria-label={`Role for ${personName(m)}`}
                      value={m.role}
                      disabled={setRole.isPending}
                      onChange={(e) =>
                        setRole.mutate({ id: m.id, role: e.target.value })
                      }
                    >
                      <option value="employee">Employee</option>
                      <option value="reviewer">Reviewer</option>
                      <option value="admin">Admin</option>
                    </Select>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Modal
        open={handover}
        onClose={closeHandover}
        title="Hand over the admin role"
        footer={
          <>
            <Button onClick={closeHandover}>Cancel</Button>
            <Button
              variant="danger"
              loading={transfer.isPending}
              disabled={!heir || !understood}
              onClick={() => transfer.mutate()}
            >
              Hand over
            </Button>
          </>
        }
      >
        {(members.data?.length ?? 0) < 2 ? (
          <p>
            You're the only person in the company. Invite someone first, then
            you can hand the admin role to them.
          </p>
        ) : (
          <div className="space-y-4">
            <p className="text-steel">
              The person you choose becomes the admin of the company. You step
              down right away, so only they can undo it.
            </p>
            <Field label="New admin" htmlFor="heir">
              <Select
                id="heir"
                value={heir}
                onChange={(e) => setHeir(e.target.value)}
              >
                <option value="">Choose a person…</option>
                {members.data
                  .filter((m) => m.id !== me.id)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {personName(m)} ({m.role})
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label="Your role afterwards" htmlFor="myrole">
              <Select
                id="myrole"
                value={myNewRole}
                onChange={(e) => setMyNewRole(e.target.value)}
              >
                <option value="employee">Employee</option>
                <option value="reviewer">Reviewer</option>
              </Select>
            </Field>
            <label className="flex items-start gap-3 text-[15px]">
              <input
                type="checkbox"
                checked={understood}
                onChange={(e) => setUnderstood(e.target.checked)}
                className="mt-1 h-4 w-4 accent-[rgb(var(--cabinet))]"
              />
              <span>
                I understand I will lose admin access
                {heirPerson ? (
                  <>
                    {" "}
                    and <b>{personName(heirPerson)}</b> will gain it
                  </>
                ) : (
                  ""
                )}
                .
              </span>
            </label>
          </div>
        )}
      </Modal>
    </>
  );
}