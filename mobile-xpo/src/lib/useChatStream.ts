import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { fetch } from "expo/fetch";
import { API_URL } from "../config";
import { authStorage } from "./authStorage";

export function useChatStream(enabled=true) {
  const [version, bump] = useState(0);
  const [active, setActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) =>
      setActive(s === "active"),
    );
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!active || !enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let debounce: ReturnType<typeof setTimeout> | undefined;
    let delay = 1000;
    const refresh = () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => bump((n) => n + 1), 150);
    };
    async function connect() {
      try {
        const token = await authStorage.getToken();
        if (!token || signal.aborted) return;
        const res = await fetch(API_URL + "/realtime/stream", {
          headers: {
            Authorization: "Bearer " + token,
            Accept: "text/event-stream",
          },
          signal,
        });
        if (!res.ok || !res.body) throw new Error("Stream unavailable");
        delay = 1000;
        refresh();
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (!signal.aborted) {
          const { done, value } = await reader.read();
          if (done || signal.aborted) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split(/\r?\n\r?\n/);
          buffer = frames.pop() || "";
          for (const frame of frames) {
            const data = frame
              .split(/\r?\n/)
              .find((line) => line.startsWith("data:"));
            if (
              data &&
              ["chat", "repair_jobs"].includes(JSON.parse(data.slice(5)).topic)
            )
              refresh();
          }
        }
      } catch {
        /* Periodic inbox refresh continues during reconnects. */
      }
      if (!signal.aborted) {
        retry = setTimeout(connect, delay);
        delay = Math.min(30000, delay * 2);
      }
    }
    void connect();
    return () => {
      controller.abort();
      clearTimeout(retry);
      clearTimeout(debounce);
    };
  }, [active,enabled]);
  return { active, version };
}
