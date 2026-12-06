export const SF_COLORS = {
  bg: "#F3F8FC",
  card: "#FFFFFF",
  border: "#E1E7EF",
  navy: "#101D32",
  navySoft: "#162A4A",
  text: "#17253C",
  muted: "#64748B",
  blue: "#245FF2",
  blueSoft: "#EAF0FF",
  success: "#16805D",
  successSoft: "#E8F7F0",
  warning: "#A16207",
  warningSoft: "#FFF7DF",
  danger: "#B91C1C",
  dangerSoft: "#FEF2F2",
  neutralSoft: "#F1F5F9",
  neutralText: "#475569",
} as const;

export const WORKFLOW_STEPS = [
  { key: "received", label: "Received" },
  { key: "inspection", label: "Initial inspection" },
  { key: "awaiting_approval", label: "Customer approval" },
  { key: "scheduled", label: "Scheduled" },
  { key: "in_progress", label: "Repair in progress" },
  { key: "completed_for_quality_check", label: "Queued for QC" },
  { key: "quality_check", label: "Final inspection" },
  { key: "ready_for_pickup", label: "Ready for pickup" },
  { key: "delivered", label: "Delivered" },
] as const;

export function formatPeso(value: unknown): string {
  const amount = Number(value || 0);
  return `₱${amount.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function statusMeta(status?: string | null): {
  label: string;
  bg: string;
  color: string;
} {
  switch (status) {
    case "requested":
      return {
        label: "Requested",
        bg: SF_COLORS.warningSoft,
        color: SF_COLORS.warning,
      };
    case "confirmed":
      return {
        label: "Confirmed",
        bg: SF_COLORS.successSoft,
        color: SF_COLORS.success,
      };
    case "cancelled":
    case "rejected":
    case "failed":
      return {
        label:
          status === "cancelled"
            ? "Cancelled"
            : status === "rejected"
              ? "Rejected"
              : "Failed",
        bg: SF_COLORS.dangerSoft,
        color: SF_COLORS.danger,
      };
    case "received":
      return {
        label: "Received",
        bg: SF_COLORS.blueSoft,
        color: SF_COLORS.blue,
      };
    case "inspection":
      return {
        label: "Inspection",
        bg: SF_COLORS.blueSoft,
        color: SF_COLORS.blue,
      };
    case "awaiting_approval":
      return {
        label: "Awaiting approval",
        bg: SF_COLORS.warningSoft,
        color: SF_COLORS.warning,
      };
    case "scheduled":
      return {
        label: "Scheduled",
        bg: SF_COLORS.blueSoft,
        color: SF_COLORS.blue,
      };
    case "in_progress":
      return {
        label: "In progress",
        bg: SF_COLORS.blueSoft,
        color: SF_COLORS.blue,
      };
    case "completed_for_quality_check":
      return {
        label: "QC pending",
        bg: SF_COLORS.warningSoft,
        color: SF_COLORS.warning,
      };
    case "quality_check":
      return {
        label: "Final inspection",
        bg: SF_COLORS.blueSoft,
        color: SF_COLORS.blue,
      };
    case "ready_for_pickup":
      return {
        label: "Ready for pickup",
        bg: SF_COLORS.successSoft,
        color: SF_COLORS.success,
      };
    case "delivered":
    case "approved":
    case "passed":
      return {
        label:
          status === "delivered"
            ? "Delivered"
            : status === "approved"
              ? "Approved"
              : "Passed",
        bg: SF_COLORS.successSoft,
        color: SF_COLORS.success,
      };
    case "deferred":
      return {
        label: "Deferred",
        bg: SF_COLORS.neutralSoft,
        color: SF_COLORS.neutralText,
      };
    case "on_hold":
      return {
        label: "On hold",
        bg: SF_COLORS.warningSoft,
        color: SF_COLORS.warning,
      };
    default:
      return {
        label: status ? status.replaceAll("_", " ") : "Pending",
        bg: SF_COLORS.neutralSoft,
        color: SF_COLORS.neutralText,
      };
  }
}
