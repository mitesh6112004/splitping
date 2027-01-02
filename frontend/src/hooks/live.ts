import { useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import { useInfiniteQuery } from "@tanstack/react-query";
import { api, refresh, useSession } from "../services/api";
import type { Message, Messages } from "../services/types";
import { forgetGroup, invalidate, updateMoney } from "./data";

export function syncMessages(id: string) {
  invalidate("chat:" + id, "/messages/" + id + "?limit=1");
}
export function useMessages(id: string) {
  return useInfiniteQuery({
    queryKey: ["chat:" + id],
    initialPageParam: "",
    queryFn: async ({ pageParam, signal }) =>
      (
        await api.get<Messages>("/messages/" + id, {
          params: { before: pageParam || undefined },
          signal,
        })
      ).data,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  });
}

export function useRoom(id: string) {
  const navigate = useNavigate();
  const token = useSession((s) => s.token);
  const [status, setStatus] = useState("Connecting…");
  const [retry, again] = useState(0);
  useEffect(() => {
    let active = true;
    let connectedBefore = false;
    setStatus("Connecting…");
    const socket = io({
      auth: { token },
      transports: ["websocket", "polling"],
    });
    socket.on("connect", () => {
      // The initial request owns its error state. Catch up after a disconnect.
      if (connectedBefore) invalidate("/groups", "/personal/dashboard", "analytics");
      connectedBefore = true;
      if (!id) return;
      socket
        .timeout(6000)
        .emit(
          "join_group",
          id,
          (error: Error | null, ack?: { success: boolean }) => {
            if (!active) return;
            if (error || !ack?.success) {
              setStatus("Room unavailable");
              return;
            }
            setStatus("Live");
            syncMessages(id);
            updateMoney(id);
            invalidate("/groups/" + id);
          },
        );
    });
    socket.on("balances:changed", ({ groupId }: { groupId: string }) => {
      updateMoney(groupId);
    });
    socket.on("group:deleted", ({ groupId }: { groupId: string }) => {
      forgetGroup(groupId);
      if (groupId === id) navigate("/", { replace: true });
    });
    socket.on("disconnect", () => setStatus("Reconnecting…"));
    socket.on("connect_error", () => {
      setStatus("Offline");
      if (!socket.active)
        void refresh().catch(() => {
          if (active) setStatus("Offline");
        });
    });
    socket.on("message:created", (message: { message: Message }) => {
      if (message.message.group === id) syncMessages(id);
    });
    for (const event of [
      "expense:created",
      "expense:updated",
      "expense:deleted",
      "settlement:created",
      "settlement:updated",
    ]) {
      socket.on(event, () => updateMoney(id));
    }
    return () => {
      active = false;
      if (id && socket.connected) socket.emit("leave_group", id);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [token, id, retry, navigate]);
  return { status, reconnect: () => again((n) => n + 1) };
}
