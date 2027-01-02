import { Assistant } from "./Assistant";
import { useState } from "react";
import { SendHorizontal } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { api } from "../services/api";
import type { Group } from "../services/types";
import { syncMessages } from "../hooks/live";
import { Failure } from "./UI";

export function Composer({ group }: { group: Group }) {
  const [text, setText] = useState("");
  const send = useMutation({
    mutationFn: (content: string) =>
      api.post("/messages/" + group._id, { content }),
    onSuccess: (_, content) => {
      setText((value) => (value === content ? "" : value));
      syncMessages(group._id);
    },
  });
  return (
    <div className="composer">
      <Failure error={send.error} />
      <Assistant group={group} />
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim() && !send.isPending) send.mutate(text);
        }}
      >
        <textarea
          aria-label="Message"
          value={text}
          rows={1}
          maxLength={2000}
          placeholder="Write a message…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <button
          className="primary"
          aria-label="Send message"
          disabled={!text.trim() || send.isPending}
        >
          <SendHorizontal size={20} />
        </button>
      </form>
    </div>
  );
}
