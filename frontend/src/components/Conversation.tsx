import { useLayoutEffect, useRef } from "react";
import { type useRoom, useMessages } from "../hooks/live";
import { useSession } from "../services/api";
import { time } from "../hooks/data";
import { Composer } from "./Composer";
import { useState } from "react";
import { Plus, Scale } from "lucide-react";
import type { Group, Expense, Settlement } from "../services/types";
import { useData } from "../hooks/data";
import { Busy, Failure } from "./UI";
import { ExpenseEditor } from "./ExpenseEditor";
import { Balances, ExpenseCard, Payment } from "./Ledger";

export function Conversation({ group, live }: { group: Group; live: ReturnType<typeof useRoom> }) {
  const id = group._id;
  const [panel, setPanel] = useState<"new" | "balances" | null>(null);
  const expenses = useData<{ expenses: Expense[] }>("/expenses/group/" + id);
  const history = useData<{ settlements: Settlement[] }>(
    "/settlements/group/" + id,
  );
  const me = useSession((s) => s.user!.id);
  const { status, reconnect } = live;
  const messages = useMessages(id);
  const unique = new Map(
    messages.data?.pages.flatMap((page) =>
      page.messages.map((m) => [m._id, m] as const),
    ),
  );
  const entries = [
    ...unique.values(),
    ...(expenses.data?.expenses ?? []),
    ...(history.data?.settlements ?? []),
  ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const loading = expenses.isPending || history.isPending || messages.isPending;
  const list = useRef<HTMLDivElement>(null);
  const oldHeight = useRef(0);
  const latest = entries.at(-1)?._id;
  useLayoutEffect(() => {
    const el = list.current;
    if (!el || loading) return;
    if (oldHeight.current) {
      if (!messages.isFetchingNextPage) {
        el.scrollTop += el.scrollHeight - oldHeight.current;
        oldHeight.current = 0;
      }
    } else el.scrollTop = el.scrollHeight;
  }, [latest, loading, messages.isFetchingNextPage]);
  return (
    <>
      <div className="row justify-end px-4 py-2 border-b border-stone-200 bg-white">
        <div className="live mr-auto text-xs muted">
          {status === "Live" ? (
            <span>● Live</span>
          ) : (
            <button onClick={reconnect}>{status} · Retry</button>
          )}
        </div>
        <button className="secondary" onClick={() => setPanel("balances")}>
          <Scale size={17} />
          Balances
        </button>
        <button className="primary" onClick={() => setPanel("new")}>
          <Plus size={17} />
          Add expense
        </button>
      </div>
      <div className="timeline" ref={list}>
        {messages.hasNextPage && (
          <button
            className="secondary mx-auto"
            disabled={messages.isFetchingNextPage}
            onClick={() => {
              oldHeight.current = list.current!.scrollHeight;
              void messages.fetchNextPage();
            }}
          >
            Older messages
          </button>
        )}
        <Failure error={messages.error} retry={messages.refetch} />
        <Failure
          error={expenses.error || history.error}
          retry={() => {
            void expenses.refetch();
            void history.refetch();
          }}
        />
        {loading ? (
          <Busy />
        ) : (
          !entries.length &&
          !messages.error &&
          !expenses.error &&
          !history.error && (
            <div className="my-auto text-center">
              <h3>Start the conversation</h3>
              <p className="muted mt-2">
                Share a message or add your first expense.
              </p>
            </div>
          )
        )}
        {entries.map((e) =>
          "content" in e ? (
            <div
              key={e._id}
              className={"bubble " + (me === e.sender._id ? "own" : "")}
            >
              <strong className="text-xs">
                {me === e.sender._id ? "You" : e.sender.name}
              </strong>
              <p className="whitespace-pre-wrap">{e.content}</p>
              <time className="block text-right text-[11px] opacity-70">
                {time(e.createdAt)}
              </time>
            </div>
          ) : "totalAmount" in e ? (
            <ExpenseCard key={e._id} item={e} group={group} />
          ) : (
            <Payment key={e._id} item={e} />
          ),
        )}
      </div>
      <Composer group={group} />
      {panel === "new" && (
        <ExpenseEditor group={group} close={() => setPanel(null)} />
      )}
      {panel === "balances" && (
        <Balances group={group} close={() => setPanel(null)} />
      )}
    </>
  );
}
