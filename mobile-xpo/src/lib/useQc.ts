import { useCallback, useEffect, useRef, useState } from "react";
export type Photo = { uri: string };
export type Check = {
  id: string;
  label: string;
  estimate_revision_item_id?: string | null;
  is_required?: boolean;
  result?: string | null;
  failure_reason?: string | null;
  notes?: string | null;
  photos?: Photo[];
};
type Attempt = {
  id: string;
  attempt_number: number;
  updated_at?: string;
  submitted_at?: string | null;
  status: string;
  outcome?: string | null;
  notes?: string | null;
  checklist_items?: Check[];
};
type Job = {
  job_number: string;
  status: string;
  vehicle?: {
    year: number;
    plate_number: string;
    make: string;
    model: string;
  } | null;
  odometer_reading?: number | null;
  work_performed?: string | null;
  complaint?: string | null;
  assigned_mechanic?: { name: string } | null;
  inspection_report?: {
    no_issue_note?: string | null;
    findings?: {
      component: string;
      description: string;
      recommendation: string;
    }[];
  } | null;
  quality_inspections?: Attempt[];
};
type Change = {
  id: string;
  result?: "fail" | "pass";
  notes?: string;
  failure_reason?: string | null;
  photos?: string[];
};
type Client = {
  getQualityInspectionContext: (id: string) => Promise<Job>;
  startQualityInspection: (id: string) => Promise<Attempt>;
  updateQualityInspection: (
    id: string,
    a: string,
    data: { updated_at?: string; notes?: string; checklist_items?: Change[] },
  ) => Promise<Attempt>;
  addQualityInspectionCheck: (
    id: string,
    a: string,
    label: string,
  ) => Promise<Attempt>;
  submitQualityInspection: (
    id: string,
    a: string,
    version?: string,
  ) => Promise<Attempt>;
};
export type Panel = "fail" | "pass" | "add" | "note" | "review";
export function useQc(client: Client, id: string) {
  const [job, setJob] = useState<Job>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [filter, tab] = useState("All"),
    [panel, show] = useState<Panel | null>(null),
    [selected, select] = useState<Check>(),
    [text, setText] = useState(""),
    [photos, setPhotos] = useState<Photo[]>([]),
    [upload, picking] = useState(false);
  const guard = useRef(false);
  const run = useCallback(async (action: () => Promise<void>) => {
    if (guard.current) return;
    guard.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
      show(null);
    } catch (e) {
      const msg = (
        e as { response?: { data?: { message?: string | string[] } } }
      ).response?.data?.message;
      setError(
        Array.isArray(msg)
          ? msg.join(" ")
          : msg ||
              "Could not update the inspection. Check your connection and reload the job.",
      );
    } finally {
      setBusy(false);
      guard.current = false;
    }
  }, []);
  const load = useCallback(
    () =>
      run(async () => {
        setJob(await client.getQualityInspectionContext(id));
      }),
    [client, id, run],
  );
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  const attempts = job?.quality_inspections ?? [],
    a = attempts[0],
    rows = a?.checklist_items ?? [],
    prior = attempts.slice(1);
  const editable = job?.status === "quality_check" && a?.status === "draft",
    startable =
      job?.status === "completed_for_quality_check" ||
      (job?.status === "quality_check" && !a);
  const failed = rows.filter((c) => c.result === "fail"),
    pending = rows.filter((c) => !c.result && c.is_required !== false),
    passed = rows.filter((c) => c.result === "pass");
  const visible =
    filter === "All" ? rows : filter === "Pending" ? pending : failed;
  const previous = (c: Check) =>
    prior[0]?.checklist_items?.find(
      (old) =>
        old.result === "fail" &&
        ((old.estimate_revision_item_id &&
          old.estimate_revision_item_id === c.estimate_revision_item_id) ||
          old.label === c.label),
    );
  const result = startable
    ? a
      ? "Reinspection ready"
      : "Awaiting inspection"
    : !editable
      ? a?.outcome === "failed"
        ? "Returned for correction"
        : a?.outcome === "passed"
          ? "Inspection passed"
          : "Read only"
      : failed.length
        ? "Rework required"
        : pending.length
          ? "Inspection in progress"
          : "All checks passed";
  const decision = failed.length
    ? "Return to mechanic"
    : "Mark ready for pickup";
  const summary = pending.length
    ? "Check every required item before submitting."
    : failed.length
      ? "Submission locks this attempt and sends the failed checks to the mechanic for correction."
      : "Submission locks this attempt and marks the vehicle ready for pickup.";
  const start = () =>
    run(async () => {
      await client.startQualityInspection(id);
      setJob(await client.getQualityInspectionContext(id));
      tab("All");
    });
  const open = (mode: Panel, c?: Check) => {
    if (guard.current || upload) return;
    select(c);
    setError("");
    setText(
      mode === "fail"
        ? c?.failure_reason || ""
        : mode === "note"
          ? (c ? c.notes : a?.notes) || ""
          : "",
    );
    setPhotos(c?.photos ?? []);
    show(mode);
  };
  const close = () => {
    if (!guard.current && !upload) {
      show(null);
      setError("");
    }
  };
  const replace = (next: Attempt) =>
    setJob({ ...job!, quality_inspections: [next, ...prior] });
  const patch = (entry: Change) =>
    run(async () =>
      replace(
        await client.updateQualityInspection(id, a.id, {
          updated_at: a.updated_at,
          checklist_items: [entry],
        }),
      ),
    );
  const pass = (c: Check) =>
    c.result === "fail"
      ? open("pass", c)
      : patch({ id: c.id, result: "pass", failure_reason: null });
  const submit = async () => {
    const value = text.trim();
    if (panel === "fail" && selected) {
      if (value.replace(/\s+/g, " ").length < 15)
        return setError("Describe the defect in at least 15 characters.");
      await patch({
        id: selected.id,
        result: "fail",
        failure_reason: value,
        photos:
          photos === selected.photos ? undefined : photos.map((p) => p.uri),
      });
    } else if (panel === "pass" && selected)
      await patch({ id: selected.id, result: "pass", failure_reason: null });
    else if (panel === "note") {
      if (selected) await patch({ id: selected.id, notes: value });
      else
        await run(async () =>
          replace(
            await client.updateQualityInspection(id, a.id, {
              notes: value,
              updated_at: a.updated_at,
            }),
          ),
        );
    } else if (panel === "add") {
      if (!value) return setError("Enter the check name.");
      await run(async () => {
        replace(await client.addQualityInspectionCheck(id, a.id, value));
        tab("All");
      });
    } else if (panel === "review" && editable && !pending.length)
      await run(async () => {
        const done = await client.submitQualityInspection(
          id,
          a.id,
          a.updated_at,
        );
        setJob({
          ...job!,
          status:
            done.outcome === "passed" ? "ready_for_pickup" : "in_progress",
          quality_inspections: [{ ...done, checklist_items: rows }, ...prior],
        });
        tab("All");
      });
  };
  const heading =
    panel === "review"
      ? "Final report"
      : panel === "fail"
        ? "Record a failure"
        : panel === "add"
          ? "Add required check"
          : panel === "pass"
            ? "Change to Pass?"
            : selected
              ? "Check notes"
              : "Inspection notes";
  const action =
    panel === "review"
      ? decision
      : panel === "fail"
        ? "Save failure"
        : panel === "pass"
          ? "Confirm pass"
          : "Save";
  return {
    job,
    a,
    rows,
    prior,
    editable,
    startable,
    passed,
    failed,
    pending,
    visible,
    previous,
    result,
    summary,
    load,
    start,
    pass,
    open,
    close,
    submit,
    heading,
    action,
    busy: busy || upload,
    error,
    setError,
    filter,
    tab,
    panel,
    selected,
    text,
    setText,
    photos,
    setPhotos,
    picking,
  };
}
