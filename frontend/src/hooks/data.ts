import { useQuery } from "@tanstack/react-query";
import { api, queries } from "../services/api";
import type { Dashboard, Group } from "../services/types";

export function useData<T>(path: string, interval?: number) {
  return useQuery({
    queryKey: [path],
    queryFn: async ({ signal }) => (await api.get<T>(path, { signal })).data,
    refetchInterval: interval,
  });
}
export const useGroups = () => useData<{ groups: Group[] }>("/groups", 30000);
export const useDashboard = () => useData<Dashboard>("/personal/dashboard");
export function invalidate(...keys: string[]) {
  for (const key of keys) void queries.invalidateQueries({ queryKey: [key] });
}
export function updateMoney(group: string) {
  invalidate(
    "/expenses/group/" + group,
    "/settlements/group/" + group,
    "/settlements/group/" + group + "/balances",
    "/personal/dashboard",
    "analytics",
  );
}
export const money = (value: number) =>
  value.toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
export const day = (date: string) =>
  new Date(date).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export const time = (date: string) =>
  new Date(date).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  });
export function isoDay() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
    new Date(),
  );
}

export function forgetGroup(id: string) {
  void queries.cancelQueries({ queryKey: ["/groups"] });
  queries.setQueryData<{ groups: Group[] }>(["/groups"], (old) =>
    old && { groups: old.groups.filter((group) => group._id !== id) },
  );
  queries.removeQueries({
    predicate: ({ queryKey }) => String(queryKey[0]).includes(id),
  });
  invalidate("/groups", "/personal/dashboard", "analytics");
}
