import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { api, useSession } from "../services/api";
import type { Expense, Group, Preview, Split } from "../services/types";
import { isoDay, money, updateMoney } from "../hooks/data";
import { Busy, Failure, Modal } from "./UI";

type Props = {
  group: Group;
  expense?: Expense;
  preview?: Preview;
  close: () => void;
};
type Amounts = Record<string, string>;
const paise = (v: string) => Math.round(Number(v) * 100);
const valid = (v: string) =>
  Number(v) > 0 &&
  Number.isSafeInteger(paise(v)) &&
  paise(v) / 100 === Number(v);
const numeric = {
  type: "number",
  min: "0",
  step: "0.01",
  inputMode: "decimal",
} as const;

export function ExpenseEditor({ group, expense, preview, close }: Props) {
  const me = useSession((s) => s.user!.id);
  const draft = preview?.draft;
  const [title, setTitle] = useState(expense?.title ?? draft?.title ?? "");
  const [total, setTotal] = useState(
    String(expense?.totalAmount ?? draft?.amount ?? ""),
  );
  const [date, setDate] = useState(draft?.date ?? (preview ? "" : isoDay()));
  const [split, chooseSplit] = useState<Split | "">(
    expense?.splitType ?? draft?.splitType ?? (preview ? "" : "EQUAL"),
  );
  const [financial, setFinancial] = useState(!expense);
  const [multiple, setMultiple] = useState(!!(expense || preview));
  const [paid, setPaid] = useState<Amounts>(() =>
    Object.fromEntries(
      expense
        ? expense.paidBy.map((p) => [p.user._id, String(p.amount)])
        : (draft?.paidBy ?? []).map((p) => [p.user, String(p.amount)]),
    ),
  );
  const [people, setPeople] = useState(() => [
    ...new Set(
      expense
        ? expense.splits.map((s) => s.user._id)
        : draft
          ? draft.splits.map((s) => s.user)
          : group.members.map((m) => m._id),
    ),
  ]);
  const [shares, setShares] = useState<Amounts>(() =>
    Object.fromEntries(
      expense?.splitType === "EXACT"
        ? expense.splits.map((s) => [s.user._id, String(s.amount)])
        : (draft?.splits ?? []).map((s) => [
            s.user,
            String(s.amount ?? s.percentage ?? ""),
          ]),
    ),
  );
  const action = expense
    ? "Save changes"
    : preview
      ? "Confirm expense"
      : "Add expense";
  const save = useMutation({
    mutationFn: async () => {
      if (!title.trim()) throw Error("Enter an expense title.");
      if (!financial && expense)
        return api.patch("/expenses/" + expense._id, { title });
      if (!valid(total))
        throw Error("Enter a positive total with up to two decimals.");
      if (!expense && !date) throw Error("Select an expense date.");
      const payers = multiple
        ? Object.entries(paid).filter(([, v]) => v !== "")
        : [[me, total]];
      if (
        payers.some(([, v]) => !valid(v)) ||
        payers.reduce((sum, [, v]) => sum + paise(v), 0) !== paise(total)
      )
        throw Error(
          "Payer amounts must add up to " + money(Number(total)) + ".",
        );
      if (
        !split ||
        people.length === 0 ||
        new Set(people).size !== people.length
      )
        throw Error("Choose a split and at least one unique participant.");
      if (
        split === "EXACT" &&
        (people.some((id) => !valid(shares[id])) ||
          people.reduce((sum, id) => sum + paise(shares[id]), 0) !==
            paise(total))
      )
        throw Error("Exact shares must be positive and match the total.");
      if (
        split === "PERCENTAGE" &&
        (people.some((id) => !(Number(shares[id]) > 0)) ||
          Math.abs(
            people.reduce((sum, id) => sum + Number(shares[id]), 0) - 100,
          ) > 1e-8)
      )
        throw Error("Positive percentages must add up to 100.");
      const body = {
        title: title.trim(),
        amount: Number(total),
        splitType: split,
        paidBy: payers.map(([user, v]) => ({ user, amount: Number(v) })),
        splits: people.map((user) =>
          split === "EQUAL"
            ? { user }
            : split === "EXACT"
              ? { user, amount: Number(shares[user]) }
              : { user, percentage: Number(shares[user]) },
        ),
      };
      if (expense) return api.patch("/expenses/" + expense._id, body);
      if (preview)
        return api.post("/ai/" + group._id + "/confirm", {
          confirmed: true,
          draft: { ...body, date },
        });
      return api.post("/expenses", { ...body, date, groupId: group._id });
    },
    onSuccess: () => {
      updateMoney(group._id);
      close();
    },
  });
  return (
    <Modal
      close={close}
      title={
        expense ? "Edit expense" : preview ? "Review AI draft" : "New expense"
      }
    >
      <form
        className="stack"
        noValidate
        onKeyDown={(e) => {
          if (
            preview &&
            e.key === "Enter" &&
            e.target instanceof HTMLInputElement
          )
            e.preventDefault();
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!save.isPending) save.mutate();
        }}
      >
        {preview && (
          <div className="summary text-sm space-y-1">
            <strong>
              {preview.ready
                ? "Check every detail before saving"
                : "Complete the missing details"}
            </strong>
            {preview.transcript && (
              <p className="break-words">{preview.transcript}</p>
            )}
            {preview.questions.map((q, i) => (
              <p key={i}>{q}</p>
            ))}
            {preview.items?.map((item, i) => (
              <p key={i}>
                {item.name} ·{" "}
                {item.amount ? money(item.amount) : "Unknown price"}
              </p>
            ))}
          </div>
        )}
        <label>
          Expense title
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Dinner, tickets, groceries…"
          />
        </label>
        {expense && (
          <label className="row">
            <input
              type="checkbox"
              checked={financial}
              onChange={(e) => setFinancial(e.target.checked)}
            />
            Change amount, payers or split
          </label>
        )}
        {financial && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <label>
                Total (₹)
                <input
                  {...numeric}
                  value={total}
                  placeholder="0.00"
                  onChange={(e) => setTotal(e.target.value)}
                />
              </label>
              {!expense && (
                <label>
                  Date
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
              )}
            </div>
            <label className="row">
              <input
                type="checkbox"
                checked={!multiple}
                onChange={(e) => setMultiple(!e.target.checked)}
              />
              I paid the entire bill
            </label>
            {multiple && (
              <div>
                <strong>Who paid?</strong>
                <p className="muted text-sm">Leave non-payers blank.</p>
                {group.members.map((m) => (
                  <label className="participant" key={m._id}>
                    {m.name}
                    <input
                      {...numeric}
                      aria-label={"Paid by " + m.name}
                      placeholder="₹"
                      value={paid[m._id] ?? ""}
                      onChange={(e) =>
                        setPaid({ ...paid, [m._id]: e.target.value })
                      }
                    />
                  </label>
                ))}
              </div>
            )}
            <label>
              Split method
              <select
                value={split}
                onChange={(e) => {
                  chooseSplit(e.target.value as Split);
                  setShares({});
                }}
              >
                <option value="" disabled>
                  Choose split
                </option>
                <option value="EQUAL">Equal</option>
                <option value="EXACT">Exact amounts</option>
                <option value="PERCENTAGE">Percentage</option>
              </select>
            </label>
            <div>
              <div className="row justify-between">
                <strong>Participants</strong>
                <button
                  type="button"
                  className="text-sm underline"
                  onClick={() =>
                    setPeople(
                      people.length === group.members.length
                        ? []
                        : group.members.map((m) => m._id),
                    )
                  }
                >
                  {people.length === group.members.length
                    ? "Clear all"
                    : "Select all"}
                </button>
              </div>
              {expense && split === "PERCENTAGE" && (
                <p className="muted text-sm">
                  Re-enter percentages. Only rounded shares were saved.
                </p>
              )}
              {group.members.map((m) => {
                const id = m._id,
                  index = people.indexOf(id);
                return (
                  <div className="participant" key={id}>
                    <label className="row min-w-0">
                      <input
                        type="checkbox"
                        checked={index >= 0}
                        onChange={(e) =>
                          setPeople(
                            e.target.checked
                              ? [...people, id]
                              : people.filter((p) => p !== id),
                          )
                        }
                      />
                      <span className="truncate">{m.name}</span>
                    </label>
                    {index >= 0 &&
                      split &&
                      (split === "EQUAL" ? (
                        <span>
                          {valid(total)
                            ? money(
                                (Math.floor(paise(total) / people.length) +
                                  (index < paise(total) % people.length
                                    ? 1
                                    : 0)) /
                                  100,
                              )
                            : "—"}
                        </span>
                      ) : (
                        <input
                          {...numeric}
                          step={split === "EXACT" ? "0.01" : "any"}
                          aria-label={"Share for " + m.name}
                          placeholder={split === "EXACT" ? "₹" : "%"}
                          value={shares[id] ?? ""}
                          onChange={(e) =>
                            setShares({ ...shares, [id]: e.target.value })
                          }
                        />
                      ))}
                  </div>
                );
              })}
            </div>
          </>
        )}
        <Failure error={save.error} />
        <button className="primary" disabled={save.isPending}>
          {save.isPending ? <Busy /> : action}
        </button>
      </form>
    </Modal>
  );
}
