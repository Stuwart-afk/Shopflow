import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { SF_COLORS, SF_FONTS, SF_TYPE, statusMeta, WORKFLOW_STEPS } from "../theme";

type Change = { new_status: string; changed_at?: string };

export default function RepairTimeline({ status, history }: {
  status: string;
  history?: Change[];
}) {
  const events = [...(history ?? [])];
  if (events[events.length - 1]?.new_status !== status) {
    events.push({ new_status: status });
  }
  const index = WORKFLOW_STEPS.findIndex(step => step.key === status);
  const next = index >= 0 ? WORKFLOW_STEPS[index + 1] : undefined;
  return (
    <View style={styles.stepper}>
      <Text style={[SF_TYPE.label, { marginBottom: 14 }]}>REPAIR TIMELINE</Text>
      {events.map(({ new_status, changed_at }, i) => {
        const current = i === events.length - 1;
        const rework = new_status === "in_progress" && events[i - 1]?.new_status === "quality_check";
        const label = rework ? "Returned for corrections" : statusMeta(new_status).label;
        return (
          <View key={i} style={styles.stepRow}>
            <View style={[styles.stepDot, current ? styles.stepDotActive : styles.stepDotDone,
              (rework || new_status === "cancelled") && { backgroundColor: SF_COLORS.warning }]} />
            <View style={styles.stepBody}>
              <Text style={[styles.stepTitle, current && styles.stepTitleOn]}>
                {label}{current ? " (current)" : ""}
              </Text>
              {changed_at && <Text style={styles.stepTime}>
                {new Date(changed_at).toLocaleString("en-PH", {
                  timeZone: "Asia/Manila", month: "short", day: "numeric",
                  year: "numeric", hour: "numeric", minute: "2-digit",
                })}
              </Text>}
            </View>
          </View>
        );
      })}
      {next && <Text style={styles.stepTime}>Usual next step: {next.label}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  stepper: {
    marginTop: 20,
    marginLeft: 5,
    borderLeftWidth: 2,
    borderLeftColor: "#DCE6FA",
    paddingLeft: 14,
  },
  stepRow: { flexDirection: "row", marginBottom: 12 },
  stepDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#CBD5E1",
    marginLeft: -20,
    marginRight: 10,
    marginTop: 5,
  },
  stepDotDone: { backgroundColor: SF_COLORS.success },
  stepDotActive: {
    backgroundColor: SF_COLORS.blue,
    width: 12,
    height: 12,
    borderRadius: 6,
    marginLeft: -21,
  },
  stepBody: { flex: 1 },
  stepTitle: { ...SF_TYPE.label, color: SF_COLORS.muted },
  stepTitleOn: { color: SF_COLORS.text, fontFamily: SF_FONTS.bold },
  stepTime: { ...SF_TYPE.caption, color: SF_COLORS.muted, marginTop: 2 },
});
