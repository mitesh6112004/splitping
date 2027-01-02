import { money } from "../hooks/data";
import { useEffect, useRef, type ReactNode } from "react";
import { LoaderCircle, X } from "lucide-react";
import { errorText } from "../services/api";

export function Brand() {
  return (
    <div className="brand">
      <img src="/mark.svg" alt="" width="37" />
      SplitPing
    </div>
  );
}
export function Busy() {
  return (
    <span role="status" className="inline-flex items-center gap-2">
      <LoaderCircle className="animate-spin" size={18} /> Loading…
    </span>
  );
}
export function Failure({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  return error ? (
    <div role="alert">
      {errorText(error)}{" "}
      {retry && (
        <button type="button" className="underline" onClick={retry}>
          Retry
        </button>
      )}
    </div>
  ) : null;
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog aria-label={title} ref={ref} onCancel={close}>
      <div className="flex justify-between items-center mb-5">
        <h2>{title}</h2>
        <button className="icon" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Balance({ amount }: { amount: number }) {
  return (
    <span
      className={amount > 0 ? "positive" : amount < 0 ? "negative" : "neutral"}
    >
      {amount > 0 ? "+" : ""}
      {money(amount)}
    </span>
  );
}
export function Avatar({ name }: { name: string }) {
  return (
    <span
      className="avatar"
      style={{
        background: ["#cde6d7", "#ffdfbb", "#dfdafa", "#f1dfae", "#cce6ee"][
          name.charCodeAt(0) % 5
        ],
      }}
    >
      {name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((x) => x[0])
        .join("")
        .toUpperCase()}
    </span>
  );
}
