"use client";

import { useEffect, useRef, useState } from "react";

export type RealtimeTopic =
  "chat" | "appointments" | "repair_jobs" | "estimates" | "users" | "settings";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

export function useRealtimeSync(
  onSync: () => void | Promise<void>,
  topics?: RealtimeTopic[],
  entityId?: string,
) {
  const [live, setLive] = useState(false);
  const onSyncRef = useRef(onSync);
  const scope = useRef(entityId);
  const topicsKey = topics?.join(",") || "";

  useEffect(() => {
    onSyncRef.current = onSync;
    scope.current = entityId;
  }, [onSync, entityId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    let controller: AbortController | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const triggerSync = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (!cancelled) void onSyncRef.current();
      }, 250);
    };

    const allowedTopics = topicsKey ? new Set(topicsKey.split(",")) : null;

    const connect = async () => {
      const token = localStorage.getItem("access_token");
      if (!token || cancelled) {
        setLive(false);
        return;
      }

      controller = new AbortController();
      try {
        const response = await fetch(`${API_BASE}/realtime/stream`, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "text/event-stream",
          },
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          throw new Error(`SSE status ${response.status}`);
        }

        if (attempt > 0 && !cancelled) triggerSync();
        attempt = 0;
        if (!cancelled) setLive(true);

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (!cancelled) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const frames = buffer.split(/\r?\n\r?\n/);
          buffer = frames.pop() ?? "";

          for (const frame of frames) {
            let eventName = "message";
            const dataLines: string[] = [];
            for (const line of frame.split(/\r?\n/)) {
              if (line.startsWith("event:")) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith("data:")) {
                dataLines.push(line.slice(5).trim());
              }
            }
            if (eventName === "update" && dataLines.length) {
              try {
                const payload = JSON.parse(dataLines.join("\n"));
                if (
                  scope.current &&
                  payload?.entityId &&
                  payload.entityId !== scope.current
                )
                  continue;
                if (!allowedTopics || allowedTopics.has(payload?.topic)) {
                  triggerSync();
                }
              } catch {
                triggerSync();
              }
            }
          }
        }
      } catch {
        // Reconnect below unless unmounted
      }

      if (!cancelled) {
        setLive(false);
        const delay = Math.min(10_000, 1500 * 2 ** Math.min(attempt, 3));
        attempt += 1;
        reconnectTimer = setTimeout(() => {
          void connect();
        }, delay);
      }
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        triggerSync();
      }
    };

    void connect();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      setLive(false);
      controller?.abort();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (debounceTimer) clearTimeout(debounceTimer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [topicsKey]);

  return live;
}
