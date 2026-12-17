import {RepairFinding, type Finding} from "../components/RepairFinding";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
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
import { api, client } from "../api";
import { Header } from "./BookServiceScreen";
import { SF_COLORS, SF_FONTS, SF_TYPE, formatPeso, statusMeta } from "../theme";
import { useDialog } from "../components/DialogProvider";

export default function EstimateReviewScreen({ route, navigation }: any) {
  const insets = useSafeAreaInsets();
  const dialog = useDialog();
  const jobId = route.params?.jobId;
  const [job, setJob] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [drafts, setDrafts] = useState<
    Record<string, "approved" | "rejected" | "deferred">
  >({});
  const [askOpen, setAskOpen] = useState(false);
  const [askNote, setAskNote] = useState("");
  const questionAttempt = React.useRef({body: "", clientId: ""});
  const [sendingQuestion, setSendingQuestion] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    try {
      setError("");
      const jobs = await api.getRepairJobs();
      const matched = jobId
        ? jobs.find((item: any) => item.id === jobId)
        : jobs.find((item: any) => item.estimate);
      setJob(matched || null);
      setDrafts({});
      const matchedRevs = matched?.estimate?.revisions ?? [];
      if (matchedRevs.length) {
        // LIFO stack default: newest statement (stack top) & any sent statement expanded; older finalized collapsed
        const newestId = matchedRevs[matchedRevs.length - 1]?.id;
        const initExpanded: Record<string, boolean> = {};
        for (const rev of matchedRevs) {
          initExpanded[rev.id] = rev.id === newestId || rev.status === "sent";
        }
        setExpandedIds(initExpanded);
      } else {
        setExpandedIds({ default: true });
      }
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
  const revisions = useMemo(() => estimate?.revisions ?? [], [estimate?.revisions]);
  const currentRevision = revisions.length
    ? revisions[revisions.length - 1]
    : null;
  const items = useMemo(() => currentRevision?.items ?? estimate?.items ?? [], [currentRevision?.items, estimate?.items]);
  const allItems = useMemo(
    () =>
      revisions.length
        ? revisions.flatMap((rev: any) => rev.items ?? [])
        : (estimate?.items ?? []),
    [revisions, estimate?.items],
  );
  const lifoStatements = useMemo(() => {
    const base = revisions.length
      ? revisions
      : [{ id: "default", revision_number: 1, status: estimate?.status, total_amount: estimate?.total_amount, items }];
    return [...base].reverse();
  }, [revisions, estimate?.status, estimate?.total_amount, items]);

  const allExpanded =
    lifoStatements.length > 0 &&
    lifoStatements.every((rev: any) => Boolean(expandedIds[rev.id]));

  const toggleStatement = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleAllStatements = () => {
    const nextValue = !allExpanded;
    const next: Record<string, boolean> = {};
    for (const rev of lifoStatements) {
      next[rev.id] = nextValue;
    }
    setExpandedIds(next);
  };

  const totals = useMemo(() => {
    let approved = 0;
    let pending = 0;
    let approvedCount = 0;
    let rejectedCount = 0;
    let deferredCount = 0;
    let pendingCount = 0;
    let serverPendingCount = 0;

    for (const item of allItems) {
      const amount = Number(item.quantity || 0) * Number(item.unit_price || 0);
      const serverPending = !item.decision || item.decision === "pending";
      if (serverPending) serverPendingCount += 1;
      const effectiveDecision = serverPending
        ? (drafts[item.id] ?? "pending")
        : item.decision;

      if (effectiveDecision === "approved") {
        approved += amount;
        approvedCount += 1;
      } else if (effectiveDecision === "rejected") {
        rejectedCount += 1;
      } else if (effectiveDecision === "deferred") {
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
      serverPendingCount,
    };
  }, [allItems, drafts]);

  const toggleDraft = (
    itemId: string,
    decision: "approved" | "rejected" | "deferred",
  ) => {
    setDrafts((prev) => {
      if (prev[itemId] === decision) {
        const next = { ...prev };
        delete next[itemId];
        return next;
      }
      return { ...prev, [itemId]: decision };
    });
  };

  const fillRemainingDrafts = (decision: "approved" | "rejected") => {
    const next: Record<string, "approved" | "rejected" | "deferred"> = {
      ...drafts,
    };
    for (const item of items) {
      if (!item.decision || item.decision === "pending") {
        next[item.id] = decision;
      }
    }
    setDrafts(next);
  };

  const sendResponseToAdvisor = () => {
    const pendingItems = items.filter(
      (i: any) => !i.decision || i.decision === "pending",
    );
    const chosenPayload = pendingItems
      .filter((i: any) => Boolean(drafts[i.id]))
      .map((i: any) => ({
        revision_item_id: i.id,
        decision: drafts[i.id],
      }));
    if (chosenPayload.length < pendingItems.length) {
      const remaining = pendingItems.length - chosenPayload.length;
      dialog.alert({
        title: "Finish reviewing items",
        message: `Select Approve, Defer, or Reject for ${remaining} remaining item(s) before sending your response.`,
        tone: "warning",
      });
      return;
    }
    dialog.confirm({
      title: "Send response to advisor?",
      message: `Approved repairs total ${formatPeso(totals.approved)} (${totals.approvedCount} approved, ${totals.deferredCount} deferred, ${totals.rejectedCount} rejected).`,
      confirmLabel: "Send response",
      tone: totals.approvedCount > 0 ? "info" : "danger",
      onConfirm: async () => {
        setSavingId("all");
        try {
          await api.submitEstimateDecisions(job.id, chosenPayload);
          await load();
          dialog.alert({
            title: "Response sent",
            message: "Your estimate decisions have been sent to your service advisor.",
            tone: "success",
          });
        } catch (e: any) {
          dialog.alert({
            title: "Unable to send response",
            message: e?.response?.data?.message || "Please try again.",
            tone: "danger",
          });
        } finally {
          setSavingId(null);
        }
      },
    });
  };

  const sendHoldQuestion = async () => {
    const trimmed = askNote.trim();
    if (!trimmed) {
      dialog.alert({
        title: "Enter a message",
        message: "Write your question or hold request for the advisor.",
        tone: "warning",
      });
      return;
    }
    setSendingQuestion(true);
    try {
      const body = "[HOLD / QUESTION ON ESTIMATE] " + trimmed;
      if (questionAttempt.current.body !== body) {
        questionAttempt.current = {body, clientId: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2)};
      }
      await client.post("/chat/" + job.id + "/ca", questionAttempt.current);
      questionAttempt.current = {body: "", clientId: ""};
      setAskNote("");
      setAskOpen(false);
      dialog.alert({
        title: "Sent to advisor",
        message: "Your question is in Messages under Repair Tracking.",
        tone: "success",
      });
    } catch (e: any) {
      dialog.alert({
        title: "Unable to send message",
        message: e?.response?.data?.message || "Please try again.",
        tone: "danger",
      });
    } finally {
      setSendingQuestion(false);
    }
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
      <View style={[styles.screen, {paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right}]}>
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
    ["awaiting_approval","on_hold","in_progress"].includes(job.status) && estimate.status === "sent";
  const proposedTotal = currentRevision?.total_amount ?? estimate.total_amount;

  return (
    <View style={[styles.screen, {paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right}]}>
      <Header code="ESTIMATE REVIEW" />
      <ScrollView
        showsVerticalScrollIndicator={false}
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

        {lifoStatements.length > 1 ? (
          <View style={styles.lifoToolbar}>
            <Text style={styles.lifoHint}>
              Showing newest first ({lifoStatements.length} statements)
            </Text>
            <TouchableOpacity onPress={toggleAllStatements}>
              <Text style={styles.lifoToggleText}>
                {allExpanded ? "Collapse all" : "Expand all"}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {lifoStatements.map((rev: any, index: number) => {
          const revItems = rev.items ?? [];
          const revMeta = statusMeta(rev.status || "sent");
          const isCurrentRev = !currentRevision || rev.id === currentRevision.id;
          const isOpen = expandedIds[rev.id] ?? index === 0;
          const revSubtotal =
            Number(rev.total_amount || 0) ||
            revItems.reduce(
              (sum: number, item: any) =>
                sum + Number(item.quantity || 0) * Number(item.unit_price || 0),
              0,
            );
          return (
            <View key={rev.id} style={{ marginTop: 14 }}>
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => toggleStatement(rev.id)}
                style={styles.statementDropdownHeader}
              >
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.sectionTitle}>
                    {rev.revision_number === 1
                      ? `Statement #1 · Initial Estimate`
                      : `Statement #${rev.revision_number} · New Proposed Findings`}
                  </Text>
                  <Text style={styles.statementSub}>
                    {revItems.length} item(s) · {formatPeso(revSubtotal)}
                    {index === 0 && lifoStatements.length > 1 ? " · Latest" : ""}
                  </Text>
                </View>
                <View style={styles.statementRight}>
                  <View style={[styles.badge, { backgroundColor: revMeta.bg }]}>
                    <Text style={[styles.badgeText, { color: revMeta.color }]}>
                      {revMeta.label}
                    </Text>
                  </View>
                  <Ionicons
                    name={isOpen ? "chevron-up" : "chevron-down"}
                    size={18}
                    color={SF_COLORS.muted}
                  />
                </View>
              </TouchableOpacity>

              {isOpen && job.additional_findings?.filter((f:Finding)=>f.revision_id===rev.id).map((f:Finding)=><RepairFinding key={f.id} finding={f} jobId={job.id}/>)}
              {isOpen ? revItems.map((item: any) => {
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

                    {isPending && canDecide && isCurrentRev ? (
                      <View style={styles.decisionRow}>
                        {(
                          [
                            ["approved", "Approve"],
                            ["deferred", "Defer"],
                            ["rejected", "Reject"],
                          ] as const
                        ).map(([choice, label]) => {
                          const active = drafts[item.id] === choice;
                          const activeStyle =
                            choice === "approved"
                              ? styles.approveBtnActive
                              : choice === "deferred"
                                ? styles.neutralBtnActive
                                : styles.rejectBtnActive;
                          const baseStyle =
                            choice === "approved"
                              ? styles.approveBtn
                              : choice === "deferred"
                                ? styles.neutralBtn
                                : styles.rejectBtn;
                          const textStyle =
                            choice === "approved"
                              ? active
                                ? styles.approveTextActive
                                : styles.approveText
                              : choice === "deferred"
                                ? active
                                  ? styles.neutralTextActive
                                  : styles.neutralText
                                : active
                                  ? styles.rejectTextActive
                                  : styles.rejectText;
                          return (
                            <TouchableOpacity
                              key={choice}
                              disabled={isBusy}
                              style={[
                                styles.decisionBtn,
                                baseStyle,
                                active && activeStyle,
                              ]}
                              onPress={() => toggleDraft(item.id, choice)}
                            >
                              <Text style={textStyle}>
                                {active ? `${label} ✓` : label}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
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
              }) : null}
            </View>
          );
        })}

        <View style={styles.totalsCard}>
          <Text style={styles.cardLabel}>SUMMARY</Text>
          <View style={styles.totalRow}>
            <Text style={[styles.muted, styles.totalRowLabel]}>
              Approved repairs ({totals.approvedCount})
            </Text>
            <Text style={[styles.totalVal, styles.totalRowValue, { color: SF_COLORS.success }]}>
              {formatPeso(totals.approved)}
            </Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={[styles.muted, styles.totalRowLabel]}>
              Deferred recommendations ({totals.deferredCount})
            </Text>
            <Text style={[styles.muted, styles.totalRowValue]}>Not performed now</Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={[styles.muted, styles.totalRowLabel]}>
              Rejected items ({totals.rejectedCount})
            </Text>
            <Text style={[styles.muted, styles.totalRowValue]}>Excluded</Text>
          </View>
          <View style={styles.grandRow}>
            <Text style={[styles.grandLabel, styles.totalRowLabel]}>
              Full proposed estimate
            </Text>
            <Text style={[styles.grandVal, styles.totalRowValue]}>
              {formatPeso(proposedTotal)}
            </Text>
          </View>
        </View>

        {canDecide && totals.serverPendingCount > 0 ? (
          <View style={styles.bulkActions}>
            <View style={styles.quickFillRow}>
              <TouchableOpacity
                disabled={savingId !== null}
                style={styles.quickFillBtn}
                onPress={() => fillRemainingDrafts("approved")}
              >
                <Text style={styles.quickFillText}>Select approve all</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={savingId !== null}
                style={styles.quickFillBtn}
                onPress={() => fillRemainingDrafts("rejected")}
              >
                <Text style={styles.quickFillDangerText}>Select reject all</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              disabled={savingId !== null || totals.pendingCount > 0}
              style={[
                styles.primary,
                (savingId !== null || totals.pendingCount > 0) &&
                  styles.disabledBtn,
              ]}
              onPress={sendResponseToAdvisor}
            >
              {savingId === "all" ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryText}>
                  {totals.pendingCount > 0
                    ? `Review ${totals.pendingCount} remaining item(s)`
                    : "Send response to advisor →"}
                </Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              disabled={savingId !== null}
              style={styles.secondaryHold}
              onPress={() => setAskOpen((prev) => !prev)}
            >
              <Text style={styles.secondaryHoldText}>
                {askOpen ? "Hide question box" : "Ask advisor / Request hold"}
              </Text>
            </TouchableOpacity>
            {askOpen ? (
              <View style={styles.askBox}>
                <TextInput
                  maxLength={1970}
                  value={askNote}
                  onChangeText={setAskNote}
                  placeholder="Ask about pricing, alternatives, or ask to hold..."
                  placeholderTextColor="#94A3B8"
                  multiline
                  style={styles.askInput}
                />
                <TouchableOpacity
                  disabled={sendingQuestion}
                  style={styles.askSendBtn}
                  onPress={sendHoldQuestion}
                >
                  <Text style={styles.askSendText}>
                    {sendingQuestion ? "Sending..." : "Send message to advisor"}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}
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
    flexWrap: "wrap",
    alignItems: "flex-start",
    justifyContent: "space-between",
    columnGap: 10,
    rowGap: 8,
  },
  title: { ...SF_TYPE.screenTitle, color: SF_COLORS.text },
  subtitle: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginTop: 3 },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexShrink: 0,
  },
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
  },
  lifoToolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 16,
    marginBottom: 2,
  },
  lifoHint: { ...SF_TYPE.caption, color: SF_COLORS.muted },
  lifoToggleText: { ...SF_TYPE.buttonSmall, color: SF_COLORS.blue },
  statementDropdownHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: SF_COLORS.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
  },
  statementSub: { ...SF_TYPE.caption, color: SF_COLORS.muted, marginTop: 2 },
  statementRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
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
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "flex-start",
    columnGap: 10,
    rowGap: 4,
  },
  itemName: { ...SF_TYPE.bodySemiBold, fontFamily: SF_FONTS.bold, color: SF_COLORS.text },
  itemMeta: { ...SF_TYPE.caption, color: SF_COLORS.muted, marginTop: 3 },
  itemPrice: { ...SF_TYPE.monoBold, fontSize: 15, color: SF_COLORS.text, flexShrink: 0 },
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
    maxWidth: "100%",
  },
  sourceText: { ...SF_TYPE.caption, color: SF_COLORS.blue, flexShrink: 1 },
  decisionRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  decisionBtn: {
    flex: 1,
    minHeight: 42,
    paddingHorizontal: 6,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  approveBtn: {
    borderWidth: 1,
    borderColor: "#BFDBFE",
    backgroundColor: SF_COLORS.blueSoft,
  },
  approveBtnActive: { backgroundColor: SF_COLORS.blue, borderColor: SF_COLORS.blue },
  approveText: { color: SF_COLORS.blue, ...SF_TYPE.buttonSmall },
  approveTextActive: { color: "#fff", ...SF_TYPE.buttonSmall },
  neutralBtn: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: "#F8FAFC",
  },
  neutralBtnActive: { backgroundColor: "#475569", borderColor: "#475569" },
  neutralText: { color: SF_COLORS.neutralText, ...SF_TYPE.buttonSmall },
  neutralTextActive: { color: "#fff", ...SF_TYPE.buttonSmall },
  rejectBtn: {
    borderWidth: 1,
    borderColor: "#FECACA",
    backgroundColor: SF_COLORS.dangerSoft,
  },
  rejectBtnActive: { backgroundColor: SF_COLORS.danger, borderColor: SF_COLORS.danger },
  rejectText: { color: SF_COLORS.danger, ...SF_TYPE.buttonSmall },
  rejectTextActive: { color: "#fff", ...SF_TYPE.buttonSmall },
  decidedRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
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
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: 12,
    rowGap: 2,
    marginTop: 8,
  },
  totalRowLabel: {
    flexShrink: 1,
    flexGrow: 1,
    minWidth: 0,
  },
  totalRowValue: {
    flexShrink: 0,
    textAlign: "right",
  },
  totalVal: { ...SF_TYPE.monoBold, fontSize: 14 },
  grandRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: 12,
    rowGap: 4,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: SF_COLORS.border,
  },
  grandLabel: { ...SF_TYPE.label, fontFamily: SF_FONTS.bold, color: SF_COLORS.text },
  grandVal: { fontFamily: SF_FONTS.monoBold, fontSize: 17, lineHeight: 24, color: SF_COLORS.text },
  bulkActions: { marginTop: 14, gap: 10 },
  quickFillRow: { flexDirection: "row", flexWrap:"wrap", gap: 8 },
  quickFillBtn: {
    minWidth: 116,
    flex: 1,
    minHeight: 48,
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  quickFillText: { ...SF_TYPE.caption, fontFamily: SF_FONTS.bold, color: SF_COLORS.blue },
  quickFillDangerText: { ...SF_TYPE.caption, fontFamily: SF_FONTS.bold, color: SF_COLORS.danger },
  disabledBtn: { opacity: 0.5 },
  primary: {
    minHeight: 50,
    padding: 8,
    borderRadius: 10,
    backgroundColor: SF_COLORS.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: "#fff", ...SF_TYPE.button },
  secondaryHold: {
    minHeight: 48,
    padding: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryHoldText: { color: SF_COLORS.text, ...SF_TYPE.buttonSmall },
  askBox: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 12,
    gap: 8,
  },
  askInput: {
    minHeight: 72,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    borderRadius: 8,
    backgroundColor: "#F8FAFC",
    padding: 10,
    textAlignVertical: "top",
    color: SF_COLORS.text,
    ...SF_TYPE.secondary,
  },
  askSendBtn: {
    minHeight: 48,
    padding: 8,
    borderRadius: 8,
    backgroundColor: SF_COLORS.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  askSendText: { color: "#fff", ...SF_TYPE.buttonSmall },
  secondaryDanger: {
    minHeight: 48,
    padding: 8,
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
