"use client";

import { useEffect, useMemo, useState } from "react";
import api from "@/lib/api";
import {
  getErrorMessage,
  type ClosedDay,
  type OperatingHour,
} from "@/lib/types";
import StaffFrame from "@/components/StaffFrame";
import SuccessModal from "@/components/SuccessModal";

const days = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
const dayNumber = (index: number) => (index === 6 ? 0 : index + 1);
const defaults = (index: number): OperatingHour => ({
  day_of_week: dayNumber(index),
  open_time: "08:00",
  close_time: "17:00",
  capacity: 4,
  is_closed: false,
});

export default function OperatingHoursPage() {
  const [hours, setHours] = useState<OperatingHour[]>([]);
  const [closed, setClosed] = useState<ClosedDay[]>([]);
  const [draftClosed, setDraftClosed] = useState<{
    date: string;
    reason: string;
  } | null>(null);
  const [draftDate, setDraftDate] = useState("");
  const [draftReason, setDraftReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState("");
  const [original, setOriginal] = useState("");
  const [reviewed, review] = useState("");
  const [conflicts, setConflicts] = useState<
    { id: string; plate: string; start: string; reason: string }[]
  >([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      setError("");
      const { data } = await api.get("/admin/calendar");
      setHours(data.hours);
      setClosed(data.closed);
      setDraftDate("");
      setDraftReason("");
      setOriginal(JSON.stringify(data));
      setVersion(data.version);
      review("");
      setConflicts([]);
      setDraftClosed(null);
    } catch (e: unknown) {
      setError(getErrorMessage(e, "Unable to load the operating calendar."));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const rowFor = (index: number): OperatingHour =>
    hours.find((row) => row.day_of_week === dayNumber(index)) ||
    defaults(index);
  const updateRow = (index: number, patch: Partial<OperatingHour>) =>
    setHours((current) => [
      ...current.filter((row) => row.day_of_week !== dayNumber(index)),
      { ...rowFor(index), ...patch },
    ]);
  const updateCapacity = (capacity: number) =>
    setHours((current) =>
      days.map((_, index) => ({
        ...rowFor(index),
        ...current.find((row) => row.day_of_week === dayNumber(index)),
        capacity,
      })),
    );
  const dirty =
    !!draftClosed ||
    (!!original && hours.length !== 7) ||
    (!!original && JSON.stringify({ hours, closed, version }) !== original);
  const payload = {
    hours: days.map((_, i) => {
      const r = rowFor(i);
      return {
        day_of_week: r.day_of_week,
        open_time: r.open_time,
        close_time: r.close_time,
        is_closed: r.is_closed,
        capacity: Number(r.capacity),
      };
    }),
    closed: [
      ...closed.map((c) => ({
        date: c.date.slice(0, 10),
        reason: c.reason ?? undefined,
      })),
      ...(draftClosed ? [draftClosed] : []),
    ],
    version,
  };
  const key = JSON.stringify(payload);
  const preview = reviewed !== key || conflicts.length > 0;
  const saveCalendar = async () => {
    const invalid = days.find((_, index) => {
      const row = rowFor(index);
      return !row.is_closed && row.open_time >= row.close_time;
    });
    if (invalid) {
      setError(`${invalid} must close after it opens.`);
      return;
    }
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const { data } = await api.put(
        "/admin/calendar",
        { ...payload, preview },
        { timeout: 22000 },
      );
      if (preview) {
        setConflicts(data.conflicts);
        review(key);
        return;
      }
      await load();
      setSuccess("Operating calendar published.");
    } catch (e: unknown) {
      setError(getErrorMessage(e, "Unable to publish the operating calendar."));
    } finally {
      setSaving(false);
    }
  };
  const addDraft = () => {
    if (!draftDate) {
      setError("Choose a closure date first.");
      return;
    }
    setError("");
    setDraftClosed({ date: draftDate, reason: draftReason || "Shop closure" });
  };
  const removeClosed = (id: string) =>
    setClosed((rows) => rows.filter((r) => r.id !== id));
  const openRow = rowFor(0);
  const previewSlots = useMemo(() => {
    const row = openRow;
    if (row.is_closed) return [];
    const result: { time: string; text: string }[] = [];
    const [startH, startM] = row.open_time.split(":").map(Number);
    const [endH, endM] = row.close_time.split(":").map(Number);
    for (let mins = startH * 60 + startM; mins < endH * 60 + endM; mins += 30) {
      const time = `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
      result.push({ time, text: `Up to ${row.capacity} concurrent services` });
    }
    return result;
  }, [openRow]);

  return (
    <StaffFrame role="admin" active="Shop settings">
      <main className="sf-page min-h-full bg-[#f3f8fc] p-5 lg:p-8 xl:p-10">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <div className="sf-kicker">A03 / owner operations</div>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">
              Operating calendar
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Set bookable hours, closures and capacity · All times in
              Asia/Manila (UTC+08:00).
            </p>
          </div>
          <button
            type="button"
            onClick={saveCalendar}
            disabled={saving || loading || !dirty}
            className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving
              ? "Checking…"
              : preview
                ? "Review changes"
                : "Publish calendar"}
          </button>
        </div>
        <div className="mt-7 flex flex-wrap items-center gap-3 text-xs">
          <span
            className={`rounded-full px-3 py-1.5 font-bold ${dirty ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-700"}`}
          >
            {dirty ? "Unsaved calendar draft" : "Published calendar"}
          </span>
          <span className="text-slate-500">
            {dirty
              ? "Changes are not visible to customers until published."
              : "The current calendar is live for new bookings."}
          </span>
          {dirty && (
            <button
              type="button"
              onClick={load}
              className="ml-auto rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
            >
              Discard draft
            </button>
          )}
        </div>
        {reviewed === key && (
          <div role="status" className="sf-card mt-4 p-4 text-sm">
            {conflicts.length ? (
              <>
                <strong className="text-amber-800">
                  Resolve {conflicts.length} confirmed bookings before
                  publishing
                </strong>
                {conflicts.map((c) => (
                  <a
                    target="_blank"
                    rel="noopener"
                    key={c.id}
                    className="block py-2 text-blue-700 underline"
                    href={"/admin/appointments?id=" + c.id}
                  >
                    {c.plate} ·{" "}
                    {new Date(c.start).toLocaleString("en-PH", {
                      timeZone: "Asia/Manila",
                    })}{" "}
                    · {c.reason} ↗
                  </a>
                ))}
              </>
            ) : (
              "No confirmed bookings affected. Publish to apply all changes together."
            )}
          </div>
        )}
        {error && (
          <div className="mt-4 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}
        <SuccessModal
          open={Boolean(success)}
          title="Calendar Updated"
          message={success}
          onClose={() => setSuccess("")}
        />
        <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_350px]">
          <section className="sf-card overflow-hidden">
            <div className="p-5">
              <h2 className="text-base font-bold">Weekly working hours</h2>
              <p className="mt-1 text-xs text-slate-500">
                Edit opening and closing times for each day. Appointment
                capacity is applied per open day.
              </p>
            </div>
            <div className="hidden md:grid grid-cols-[1fr_110px_1fr_1fr] gap-3 bg-slate-50 px-5 py-3 text-xs font-bold text-slate-500">
              <span>DAY</span>
              <span>BOOKABLE</span>
              <span>OPENS</span>
              <span>CLOSES</span>
            </div>
            {loading ? (
              <div className="p-8 text-sm text-slate-500">
                Loading calendar...
              </div>
            ) : (
              <div className="px-5">
                {days.map((day, index) => {
                  const row = rowFor(index);
                  return (
                    <div
                      key={day}
                      className="grid grid-cols-1 gap-3 border-b border-slate-100 py-3 md:grid-cols-[1fr_110px_1fr_1fr] md:items-center"
                    >
                      <span className="text-xs font-bold text-blue-600">
                        {day}
                      </span>
                      <label className="flex w-fit items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          checked={!row.is_closed}
                          onChange={(e) =>
                            updateRow(index, { is_closed: !e.target.checked })
                          }
                          className="h-4 w-4 accent-blue-600"
                        />
                        <span
                          className={`rounded-full px-2.5 py-1 font-bold ${row.is_closed ? "bg-slate-100 text-slate-500" : "bg-emerald-100 text-emerald-700"}`}
                        >
                          {row.is_closed ? "Closed" : "Open"}
                        </span>
                      </label>
                      <label className="text-xs font-bold text-slate-500">
                        OPENS
                        <input
                          type="time"
                          aria-label={`${day} opening time`}
                          disabled={row.is_closed}
                          value={row.is_closed ? "" : row.open_time}
                          onChange={(e) =>
                            updateRow(index, { open_time: e.target.value })
                          }
                          className="sf-input mt-1 w-full p-2.5 text-sm disabled:bg-slate-50"
                        />
                      </label>
                      <label className="text-xs font-bold text-slate-500">
                        CLOSES
                        <input
                          type="time"
                          aria-label={`${day} closing time`}
                          disabled={row.is_closed}
                          value={row.is_closed ? "" : row.close_time}
                          onChange={(e) =>
                            updateRow(index, { close_time: e.target.value })
                          }
                          className="sf-input mt-1 w-full p-2.5 text-sm disabled:bg-slate-50"
                        />
                      </label>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="grid gap-4 p-5 md:grid-cols-2">
              <label className="text-xs font-bold text-slate-500">
                CONCURRENT SERVICE CAPACITY
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={openRow.capacity}
                  onChange={(e) => updateCapacity(Number(e.target.value))}
                  className="sf-input mt-1 w-full p-3 text-sm"
                />
                <span className="mt-1 block font-normal normal-case tracking-normal text-slate-500">
                  Applied to appointment capacity for each open day.
                </span>
              </label>
              <div className="rounded-lg bg-blue-50 p-3 text-xs leading-5 text-blue-700">
                Review changes to check confirmed appointments. Customers see
                the new schedule after you publish.
              </div>
            </div>
          </section>
          <aside className="space-y-5">
            <section className="sf-card p-5">
              <h2 className="text-base font-bold">Capacity & slot rules</h2>
              <label className="mt-5 block text-xs font-bold text-slate-500">
                TIMEZONE
                <div className="sf-input mt-1 p-3 text-sm font-normal text-slate-700">
                  Asia/Manila · UTC+08:00
                </div>
              </label>
              <label className="mt-4 block text-xs font-bold text-slate-500">
                CONCURRENT SERVICE CAPACITY
                <div className="sf-input mt-1 p-3 text-sm font-normal text-slate-700">
                  {openRow.capacity} concurrent services
                </div>
              </label>
              <label className="mt-4 block text-xs font-bold text-slate-500">
                SLOT INTERVAL
                <div className="sf-input mt-1 p-3 text-sm font-normal text-slate-700">
                  30 minutes
                </div>
              </label>
              <p className="mt-4 text-xs leading-5 text-slate-500">
                Slot interval follows the current appointment availability
                rules. Service duration still reserves capacity for the full
                estimated service time.
              </p>
            </section>
            <section className="sf-card p-5">
              <h2 className="text-base font-bold">Available slot preview</h2>
              <p className="mt-1 text-xs text-slate-500">
                Monday start times · before reservations
              </p>
              <div className="mt-4 grid grid-cols-[90px_1fr] bg-slate-50 px-3 py-3 text-xs font-bold text-slate-500">
                <span>START</span>
                <span>CAPACITY REMAINING</span>
              </div>
              {previewSlots.slice(0, 9).map((slot) => (
                <div
                  key={slot.time}
                  className="grid grid-cols-[90px_1fr] border-b border-slate-100 px-3 py-3 text-xs"
                >
                  <span className="font-bold text-blue-600">{slot.time}</span>
                  <span>{slot.text}</span>
                </div>
              ))}
              <p className="mt-4 text-xs leading-5 text-slate-500">
                Preview shows Monday&apos;s capacity before bookings. Closed
                dates override the weekly schedule.
              </p>
            </section>
          </aside>
        </div>
        <section className="sf-card mt-5 p-5">
          <h2 className="text-base font-bold">Special closed dates</h2>
          <p className="mt-1 text-xs text-slate-500">
            Published closures and the new draft are shown separately.
          </p>
          <div className="mt-4 hidden grid-cols-[160px_1fr_100px] bg-slate-50 px-3 py-3 text-xs font-bold text-slate-500 md:grid">
            <span>DATE</span>
            <span>REASON</span>
            <span>STATE</span>
          </div>
          <div className="divide-y divide-slate-100">
            {closed.map((row) => (
              <div
                className="grid gap-2 px-3 py-3 text-xs md:grid-cols-[160px_1fr_100px] md:items-center"
                key={row.id}
              >
                <span className="font-bold text-blue-600">
                  {new Date(row.date).toLocaleDateString()}
                </span>
                <span>{row.reason || "Shop closure · full day"}</span>
                <span className="flex items-center justify-between gap-2">
                  <span className="sf-status sf-status-success">Published</span>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => removeClosed(row.id)}
                    className="font-bold text-red-600 disabled:opacity-50"
                  >
                    Remove
                  </button>
                </span>
              </div>
            ))}
            {draftClosed && (
              <div className="grid gap-2 bg-amber-50 px-3 py-3 text-xs md:grid-cols-[160px_1fr_100px] md:items-center">
                <span className="font-bold text-blue-600">
                  {new Date(draftClosed.date).toLocaleDateString()}
                </span>
                <span>{draftClosed.reason}</span>
                <span className="sf-status">Draft</span>
              </div>
            )}
            {closed.length === 0 && !draftClosed && (
              <p className="px-3 py-5 text-sm text-slate-500">
                No special closures configured.
              </p>
            )}
          </div>
          <div className="mt-5 grid gap-3 md:grid-cols-[180px_1fr_auto]">
            <label className="text-xs font-bold text-slate-500">
              CLOSED DATE
              <input
                type="date"
                value={draftDate}
                onChange={(e) => setDraftDate(e.target.value)}
                className="sf-input mt-1 w-full p-2.5 text-sm"
              />
            </label>
            <label className="text-xs font-bold text-slate-500">
              REASON
              <input
                value={draftReason}
                onChange={(e) => setDraftReason(e.target.value)}
                placeholder="e.g. Shop maintenance"
                className="sf-input mt-1 w-full p-2.5 text-sm"
              />
            </label>
            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={addDraft}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold"
              >
                + Add closed date
              </button>
              {draftClosed && (
                <button
                  type="button"
                  onClick={() => setDraftClosed(null)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold"
                >
                  Remove draft
                </button>
              )}
            </div>
          </div>
        </section>
      </main>
    </StaffFrame>
  );
}
