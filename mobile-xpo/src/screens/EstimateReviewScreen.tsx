import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { SF_COLORS, formatPeso, statusMeta } from "../theme";

export default function EstimateReviewScreen({ route, navigation }: any) {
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

    Alert.alert(title, body, [
      { text: "Cancel", style: "cancel" },
      {
        text:
          decision === "approved"
            ? "Approve"
            : decision === "deferred"
              ? "Defer"
              : "Reject",
        style: decision === "rejected" ? "destructive" : "default",
        onPress: async () => {
          setSavingId(item.id);
          try {
            await api.decideEstimateItem(job.id, item.id, decision);
            await load();
          } catch (e: any) {
            Alert.alert(
              "Decision failed",
              e?.response?.data?.message || "Please try again.",
            );
          } finally {
            setSavingId(null);
          }
        },
      },
    ]);
  };

  const decideAll = (decision: "approved" | "rejected") => {
    Alert.alert(
      decision === "approved"
        ? "Approve entire estimate?"
        : "Reject entire estimate?",
      decision === "approved"
        ? "This approves all items in the current revision so repair scheduling can proceed."
        : "The workshop will not perform any work until a revised estimate is discussed.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: decision === "approved" ? "Approve all" : "Reject all",
          style: decision === "rejected" ? "destructive" : "default",
          onPress: async () => {
            setSavingId("all");
            try {
              await api.decideEstimate(job.id, decision);
              await load();
            } catch (e: any) {
              Alert.alert(
                "Update failed",
                e?.response?.data?.message || "Please try again.",
              );
            } finally {
              setSavingId(null);
            }
          },
        },
      ],
    );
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
        <Header code="CUSTOMER / C11" />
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

  return (
    <View style={styles.screen}>
      <Header code="CUSTOMER / C11" />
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

              {isPending ? (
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
                      {itemMeta.label}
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
              {formatPeso(estimate.total_amount)}
            </Text>
          </View>
        </View>

        {estimate.status === "sent" && totals.pendingCount > 0 ? (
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
  content: { padding: 20, paddingBottom: 42 },
  backRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 12 },
  backText: { color: SF_COLORS.blue, fontSize: 12, fontWeight: "700" },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  title: { fontSize: 24, fontWeight: "700", color: SF_COLORS.text },
  subtitle: { fontSize: 12, color: SF_COLORS.muted, marginTop: 3 },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  badgeText: { fontSize: 11, fontWeight: "700" },
  infoBox: {
    backgroundColor: SF_COLORS.blueSoft,
    borderRadius: 12,
    padding: 13,
    marginTop: 14,
  },
  infoTitle: { fontSize: 12, fontWeight: "700", color: SF_COLORS.blue },
  infoText: {
    fontSize: 11,
    color: SF_COLORS.text,
    marginTop: 4,
    lineHeight: 16,
  },
  summaryCard: {
    backgroundColor: SF_COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 14,
    marginTop: 12,
  },
  cardLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: SF_COLORS.muted,
    letterSpacing: 0.8,
  },
  summaryDesc: {
    fontSize: 13,
    color: SF_COLORS.text,
    marginTop: 6,
    lineHeight: 18,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: SF_COLORS.text,
    marginTop: 18,
    marginBottom: 10,
  },
  itemCard: {
    backgroundColor: SF_COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 14,
    marginBottom: 10,
  },
  itemTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  itemName: { fontSize: 14, fontWeight: "700", color: SF_COLORS.text },
  itemMeta: { fontSize: 11, color: SF_COLORS.muted, marginTop: 3 },
  itemPrice: { fontSize: 14, fontWeight: "700", color: SF_COLORS.text },
  sourcePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#F8FAFC",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginTop: 8,
    alignSelf: "flex-start",
  },
  sourceText: { fontSize: 11, color: SF_COLORS.blue, fontWeight: "600" },
  decisionRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  decisionBtn: {
    flex: 1,
    height: 38,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  approveBtn: { backgroundColor: SF_COLORS.blue },
  approveText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  neutralBtn: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: "#F8FAFC",
  },
  neutralText: { color: SF_COLORS.neutralText, fontSize: 12, fontWeight: "700" },
  rejectBtn: {
    borderWidth: 1,
    borderColor: "#FECACA",
    backgroundColor: SF_COLORS.dangerSoft,
  },
  rejectText: { color: SF_COLORS.danger, fontSize: 12, fontWeight: "700" },
  decidedRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  muted: { fontSize: 11, color: SF_COLORS.muted },
  totalsCard: {
    backgroundColor: SF_COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 15,
    marginTop: 10,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 8,
  },
  totalVal: { fontSize: 13, fontWeight: "700" },
  grandRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: SF_COLORS.border,
  },
  grandLabel: { fontSize: 13, fontWeight: "700", color: SF_COLORS.text },
  grandVal: { fontSize: 16, fontWeight: "700", color: SF_COLORS.text },
  bulkActions: { marginTop: 14, gap: 10 },
  primary: {
    height: 48,
    borderRadius: 10,
    backgroundColor: SF_COLORS.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  secondaryDanger: {
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#FECACA",
    backgroundColor: "#FFF",
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryDangerText: { color: SF_COLORS.danger, fontWeight: "700", fontSize: 13 },
  revisionCard: {
    backgroundColor: "#EEF4FF",
    borderRadius: 12,
    padding: 14,
    marginTop: 14,
  },
  revisionLine: { fontSize: 11, color: SF_COLORS.text, marginTop: 6 },
  emptyTitle: { fontSize: 18, fontWeight: "700", color: SF_COLORS.text, marginBottom: 6 },
  backBtn: {
    marginTop: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: SF_COLORS.blue,
  },
  backBtnText: { color: "#fff", fontWeight: "700", fontSize: 13 },
});
