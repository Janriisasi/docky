import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { rpcError } from "@/lib/api";
import { useMembers } from "@/hooks/useMembers";
import { personName } from "@/lib/format";
import { Icon } from "../Icon";
import { Avatar, Button, ErrorState, Select, Skeleton } from "../ui";
export function ShareTab({ doc, me, canManage }) {
  const qc = useQueryClient();
  const members = useMembers();
  const [userId, setUserId] = useState("");
  const [permission, setPermission] = useState("view");
  const shares = useQuery({
    queryKey: ["shares-full", doc.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("document_shares")
        .select(
          "*, user:profiles!document_shares_user_id_fkey(id, full_name, email, avatar_seed)",
        )
        .eq("document_id", doc.id)
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["shares-full", doc.id] });
    qc.invalidateQueries({ queryKey: ["shares", doc.id] });
    qc.invalidateQueries({ queryKey: ["activity", doc.id] });
  };
  const add = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("document_shares")
        .insert({
          document_id: doc.id,
          user_id: userId,
          permission,
          granted_by: me.id,
        });
      if (error) throw rpcError(error);
    },
    onSuccess: () => {
      toast.success("Shared");
      setUserId("");
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });
  const change = useMutation({
    mutationFn: async ({ uid, p }) => {
      const { error } = await supabase
        .from("document_shares")
        .update({ permission: p })
        .eq("document_id", doc.id)
        .eq("user_id", uid);
      if (error) throw rpcError(error);
    },
    onSuccess: refresh,
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (uid) => {
      const { error } = await supabase
        .from("document_shares")
        .delete()
        .eq("document_id", doc.id)
        .eq("user_id", uid);
      if (error) throw rpcError(error);
    },
    onSuccess: () => {
      toast.success("Access removed");
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });
  // the owner row on the document has no avatar_seed, so take the full profile from the member list
  const ownerPerson = {
    id: doc.owner_id,
    ...doc.owner,
    ...members.data?.find((m) => m.id === doc.owner_id),
  };
  const taken = new Set([
    doc.owner_id,
    me.id,
    ...(shares.data?.map((s) => s.user_id) ?? []),
  ]);
  const candidates = members.data?.filter((m) => !taken.has(m.id)) ?? [];
  return (
    <div className="space-y-6">
      <div>
        <h3 className="mb-2 font-bold">Who can see this</h3>
        <ul className="divide-y divide-rule/60 rounded border border-rule bg-card">
          <li className="flex items-center gap-3 p-3">
            <Avatar person={ownerPerson} />
            <span className="flex-1">
              <span className="font-bold">{personName(doc.owner)}</span>{" "}
              <span className="text-steel">owner</span>
            </span>
          </li>
          {shares.isLoading && (
            <li className="p-3">
              <Skeleton className="h-8" />
            </li>
          )}
          {shares.data?.map((s) => (
            <li
              key={s.user_id}
              className="flex flex-wrap items-center gap-3 p-3"
            >
              <Avatar person={s.user} />
              <span className="min-w-0 flex-1 truncate font-bold">
                {personName(s.user)}
              </span>
              {canManage ? (
                <>
                  <div className="w-32">
                    <Select
                      aria-label={`Access for ${personName(s.user)}`}
                      value={s.permission}
                      onChange={(e) =>
                        change.mutate({ uid: s.user_id, p: e.target.value })
                      }
                    >
                      <option value="view">Can view</option>
                      <option value="edit">Can edit</option>
                    </Select>
                  </div>
                  <button
                    onClick={() => remove.mutate(s.user_id)}
                    className="rounded p-2 text-steel hover:bg-bad/10 hover:text-bad"
                    aria-label={`Remove ${personName(s.user)}`}
                  >
                    <Icon name="x" size={18} />
                  </button>
                </>
              ) : (
                <span className="text-steel">
                  {s.permission === "edit" ? "Can edit" : "Can view"}
                </span>
              )}
            </li>
          ))}
        </ul>
        {shares.error && (
          <ErrorState error={shares.error} onRetry={() => shares.refetch()} />
        )}
        <p className="mt-2 text-[14px] text-steel">
          Admins can always see every document in the company.
        </p>
      </div>

      {canManage ? (
        <div className="card-edge space-y-3 p-4">
          <p className="font-bold">Share with a coworker</p>
          <div className="flex flex-wrap gap-2">
            <div className="min-w-[12rem] flex-1">
              <Select
                aria-label="Coworker"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
              >
                <option value="">Choose a person…</option>
                {candidates.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name || m.email}
                  </option>
                ))}
              </Select>
            </div>
            <div className="w-36">
              <Select
                aria-label="Permission"
                value={permission}
                onChange={(e) => setPermission(e.target.value)}
              >
                <option value="view">Can view</option>
                <option value="edit">Can edit</option>
              </Select>
            </div>
            <Button
              variant="primary"
              icon="share"
              disabled={!userId}
              loading={add.isPending}
              onClick={() => add.mutate()}
            >
              Share
            </Button>
          </div>
          <p className="text-[14px] text-steel">
            They'll get a notification. “Can edit” lets them change details and
            upload new versions.
          </p>
        </div>
      ) : (
        <p className="text-steel">
          Only the owner or an admin can change who has access.
        </p>
      )}
    </div>
  );
}