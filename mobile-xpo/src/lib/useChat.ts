import { useState, useEffect, useRef, useCallback } from "react";
import { client } from "../api";
import { AppState } from "react-native";
export type Thread = {
  jobId: string;
  job: string;
  thread: string;
  name: string;
  vehicle: string;
  peer: string;
  reason: string | null;
  preview?: string;
  at?: string;
  unread: number;
};
type Message = {
  id: number;
  at: string;
  mine: boolean;
  outgoing: boolean;
  name: string;
  body: string;
  read: boolean;
};
export const pathOf = (t: Thread) => "/chat/" + t.jobId + "/" + t.thread;
export const time = (s: string) =>
  new Date(s).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
export const day = (s: string) => new Date(s).toLocaleDateString();
export function useInbox(version: number) {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [error, setError] = useState(false);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((v) => v + 1), []);
  useEffect(() => {
    const timer = setInterval(refresh, 30000);
    return () => clearInterval(timer);
  }, [refresh]);
  useEffect(() => {
    let current = true;
    client
      .get<Thread[]>("/chat")
      .then(({ data }) => {
        if (current) {
          setThreads(
            data.sort((a, b) => (b.at || "").localeCompare(a.at || "")),
          );
          setError(false);
        }
      })
      .catch(() => {
        if (current) setError(true);
      });
    return () => {
      current = false;
    };
  }, [version, tick]);
  return { threads, error, refresh, tick };
}
export function useConversation(
  thread: Thread,
  refresh: () => void,
  active: boolean,
) {
  const path = pathOf(thread);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const initialized = useRef(false);
  const [more, setMore] = useState(false);
  const [older, setOlder] = useState<Message[]>([]);
  const attempt = useRef({ body: "", clientId: "" });
  useEffect(() => {
    if (!active) return;
    let current = true;
    client
      .get<Message[]>(path)
      .then(async ({ data }) => {
        if (!current) return;
        setMessages((previous) => [
          ...previous.filter((m) => m.id < (data[0]?.id ?? 0)),
          ...data,
        ]);
        if (!initialized.current) {
          setMore(data.length === 60);
          initialized.current = true;
        }
        setError(prev => prev === "Could not refresh messages." ? "" : prev);
        const through = data.at(-1)?.id;
        if (through && thread.unread && AppState.currentState === "active") {
          await client.post(path + "/read", { through });
          if (current) refresh();
        }
      })
      .catch(() => {
        if (current) setError("Could not refresh messages.");
      });
    return () => {
      current = false;
    };
  }, [thread, path, refresh, active]);
  async function loadMore() {
    const first = older[0] || messages[0];
    if (!first || busy) return;
    setBusy(true);
    try {
      const { data } = await client.get<Message[]>(path, {
        params: { before: first.id },
      });
      setOlder((prev) => [...data, ...prev]);
      setMore(data.length === 60);
    } catch {
      setError("Could not load older messages.");
    } finally {
      setBusy(false);
    }
  }
  async function send() {
    const body = draft.trim();
    if (!body || thread.reason || busy) return;
    setBusy(true);
    if (attempt.current.body !== body)
      attempt.current = {
        body,
        clientId:
          Date.now().toString(36) + "-" + Math.random().toString(36).slice(2),
      };
    try {
      await client.post(path, attempt.current);
      attempt.current = { body: "", clientId: "" };
      setDraft("");
      setError("");
    } catch {
      setError("Message not confirmed. Check your connection and retry.");
    } finally {
      setBusy(false);
      refresh();
    }
  }
  return {
    messages: [...older, ...messages],
    more,
    loadMore,
    draft,
    setDraft,
    busy,
    error,
    send,
  };
}
