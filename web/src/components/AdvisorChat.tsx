"use client";
import { useState, useRef, useEffect, useImperativeHandle } from "react";
import client from "../lib/api";
import { usePathname } from "next/navigation";
import {
  useInbox,
  useConversation,
  pathOf,
  day,
  time,
  type Thread,
} from "../lib/useChat";

function Conversation({
  thread,
  refresh,
}: {
  thread: Thread;
  refresh: () => void;
}) {
  const c = useConversation(thread, refresh, true);
  const end = useRef<HTMLDivElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  const nearEnd = useRef(true);
  const { messages, markVisible } = c;
  const last = messages.at(-1);
  const [claimError, setClaimError] = useState("");
  async function claim(take: boolean) {
    try {
      await client.post(pathOf(thread) + "/claim", { take });
      setClaimError("");
    } catch {
      setClaimError("Unable to change handler. Check the current assignment.");
    } finally {
      refresh();
    }
  }
  useEffect(() => {
    if (nearEnd.current || last?.mine)
      end.current?.scrollIntoView({ block: "nearest" });
  }, [last?.id, last?.mine]);
  useEffect(() => {
    const root = pane.current;
    if (!root || !thread.unread) return;
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (document.hidden || !document.hasFocus()) return;
        const box = root.getBoundingClientRect();
        const visible = Array.from(
          root.querySelectorAll<HTMLElement>("[data-incoming]"),
        )
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return (
              r.height > 0 &&
              Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top) >=
                Math.min(r.height, box.height) * 0.6
            );
          })
          .map((el) => Number(el.dataset.incoming));
        markVisible(visible);
      }, 450);
    };
    check();
    root.addEventListener("scroll", check);
    window.addEventListener("focus", check);
    window.addEventListener("resize", check);
    return () => {
      clearTimeout(timer);
      root.removeEventListener("scroll", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("resize", check);
    };
  }, [messages, markVisible, thread.unread]);
  return (
    <>
      {!thread.reason && (
        <div className="flex items-center justify-between gap-2 text-xs px-4 py-2 bg-blue-50">
          <span>
            {thread.handler
              ? thread.handler.mine
                ? "You are handling this chat"
                : "Handled by " + thread.handler.name
              : "Unassigned. Reply to take this chat."}
          </span>
          {(!thread.handler || thread.handler.mine) && (
            <button
              className="text-blue-700 font-semibold p-1"
              onClick={() => claim(!thread.handler)}
            >
              {thread.handler ? "Release" : "Take chat"}
            </button>
          )}
        </div>
      )}
      {claimError && <span className="text-red-700 px-4">{claimError}</span>}
      <div
        ref={pane}
        onScroll={(e) => {
          const el = e.currentTarget;
          nearEnd.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 50;
        }}
        className="flex-1 min-h-0 overflow-auto p-4 bg-slate-50"
      >
        {c.more && (
          <button
            disabled={c.busy}
            onClick={c.loadMore}
            className="block mx-auto text-blue-700"
          >
            Earlier messages
          </button>
        )}
        {!last && (
          <p className="py-8 text-center text-slate-500">No messages yet</p>
        )}
        {messages.map((m, i) => (
          <div
            key={m.id}
            data-incoming={!m.outgoing && !m.seen ? m.id : undefined}
          >
            {(!i || day(m.at) !== day(messages[i - 1].at)) && (
              <div className="text-center my-3 text-xs text-slate-500">
                {day(m.at)}
              </div>
            )}
            <div
              className={
                "mb-2 w-fit max-w-[85%] rounded-2xl px-3 py-2 " +
                (m.outgoing
                  ? "ml-auto bg-blue-600 text-white rounded-br-sm"
                  : "bg-white border border-slate-200 rounded-bl-sm")
              }
            >
              <b className="text-xs">{m.mine ? "You" : m.name}</b>
              <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                {m.body}
              </p>
              <div className="text-[11px] opacity-85 text-right">
                {time(m.at)} {m.outgoing && (m.read ? "Read" : "Sent")}
              </div>
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {c.error && (
        <p role="alert" className="px-4 text-red-700">
          {c.error}
        </p>
      )}
      {c.failed && !thread.reason && (
        <div className="px-4 text-xs text-red-700">
          Send unconfirmed. Retry or edit below.{" "}
          <button onClick={() => c.setDraft("")} className="underline">
            Discard
          </button>
        </div>
      )}
      {thread.handler && !thread.handler.mine ? (
        <p className="p-3 text-center text-slate-600">
          Another advisor is replying.
        </p>
      ) : thread.reason ? (
        <p className="p-4 text-center">{thread.reason} &middot; Read only</p>
      ) : (
        <form
          className="flex p-3 gap-2 border-t border-slate-100"
          onSubmit={(e) => {
            e.preventDefault();
            void c.send();
          }}
        >
          <input
            aria-label="Message"
            placeholder="Write a message..."
            className="min-w-0 flex-1 rounded-xl bg-slate-100 p-3"
            maxLength={2000}
            value={c.draft}
            disabled={c.busy}
            onChange={(e) => c.setDraft(e.target.value)}
          />
          <button
            disabled={c.busy || !c.draft.trim()}
            className="bg-blue-600 text-white rounded-xl px-4 disabled:opacity-50"
          >
            {c.failed ? "Retry" : "Send"}
          </button>
        </form>
      )}
    </>
  );
}
export default function AdvisorChat({
  version,
  ref,
}: {
  version: number;
  ref: React.Ref<{ open: (path: string) => void }>;
}) {
  const { threads, error, refresh } = useInbox(version);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("customer");
  const [query, setQuery] = useState("");
  const [selected, select] = useState("");
  useImperativeHandle(
    ref,
    () => ({
      open(path: string) {
        setQuery("");
        setTab(path.endsWith("/ca") ? "customer" : "mechanic");
        select(path);
        setOpen(true);
        refresh();
      },
    }),
    [refresh],
  );
  const pinned = usePathname().split("/repair-jobs/")[1]?.split("/")[0];
  const current = threads.find((t) => pathOf(t) === selected);
  const list = threads
    .filter(
      (t) =>
        t.peer === tab &&
        [t.name, t.job, t.vehicle]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => Number(b.jobId === pinned) - Number(a.jobId === pinned));
  const count = (peer?: string) =>
    threads.reduce((n, t) => n + (!peer || peer === t.peer ? t.unread : 0), 0);
  const total = count();
  return (
    <div
      className="fixed right-3 bottom-4 sm:right-6 sm:bottom-6 z-50 text-sm text-slate-900"
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      {open && (
        <section
          role="dialog"
          aria-label="Workshop messages"
          className="absolute bottom-18 right-0 w-[min(390px,calc(100vw-24px))] h-[min(525px,calc(100dvh-110px))] flex flex-col bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
        >
          <header className="bg-[#101e36] text-white px-4 py-4 flex gap-3 items-center">
            {current ? (
              <button
                aria-label="Back to messages"
                onClick={() => select("")}
                className="text-2xl"
              >
                &larr;
              </button>
            ) : (
              <Icon />
            )}
            <div className="flex-1 min-w-0">
              <div className="text-lg font-bold truncate">
                {current?.name || "Messages"}
              </div>
              <div className="text-blue-100 text-xs truncate">
                {current
                  ? current.job + " / " + current.vehicle
                  : "Shared advisor inbox"}
              </div>
            </div>
            <button
              className="p-2 text-xl"
              aria-label="Minimize messages"
              onClick={() => setOpen(false)}
            >
              &minus;
            </button>
          </header>
          {error && (
            <button onClick={refresh} className="text-red-700 p-2">
              Inbox offline. Retry
            </button>
          )}
          {current ? (
            <Conversation key={selected} thread={current} refresh={refresh} />
          ) : (
            <>
              <input
                aria-label="Search messages"
                className="m-3 rounded-xl bg-slate-100 p-3"
                placeholder="Search name, vehicle, plate or job"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <div className="flex mx-3 mb-2 bg-slate-100 rounded-xl p-1">
                {["customer", "mechanic"].map((p) => (
                  <button
                    key={p}
                    className={
                      "flex-1 py-2 font-semibold rounded-lg " +
                      (tab === p ? "bg-blue-600 text-white" : "text-slate-600")
                    }
                    onClick={() => setTab(p)}
                  >
                    {p === "customer" ? "Customers" : "Mechanics"}{" "}
                    {count(p) || ""}
                  </button>
                ))}
              </div>
              <div className="overflow-auto px-3 pb-4">
                {!list.length && (
                  <p className="py-10 text-center text-slate-500">
                    No matching conversations
                  </p>
                )}
                {list.map((t) => (
                  <button
                    key={pathOf(t)}
                    disabled={!!t.reason && !t.at}
                    onClick={() => select(pathOf(t))}
                    className={
                      "w-full flex gap-3 p-3 rounded-xl text-left items-center hover:bg-blue-50 disabled:opacity-60 " +
                      (t.jobId === pinned
                        ? "bg-blue-50 ring-1 ring-inset ring-blue-200"
                        : "")
                    }
                  >
                    <span className="rounded-full bg-blue-100 text-blue-800 font-bold size-10 grid place-items-center">
                      {t.name
                        .split(" ")
                        .map((s) => s[0])
                        .join("")
                        .slice(0, 2)}
                    </span>
                    <span className="flex-1 min-w-0">
                      <b className="block truncate">{t.name}</b>
                      {t.handler && (
                        <span className="block text-xs truncate text-emerald-700">
                          Handled by {t.handler.mine ? "you" : t.handler.name}
                        </span>
                      )}
                      <span className="block text-xs truncate text-blue-800">
                        {t.vehicle} &middot; {t.job}
                      </span>
                      <span className="block text-slate-500 truncate">
                        {t.reason || t.preview || "Start a conversation"}
                      </span>
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {t.at && time(t.at)}
                      {!!t.unread && (
                        <b className="ml-auto block w-fit bg-blue-600 rounded-full text-white px-2 py-1">
                          {t.unread}
                        </b>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </section>
      )}
      <button
        aria-label={open ? "Close messages" : "Open messages"}
        aria-expanded={open}
        className="size-14 bg-blue-600 hover:bg-blue-700 rounded-full text-white shadow-xl grid place-items-center"
        onClick={() => {
          setOpen(!open);
          refresh();
        }}
      >
        {open ? <span className="text-2xl">&#8964;</span> : <Icon />}
        {!!total && (
          <span className="absolute -top-1 -right-1 bg-red-600 border-2 border-white rounded-full px-1.5 font-bold text-xs">
            {total}
          </span>
        )}
      </button>
    </div>
  );
}
function Icon() {
  return (
    <svg
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 11.5a9 9 0 0 1-13 8L3 21l1.5-5A9 9 0 1 1 21 11.5Z" />
      <path d="M7 10h10m-10 4h6" />
    </svg>
  );
}
