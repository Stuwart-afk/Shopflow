import React, { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api";
import { SF_COLORS, SF_FONTS, SF_TYPE } from "../../theme";
import { useDialog } from "../../components/DialogProvider";
import { approvedEstimateItems, qcRequirement } from "./mechanicHelpers";

type Props = {
  visible: boolean;
  job: any;
  onClose: () => void;
  onSubmitted: () => Promise<void>;
  onDoneToToday: () => void;
};

export default function MechanicQcHandoffModal({
  visible,
  job,
  onClose,
  onSubmitted,
  onDoneToToday,
}: Props) {
  const insets = useSafeAreaInsets();
  const dialog = useDialog();
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);

  if (!job) return null;

  const requirement=qcRequirement(job);
  const hasSummary = !requirement;
  const approvedCount = approvedEstimateItems(job).length;
  const partsCount = job.parts_used?.length ?? 0;
  const laborCount = job.labor_entries?.length ?? 0;
  const inspectorName =
    job.assigned_inspector?.name ||
    job.assigned_inspector?.email ||
    "Assigned workshop inspector";

  const submit = async () => {
    if (!hasSummary) {
      dialog.alert({
        title: "Completion summary required",
        message:
          requirement ?? "Check your work summary.",
        tone: "warning",
      });
      return;
    }
    try {
      setSubmitting(true);
      await api.updateRepairStatus(job.id, "completed_for_quality_check");
      await onSubmitted();
      setCompleted(true);
    } catch (e: any) {
      dialog.alert({
        title: "Handoff failed",
        message:
          e?.response?.data?.message ||
          "Unable to submit for quality inspection.",
        tone: "danger",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View style={styles.screen}>
        <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 14) }]}>
          <TouchableOpacity
            onPress={completed ? onDoneToToday : onClose}
            style={styles.backBtn}
          >
            <Ionicons name="close" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.topKicker}>{job.job_number}</Text>
            <Text style={styles.topTitle}>
              {completed ? "Handoff complete" : "Hand off for quality check"}
            </Text>
          </View>
        </View>

        {completed ? (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
            <View style={styles.successBanner}>
              <View style={styles.successIconCircle}>
                <Ionicons
                  name="checkmark"
                  size={26}
                  color={SF_COLORS.success}
                />
              </View>
              <Text style={styles.successTitle}>
                Submitted for quality check
              </Text>
              <Text style={styles.successMeta}>
                {job.job_number} · {job.vehicle?.make} {job.vehicle?.model}
              </Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>What happens next</Text>
              <Text style={styles.infoRow}>
                Inspector: <Text style={styles.bold}>{inspectorName}</Text>
              </Text>
              <Text style={styles.body}>
                The inspector will verify your completed repair. If any check
                fails, the job returns to your queue with detailed reasons; once
                passed, the advisor handles customer pickup and release.
              </Text>
            </View>

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={onDoneToToday}
            >
              <Text style={styles.primaryBtnText}>Back to my workday</Text>
            </TouchableOpacity>
          </ScrollView>
        ) : (
          <>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Completed work summary</Text>
                <Text style={styles.vehicleName}>
                  {job.vehicle?.year} {job.vehicle?.make} {job.vehicle?.model} ·{" "}
                  {job.vehicle?.plate_number}
                </Text>
                <Text style={styles.body}>
                  {job.work_performed || "No completion summary saved yet."}
                </Text>
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Readiness checklist</Text>
                <CheckRow
                  done={hasSummary}
                  label="Completion summary saved"
                />
                <CheckRow
                  done={approvedCount > 0}
                  label={`Approved work (${approvedCount})`}
                />
                <CheckRow
                  done={partsCount + laborCount > 0 || hasSummary}
                  label={partsCount+laborCount>0 ? `Work records: ${partsCount} parts · ${laborCount} labor entries` : "Summary provided without parts or labor entries"}
                />
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Designated inspector</Text>
                <Text style={styles.body}>{inspectorName}</Text>
              </View>

              <View style={styles.noticeBox}>
                <Ionicons
                  name="information-circle-outline"
                  size={20}
                  color={SF_COLORS.blue}
                />
                <Text style={styles.noticeText}>
                  Submitting locks editing while independent final inspection is
                  active. Only a passed QC lets the advisor release the vehicle.
                </Text>
              </View>
            </ScrollView>

            <View style={styles.footer}>
              <TouchableOpacity
                disabled={submitting || !hasSummary}
                style={[
                  styles.primaryBtn,
                  (submitting || !hasSummary) && styles.disabled,
                ]}
                onPress={submit}
              >
                {submitting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    Submit for quality inspection →
                  </Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondaryBtn} onPress={onClose}>
                <Text style={styles.secondaryBtnText}>Back to repair</Text>
              </TouchableOpacity>
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}

function CheckRow({ done, label }: { done: boolean; label: string }) {
  return (
    <View style={styles.checkRow}>
      <Ionicons
        name={done ? "checkmark-circle" : "alert-circle-outline"}
        size={20}
        color={done ? SF_COLORS.success : SF_COLORS.warning}
      />
      <Text style={styles.checkText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SF_COLORS.bg },
  topBar: {
    backgroundColor: SF_COLORS.navy,
    paddingTop: 14,
    paddingBottom: 12,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  topKicker: { ...SF_TYPE.kicker, color: "#93B4F8" },
  topTitle: { ...SF_TYPE.sectionTitle, color: "#FFFFFF", marginTop: 2 },
  content: { padding: 20, paddingBottom: 32 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 16,
    marginBottom: 14,
  },
  cardTitle: { ...SF_TYPE.cardTitle, color: SF_COLORS.text, marginBottom: 8 },
  vehicleName: {
    ...SF_TYPE.label,
    fontFamily: SF_FONTS.bold,
    color: SF_COLORS.blue,
    marginBottom: 6,
  },
  body: { ...SF_TYPE.secondary, color: SF_COLORS.text },
  bold: { fontFamily: SF_FONTS.bold, color: SF_COLORS.text },
  infoRow: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginBottom: 8 },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 8,
  },
  checkText: { ...SF_TYPE.secondaryMedium, color: SF_COLORS.text, flex: 1 },
  noticeBox: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    backgroundColor: SF_COLORS.blueSoft,
    borderRadius: 12,
    padding: 14,
  },
  noticeText: { flex: 1, ...SF_TYPE.secondary, color: SF_COLORS.blue },
  footer: {
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: SF_COLORS.border,
    padding: 16,
    paddingBottom: 26,
    gap: 10,
  },
  primaryBtn: {
    backgroundColor: SF_COLORS.blue,
    borderRadius: 12,
    height: 50,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: { color: "#FFFFFF", ...SF_TYPE.button },
  secondaryBtn: {
    borderRadius: 12,
    height: 46,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: { color: SF_COLORS.text, ...SF_TYPE.buttonSmall },
  disabled: { opacity: 0.5 },
  successBanner: {
    backgroundColor: SF_COLORS.successSoft,
    borderRadius: 16,
    padding: 24,
    alignItems: "center",
    marginBottom: 16,
  },
  successIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  successTitle: {
    ...SF_TYPE.sectionTitle,
    color: SF_COLORS.text,
    marginTop: 12,
  },
  successMeta: { ...SF_TYPE.mono, color: SF_COLORS.success, marginTop: 4 },
});
