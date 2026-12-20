import { useRef, useState } from "react";
export type Finding = {
  id?: string;
  component: string;
  description: string;
  result: string;
  severity: string;
  recommendation: string;
  source: string;
  photos?: { uri: string }[];
};
type Report = {
  status: string;
  updated_at?: string;
  findings?: Finding[];
  no_issue_note?: string | null;
};
type Client = {
  saveInitial: (
    id: string,
    existing: boolean,
    data: unknown,
  ) => Promise<Report>;
  submitInspectionReport: (id: string, version?: string) => Promise<Report>;
};
export function blank(): Finding {
  return {
    component: "",
    description: "",
    result: "",
    severity: "",
    recommendation: "",
    source: "requested_service",
    photos: [],
  };
}
export function useSheet(client: Client, id: string) {
  const [report, setReport] = useState<Report | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false);
  const items = report?.findings ?? [],
    note = report?.no_issue_note || "",
    locked = report?.status === "submitted";
  async function commit(rows: Finding[], noIssue = "", submit = false) {
    if (lock.current || locked) return false;
    if (submit && !rows.length && !noIssue.trim()) {
      setError("Add a finding or document that no issue was found.");
      return false;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const findings = rows.map(
        ({
          id,
          component,
          description,
          result,
          severity,
          recommendation,
          source,
          photos,
        }) => ({
          id,
          component: component.trim(),
          description: description.trim(),
          result: result || undefined,
          severity,
          recommendation: recommendation.trim(),
          source,
          photos:
            id && items.find((item) => item.id === id)?.photos === photos
              ? undefined
              : photos?.map((p) => p.uri),
        }),
      );
      const saved = submit
        ? await client.submitInspectionReport(id, report?.updated_at)
        : await client.saveInitial(id, !!report, {
            findings,
            no_issue_note: noIssue.trim(),
            updated_at: report?.updated_at,
          });
      setReport(saved);
      return true;
    } catch (e) {
      const err = e as {
        response?: { data?: { message?: string | string[] }; status?: number };
      };
      const msg = err.response?.data?.message;
      setError(
        err.response?.status === 413
          ? "Report too large. Remove a photo or choose smaller images."
          : Array.isArray(msg)
            ? msg.join(" ")
            : msg ||
              "Could not save the report. Check your connection and try again.",
      );
      return false;
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return {
    report,
    setReport,
    busy,
    error,
    setError,
    items,
    note,
    locked,
    commit,
  };
}
