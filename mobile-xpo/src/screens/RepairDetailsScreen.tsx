import VehiclePhoto from "../components/VehiclePhoto";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  StatusBar,
  useWindowDimensions,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import RepairTimeline from "../components/RepairTimeline";
import { client } from "../api";
import { Header } from "./BookServiceScreen";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import JobChat from "../components/JobChat";
import { SF_COLORS, SF_FONTS, SF_TYPE, formatPeso, statusMeta } from "../theme";

export default function RepairDetailsScreen({ navigation, route }: any) {
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 370 || fontScale > 1.2;
  const focused = useIsFocused();
  const jobId: string = route.params.jobId;
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(false);
      const { data } = await client.get("/repair-jobs/me/" + jobId);
      setJobs(data ? [data] : []);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [jobId]);

  useFocusEffect(
    useCallback(() => {
      void load();
      const poll = setInterval(() => {
        void load();
      }, 10_000);
      return () => clearInterval(poll);
    }, [load]),
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={SF_COLORS.blue} size="large" />
      </View>
    );
  }

  if (error && !jobs.length) {
    return (
      <View style={styles.center}>
        <Ionicons name="cloud-offline-outline" size={46} color="#94A3B8" />
        <Text style={styles.emptyTitle}>Cannot reach ShopFlow</Text>
        <Text style={styles.muted}>
          Check your internet connection and try again.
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

  const visibleJobs = jobs.filter((job) => job.id === jobId);

  return (
    <View
      style={[
        styles.screen,
        {
          paddingLeft: insets.left,
          paddingRight: insets.right,
          paddingBottom: insets.bottom,
        },
      ]}
    >
      {focused && <StatusBar barStyle="dark-content" />}
      <Header code="REPAIR DETAILS" />
      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: compact ? 12 : 20,
            // Let the last repair section scroll clear of the floating chat button.
            paddingBottom: 82,
          },
        ]}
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
        <View style={styles.backRow}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={styles.backButton}
            onPress={() => navigation.goBack()}
          >
            <Ionicons name="arrow-back" size={22} color={SF_COLORS.blue} />
          </TouchableOpacity>
          <Text style={styles.title}>Repair details</Text>
        </View>
        {error && (
          <Text style={styles.muted}>
            Showing the last update. Pull down to retry.
          </Text>
        )}
        {visibleJobs.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="construct-outline" size={42} color="#94A3B8" />
            <Text style={styles.emptyTitle}>Repair unavailable</Text>
            <Text style={styles.muted}>
              Check the selected repair or return to the list.
            </Text>
          </View>
        ) : (
          visibleJobs.map((job) => {
            const meta = statusMeta(job.status);
            const revisions = job.estimate?.revisions ?? [];
            const latestRev = revisions.length
              ? revisions[revisions.length - 1]
              : null;
            const estimateItems = revisions.length
              ? revisions.flatMap((revision: any) => revision.items ?? [])
              : (job.estimate?.items ?? []);
            const approvedValue = estimateItems.reduce(
              (sum: number, item: any) =>
                item.decision === "approved"
                  ? sum + Number(item.quantity) * Number(item.unit_price)
                  : sum,
              0,
            );
            const pendingCount = estimateItems.filter(
              (i: any) => !i.decision || i.decision === "pending",
            ).length;
            const needsDecision =
              ["awaiting_approval","on_hold","in_progress"].includes(job.status) &&
              job.estimate?.status === "sent" &&
              pendingCount > 0;
            const approvedCount = estimateItems.filter(
              (i: any) => i.decision === "approved",
            ).length;

            return (
              <View
                style={[styles.card, compact && { padding: 12 }]}
                key={job.id}
              >
                <View style={styles.top}>
                  <Text style={styles.job}>{job.job_number}</Text>
                  <View style={[styles.badge, { backgroundColor: meta.bg }]}>
                    <Text style={[styles.badgeText, { color: meta.color }]}>
                      {job.status === "awaiting_approval" &&
                      !pendingCount &&
                      approvedCount > 0
                        ? "Awaiting assignment"
                        : meta.label}
                    </Text>
                  </View>
                </View>

                <VehiclePhoto vehicle={job.vehicle} wide/>
                <Text style={styles.vehicle}>
                  {job.vehicle?.make} {job.vehicle?.model}
                </Text>
                <Text style={styles.muted}>
                  {job.vehicle?.year} · {job.vehicle?.plate_number}
                </Text>

                {job.appointment?.service?.name && (
                  <Text style={styles.muted}>
                    {job.appointment.service.name}
                  </Text>
                )}
                {job.delivered_at && (
                  <Text style={styles.muted}>
                    Delivered{" "}
                    {new Date(job.delivered_at).toLocaleString("en-PH", {
                      timeZone: "Asia/Manila",
                    })}
                  </Text>
                )}
                {job.status === "delivered" && (
                  <TouchableOpacity
                    accessibilityRole="button"
                    style={styles.receiptBtn}
                    onPress={() =>
                      navigation.navigate("ServiceReceipt", {
                        jobId: job.id,
                        job,
                      })
                    }
                  >
                    <Ionicons
                      name="receipt-outline"
                      size={18}
                      color={SF_COLORS.success}
                    />
                    <Text style={styles.receiptBtnText}>
                      View Service Receipt →
                    </Text>
                  </TouchableOpacity>
                )}
                <View style={styles.concernBox}>
                  <Text style={styles.label}>REPORTED CONCERN</Text>
                  <Text style={styles.complaint}>{job.complaint}</Text>
                </View>

                {job.estimate ? (
                  <View
                    style={[
                      styles.estimateCard,
                      needsDecision && styles.estimatePending,
                    ]}
                  >
                    <View style={styles.estimateHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.estimateTitle}>
                          {needsDecision
                            ? "Estimate awaiting your decision"
                            : "Repair estimate"}
                        </Text>
                        <Text style={styles.muted}>
                          v{latestRev?.revision_number || 1} ·{" "}
                          {formatPeso(approvedValue)} authorized ·{" "}
                          {approvedCount} approved
                          {needsDecision ? ` · ${pendingCount} pending` : ""}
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
                        {needsDecision
                          ? "Review & approve items →"
                          : "View estimate decisions →"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : null}

                {job.completion_source &&
                  job.completion_source !== "closed" && (
                    <View style={styles.docBox}>
                      <Text style={styles.label}>
                        ESTIMATED COMPLETION / MANILA TIME
                      </Text>
                      <Text style={styles.docText}>
                        {job.completion_source==="review"?"Completion time under review":job.estimated_completion_at
                          ? new Date(
                              job.estimated_completion_at,
                            ).toLocaleString("en-PH", {
                              timeZone: "Asia/Manila",
                              dateStyle: "medium",
                              timeStyle: "short",
                            })
                          : job.status === "on_hold"
                            ? "Paused until work resumes"
                            : "Waiting for the advisor to confirm a time"}
                      </Text>
                      <Text style={styles.muted}>
                        {job.previous_eta && job.previous_eta!==job.estimated_completion_at ? "Previous estimate: "+new Date(job.previous_eta).toLocaleString("en-PH",{timeZone:"Asia/Manila"})+". ":""}
                        {job.completion_source==="review"?"Your advisor will confirm the updated time.":job.estimated_completion_at &&
                        new Date(job.estimated_completion_at) < new Date()
                          ? "This estimate has passed. Please check with the workshop."
                          : "Timing may change. Wait for the pickup notification before collecting your vehicle."}
                      </Text>
                    </View>
                  )}
                <RepairTimeline
                  status={job.status}
                  history={job.status_history}
                />

                {job.inspection_findings ? (
                  <View style={styles.docBox}>
                    <Text style={styles.label}>
                      INSPECTION FINDINGS (READ-ONLY)
                    </Text>
                    <Text style={styles.docText}>
                      {job.inspection_findings}
                    </Text>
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

                {!!job.notes?.length && (
                  <View style={{ marginTop: 12 }}>
                    <Text style={styles.label}>
                      WORKSHOP UPDATES AND EARLIER MESSAGES
                    </Text>
                    {job.notes.map((n: any) => {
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
                    })}
                  </View>
                )}
              </View>
            );
          })
        )}
      </ScrollView>
      {focused && (
        <JobChat
          bottomInset={insets.bottom}
          jobIds={visibleJobs.map((job) => job.id)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SF_COLORS.bg },
  content: { width: "100%", maxWidth: 760, alignSelf: "center", paddingTop: 8 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: SF_COLORS.bg,
  },
  title: { ...SF_TYPE.screenTitle, color: SF_COLORS.text, flex: 1 },
  backRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginLeft: -8,
    marginBottom: 6,
  },
  backButton: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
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
    maxWidth: "100%",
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
  receiptBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: SF_COLORS.successSoft,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    borderRadius: 10,
    minHeight: 46,
    paddingHorizontal: 14,
    marginTop: 12,
  },
  receiptBtnText: {
    ...SF_TYPE.buttonSmall,
    color: SF_COLORS.success,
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
    minHeight: 48,
    padding: 10,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 12,
  },
  estimateBtnText: {
    textAlign: "center",
    color: "#fff",
    ...SF_TYPE.buttonSmall,
  },
  sectionLabel: {
    ...SF_TYPE.kicker,
    color: SF_COLORS.muted,
    marginTop: 16,
    marginBottom: 10,
  },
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
