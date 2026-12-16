export const SF_COLORS = {
  bg: "#F2F6FA",
  card: "#FFFFFF",
  border: "#DFE7F0",
  navy: "#101D32",
  navySoft: "#162A4A",
  text: "#16233B",
  muted: "#4B5D73",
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

export const SF_FONTS = {
  regular: "PlusJakartaSans_400Regular",
  medium: "PlusJakartaSans_500Medium",
  semibold: "PlusJakartaSans_600SemiBold",
  bold: "PlusJakartaSans_700Bold",
  extrabold: "PlusJakartaSans_800ExtraBold",
  mono: "JetBrainsMono_500Medium",
  monoBold: "JetBrainsMono_700Bold",
} as const;

export const SF_TYPE = {
  heroTitle: {
    fontFamily: SF_FONTS.bold,
    fontSize: 28,
    lineHeight: 36,
    letterSpacing: -0.4,
  },
  screenTitle: {
    fontFamily: SF_FONTS.bold,
    fontSize: 24,
    lineHeight: 32,
    letterSpacing: -0.3,
  },
  sectionTitle: {
    fontFamily: SF_FONTS.bold,
    fontSize: 19,
    lineHeight: 26,
    letterSpacing: -0.2,
  },
  cardTitle: {
    fontFamily: SF_FONTS.bold,
    fontSize: 17,
    lineHeight: 24,
  },
  body: {
    fontFamily: SF_FONTS.regular,
    fontSize: 16,
    lineHeight: 24,
  },
  bodyMedium: {
    fontFamily: SF_FONTS.medium,
    fontSize: 16,
    lineHeight: 24,
  },
  bodySemiBold: {
    fontFamily: SF_FONTS.semibold,
    fontSize: 16,
    lineHeight: 24,
  },
  secondary: {
    fontFamily: SF_FONTS.regular,
    fontSize: 14.5,
    lineHeight: 21,
  },
  secondaryMedium: {
    fontFamily: SF_FONTS.medium,
    fontSize: 14.5,
    lineHeight: 21,
  },
  label: {
    fontFamily: SF_FONTS.semibold,
    fontSize: 14,
    lineHeight: 20,
  },
  caption: {
    fontFamily: SF_FONTS.medium,
    fontSize: 13.5,
    lineHeight: 19,
  },
  badge: {
    fontFamily: SF_FONTS.bold,
    fontSize: 13,
    lineHeight: 18,
  },
  kicker: {
    fontFamily: SF_FONTS.monoBold,
    fontSize: 12.5,
    lineHeight: 17,
    letterSpacing: 0.6,
  },
  mono: {
    fontFamily: SF_FONTS.mono,
    fontSize: 13.5,
    lineHeight: 19,
  },
  monoBold: {
    fontFamily: SF_FONTS.monoBold,
    fontSize: 13.5,
    lineHeight: 19,
  },
  button: {
    fontFamily: SF_FONTS.bold,
    fontSize: 16,
    lineHeight: 22,
  },
  buttonSmall: {
    fontFamily: SF_FONTS.bold,
    fontSize: 14,
    lineHeight: 20,
  },
  input: {
    fontFamily: SF_FONTS.regular,
    fontSize: 16,
    lineHeight: 22,
  },
} as const;

export const WORKFLOW_STEPS = [
  { key: "received", label: "Received" },
  { key: "inspection", label: "Initial inspection" },
  { key: "awaiting_approval", label: "Customer approval" },
  { key: "scheduled", label: "Awaiting repair" },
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
    case "expired":
      return {label:"Expired",bg:SF_COLORS.warningSoft,color:SF_COLORS.warning};
    case "cancelled":
    case "no_show":
    case "rejected":
    case "failed":
      return {
        label:
          status === "cancelled"
            ? "Cancelled"
            : status === "no_show"
              ? "No-show"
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
        label: "Awaiting repair",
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
    case "completed":
    case "approved":
    case "passed":
      return {
        label:
          status === "delivered"
            ? "Delivered"
            : status === "completed"
              ? "Completed"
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
