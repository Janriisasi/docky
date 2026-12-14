import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { rpcError } from "@/lib/api";
import { fmtRelative, personName } from "@/lib/format";
import {
  Avatar,
  Button,
  EmptyState,
  ErrorState,
  Skeleton,
  Textarea,
} from "../ui";
export function CommentsTab({ doc, me }) {
  const qc = useQueryClient();
  const [body, setBody] = useState("");
  const comments = useQuery({
    queryKey: ["comments", doc.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("comments")
        .select(
          "*, author:profiles!comments_author_id_fkey(id, full_name, email, avatar_seed)",
        )
        .eq("document_id", doc.id)
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });
  const add = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("comments")
        .insert({ document_id: doc.id, author_id: me.id, body: body.trim() });
      if (error) throw rpcError(error);
    },
    onSuccess: () => {
      setBody("");
      qc.invalidateQueries({ queryKey: ["comments", doc.id] });
      qc.invalidateQueries({ queryKey: ["activity", doc.id] });
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <div className="space-y-5">
      {comments.isLoading ? (
        <Skeleton className="h-24" />
      ) : comments.error ? (
        <ErrorState error={comments.error} onRetry={() => comments.refetch()} />
      ) : comments.data.length === 0 ? (
        <EmptyState
          icon="comment"
          title="No comments yet"
          body="Ask a question or leave a note for everyone who can see this document."
        />
      ) : (
        <ul className="space-y-4">
          {comments.data.map((c) => (
            <li key={c.id} className="flex gap-3">
              <Avatar person={c.author} size={32} />
              <div className="min-w-0 flex-1">
                <p className="text-[15px]">
                  <b>{personName(c.author)}</b>{" "}
                  <span className="text-[13px] text-steel">
                    {fmtRelative(c.created_at)}
                  </span>
                </p>
                {/* plain text only: whitespace preserved, never parsed as HTML */}
                <p className="mt-0.5 whitespace-pre-wrap break-words">
                  {c.body}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (body.trim()) add.mutate();
        }}
        className="space-y-2 border-t border-rule pt-4"
      >
        <Textarea
          rows={3}
          value={body}
          maxLength={2000}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Write a comment"
          aria-label="Comment"
        />
        <div className="flex items-center justify-between">
          <span className="text-[13px] text-steel">{body.length}/2000</span>
          <Button
            type="submit"
            variant="primary"
            icon="send"
            loading={add.isPending}
            disabled={!body.trim()}
          >
            Post comment
          </Button>
        </div>
      </form>
    </div>
  );
}