import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ArrowLeftRight, ReceiptText } from "lucide-react";
import { api, useSession } from "../services/api";
import type { Expense, Group, Settlement, Transfer } from "../services/types";
import { day, money, updateMoney, useData } from "../hooks/data";
import { Balance, Busy, Failure, Modal } from "./UI";
import { ExpenseEditor } from "./ExpenseEditor";

export function ExpenseCard({ item, group }: { item: Expense; group: Group }) {
  const me = useSession((s) => s.user!.id);
  const [mode, set] = useState<"view" | "edit" | "remove" | null>(null);
  const owner =
    typeof item.createdBy === "string" ? item.createdBy : item.createdBy._id;
  const remove = useMutation({
    mutationFn: () => api.delete("/expenses/" + item._id),
    onSuccess: () => {
      set(null);
      updateMoney(group._id);
    },
  });
  const mine = item.splits.find((p) => p.user._id === me);
  return (
    <div className="event">
      <button className="w-full text-left" onClick={() => set("view")}>
        <div className="row text-xs muted">
          <ReceiptText size={17} /> Expense · {day(item.date)}
        </div>
        <div className="row justify-between my-3">
          <h3 className="break-all">{item.title}</h3>
          <strong>{money(item.totalAmount)}</strong>
        </div>
        <p className="text-sm muted">
          {item.paidBy.map((p) => p.user.name).join(", ")} paid · Your share{" "}
          {money(mine?.amount ?? 0)}
        </p>
      </button>
      {mode === "view" && (
        <Modal title="Expense details" close={() => set(null)}>
          <div className="stack">
            <h3 className="break-all">
              {item.title} · {money(item.totalAmount)}
            </h3>
            <p className="muted">
              {day(item.date)} · {item.splitType.toLowerCase()} split
            </p>
            {(["paidBy", "splits"] as const).map((k) => (
              <div key={k}>
                <strong>
                  {k === "paidBy" ? "Contributions" : "Individual shares"}
                </strong>
                {item[k].map((p) => (
                  <div className="participant" key={p.user._id}>
                    <span>{p.user.name}</span>
                    {money(p.amount)}
                  </div>
                ))}
              </div>
            ))}
            {owner === me && (
              <div className="row">
                <button className="primary" onClick={() => set("edit")}>
                  Edit expense
                </button>
                <button
                  className="secondary negative"
                  onClick={() => set("remove")}
                >
                  Delete
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}
      {mode === "edit" && (
        <ExpenseEditor group={group} expense={item} close={() => set(null)} />
      )}
      {mode === "remove" && (
        <Modal title="Delete expense?" close={() => set(null)}>
          <div className="stack">
            <p>
              Remove {item.title} and recalculate balances? Existing settlements
              will stay.
            </p>
            <Failure error={remove.error} />
            <button
              disabled={remove.isPending}
              className="primary"
              onClick={() => remove.mutate()}
            >
              Delete expense
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

export function Payment({ item }: { item: Settlement }) {
  const me = useSession((s) => s.user!.id);
  const [choice, choose] = useState<"CONFIRMED" | "REJECTED" | null>(null);
  const change = useMutation({
    mutationFn: () =>
      api.patch("/settlements/" + item._id + "/confirm", { status: choice }),
    onSuccess: () => {
      choose(null);
      updateMoney(item.group);
    },
  });
  return (
    <div className="event">
      <div className="row muted text-xs">
        <ArrowLeftRight size={17} />
        Settlement · {day(item.createdAt)}
      </div>
      <h3 className="my-2">
        {item.from.name} → {item.to.name} · {money(item.amount)}
      </h3>
      <p className="muted text-sm capitalize">{item.status.toLowerCase()}</p>
      {item.to._id === me && item.status === "PENDING" && (
        <div className="row mt-3">
          <button className="primary" onClick={() => choose("CONFIRMED")}>
            Confirm
          </button>
          <button className="secondary" onClick={() => choose("REJECTED")}>
            Reject
          </button>
        </div>
      )}
      {choice && (
        <Modal
          title={
            choice === "CONFIRMED" ? "Payment received?" : "Reject payment?"
          }
          close={() => choose(null)}
        >
          <div className="stack">
            <p>
              {item.from.name} · {money(item.amount)}. This decision cannot be
              undone.
            </p>
            <Failure error={change.error} />
            <button
              className="primary"
              disabled={change.isPending}
              onClick={() => change.mutate()}
            >
              {choice === "CONFIRMED" ? "Yes, received" : "Reject payment"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

export function Balances({
  group,
  close,
}: {
  group: Group;
  close: () => void;
}) {
  const me = useSession((s) => s.user!.id);
  const path = "/settlements/group/" + group._id;
  const balances = useData<{
    netBalances: Record<string, number>;
    simplifiedTransactions: Transfer[];
  }>(path + "/balances");
  const history = useData<{ settlements: Settlement[] }>(path);
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [sent, setSent] = useState(false);
  const pay = useMutation({
    mutationFn: () =>
      api.post("/settlements", {
        groupId: group._id,
        toUser: to,
        amount: Number(amount),
      }),
    onSuccess: () => {
      updateMoney(group._id);
      setSent(true);
      setTo("");
    },
  });
  function name(id: string) {
    return group.members.find((m) => m._id === id)?.name;
  }
  return (
    <Modal title="Group balances" close={close}>
      <div className="stack">
        <Failure error={balances.error || history.error} />
        {balances.isPending && <Busy />}
        {balances.data && (
          <>
            <div>
              {group.members.map((m) => (
                <div className="participant" key={m._id}>
                  <span>
                    {m.name}
                    {m._id === me ? " (you)" : ""}
                  </span>
                  <Balance amount={balances.data.netBalances[m._id] ?? 0} />
                </div>
              ))}
            </div>
            <h3>
              {balances.data.simplifiedTransactions.length
                ? "Suggested payments"
                : "All settled"}
            </h3>
            {balances.data.simplifiedTransactions.map((t) => (
              <div key={t.from + t.to} className="row justify-between text-sm">
                <span>
                  {name(t.from)} → {name(t.to)} · {money(t.amount)}
                </span>
                {t.from === me && (
                  <button
                    className="secondary"
                    onClick={() => {
                      setTo(t.to);
                      setAmount(String(t.amount));
                      setSent(false);
                      pay.reset();
                    }}
                  >
                    Settle
                  </button>
                )}
              </div>
            ))}
            {to && (
              <form
                className="summary stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!pay.isPending) pay.mutate();
                }}
              >
                <label>
                  Paid to
                  <select value={to} onChange={(e) => setTo(e.target.value)}>
                    {group.members
                      .filter((m) => balances.data.netBalances[m._id] > 0)
                      .map((m) => (
                        <option key={m._id} value={m._id}>
                          {m.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Payment (₹)
                  <input
                    required
                    type="number"
                    min=".01"
                    step=".01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>
                <p className="muted text-sm">
                  Record a payment you already made. No money will be
                  transferred.
                </p>
                <Failure error={pay.error} />
                <button className="primary" disabled={pay.isPending}>
                  Record payment
                </button>
              </form>
            )}
            {sent && <p role="status">Sent for confirmation.</p>}
          </>
        )}
        <h3>Settlement history</h3>
        {history.data?.settlements.map((s) => (
          <Payment key={s._id} item={s} />
        ))}
        {history.data?.settlements.length === 0 && (
          <p className="muted">No payments yet.</p>
        )}
      </div>
    </Modal>
  );
}
