import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../api";
import { Header } from "./BookServiceScreen";
import { SF_COLORS, SF_FONTS, SF_TYPE, formatPeso, statusMeta } from "../theme";
import { useDialog } from "../components/DialogProvider";

export default function EstimateReviewScreen({ route, navigation }: any) {
  const dialog = useDialog();
  const jobId = route.params?.jobId;
  const [job, setJob] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      const jobs = await api.getRepairJobs();
      const matched = jobId
        ? jobs.find((item: any) => item.id === jobId)
        : jobs.find((item: any) => item.estimate);
      setJob(matched || null);
    } catch {
      setError("Could not load estimate details.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [jobId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const estimate = job?.estimate;
  const revisions = estimate?.revisions ?? [];
  const currentRevision = revisions.length
    ? revisions[revisions.length - 1]
    : null;
  const items = currentRevision?.items ?? estimate?.items ?? [];

  const totals = useMemo(() => {
    let approved = 0;
    let pending = 0;
    let approvedCount = 0;
    let rejectedCount = 0;
    let deferredCount = 0;
    let pendingCount = 0;

    for (const item of items) {
      const amount = Number(item.quantity || 0) * Number(item.unit_price || 0);
      if (item.decision === "approved") {
        approved += amount;
        approvedCount += 1;
      } else if (item.decision === "rejected") {
        rejectedCount += 1;
      } else if (item.decision === "deferred") {
        deferredCount += 1;
      } else {
        pending += amount;
        pendingCount += 1;
      }
    }
    return {
      approved,
      pending,
      approvedCount,
      rejectedCount,
      deferredCount,
      pendingCount,
    };
  }, [items]);

  const decideItem = (
    item: any,
    decision: "approved" | "rejected" | "deferred",
  ) => {
    const title =
      decision === "approved"
        ? "Approve this repair?"
        : decision === "deferred"
          ? "Defer to a future visit?"
          : "Reject this repair?";
    const body =
      decision === "approved"
        ? "Approved items authorize the workshop to perform this work."
        : decision === "deferred"
          ? "Deferred items will not be performed now and stay saved as recommendations."
          : "Rejected items will not be performed.";

    dialog.confirm({
      title,
      message: body,
      confirmLabel:
        decision === "approved"
          ? "Approve"
          : decision === "deferred"
            ? "Defer"
            : "Reject",
      tone: decision === "rejected" ? "danger" : "info",
      onConfirm: async () => {
        setSavingId(item.id);
        try {
          await api.decideEstimateItem(job.id, item.id, decision);
          await load();
        } catch (e: any) {
          dialog.alert({
            title: "Decision failed",
            message: e?.response?.data?.message || "Please try again.",
            tone: "danger",
          });
        } finally {
          setSavingId(null);
        }
      },
    });
  };

  const decideAll = (decision: "approved" | "rejected") => {
    const pendingItems = items.filter(
      (i: any) => !i.decision || i.decision === "pending",
    );
    const hasPriorDecisions = pendingItems.length < items.length;
    dialog.confirm({
      title:
        decision === "approved"
          ? hasPriorDecisions
            ? "Approve remaining pending items?"
            : "Approve entire estimate?"
          : "Reject entire estimate?",
      message:
        decision === "approved"
          ? hasPriorDecisions
            ? "This approves only the remaining pending items and keeps your earlier item choices."
            : "This approves all items in the current revision so repair scheduling can proceed."
          : "The workshop will not perform any work until a revised estimate is discussed.",
      confirmLabel:
        decision === "approved"
          ? hasPriorDecisions
            ? "Approve pending"
            : "Approve all"
          : "Reject all",
      tone: decision === "rejected" ? "danger" : "info",
      onConfirm: async () => {
        setSavingId("all");
        try {
          if (decision === "approved" && hasPriorDecisions) {
            for (const pendingItem of pendingItems) {
              await api.decideEstimateItem(job.id, pendingItem.id, "approved");
            }
          } else {
            await api.decideEstimate(job.id, decision);
          }
          await load();
        } catch (e: any) {
          dialog.alert({
            title: "Update failed",
            message: e?.response?.data?.message || "Please try again.",
            tone: "danger",
          });
        } finally {
          setSavingId(null);
        }
      },
    });
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={SF_COLORS.blue} size="large" />
      </View>
    );
  }

  if (!job || !estimate) {
    return (
      <View style={styles.screen}>
        <Header code="ESTIMATE REVIEW" />
        <View style={styles.center}>
          <Text style={styles.emptyTitle}>Estimate unavailable</Text>
          <Text style={styles.muted}>
            {error || "No estimate has been prepared for this job yet."}
          </Text>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => navigation.goBack()}
          >
            <Text style={styles.backBtnText}>← Go back</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const estimateMeta = statusMeta(estimate.status);
  const canDecide =
    job.status === "awaiting_approval" && estimate.status === "sent";
  const proposedTotal = currentRevision?.total_amount ?? estimate.total_amount;

  return (
    <View style={styles.screen}>
      <Header code="ESTIMATE REVIEW" />
      <ScrollView
        contentContainerStyle={styles.content}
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
          onPress={() => navigation.goBack()}
          style={styles.backRow}
        >
          <Ionicons name="arrow-back" size={16} color={SF_COLORS.blue} />
          <Text style={styles.backText}>Back to repair tracking</Text>
        </TouchableOpacity>

        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Review your estimate</Text>
            <Text style={styles.subtitle}>
              {job.job_number} · {job.vehicle?.make} {job.vehicle?.model} ·{" "}
              {job.vehicle?.plate_number}
            </Text>
          </View>
          <View style={[styles.badge, { backgroundColor: estimateMeta.bg }]}>
            <Text style={[styles.badgeText, { color: estimateMeta.color }]}>
              v{currentRevision?.revision_number || 1} · {estimateMeta.label}
            </Text>
          </View>
        </View>

        <View style={styles.infoBox}>
          <Text style={styles.infoTitle}>How item approval works</Text>
          <Text style={styles.infoText}>
            Approve only the work you want done. Rejected items will not be performed. Deferred items remain saved as recommendations for a future visit.
          </Text>
        </View>

        {estimate.description ? (
          <View style={styles.summaryCard}>
            <Text style={styles.cardLabel}>ADVISOR SUMMARY</Text>
            <Text style={styles.summaryDesc}>{estimate.description}</Text>
          </View>
        ) : null}

        <Text style={styles.sectionTitle}>
          Proposed items ({items.length})
        </Text>

        {items.map((item: any) => {
          const lineTotal =
            Number(item.quantity || 0) * Number(item.unit_price || 0);
          const itemMeta = statusMeta(item.decision || "pending");
          const isPending = !item.decision || item.decision === "pending";
          const isBusy = savingId === item.id || savingId === "all";

          return (
            <View key={item.id} style={styles.itemCard}>
              <View style={styles.itemTop}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.itemName}>{item.description}</Text>
                  <Text style={styles.itemMeta}>
                    {item.item_type === "labor" ? "Catalog labor" : "Catalog part"}{" "}
                    · Qty {item.quantity} × {formatPeso(item.unit_price)}
                  </Text>
                </View>
                <Text style={styles.itemPrice}>{formatPeso(lineTotal)}</Text>
              </View>

              <View style={styles.sourcePill}>
                <Ionicons
                  name="link-outline"
                  size={12}
                  color={SF_COLORS.blue}
                />
                <Text style={styles.sourceText}>
                  {item.source_label || "Documented requirement"}
                </Text>
              </View>

              {isPending && canDecide ? (
                <View style={styles.decisionRow}>
                  <TouchableOpacity
                    disabled={isBusy}
                    style={[styles.decisionBtn, styles.approveBtn]}
                    onPress={() => decideItem(item, "approved")}
                  >
                    <Text style={styles.approveText}>Approve</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    disabled={isBusy}
                    style={[styles.decisionBtn, styles.neutralBtn]}
                    onPress={() => decideItem(item, "deferred")}
                  >
                    <Text style={styles.neutralText}>Defer</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    disabled={isBusy}
                    style={[styles.decisionBtn, styles.rejectBtn]}
                    onPress={() => decideItem(item, "rejected")}
                  >
                    <Text style={styles.rejectText}>Reject</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.decidedRow}>
                  <View
                    style={[styles.badge, { backgroundColor: itemMeta.bg }]}
                  >
                    <Text style={[styles.badgeText, { color: itemMeta.color }]}>
                      {item.decision === "approved" &&
                      (currentRevision?.revision_number || 1) > 1 &&
                      item.decision_at &&
                      currentRevision?.created_at &&
                      new Date(item.decision_at).getTime() <
                        new Date(currentRevision.created_at).getTime()
                        ? "Approved earlier (locked)"
                        : itemMeta.label}
                    </Text>
                  </View>
                  {item.decision_at ? (
                    <Text style={styles.muted}>
                      {new Date(item.decision_at).toLocaleString()}
                    </Text>
                  ) : null}
                </View>
              )}
            </View>
          );
        })}

        <View style={styles.totalsCard}>
          <Text style={styles.cardLabel}>DECISION SUMMARY</Text>
          <View style={styles.totalRow}>
            <Text style={styles.muted}>
              Approved repairs ({totals.approvedCount})
            </Text>
            <Text style={[styles.totalVal, { color: SF_COLORS.success }]}>
              {formatPeso(totals.approved)}
            </Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={styles.muted}>
              Deferred recommendations ({totals.deferredCount})
            </Text>
            <Text style={styles.muted}>Not performed now</Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={styles.muted}>
              Rejected items ({totals.rejectedCount})
            </Text>
            <Text style={styles.muted}>Excluded</Text>
          </View>
          <View style={styles.grandRow}>
            <Text style={styles.grandLabel}>Full proposed estimate</Text>
            <Text style={styles.grandVal}>
              {formatPeso(proposedTotal)}
            </Text>
          </View>
        </View>

        {canDecide && totals.pendingCount > 0 ? (
          <View style={styles.bulkActions}>
            <TouchableOpacity
              disabled={savingId !== null}
              style={styles.primary}
              onPress={() => decideAll("approved")}
            >
              <Text style={styles.primaryText}>Approve all pending items</Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={savingId !== null}
              style={styles.secondaryDanger}
              onPress={() => decideAll("rejected")}
            >
              <Text style={styles.secondaryDangerText}>Reject entire estimate</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {revisions.length > 1 ? (
          <View style={styles.revisionCard}>
            <Text style={styles.cardLabel}>REVISION HISTORY</Text>
            {revisions.map((rev: any) => (
              <Text key={rev.id} style={styles.revisionLine}>
                Revision {rev.revision_number} · {formatPeso(rev.total_amount)}{" "}
                · {rev.status}
              </Text>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SF_COLORS.bg },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: SF_COLORS.bg,
  },
  content: { padding: 20, paddingBottom: 76 },
  backRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 12 },
  backText: { color: SF_COLORS.blue, ...SF_TYPE.buttonSmall },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  title: { ...SF_TYPE.screenTitle, color: SF_COLORS.text },
  subtitle: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginTop: 3 },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  badgeText: { ...SF_TYPE.badge },
  infoBox: {
    backgroundColor: SF_COLORS.blueSoft,
    borderRadius: 12,
    padding: 14,
    marginTop: 14,
  },
  infoTitle: { ...SF_TYPE.label, fontFamily: SF_FONTS.bold, color: SF_COLORS.blue },
  infoText: {
    ...SF_TYPE.secondary,
    color: SF_COLORS.text,
    marginTop: 4,
  },
  summaryCard: {
    backgroundColor: SF_COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 15,
    marginTop: 12,
  },
  cardLabel: {
    ...SF_TYPE.kicker,
    color: SF_COLORS.muted,
  },
  summaryDesc: {
    ...SF_TYPE.secondary,
    color: SF_COLORS.text,
    marginTop: 6,
  },
  sectionTitle: {
    ...SF_TYPE.cardTitle,
    color: SF_COLORS.text,
    marginTop: 18,
    marginBottom: 10,
  },
  itemCard: {
    backgroundColor: SF_COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 15,
    marginBottom: 10,
  },
  itemTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  itemName: { ...SF_TYPE.bodySemiBold, fontFamily: SF_FONTS.bold, color: SF_COLORS.text },
  itemMeta: { ...SF_TYPE.caption, color: SF_COLORS.muted, marginTop: 3 },
  itemPrice: { ...SF_TYPE.monoBold, fontSize: 15, color: SF_COLORS.text },
  sourcePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#F8FAFC",
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
    marginTop: 8,
    alignSelf: "flex-start",
  },
  sourceText: { ...SF_TYPE.caption, color: SF_COLORS.blue },
  decisionRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  decisionBtn: {
    flex: 1,
    height: 42,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  approveBtn: { backgroundColor: SF_COLORS.blue },
  approveText: { color: "#fff", ...SF_TYPE.buttonSmall },
  neutralBtn: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: "#F8FAFC",
  },
  neutralText: { color: SF_COLORS.neutralText, ...SF_TYPE.buttonSmall },
  rejectBtn: {
    borderWidth: 1,
    borderColor: "#FECACA",
    backgroundColor: SF_COLORS.dangerSoft,
  },
  rejectText: { color: SF_COLORS.danger, ...SF_TYPE.buttonSmall },
  decidedRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  muted: { ...SF_TYPE.secondary, color: SF_COLORS.muted },
  totalsCard: {
    backgroundColor: SF_COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 16,
    marginTop: 10,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 8,
  },
  totalVal: { ...SF_TYPE.monoBold, fontSize: 14 },
  grandRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: SF_COLORS.border,
  },
  grandLabel: { ...SF_TYPE.label, fontFamily: SF_FONTS.bold, color: SF_COLORS.text },
  grandVal: { fontFamily: SF_FONTS.monoBold, fontSize: 17, lineHeight: 24, color: SF_COLORS.text },
  bulkActions: { marginTop: 14, gap: 10 },
  primary: {
    height: 50,
    borderRadius: 10,
    backgroundColor: SF_COLORS.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: "#fff", ...SF_TYPE.button },
  secondaryDanger: {
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#FECACA",
    backgroundColor: "#FFF",
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryDangerText: { color: SF_COLORS.danger, ...SF_TYPE.buttonSmall },
  revisionCard: {
    backgroundColor: "#EEF4FF",
    borderRadius: 12,
    padding: 14,
    marginTop: 14,
  },
  revisionLine: { ...SF_TYPE.secondary, color: SF_COLORS.text, marginTop: 6 },
  emptyTitle: { ...SF_TYPE.sectionTitle, color: SF_COLORS.text, marginBottom: 6 },
  backBtn: {
    marginTop: 16,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 8,
    backgroundColor: SF_COLORS.blue,
  },
  backBtnText: { color: "#fff", ...SF_TYPE.buttonSmall },
});
