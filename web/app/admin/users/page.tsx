"use client";
import {
  useState,
  useEffect,
  useRef,
  useCallback,
  type FormEvent,
} from "react";
import StaffFrame from "@/components/StaffFrame";
import api from "@/lib/api";
import { getErrorMessage } from "@/lib/types";
import { stamp } from "@/lib/adminExport";
import { useRealtimeSync } from "@/lib/useRealtimeSync";
import Image from "next/image";

const roles = {
  service_advisor: [
    "Service advisor",
    "Manage appointments, check-ins, estimates, customer updates and releases.",
  ],
  mechanic: [
    "Mechanic",
    "Use the mobile app to record repairs, propose completion times and submit findings.",
  ],
  vehicle_inspector: [
    "Vehicle inspector",
    "Record initial findings, conduct final checks and submit inspection evidence.",
  ],
  admin: [
    "Administrator",
    "Full access to workshop operations, accounts, pricing, reports and settings.",
  ],
};
type Role = keyof typeof roles;
type Fields = {
  first_name: string;
  middle_name: string;
  last_name: string;
  suffix: string;
  phone: string;
  email: string;
};
type Account = {
  id: string;
  name: string;
  email: string;
  role: Role | "customer";
  is_active: boolean;
  created_at: string;
  staff_profile:
    | null
    | (Omit<Fields, "email"> & {
        number: number;
        creator?: { name: string };
        invitation: "accepted" | "pending" | "cancelled";
        expires_at?: string;
        last_login_at?: string;
      });
};
const status = (a: Account) =>
  a.staff_profile?.invitation === "pending"
    ? "Pending activation"
    : a.staff_profile?.invitation === "cancelled"
      ? "Cancelled"
      : a.is_active
        ? "Active"
        : "Deactivated";
const staffId = (a: Account) =>
  a.staff_profile
    ? "STF-" + String(a.staff_profile.number).padStart(4, "0")
    : "Customer";
const roleName = (a: Account) =>
  a.role === "customer" ? "Customer" : roles[a.role][0];
const initials = (s: string) =>
  s
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0])
    .join("")
    .toUpperCase();
const secondary =
  "border border-slate-200 bg-white rounded-xl py-2.5 px-4 text-sm font-bold hover:bg-slate-50 disabled:opacity-50";
const primary =
  "sf-primary rounded-xl py-3 px-5 text-sm font-bold disabled:opacity-50";
