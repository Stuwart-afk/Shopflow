import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../api";
import { Header } from "./BookServiceScreen";
import { useDialog } from "../components/DialogProvider";
import {
  SF_COLORS,
  SF_FONTS,
  SF_TYPE,
  WORKFLOW_STEPS,
  formatPeso,
  statusMeta,
} from "../theme";

export default function RepairTrackingScreen({ navigation, route }: any) {
  const dialog = useDialog();
  const paramVehicleId: string | undefined = route?.params?.vehicleId;
  const paramVehicleLabel: string | undefined = route?.params?.vehicleLabel;
  const [vehicleFilter, setVehicleFilter] = useState<string | null>(
    paramVehicleId ?? null,
  );
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sendingJobId, setSendingJobId] = useState<string | null>(null);

  React.useEffect(() => {
    setVehicleFilter(paramVehicleId ?? null);
  }, [paramVehicleId]);

  const load = async () => {
    try {
      setError(false);
      setJobs(await api.getRepairJobs());
    } catch {
      setError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      void load();
      const poll = setInterval(() => {
        void load();
      }, 10_000);
      return () => clearInterval(poll);
    }, []),
  );

  const sendMessage = async (jobId: string) => {
    const message = (drafts[jobId] || "").trim();
    if (!message) return;
    setSendingJobId(jobId);
    try {
      await api.postRepairMessage(jobId, message);
      setDrafts((prev) => ({ ...prev, [jobId]: "" }));
      await load();
    } catch (e: any) {
      dialog.alert({
        title: "Message failed",
        message: e?.response?.data?.message || "Could not send your message.",
        tone: "danger",
      });
    } finally {
      setSendingJobId(null);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={SF_COLORS.blue} size="large" />
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.center}>
        <Ionicons name="cloud-offline-outline" size={46} color="#94A3B8" />
        <Text style={styles.emptyTitle}>Cannot reach ShopFlow</Text>
        <Text style={styles.muted}>
          Check that the backend is running and your phone is on the same Wi-Fi network.
        </Text>
        <Text
          style={styles.retry}
          onPress={() => {
            setLoading(true);
            void load();
          }}
        >
          Tap to retry
        </Text>
      </View>
    );
  }

  const visibleJobs = vehicleFilter
    ? jobs.filter(
        (job) =>
          job.vehicle_id === vehicleFilter || job.vehicle?.id === vehicleFilter,
      )
    : jobs;

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Header code="REPAIR TRACKING" />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load();
            }}
            tintColor={SF_COLORS.blue}
          />
        }
      >
        <TouchableOpacity
          style={styles.backRow}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="arrow-back" size={18} color={SF_COLORS.blue} />
          <Text style={styles.backText}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Repair tracking</Text>
        <Text style={styles.subtitle}>
          Follow your vehicle step-by-step through the workshop.
        </Text>

        {vehicleFilter ? (
          <View style={styles.filterBanner}>
            <View style={{ flex: 1 }}>
              <Text style={styles.filterTitle}>Filtered by vehicle</Text>
              <Text style={styles.filterSub}>
                {paramVehicleLabel || "Selected vehicle"}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.clearFilterBtn}
              onPress={() => setVehicleFilter(null)}
            >
              <Text style={styles.clearFilterText}>Show all</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {visibleJobs.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="construct-outline" size={42} color="#94A3B8" />
            <Text style={styles.emptyTitle}>
              {vehicleFilter ? "No repairs for this vehicle" : "No active repairs"}
            </Text>
            <Text style={styles.muted}>
              {vehicleFilter
                ? "This vehicle does not have any active or recorded repair jobs yet."
                : "Your repair details will appear here after the shop checks in your vehicle."}
            </Text>
          </View>
        ) : (
          visibleJobs.map((job) => {
            const meta = statusMeta(job.status);
            const currentIdx = WORKFLOW_STEPS.findIndex(
              (s) => s.key === job.status,
            );
            const revisions = job.estimate?.revisions ?? [];
            const latestRev = revisions.length
              ? revisions[revisions.length - 1]
              : null;
            const estimateItems = latestRev?.items ?? job.estimate?.items ?? [];
            const pendingCount = estimateItems.filter(
              (i: any) => !i.decision || i.decision === "pending",
            ).length;
            const approvedCount = estimateItems.filter(
              (i: any) => i.decision === "approved",
            ).length;

            return (
              <View style={styles.card} key={job.id}>
                <View style={styles.top}>
                  <Text style={styles.job}>{job.job_number}</Text>
                  <View style={[styles.badge, { backgroundColor: meta.bg }]}>
                    <Text style={[styles.badgeText, { color: meta.color }]}>
                      {meta.label}
                    </Text>
                  </View>
                </View>

                <Text style={styles.vehicle}>
                  {job.vehicle?.make} {job.vehicle?.model}
                </Text>
                <Text style={styles.muted}>
                  {job.vehicle?.year} · {job.vehicle?.plate_number}
                </Text>

                <View style={styles.concernBox}>
                  <Text style={styles.label}>REPORTED CONCERN</Text>
                  <Text style={styles.complaint}>{job.complaint}</Text>
                </View>

                {job.estimate ? (
                  <View
                    style={[
                      styles.estimateCard,
                      pendingCount > 0 && styles.estimatePending,
                    ]}
                  >
                    <View style={styles.estimateHeader}>
                      <View>
                        <Text style={styles.estimateTitle}>
                          {pendingCount > 0
                            ? "Estimate awaiting your decision"
                            : "Repair estimate"}
                        </Text>
                        <Text style={styles.muted}>
                          v{latestRev?.revision_number || 1} ·{" "}
                          {formatPeso(job.estimate.total_amount)} ·{" "}
                          {approvedCount} approved
                          {pendingCount > 0 ? ` · ${pendingCount} pending` : ""}
                        </Text>
                      </View>
                    </View>
                    <TouchableOpacity
                      style={styles.estimateBtn}
                      onPress={() =>
                        navigation.navigate("EstimateReview", { jobId: job.id })
                      }
                    >
                      <Text style={styles.estimateBtnText}>
                        {pendingCount > 0
                          ? "Review & approve items →"
                          : "View estimate decisions →"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : null}

                <Text style={styles.sectionLabel}>REPAIR TIMELINE</Text>
                <View style={styles.stepper}>
                  {WORKFLOW_STEPS.map((step, index) => {
                    const isDone =
                      currentIdx > index || job.status === "delivered";
                    const isActive =
                      currentIdx === index && job.status !== "delivered";
                    const historyMatch = (job.status_history ?? []).find(
                      (h: any) => h.new_status === step.key,
                    );
                    return (
                      <View key={step.key} style={styles.stepRow}>
                        <View
                          style={[
                            styles.stepDot,
                            isDone && styles.stepDotDone,
                            isActive && styles.stepDotActive,
                          ]}
                        />
                        <View style={styles.stepBody}>
                          <Text
                            style={[
                              styles.stepTitle,
                              (isDone || isActive) && styles.stepTitleOn,
                            ]}
                          >
                            {step.label}
                          </Text>
                          {historyMatch ? (
                            <Text style={styles.stepTime}>
                              {new Date(historyMatch.changed_at).toLocaleString()}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                    );
                  })}
                </View>

                {job.inspection_findings ? (
                  <View style={styles.docBox}>
                    <Text style={styles.label}>
                      INSPECTION FINDINGS (READ-ONLY)
                    </Text>
                    <Text style={styles.docText}>{job.inspection_findings}</Text>
                  </View>
                ) : null}

                {job.work_performed || job.parts_used?.length > 0 ? (
                  <View style={styles.docBox}>
                    <Text style={styles.label}>WORK PERFORMED</Text>
                    {job.work_performed ? (
                      <Text style={styles.docText}>{job.work_performed}</Text>
                    ) : null}
                    {job.parts_used?.length > 0 ? (
                      <Text style={styles.muted}>
                        Parts:{" "}
                        {job.parts_used
                          .map((p: any) => `${p.quantity}× ${p.part_name}`)
                          .join(", ")}
                      </Text>
                    ) : null}
                  </View>
                ) : null}

                <View style={{ marginTop: 12 }}>
                  <Text style={styles.label}>MESSAGES & WORKSHOP UPDATES</Text>
                  {job.notes?.length > 0 ? (
                    job.notes.map((n: any) => {
                      const isCustomerMsg = n.author?.role === "customer";
                      const roleLabel = n.author?.role
                        ? n.author.role.replace(/_/g, " ")
                        : "Workshop";
                      const sender = isCustomerMsg
                        ? "You"
                        : n.author?.name
                          ? `${n.author.name} (${roleLabel})`
                          : "Workshop";
                      return (
                        <View
                          style={[
                            styles.note,
                            isCustomerMsg && styles.noteCustomer,
                          ]}
                          key={n.id}
                        >
                          <Text style={styles.noteSender}>{sender}</Text>
                          <Text style={styles.noteText}>{n.note}</Text>
                          <Text style={styles.muted}>
                            {new Date(n.created_at).toLocaleString()}
                          </Text>
                        </View>
                      );
                    })
                  ) : (
                    <Text style={styles.muted}>
                      No messages yet. Ask your advisor or mechanic for an update below.
                    </Text>
                  )}
                  {!["delivered", "cancelled"].includes(job.status) ? (
                    <View style={styles.chatRow}>
                      <TextInput
                        style={styles.chatInput}
                        value={drafts[job.id] || ""}
                        onChangeText={(text) =>
                          setDrafts((prev) => ({ ...prev, [job.id]: text }))
                        }
                        placeholder="Ask advisor or mechanic for an update..."
                        placeholderTextColor="#94A3B8"
                        multiline
                      />
                      <TouchableOpacity
                        style={[
                          styles.chatSendBtn,
                          (sendingJobId === job.id || !(drafts[job.id] || "").trim()) &&
                            styles.chatSendDisabled,
                        ]}
                        disabled={
                          sendingJobId === job.id || !(drafts[job.id] || "").trim()
                        }
                        onPress={() => sendMessage(job.id)}
                      >
                        {sendingJobId === job.id ? (
                          <ActivityIndicator color="#FFFFFF" size="small" />
                        ) : (
                          <Ionicons name="send" size={16} color="#FFFFFF" />
                        )}
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </View>
              </View>
            );
          })
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SF_COLORS.bg },
  content: { padding: 20, paddingBottom: 76 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: SF_COLORS.bg,
  },
  title: { ...SF_TYPE.screenTitle, color: SF_COLORS.text },
  backRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10 },
  backText: { ...SF_TYPE.buttonSmall, color: SF_COLORS.blue },
  filterBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: SF_COLORS.blueSoft,
    borderRadius: 12,
    padding: 13,
    marginBottom: 14,
  },
  filterTitle: { ...SF_TYPE.caption, color: SF_COLORS.blue, fontFamily: SF_FONTS.bold },
  filterSub: { ...SF_TYPE.secondaryMedium, color: SF_COLORS.text, marginTop: 2 },
  clearFilterBtn: {
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: "#BFDBFE",
  },
  clearFilterText: { ...SF_TYPE.buttonSmall, fontSize: 13, color: SF_COLORS.blue },
  subtitle: {
    ...SF_TYPE.secondary,
    color: SF_COLORS.muted,
    marginTop: 3,
    marginBottom: 16,
  },
  card: {
    backgroundColor: SF_COLORS.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 16,
    marginBottom: 16,
  },
  top: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    columnGap: 8,
    rowGap: 6,
  },
  job: {
    ...SF_TYPE.monoBold,
    color: SF_COLORS.blue,
    flexShrink: 1,
    minWidth: 0,
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexShrink: 0,
  },
  badgeText: { ...SF_TYPE.badge },
  vehicle: {
    ...SF_TYPE.sectionTitle,
    color: SF_COLORS.text,
    marginTop: 12,
  },
  muted: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginTop: 4 },
  concernBox: {
    backgroundColor: "#F8FAFC",
    borderRadius: 10,
    padding: 12,
    marginTop: 12,
  },
  label: {
    ...SF_TYPE.kicker,
    color: SF_COLORS.muted,
  },
  complaint: { ...SF_TYPE.secondary, color: SF_COLORS.text, marginTop: 4 },
  estimateCard: {
    backgroundColor: "#F7FAFF",
    borderColor: "#CBD5E1",
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginTop: 14,
  },
  estimatePending: {
    backgroundColor: "#FFFDF5",
    borderColor: "#F59E0B",
  },
  estimateHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    columnGap: 8,
    rowGap: 6,
  },
  estimateTitle: {
    ...SF_TYPE.cardTitle,
    fontSize: 15,
    color: SF_COLORS.text,
    flexShrink: 1,
    minWidth: 0,
  },
  estimateBtn: {
    backgroundColor: SF_COLORS.blue,
    borderRadius: 8,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 12,
  },
  estimateBtnText: { color: "#fff", ...SF_TYPE.buttonSmall },
  sectionLabel: {
    ...SF_TYPE.kicker,
    color: SF_COLORS.muted,
    marginTop: 16,
    marginBottom: 10,
  },
  stepper: {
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
  docBox: {
    backgroundColor: "#F8FAFC",
    borderRadius: 10,
    padding: 12,
    marginTop: 12,
  },
  docText: { ...SF_TYPE.secondary, color: SF_COLORS.text, marginTop: 4 },
  note: {
    backgroundColor: SF_COLORS.blueSoft,
    padding: 11,
    borderRadius: 8,
    marginTop: 7,
  },
  noteCustomer: {
    backgroundColor: "#EEF2FF",
    borderWidth: 1,
    borderColor: "#C7D2FE",
  },
  noteSender: {
    ...SF_TYPE.caption,
    fontFamily: SF_FONTS.bold,
    color: SF_COLORS.blue,
    marginBottom: 3,
    textTransform: "capitalize",
  },
  noteText: { ...SF_TYPE.secondary, color: SF_COLORS.text },
  chatRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    marginTop: 10,
  },
  chatInput: {
    flex: 1,
    minHeight: 42,
    maxHeight: 96,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: SF_COLORS.text,
    ...SF_TYPE.input,
  },
  chatSendBtn: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: SF_COLORS.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  chatSendDisabled: {
    opacity: 0.45,
  },
  empty: {
    backgroundColor: SF_COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 38,
    alignItems: "center",
  },
  emptyTitle: {
    ...SF_TYPE.sectionTitle,
    color: SF_COLORS.text,
    marginTop: 13,
  },
  retry: {
    color: SF_COLORS.blue,
    ...SF_TYPE.buttonSmall,
    marginTop: 18,
  },
});
