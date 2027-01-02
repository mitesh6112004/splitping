import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowDownLeft, ArrowUpRight, Wallet } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api, useSession } from "../services/api";
import { useDashboard, money, day, isoDay } from "../hooks/data";
import { Avatar, Balance, Busy, Failure } from "../components/UI";

type Report = {
  paid: number;
  share: number;
  currentNet: number;
  groups: {
    groupId: string;
    name: string;
    share: number;
    paid: number;
    currentNet: number;
  }[];
  monthly: { month: string; share: number; paid: number }[];
};
const periods = {
  today: "Today",
  week: "This week",
  month: "This month",
  year: "This year",
  all: "All time",
  custom: "Custom range",
};

export function Account() {
  const user = useSession((s) => s.user)!;
  const dashboard = useDashboard();
  const [period, select] = useState("month");
  const [from, start] = useState(isoDay().slice(0, 7) + "-01");
  const [to, end] = useState(isoDay());
  const params = period === "custom" ? { period, from, to } : { period };
  const valid = period !== "custom" || !!(from && to && from <= to);
  const report = useQuery({
    queryKey: ["analytics", params],
    enabled: valid,
    queryFn: async ({ signal }) =>
      (await api.get<Report>("/personal/analytics", { params, signal })).data,
  });
  const data = report.data,
    balance = dashboard.data;
  const max = Math.max(...(data?.monthly.map((m) => m.share) ?? []), 0.01);
  const history = balance?.groups
    .flatMap((g) => g.settlements.map((s) => ({ ...s, group: g.name })))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <main className="account">
      <div className="stack">
        <Link className="row text-sm" to="/">
          <ArrowLeft size={16} />
          Groups
        </Link>
        <div className="row">
          <Avatar name={user.name} />
          <div className="min-w-0 break-words">
            <h2>{user.name}</h2>
            <p className="muted">{user.email}</p>
            {user.upiId && <p>{user.upiId}</p>}
          </div>
        </div>
        <Failure error={dashboard.error} retry={dashboard.refetch} />
        {dashboard.isPending && <Busy />}
        {balance && (
          <section className="summary figures">
            <div>
              <Wallet />
              Current net
              <Balance amount={balance.net} />
            </div>
            <div>
              <ArrowDownLeft />
              To receive
              <Balance amount={balance.receivable} />
            </div>
            <div>
              <ArrowUpRight />
              To pay
              <Balance amount={-balance.owed} />
            </div>
          </section>
        )}
        <div className="row justify-between flex-wrap mt-4">
          <h2>Personal spending</h2>
          <select
            className="w-auto"
            aria-label="Spending period"
            value={period}
            onChange={(e) => select(e.target.value)}
          >
            {Object.entries(periods).map(([key, label]) => (
              <option value={key} key={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
        {period === "custom" && (
          <div className="grid grid-cols-2 gap-3">
            <label>
              From
              <input
                type="date"
                value={from}
                onChange={(e) => start(e.target.value)}
              />
            </label>
            <label>
              To
              <input
                type="date"
                value={to}
                onChange={(e) => end(e.target.value)}
              />
            </label>
          </div>
        )}
        {!valid ? (
          <p role="alert">Select a valid range.</p>
        ) : report.isPending ? (
          <Busy />
        ) : (
          <Failure error={report.error} retry={report.refetch} />
        )}
        {data && (
          <section className="report">
            <div className="figures">
              <div>
                Your share<strong>{money(data.share)}</strong>
              </div>
              <div>
                You paid<strong>{money(data.paid)}</strong>
              </div>
            </div>
            <p className="text-sm muted my-4">
              Your share is your own spending. Payments to settle debts are
              excluded. Dates use India time.
            </p>
            {data.monthly.length ? (
              <div className="max-h-56 overflow-auto">
                {data.monthly.map((row) => (
                  <div key={row.month} className="row my-2 text-xs">
                    <span className="w-20">
                      {new Date(row.month + "-01").toLocaleDateString("en-IN", {
                        year: "numeric",
                        month: "short",
                        timeZone: "UTC",
                      })}
                    </span>
                    <div className="flex-1 bg-stone-100 rounded-full">
                      <div
                        style={{ width: (100 * row.share) / max + "%" }}
                        className="bg-emerald-700 rounded-full h-2"
                      />
                    </div>
                    <strong className="min-w-16 text-right">
                      {money(row.share)}
                    </strong>
                  </div>
                ))}
              </div>
            ) : (
              <p>No expenses for this period.</p>
            )}
            {data.groups.map((g) => (
              <Link
                to={"/groups/" + g.groupId}
                key={g.groupId}
                className="participant"
              >
                <span>{g.name}</span>
                <span>
                  {money(g.share)} share · {money(g.paid)} paid
                </span>
              </Link>
            ))}
          </section>
        )}
        <h2 className="mt-5">Outstanding by group</h2>
        {balance?.groups.length === 0 && (
          <p className="muted">No groups yet.</p>
        )}
        {balance?.groups.map((g) => (
          <section className="report" key={g.groupId}>
            <Link className="row justify-between" to={"/groups/" + g.groupId}>
              {g.name}
              <Balance amount={g.net} />
            </Link>
            {g.people.map((p) => (
              <div key={p.userId} className="participant">
                <span>
                  {p.name} · {p.net > 0 ? "owes you" : "you owe"}
                </span>
                <Balance amount={p.net} />
              </div>
            ))}
            {!g.people.length && (
              <p className="muted text-sm mt-2">All settled</p>
            )}
          </section>
        ))}
        <h2 className="mt-5">Settlement history</h2>
        {history?.length === 0 && <p className="muted">No payments yet.</p>}
        {history?.map((s) => (
          <div className="participant" key={s.id}>
            <div>
              {s.fromName} → {s.toName}
              <p className="muted text-xs">
                {s.group} · {day(s.createdAt)}
              </p>
            </div>
            <div className="text-right">
              {money(s.amount)}
              <p className="muted text-xs capitalize">
                {s.status.toLowerCase()}
              </p>
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
