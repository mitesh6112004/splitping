import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { Copy, Plus, Settings2 } from "lucide-react";
import { api, useSession } from "../services/api";
import type { Group } from "../services/types";
import { forgetGroup, invalidate } from "../hooks/data";
import { Avatar, Busy, Failure, Modal } from "./UI";

export function GroupActions() {
  const [mode, choose] = useState<"create" | "join" | null>(null);
  const [value, setValue] = useState("");
  const navigate = useNavigate();
  const save = useMutation({
    mutationFn: async () =>
      mode === "create"
        ? api.post<{ group: Group }>("/groups", { name: value.trim() })
        : api.post<{ group: Group }>("/groups/join", {
            inviteCode: value.trim(),
          }),
    onSuccess: ({ data }) => {
      invalidate("/groups", "/personal/dashboard", "analytics");
      choose(null);
      navigate("/groups/" + data.group._id);
    },
  });
  function open(mode: "create" | "join") {
    save.reset();
    setValue("");
    choose(mode);
  }
  const label = mode === "create" ? "Create group" : "Join group";
  return (
    <>
      <div className="row">
        <button className="secondary" onClick={() => open("join")}>
          Join
        </button>
        <button
          className="primary"
          aria-label="New group"
          onClick={() => open("create")}
        >
          <Plus size={18} />
          New
        </button>
      </div>
      {mode && (
        <Modal title={label} close={() => choose(null)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              if (!save.isPending && value.trim()) save.mutate();
            }}
          >
            <label>
              {mode === "create" ? "Group name" : "Invite code"}
              <input
                autoFocus
                value={value}
                onChange={(e) => setValue(e.target.value)}
                required
              />
            </label>
            <Failure error={save.error} />
            <button
              className="primary"
              disabled={!value.trim() || save.isPending}
            >
              {save.isPending ? <Busy /> : label}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}

export function GroupSettings({ group }: { group: Group }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [confirming, confirm] = useState(false);
  const navigate = useNavigate();
  const remove = useMutation({
    mutationFn: () => api.delete("/groups/" + group._id),
    onSuccess: () => {
      forgetGroup(group._id);
      if (window.location.pathname === "/groups/" + group._id)
        navigate("/", { replace: true });
    },
  });
  const me = useSession((s) => s.user!.id);
  return (
    <>
      <button
        className="icon"
        aria-label="Group settings"
        onClick={() => {
          confirm(false);
          remove.reset();
          setNote("");
          setOpen(true);
        }}
      >
        <Settings2 />
      </button>
      {open && !confirming && (
        <Modal title="Group details" close={() => setOpen(false)}>
          <div className="stack">
            <div className="row">
              <Avatar name={group.name} />
              <h3 className="break-all">{group.name}</h3>
            </div>
            <div className="summary">
              <div className="row justify-between">
                <div>
                  Invite code
                  <strong className="block tracking-widest text-xl">
                    {group.inviteCode}
                  </strong>
                </div>
                <button
                  className="icon"
                  aria-label="Copy invite code"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(group.inviteCode);
                      setNote("Code copied");
                    } catch {
                      setNote("Select the code above to copy it.");
                    }
                  }}
                >
                  <Copy />
                </button>
              </div>
              <p className="text-sm mt-2">
                {note || "Share this code with friends to let them join."}
              </p>
            </div>
            <h3>Members · {group.members.length}</h3>
            {group.members.map((m) => (
              <div className="row" key={m._id}>
                <Avatar name={m.name} />
                <div className="min-w-0 grow">
                  <strong className="block truncate">
                    {m.name}
                    {m._id === me ? " (you)" : ""}
                  </strong>
                  <p className="truncate muted text-sm">{m.email}</p>
                </div>
                {group.createdBy === m._id && (
                  <span className="text-xs">Creator</span>
                )}
              </div>
            ))}
            {group.createdBy === me && (
              <button className="secondary negative" onClick={() => confirm(true)}>
                Delete group
              </button>
            )}
          </div>
        </Modal>
      )}
      {open && confirming && (
        <Modal title="Delete group?" close={() => setOpen(false)}>
          <div className="stack">
            <p>Everyone will lose access to {group.name}. Expenses, settlements and messages will be archived. You cannot undo this.</p>
            <Failure error={remove.error} />
            <div className="row">
              <button className="secondary" disabled={remove.isPending} onClick={() => confirm(false)}>Cancel</button>
              <button className="secondary negative" disabled={remove.isPending} onClick={() => remove.mutate()}>Delete group</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