const input = "sf-input w-full mt-1.5 p-3 text-sm font-normal";
function Badge({ row }: { row: Account }) {
  const label = status(row);
  return (
    <span
      className={
        "rounded-full px-2.5 py-1 text-xs font-bold " +
        (label === "Active"
          ? "bg-emerald-50 text-emerald-800"
          : label === "Pending activation"
            ? "bg-amber-50 text-amber-900"
            : "bg-slate-100 text-slate-600")
      }
    >
      {label}
    </span>
  );
}
const tabs = ["Staff", "Pending", "Customers", "Inactive"] as const;
type Tab = (typeof tabs)[number];
function group(a: Account): Tab {
  return status(a) === "Pending activation"
    ? "Pending"
    : !a.is_active
      ? "Inactive"
      : a.role === "customer"
        ? "Customers"
        : "Staff";
}
export default function Users() {
  const [rows, setRows] = useState<Account[]>([]),
    [tab, choose] = useState<Tab>("Staff"),
    [term, search] = useState(""),
    [filter, select] = useState(""),
    [page, go] = useState(1);
  const [modal, open] = useState<Account | "new" | null>(null),
    [error, fail] = useState(""),
    [notice, notify] = useState(""),
    [loading, wait] = useState(true);
  const seq = useRef(0);
  const load = useCallback(async () => {
    const key = ++seq.current;
    try {
      const res = await api.get<Account[]>("/admin/users");
      if (key === seq.current) {
        setRows(res.data);
        fail("");
      }
    } catch (e) {
      if (key === seq.current)
        fail(getErrorMessage(e, "Could not load accounts."));
    } finally {
      if (key === seq.current) wait(false);
    }
  }, []);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  useRealtimeSync(load, ["users"]);
  function reset(t: Tab) {
    choose(t);
    go(1);
    search("");
    select("");
  }
  const visible = rows.filter(
    (a) =>
      group(a) === tab &&
      (!filter || a.role === filter) &&
      [a.name, a.email, staffId(a), a.staff_profile?.phone, roleName(a)]
        .join(" ")
        .toLowerCase()
        .includes(term.trim().toLowerCase()),
  );
  const pages = Math.max(1, Math.ceil(visible.length / 10)),
    current = Math.min(page, pages);
  return (
    <StaffFrame role="admin" active="Users & roles">
      <main className="sf-page mx-auto max-w-7xl px-4 py-6 sm:p-8">
        <header className="flex flex-wrap items-center gap-4">
          <div className="mr-auto">
            <p className="sf-kicker">Access control</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">
              Users & roles
            </h1>
            <p className="text-sm mt-2 text-slate-600">
              Invite staff, review permissions and manage sign-in access.
            </p>
          </div>
          <button className={primary} onClick={() => open("new")}>
            ＋ Add staff
          </button>
        </header>
        <nav
          aria-label="Account groups"
          className="grid grid-cols-2 lg:grid-cols-4 gap-3 my-6"
        >
          {tabs.map((t, i) => (
            <button
              key={t}
              aria-pressed={tab === t}
              className="sf-card p-4 text-left hover:border-blue-400 aria-pressed:ring-2 ring-blue-600"
              onClick={() => reset(t)}
            >
              <span className="text-xs font-bold text-slate-600">
                {
                  [
                    "Active staff",
                    "Pending activation",
                    "Customers",
                    "Inactive accounts",
                  ][i]
                }
              </span>
              <strong className="block mt-1 text-2xl">
                {loading ? "—" : rows.filter((a) => group(a) === t).length}
              </strong>
            </button>
          ))}
        </nav>
        {notice && (
          <div
            role="status"
            className="p-4 mb-4 text-sm bg-blue-50 text-blue-900 rounded-xl"
          >
            {notice}{" "}
            <button className="ml-2 underline" onClick={() => notify("")}>
              Dismiss
            </button>
          </div>
        )}
        {error && (
          <p role="alert" className="mb-4 text-red-700">
            {error}{" "}
            <button className="underline" onClick={load}>
              Retry
            </button>
          </p>
        )}
        <section className="sf-card overflow-hidden">
          <div className="p-4 flex flex-wrap gap-3 items-center">
            <input
              className="sf-input p-3 min-w-0 w-full sm:w-auto sm:flex-1 text-sm"
              type="search"
              aria-label="Search accounts"
              placeholder="Search name, email, phone or ID"
              value={term}
              onChange={(e) => {
                search(e.target.value);
                go(1);
              }}
            />
            {tab !== "Customers" && (
              <select
                className="sf-input p-3 text-sm max-w-full"
                aria-label="Filter role"
                value={filter}
                onChange={(e) => {
                  select(e.target.value);
                  go(1);
                }}
              >
                <option value="">All roles</option>
                {Object.entries(roles).map(([k, [title]]) => (
                  <option key={k} value={k}>
                    {title}
                  </option>
                ))}
                {tab === "Inactive" && (
                  <option value="customer">Customer</option>
                )}
              </select>
            )}
            <button className={secondary} onClick={load}>
              Refresh
            </button>
          </div>
          {!visible.length && (
            <p className="p-10 text-sm text-center text-slate-500">
              {loading
                ? "Loading accounts…"
                : term || filter
                  ? "No accounts match these filters."
                  : tab === "Pending"
                    ? "No invitations awaiting activation."
                    : "No accounts in this group."}
            </p>
          )}
          {visible.slice((current - 1) * 10, current * 10).map((a) => (
            <button
              key={a.id}
              onClick={() => open(a)}
              className="w-full text-left p-4 border-t border-slate-100 hover:bg-blue-50 grid grid-cols-[auto_minmax(0,1fr)_auto] lg:grid-cols-[auto_minmax(0,1fr)_170px_165px_auto] gap-x-3 gap-y-2 items-center"
            >
              <span className="grid place-items-center rounded-full h-10 w-10 font-bold text-blue-800 bg-blue-100">
                {initials(a.name)}
              </span>
              <span className="min-w-0">
                <b className="block text-sm break-words">{a.name}</b>
                <span className="block text-xs text-slate-500 break-all">
                  {a.email}
                </span>
              </span>
              <span className="max-lg:col-start-2 text-xs text-slate-600">
                <b className="block">{roleName(a)}</b>
                {a.staff_profile && staffId(a)}
              </span>
              <span className="max-lg:col-span-2 max-lg:col-start-2">
                <Badge row={a} />
              </span>
              <span className="text-sm font-bold text-blue-700 max-lg:row-start-1 max-lg:col-start-3">
                View →
              </span>
            </button>
          ))}
          <footer className="border-t border-slate-100 p-4 flex flex-wrap items-center gap-3 text-xs">
            <span className="mr-auto">
              {visible.length} accounts · {current} / {pages}
            </span>
            <button
              className={secondary}
              disabled={current <= 1}
              onClick={() => go(current - 1)}
            >
              Previous
            </button>
            <button
              className={secondary}
              disabled={current >= pages}
              onClick={() => go(current + 1)}
            >
              Next
            </button>
          </footer>
        </section>
        {modal && (
          <StaffDialog
            row={
              modal === "new"
                ? undefined
                : (rows.find((a) => a.id === modal.id) ?? modal)
            }
            close={() => open(null)}
            finish={(msg, t) => {
              open(null);
              notify(msg);
              if (t) reset(t);
              void load();
            }}
          />
        )}
      </main>
    </StaffFrame>
  );
}
const fieldLabels: Record<keyof Fields, string> = {
  first_name: "First name",
  last_name: "Last name",
  middle_name: "Middle name",
  suffix: "Suffix",
  email: "Email address",
  phone: "Contact number",
};
type Mode = "view" | "edit" | "cancel" | "resend" | "access";
function StaffDialog({
  row,
  close,
  finish,
}: {
  row?: Account;
  close: () => void;
  finish: (msg: string, t?: Tab) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [now, tick] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  const p = row?.staff_profile;
  const [mode, change] = useState<Mode>(row ? "view" : "edit"),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  useEffect(() => {
    if (error)
      dialog.current
        ?.querySelector('[role="alert"]')
        ?.scrollIntoView({ block: "nearest" });
  }, [error]);
  const [role, select] = useState<Role | "">(
    row && row.role !== "customer" ? row.role : "",
  );
  const [fields, set] = useState<Fields>({
    first_name: p?.first_name || "",
    last_name: p?.last_name || "",
    middle_name: p?.middle_name || "",
    suffix: p?.suffix || "",
    phone: p?.phone || "",
    email: row?.email || "",
  });
  const [photo, picture] = useState<string | null>(),
    [changed, mark] = useState(false);
  const pending = p && p.invitation !== "accepted",
    edit = mode === "edit",
    emailChanged = row && fields.email.trim().toLowerCase() !== row.email;
  const privileged =
    (edit && (emailChanged || (role === "admin" && row?.role !== "admin"))) ||
    (row?.role === "admin" &&
      (mode === "resend" || (mode === "access" && !row.is_active)));
  const profileId = p ? row?.id : null;
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    let active = true;
    if (profileId)
      void api
        .get("/admin/users/" + profileId + "/photo")
        .then((res) => {
          if (active) picture(res.data.photo);
        })
        .catch(() => {
          if (active) {
            picture(null);
            fail("Unable to load the photo. Existing photo will be preserved.");
          }
        });
    return () => {
      active = false;
      document.body.style.overflow = old;
      d.close();
    };
  }, [profileId]);
  function switchTo(m: Mode) {
    change(m);
    fail("");
    dialog.current?.querySelector("[data-body]")?.scrollTo(0, 0);
  }
  async function upload(file?: File) {
    if (!file) return;
    fail("");
    wait(true);
    try {
      if (
        file.size > 5 * 1024 * 1024 ||
        !["image/jpeg", "image/png", "image/webp"].includes(file.type)
      )
        throw Error();
      const bitmap = await createImageBitmap(file),
        c = document.createElement("canvas");
      c.width = c.height = 192;
      const n = Math.min(bitmap.width, bitmap.height);
      c.getContext("2d")!.drawImage(
        bitmap,
        (bitmap.width - n) / 2,
        (bitmap.height - n) / 2,
        n,
        n,
        0,
        0,
        192,
        192,
      );
      bitmap.close();
      picture(c.toDataURL("image/jpeg", 0.82));
      mark(true);
    } catch {
      fail("Choose a JPEG, PNG or WebP photo up to 5 MB.");
    } finally {
      wait(false);
    }
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || mode === "view") return;
    const form = new FormData(e.currentTarget);
    const approval = privileged
      ? {
          confirm_admin: form.has("confirm"),
          admin_password: String(form.get("password") || ""),
        }
      : {};
    const profile = {
      ...fields,
      phone: fields.phone.replace(/[ ()-]/g, ""),
      ...(changed ? { photo } : {}),
    };
    const url = "/admin/users" + (row ? "/" + row.id : "");
    wait(true);
    fail("");
    try {
      if (mode === "access" && row) {
        await api.patch(url, { is_active: !row.is_active, ...approval });
        finish(
          "Account access updated.",
          row.is_active
            ? "Inactive"
            : row.role === "customer"
              ? "Customers"
              : "Staff",
        );
        return;
      }
      if (edit && row) {
        const invalidate = pending && (emailChanged || row.role !== role);
        await api.patch(url, { role, profile, ...approval });
        finish(
          invalidate
            ? "Details saved. The old invitation was cancelled. Open the inactive account to send a new one."
            : "Staff details updated.",
          invalidate ? "Inactive" : undefined,
        );
        return;
      }
      const { data } = await api.post(
        row ? url + "/invitation" : url,
        row ? { action: mode, ...approval } : { profile, role, ...approval },
        { timeout: 45000 },
      );
      if (data.delivery === "cancelled")
        finish(
          "Invitation cancelled. The account remains inactive.",
          "Inactive",
        );
      else
        finish(
          data.delivery === "sent"
            ? "Invitation sent to " +
                fields.email +
                ". The code expires in 30 minutes."
            : "Email could not be sent. The account is pending. Check mail settings, then open the account to resend.",
          "Pending",
        );
    } catch (err) {
      fail(
        getErrorMessage(
          err,
          "Unable to save. Refresh the list before retrying.",
        ),
      );
    } finally {
      wait(false);
    }
  }
  const title = !row
    ? "Invite staff"
    : edit
      ? "Edit staff details"
      : mode === "access"
        ? row.is_active
          ? "Deactivate account"
          : "Reactivate account"
        : mode === "cancel"
          ? "Cancel invitation"
          : mode === "resend"
            ? "Send a new invitation"
            : p
              ? "Staff details"
              : "Customer access";
  const button = !row
    ? "Send invitation"
    : mode === "edit"
      ? "Save changes"
      : mode === "resend"
        ? "Send invitation"
        : title;
  return (
    <dialog
      ref={dialog}
      aria-labelledby="staff-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      className="m-auto max-h-[94dvh] w-[min(95vw,620px)] rounded-2xl text-slate-900 backdrop:bg-slate-950/50 overflow-hidden"
    >
      <form onSubmit={save} className="flex flex-col max-h-[94dvh]">
        <header className="sticky top-0 z-10 bg-white border-b border-slate-100 flex gap-3 items-center px-5 py-4">
          <div className="mr-auto">
            <p className="sf-kicker">{row ? staffId(row) : "New account"}</p>
            <h2 id="staff-title" className="text-xl font-bold">
              {title}
            </h2>
          </div>
          <button
            className={secondary}
            type="button"
            disabled={busy}
            aria-label="Close"
            onClick={close}
          >
            ✕
          </button>
        </header>
        <div
          data-body
          className="p-5 space-y-5 min-h-0 overflow-y-auto overscroll-contain"
        >
          <div className="flex gap-4 items-center">
            <div className="shrink-0 grid place-items-center bg-blue-50 text-blue-700 font-bold rounded-full size-16 overflow-hidden">
              {photo ? (
                <Image
                  src={photo}
                  alt="Staff profile"
                  width={64}
                  height={64}
                  unoptimized
                />
              ) : row ? (
                initials(row.name)
              ) : (
                "＋"
              )}
            </div>
            {edit ? (
              <div className="min-w-0">
                <label className="inline-block font-bold text-sm text-blue-700 cursor-pointer rounded-lg bg-blue-50 px-3 py-2 focus-within:ring-2">
                  {photo ? "Change photo" : "Upload photo"}
                  <input
                    className="sr-only"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={busy || (!!p && photo === undefined)}
                    onChange={(e) => {
                      void upload(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                {!photo && (
                  <p className="text-xs mt-1 text-slate-500">
                    Optional · JPG, PNG or WebP up to 5 MB
                  </p>
                )}
                {photo && (
                  <button
                    className="ml-2 py-2 text-xs font-bold text-red-700"
                    type="button"
                    onClick={() => {
                      picture(null);
                      mark(true);
                    }}
                  >
                    Remove photo
                  </button>
                )}
              </div>
            ) : (
              row && (
                <div className="min-w-0 break-words">
                  <b>{row.name}</b>
                  <p className="text-sm text-slate-600 break-all mb-2">
                    {row.email}
                  </p>
                  <Badge row={row} />
                </div>
              )
            )}
          </div>
          {edit ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                {(Object.keys(fieldLabels) as (keyof Fields)[]).map((k) => {
                  const optional = ["middle_name", "suffix"].includes(k);
                  return (
                    <label className="text-sm font-bold" key={k}>
                      {fieldLabels[k]}
                      {optional && (
                        <span className="text-xs text-slate-500 font-normal">
                          {" "}
                          · optional
                        </span>
                      )}
                      <input
                        className={input}
                        required={!optional}
                        autoComplete="off"
                        type={
                          k === "email"
                            ? "email"
                            : k === "phone"
                              ? "tel"
                              : "text"
                        }
                        placeholder={
                          k === "phone" ? "09XX XXX XXXX" : undefined
                        }
                        maxLength={
                          k === "email" ? 254 : k === "suffix" ? 20 : 60
                        }
                        value={fields[k]}
                        onChange={(e) =>
                          set({ ...fields, [k]: e.target.value })
                        }
                      />
                    </label>
                  );
                })}
              </div>
              <label className="text-sm font-bold block">
                Staff role
                <select
                  className={input}
                  required
                  value={role}
                  onChange={(e) => select(e.target.value as Role)}
                >
                  <option value="">Select a role</option>
                  {Object.entries(roles).map(([r, [name]]) => (
                    <option key={r} value={r}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              {role && (
                <div className="rounded-xl p-4 text-sm text-blue-900 bg-blue-50">
                  <b>{roles[role][0]}</b>
                  <p className="mt-1">{roles[role][1]}</p>
                </div>
              )}
              {!row && (
                <p className="text-sm text-slate-600">
                  We’ll email a code so this staff member can choose their own
                  password. Assignments unlock after activation.
                </p>
              )}
              {pending && (emailChanged || role !== row?.role) && (
                <p className="text-sm text-amber-800">
                  Changing the email or role cancels this invitation. Send a new
                  one from Inactive accounts.
                </p>
              )}
            </>
          ) : mode === "view" && row ? (
            <>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                {[
                  ["Role", roleName(row)],
                  ["Contact number", p?.phone],
                  ["Created", stamp(row.created_at)],
                  ["Created by", p?.creator?.name],
                  [
                    "Last sign-in",
                    p?.last_login_at
                      ? stamp(p.last_login_at)
                      : "No sign-in recorded",
                  ],
                ]
                  .filter(([k]) => p || k === "Created" || k === "Role")
                  .map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-xs text-slate-500">{k}</dt>
                      <dd className="mt-1 font-bold break-words">
                        {v || "Not recorded"}
                      </dd>
                    </div>
                  ))}
              </dl>
              {pending ? (
                <div className="bg-amber-50 rounded-xl p-4 text-sm text-amber-950">
                  {p.invitation === "cancelled"
                    ? "Invitation cancelled. Send a new code to reopen it."
                    : !p.expires_at
                      ? "Delivery failed. Check the address and resend."
                      : Date.parse(p.expires_at) <= now
                        ? "Invitation expired. Send a new code."
                        : "Code expires " + stamp(p.expires_at) + " (Manila)."}
                  <p className="mt-1">Sign-in and assignments are disabled.</p>
                </div>
              ) : null}
            </>
          ) : (
            <p className="text-sm">
              {mode === "cancel"
                ? "The activation code will stop working. This record stays in Inactive accounts."
                : mode === "resend"
                  ? "Any previous code will stop working. The new code expires after 30 minutes."
                  : row?.is_active
                    ? "This person will lose access. Reassign active responsibilities first."
                    : "Restore sign-in access for this account?"}
            </p>
          )}
          {privileged && (
            <div className="rounded-xl bg-amber-50 p-4 space-y-3 text-sm">
              <label className="flex gap-3 items-start">
                <input
                  className="mt-1 size-4 shrink-0"
                  required
                  name="confirm"
                  type="checkbox"
                />
                {emailChanged
                  ? role === "admin"
                    ? "I confirm the new email and full administrator access."
                    : "I confirm the new sign-in email and account permissions."
                  : "I confirm full administrator access, including staff and pricing controls."}
              </label>
              <label className="block font-bold">
                Your administrator password
                <input
                  type="password"
                  name="password"
                  required
                  autoComplete="current-password"
                  className={input}
                />
              </label>
            </div>
          )}
          {error && (
            <p
              role="alert"
              className="text-sm p-3 rounded-lg bg-red-50 text-red-800"
            >
              {error}
            </p>
          )}
        </div>
        <footer className="sticky bottom-0 flex flex-wrap justify-end gap-2 bg-white p-4 border-t border-slate-100 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {mode === "view" && row ? (
            <>
              {pending ? (
                <>
                  {p.invitation === "pending" && (
                    <button
                      type="button"
                      className={secondary}
                      onClick={() => switchTo("cancel")}
                    >
                      Cancel invitation
                    </button>
                  )}
                  <button
                    type="button"
                    className={secondary}
                    onClick={() => switchTo("resend")}
                  >
                    Resend invitation
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={secondary}
                  onClick={() => switchTo("access")}
                >
                  {row.is_active ? "Deactivate" : "Reactivate"}
                </button>
              )}
              {p && (
                <button
                  type="button"
                  className={primary}
                  onClick={() => switchTo("edit")}
                >
                  Edit staff
                </button>
              )}
            </>
          ) : (
            <>
              <button
                className={secondary}
                disabled={busy}
                type="button"
                onClick={close}
              >
                {mode === "cancel" ? "Keep invitation" : "Cancel"}
              </button>
              <button
                key={mode}
                type="submit"
                disabled={busy}
                className={primary}
              >
                {busy ? "Working…" : button}
              </button>
            </>
          )}
        </footer>
      </form>
    </dialog>
  );
}
