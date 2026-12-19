"use client";
import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { staffApi } from "@/lib/api";
import { type AdditionalFinding, type RepairJob } from "@/lib/types";

export default function FindingReview({
  job,
  basePath,
  technical = false,
  embedded = false,
  items,
  readOnly = false,
  refresh,
}: {
  job: RepairJob;
  basePath: string;
  technical?: boolean;
  embedded?: boolean;
  items?: AdditionalFinding[];
  readOnly?: boolean;
  refresh: () => Promise<void>;
}) {
  const findings =
    items ??
    (job.additional_findings ?? []).filter(
      (f) => !technical || f.status === "inspection_required",
    );
  if (!findings.length) return null;
  const busy = (job.additional_findings ?? []).some((f) =>
    ["awaiting_customer"].includes(f.status),
  );
  return (
    <section className={embedded ? "mt-3" : "sf-card mt-5 p-5"}>
      <h2 className="font-bold">
        {technical ? "Safety verification" : "Additional findings"} (
        {findings.length})
      </h2>
      {findings.map((f) => (
        <FindingRow
          key={f.id}
          readOnly={readOnly}
          technical={technical}
          f={f}
          job={job}
          busy={busy}
          refresh={refresh}
          href={basePath + "/repair-jobs/" + job.id + "/estimate"}
        />
      ))}
    </section>
  );
}

function FindingRow({
  job,
  f,
  busy,
  refresh,
  href,
  technical,
  readOnly,
}: {
  job: RepairJob;
  f: AdditionalFinding;
  busy: boolean;
  refresh: () => Promise<void>;
  href: string;
  technical: boolean;
  readOnly: boolean;
}) {
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState("");
  const other = !!f.reviewer_id && !f.mine;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const open =
    ["pending_review", "under_review", "clearance_required"].includes(
      f.status,
    ) && ["in_progress", "on_hold"].includes(job.status);
  const clearance = f.status === "clearance_required";
  async function act(action: string, index = 0) {
    setSaving(true);
    setError("");
    try {
      if (action === "photo")
        setPhoto(await staffApi.findingPhoto(job.id, f.id, index));
      else {
        await staffApi.reviewFinding(job.id, f.id, action, note);
        await refresh();
      }
    } catch {
      setError("Could not update this finding. Refresh the job and try again.");
    } finally {
      setSaving(false);
    }
  }
  const button =
    "rounded-lg border border-slate-200 px-3 py-2 font-semibold disabled:opacity-50";
  const revision = job.estimate?.revisions?.find((r) => r.id === f.revision_id);
  return (
    <article className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm break-words">
      <div className="flex flex-wrap items-center gap-2">
        <strong>
          #{f.number} {f.title}
        </strong>
        <span className={f.blocking ? "text-red-700" : "text-slate-600"}>
          {f.severity} &middot;{" "}
          {f.blocking ? "Blocking" : "Other approved work may continue"}
        </span>
        <span className="rounded-lg bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-800 capitalize">
          {f.status.replaceAll("_", " ")}
        </span>
      </div>
      <p>{f.description}</p>
      <p>
        Recommended work &middot; {f.recommendation} (+{f.minutes} min)
      </p>
      {revision && (
        <p>
          Statement #{revision.revision_number} &middot;{" "}
          {revision.items
            ?.filter((i) => !i.source_id || i.source_id === f.id)
            .map((i) => i.description + " (" + i.decision + ")")
            .join(", ")}
        </p>
      )}
      {f.review_note && <p>Advisor note &middot; {f.review_note}</p>}
      {f.verification_note && <p>Inspector &middot; {f.verification_note}</p>}
      {f.has_photo && (
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: f.photo_count }, (_, i) => (
            <button
              className={button}
              key={i}
              disabled={saving}
              onClick={() => act("photo", i)}
            >
              Photo {i + 1}
            </button>
          ))}
        </div>
      )}
      {f.has_photo &&
        (photo ? (
          <Image
            unoptimized
            src={photo}
            alt={f.title}
            width={440}
            height={330}
            className="h-auto max-w-full rounded-xl"
          />
        ) : null)}
      {technical && (
        <div className="space-y-3">
          <p>
            Inspect the vehicle before clearing the hold. Verification only
            permits previously authorized work.
          </p>
          <textarea
            className="w-full rounded-lg border p-3"
            aria-label="Technical conclusion"
            placeholder="Document inspection evidence and conclusion"
            maxLength={600}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <button
              className={button}
              disabled={!note.trim() || saving}
              onClick={() => act("verify")}
            >
              Verified safe for approved work
            </button>
            <button
              className={button}
              disabled={!note.trim() || saving}
              onClick={() => act("return")}
            >
              Keep on hold and return to advisor
            </button>
          </div>
        </div>
      )}
      {!readOnly && !technical && open && (
        <>
          {clearance && (
            <p className="font-semibold text-red-800">
              The customer did not approve all blocking work. Verify that the
              original work can safely continue before clearing the hold. This
              does not authorize declined work.
            </p>
          )}
          <textarea
            aria-label={"Review note for " + f.title}
            value={note}
            maxLength={600}
            onChange={(e) => setNote(e.target.value)}
            className="block w-full rounded-lg border border-slate-200 p-2"
            placeholder="Reason required for dismissal or clearance. Explain why approved work can safely continue."
          />
          <div className="flex flex-wrap gap-2">
            {other ? (
              <button
                className={button}
                disabled={saving || !note.trim()}
                onClick={() => act("takeover")}
              >
                Take over review (reason required)
              </button>
            ) : (
              <>
                {f.status === "pending_review" && (
                  <button
                    disabled={saving || busy}
                    className={button}
                    onClick={() => act("review")}
                  >
                    {busy ? "Finish current statement first" : "Start review"}
                  </button>
                )}
                {f.status === "under_review" && !busy && (
                  <Link className="sf-primary rounded-lg px-3 py-2" href={href}>
                    Prepare additional quotation
                  </Link>
                )}
                <button
                  disabled={saving || !note.trim()}
                  className={button}
                  onClick={() => act(clearance ? "clear" : "dismiss")}
                >
                  {f.severity === "critical"
                    ? "Request inspector verification"
                    : clearance
                      ? "Clear for approved work only"
                      : "Dismiss finding"}
                </button>
              </>
            )}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
    </article>
  );
}
