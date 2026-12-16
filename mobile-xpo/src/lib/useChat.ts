import { useState, useEffect, useRef, useCallback } from "react";
import { client } from "../api";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState } from "react-native";
export type Thread = {
  viewerId: string;
  handler?: { name: string; mine: boolean };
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
export type Message = {
  seen: boolean;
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
export function useInbox(version: number, active = true) {
  const [loaded, setLoaded] = useState(false);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [error, setError] = useState(false);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((v) => v + 1), []);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(refresh, 30000);
    return () => clearInterval(timer);
  }, [refresh, active]);
  useEffect(() => {
    if (!active) return;
    let current = true;
    client
      .get<Thread[]>("/chat")
      .then(({ data }) => {
        if (current) {
          setLoaded(true);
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
  }, [version, tick, active]);
  return { threads, error, refresh, tick, loaded };
}
const drafts = AsyncStorage;
type Pending = { body: string; clientId: string };
export function useConversation(
  thread: Thread,
  refresh: () => void,
  active: boolean,
) {
  const path = pathOf(thread);
  const [messages, setMessages] = useState<Message[]>([]);
  const [error, setError] = useState("");
  const [draft, updateDraft] = useState("");
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const draftKey = "shopflow.chat." + thread.viewerId + path;
  const sending = useRef(false);
  const pending = useRef<Pending>({ body: "", clientId: "" });
  const readIds = useRef(new Set<number>());
  useEffect(() => {
    let mounted = true;
    drafts
      .getItem(draftKey)
      .then((saved) => {
        if (!saved || !mounted) return;
        const value = JSON.parse(saved) as Pending;
        if (typeof value.body !== "string") return;
        pending.current = value;
        updateDraft(value.body);
        setFailed(!!value.clientId);
      })
      .catch(() => {
        if (mounted) setError("Draft unavailable.");
      })
      .finally(() => {
        if (mounted) setReady(true);
      });
    return () => {
      mounted = false;
    };
  }, [draftKey]);
  function setDraft(body: string) {
    updateDraft(body);
    setFailed(false);
    pending.current = { body, clientId: "" };
    void (
      body
        ? drafts.setItem(draftKey, JSON.stringify(pending.current))
        : drafts.removeItem(draftKey)
    ).catch(() => setError("Cannot save draft on this device."));
  }
  const markVisible = useCallback(
    (visible: number[]) => {
      if (!active || AppState.currentState !== "active") return;
      const ids = visible
        .filter((id) => !readIds.current.has(id))
        .slice(0, 100);
      if (!ids.length) return;
      ids.forEach((id) => readIds.current.add(id));
      void client
        .post(path + "/read", { ids })
        .then(refresh)
        .catch(() => ids.forEach((id) => readIds.current.delete(id)));
    },
    [active, path, refresh],
  );

  const [busy, setBusy] = useState(false);

  const initialized = useRef(false);
  const [more, setMore] = useState(false);
  const [older, setOlder] = useState<Message[]>([]);
  useEffect(() => {
    if (!active) return;
    let current = true;
    client
      .get<Message[]>(path)
      .then(({ data }) => {
        if (!current) return;
        setMessages((previous) => [
          ...previous.filter((m) => m.id < (data[0]?.id ?? 0)),
          ...data,
        ]);
        if (!initialized.current) {
          setMore(data.length === 60);
          initialized.current = true;
        }
        setError((prev) =>
          prev === "Could not refresh messages." ? "" : prev,
        );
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
    if (
      !body ||
      thread.reason ||
      busy ||
      sending.current ||
      !ready ||
      (thread.handler && !thread.handler.mine)
    )
      return;
    sending.current = true;
    setBusy(true);
    if (!pending.current.clientId)
      pending.current = {
        body,
        clientId:
          Date.now().toString(36) + "-" + Math.random().toString(36).slice(2),
      };
    const attempt = pending.current;
    try {
      await drafts
        .setItem(draftKey, JSON.stringify(attempt))
        .catch(() => undefined);
      await client.post(path, attempt);
      pending.current = { body: "", clientId: "" };
      updateDraft("");
      setFailed(false);
      setError("");
      if (
        (await drafts.getItem(draftKey).catch(() => null)) ===
        JSON.stringify(attempt)
      )
        await drafts.removeItem(draftKey).catch(() => undefined);
    } catch {
      setFailed(true);
    } finally {
      sending.current = false;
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
    busy: busy || !ready,
    failed,
    markVisible,
    error,
    send,
  };
}
