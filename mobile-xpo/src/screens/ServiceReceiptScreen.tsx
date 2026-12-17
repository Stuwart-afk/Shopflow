import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { client } from "../api";
import { SF_COLORS, SF_FONTS, SF_TYPE, formatPeso } from "../theme";

const VERIFICATION_LABELS: Record<string, string> = {
  government_id_sighted: "Government ID sighted",
  customer_account_match: "Customer account match",
  pickup_authorization: "Pickup authorization",
  other: "Other verified method",
};

const RECIPIENT_LABELS: Record<string, string> = {
  registered_customer: "Registered customer",
  authorized_representative: "Authorized representative",
};

type ReceiptLineItem = {
  id: string;
  stmt: string;
  type: "Part" | "Labor";
  description: string;
  qty: number;
  unitPrice: number;
  total: number;
  decision: string;
};

function collectEstimateItems(job: any): {
  approvedItems: ReceiptLineItem[];
  otherItems: ReceiptLineItem[];
  laborTotal: number;
  partsTotal: number;
  grandTotal: number;
} {
  const revisions: any[] = job?.estimate?.revisions || [];
  const allRows: ReceiptLineItem[] = [];

  if (revisions.length > 0) {
    for (const rev of revisions) {
      for (const item of rev.items || []) {
        const qty = Number(item.quantity || 0);
        const unitPrice = Number(item.unit_price || 0);
        allRows.push({
          id: `${rev.id || rev.revision_number}-${item.id || item.description}`,
          stmt: `#${rev.revision_number}`,
          type: item.item_type === "part" ? "Part" : "Labor",
          description: item.description,
          qty,
          unitPrice,
          total: qty * unitPrice,
          decision: item.decision || "pending",
        });
      }
    }
  } else if ((job?.estimate?.items || []).length > 0) {
    for (const item of job?.estimate?.items || []) {
      const qty = Number(item.quantity || 0);
      const unitPrice = Number(item.unit_price || 0);
      allRows.push({
        id: item.id || item.description,
        stmt: "#1",
        type: item.item_type === "part" ? "Part" : "Labor",
        description: item.description,
        qty,
        unitPrice,
        total: qty * unitPrice,
        decision: item.decision || "pending",
      });
    }
  } else if (job?.recommendations) {
    const groups: [string, any[]][] = [
      ["approved", job.recommendations.approved ?? []],
      ["rejected", job.recommendations.rejected ?? []],
      ["deferred", job.recommendations.deferred ?? []],
    ];
    for (const [decision, list] of groups) {
      for (const item of list) {
        const qty = Number(item.quantity || 0);
        const unitPrice = Number(item.unit_price || 0);
        allRows.push({
          id: item.id || `${decision}-${item.description}`,
          stmt: `#${item.statement_number || 1}`,
          type: item.item_type === "part" ? "Part" : "Labor",
          description: item.description,
          qty,
          unitPrice,
          total: qty * unitPrice,
          decision,
        });
      }
    }
  }

  const approvedItems = allRows.filter((row) => row.decision === "approved");
  const otherItems = allRows.filter(
    (row) => row.decision === "rejected" || row.decision === "deferred",
  );
  const laborTotal = approvedItems
    .filter((row) => row.type === "Labor")
    .reduce((sum, row) => sum + row.total, 0);
  const partsTotal = approvedItems
    .filter((row) => row.type === "Part")
    .reduce((sum, row) => sum + row.total, 0);

  return {
    approvedItems,
    otherItems,
    laborTotal,
    partsTotal,
    grandTotal: laborTotal + partsTotal,
  };
}

export default function ServiceReceiptScreen({ navigation, route }: any) {
  const insets = useSafeAreaInsets();
  const initialJob = route?.params?.job ?? null;
  const jobId: string | undefined = route?.params?.jobId || initialJob?.id;

  const [job, setJob] = useState<any>(initialJob);
  const hasJobRef = useRef(Boolean(initialJob));
  const [loading, setLoading] = useState(!initialJob);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [showOtherItems, setShowOtherItems] = useState(false);

  const load = useCallback(async () => {
    if (!jobId) {
      setLoading(false);
      setError(true);
      return;
    }
    try {
      setError(false);
      const { data } = await client.get("/repair-jobs/me/" + jobId);
      if (data) {
        hasJobRef.current = true;
        setJob(data);
      }
    } catch {
      if (!hasJobRef.current) setError(true);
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

  const summary = useMemo(() => collectEstimateItems(job), [job]);

  const releaseDateSource =
    job?.delivery?.delivered_at || job?.delivered_at || job?.updated_at;
  const releaseDateLabel = releaseDateSource
    ? new Date(releaseDateSource).toLocaleString("en-PH", {
        timeZone: "Asia/Manila",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";

  const vehicleLabel = job?.vehicle
    ? `${job.vehicle.year || ""} ${job.vehicle.make || ""} ${job.vehicle.model || ""}`.trim()
    : "Vehicle";

  const customerName =
    job?.appointment?.customer?.user?.name || "Registered Customer";
  const delivery = job?.delivery;
  const recipientName = delivery?.recipient_name || customerName;
  const recipientTypeRaw = delivery?.recipient_type || "registered_customer";
  const recipientRel = delivery?.recipient_relationship;
  const recipientTypeLabel =
    RECIPIENT_LABELS[recipientTypeRaw] || recipientTypeRaw;
  const recipientDisplay = recipientRel
    ? `${recipientName} (${recipientTypeLabel} · ${recipientRel})`
    : `${recipientName} (${recipientTypeLabel})`;

  const verificationRaw = delivery?.identity_verification_method;
  const verificationLabel = verificationRaw
    ? VERIFICATION_LABELS[verificationRaw] ||
      String(verificationRaw).replaceAll("_", " ")
    : "Verified at counter";

  const advisorName = delivery?.advisor?.name || "Service Advisor";
  const mechanicName = job?.assigned_mechanic?.name || "Assigned Mechanic";
  const workPerformed = job?.work_performed || job?.completed_work;
  const qc = job?.quality_inspections?.[0];
  const qcDisplay = qc
    ? `Passed · ${qc.inspector?.name || "Inspector"}`
    : job?.final_quality_result || "Passed";

  const shareReceipt = async () => {
    if (!job) return;
    const itemLines = summary.approvedItems.length
      ? summary.approvedItems.map(
          (item) =>
            `- [${item.stmt} ${item.type}] ${item.description} (${item.qty} × ${formatPeso(item.unitPrice)}) = ${formatPeso(item.total)}`,
        )
      : ["- No itemized estimate lines recorded."];

    const lines = [
      `SHOPFLOW AUTO SERVICE — SERVICE RECEIPT`,
      `Job: ${job.job_number}`,
      `Released: ${releaseDateLabel}`,
      `Vehicle: ${vehicleLabel}${job.vehicle?.plate_number ? ` (${job.vehicle.plate_number})` : ""}`,
      `Released to: ${recipientDisplay}`,
      `Verified via: ${verificationLabel}`,
      `Advisor: ${advisorName} · Mechanic: ${mechanicName}`,
      `Final QC: ${qcDisplay}`,
      ``,
      `APPROVED WORK & PARTS:`,
      ...itemLines,
      ``,
      `Labor Subtotal: ${formatPeso(summary.laborTotal)}`,
      `Parts Subtotal: ${formatPeso(summary.partsTotal)}`,
      `AUTHORIZED TOTAL: ${formatPeso(summary.grandTotal)}`,
      ``,
      `Work Performed: ${workPerformed || "Completed all approved repair items."}`,
      ``,
      `Thank you for trusting ShopFlow Auto Service!`,
    ];

    try {
      await Share.share({
        title: `ShopFlow Receipt ${job.job_number}`,
        message: lines.join("\n"),
      });
    } catch {
      // User dismissed share sheet
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={SF_COLORS.blue} size="large" />
      </View>
    );
  }

  if (error || !job) {
    return (
      <View style={styles.center}>
        <Ionicons name="receipt-outline" size={46} color="#94A3B8" />
        <Text style={styles.emptyTitle}>Receipt unavailable</Text>
        <Text style={styles.mutedCenter}>
          {jobId
            ? "Could not load this service receipt. Check your connection and try again."
            : "No repair job was selected."}
        </Text>
        {jobId ? (
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => {
              setLoading(true);
              void load();
            }}
          >
            <Text style={styles.retryText}>Tap to retry</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={styles.secondaryBtn}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.secondaryBtnText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      <View
        style={[
          styles.topBar,
          { paddingTop: Math.max(insets.top + 8, 24) },
        ]}
      >
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => navigation.goBack()}
          style={styles.iconBtn}
        >
          <Ionicons name="arrow-back" size={22} color={SF_COLORS.text} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Service Receipt</Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Share receipt"
          onPress={() => void shareReceipt()}
          style={styles.iconBtn}
        >
          <Ionicons name="share-outline" size={22} color={SF_COLORS.blue} />
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom + 28, 36) },
        ]}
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
        {/* Main Paper-Style Receipt Card */}
        <View style={styles.card}>
          <View style={styles.heroCenter}>
            <View style={styles.checkCircle}>
              <Ionicons
                name="checkmark"
                size={26}
                color={SF_COLORS.success}
              />
            </View>
            <View style={styles.releasedPill}>
              <Text style={styles.releasedPillText}>VEHICLE RELEASED</Text>
            </View>
            <Text style={styles.shopTitle}>ShopFlow Auto Service</Text>
            <Text style={styles.jobMeta}>
              <Text style={styles.jobNumber}>{job.job_number}</Text>
              {" · "}
              {releaseDateLabel}
            </Text>

            <View style={styles.totalHeroBox}>
              <Text style={styles.overline}>AUTHORIZED TOTAL</Text>
              <Text style={styles.totalHeroAmount}>
                {formatPeso(summary.grandTotal)}
              </Text>
              <Text style={styles.totalCaption}>
                Approved estimate summary · settled at shop counter
              </Text>
            </View>
          </View>

          <View style={styles.dashedDivider} />

          <Text style={styles.sectionLabel}>VEHICLE</Text>
          <View style={styles.vehicleRow}>
            <Text style={styles.vehicleTitle}>{vehicleLabel}</Text>
            {job.vehicle?.plate_number ? (
              <View style={styles.platePill}>
                <Text style={styles.platePillText}>
                  {job.vehicle.plate_number}
                </Text>
              </View>
            ) : null}
          </View>
          {typeof job.odometer_reading === "number" ? (
            <Text style={styles.muted}>
              Odometer: {job.odometer_reading.toLocaleString("en-PH")} km
            </Text>
          ) : null}

          <Text style={[styles.sectionLabel, { marginTop: 18 }]}>
            RELEASE & HANDOFF
          </Text>
          <DetailRow label="Released to" value={recipientDisplay} />
          <DetailRow label="Verified via" value={verificationLabel} />
          <DetailRow label="Service advisor" value={advisorName} />
          <DetailRow label="Mechanic" value={mechanicName} />
          <DetailRow label="Final QC" value={qcDisplay} highlightSuccess />
        </View>

        {/* Approved Work & Parts Card */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>APPROVED WORK & PARTS</Text>
          {summary.approvedItems.length === 0 ? (
            <Text style={[styles.muted, { marginTop: 8 }]}>
              No itemized estimate lines were recorded for this job.
            </Text>
          ) : (
            <View style={{ marginTop: 10 }}>
              {summary.approvedItems.map((item) => (
                <View key={item.id} style={styles.lineItemRow}>
                  <View style={styles.lineItemTop}>
                    <View
                      style={[
                        styles.typePill,
                        item.type === "Part"
                          ? styles.partPill
                          : styles.laborPill,
                      ]}
                    >
                      <Text
                        style={[
                          styles.typePillText,
                          item.type === "Part"
                            ? styles.partPillText
                            : styles.laborPillText,
                        ]}
                      >
                        {item.type.toUpperCase()}
                      </Text>
                    </View>
                    <Text style={styles.stmtTag}>{item.stmt}</Text>
                    <Text style={styles.itemDesc}>{item.description}</Text>
                  </View>
                  <View style={styles.lineItemBottom}>
                    <Text style={styles.itemQty}>
                      {item.qty} × {formatPeso(item.unitPrice)}
                    </Text>
                    <Text style={styles.itemTotal}>
                      {formatPeso(item.total)}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          )}

          <View style={styles.subtotalBlock}>
            <View style={styles.subtotalRow}>
              <Text style={styles.subtotalLabel}>Labor Subtotal</Text>
              <Text style={styles.subtotalValue}>
                {formatPeso(summary.laborTotal)}
              </Text>
            </View>
            <View style={styles.subtotalRow}>
              <Text style={styles.subtotalLabel}>Parts Subtotal</Text>
              <Text style={styles.subtotalValue}>
                {formatPeso(summary.partsTotal)}
              </Text>
            </View>
            <View style={styles.grandTotalRow}>
              <Text style={styles.grandTotalLabel}>Total Authorized</Text>
              <Text style={styles.grandTotalValue}>
                {formatPeso(summary.grandTotal)}
              </Text>
            </View>
          </View>

          {summary.otherItems.length > 0 ? (
            <View style={styles.otherSection}>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => setShowOtherItems((prev) => !prev)}
                style={styles.otherToggle}
              >
                <Ionicons
                  name={showOtherItems ? "chevron-down" : "chevron-forward"}
                  size={16}
                  color={SF_COLORS.muted}
                />
                <Text style={styles.otherToggleText}>
                  {showOtherItems ? "Hide" : "View"} {summary.otherItems.length}{" "}
                  declined / deferred item
                  {summary.otherItems.length === 1 ? "" : "s"}
                </Text>
              </TouchableOpacity>

              {showOtherItems
                ? summary.otherItems.map((item) => (
                    <View key={item.id} style={styles.otherItemRow}>
                      <Text style={styles.otherItemDesc}>
                        {item.stmt} · {item.description}
                      </Text>
                      <Text style={styles.otherItemMeta}>
                        {item.decision.toUpperCase()} ·{" "}
                        {formatPeso(item.total)}
                      </Text>
                    </View>
                  ))
                : null}
            </View>
          ) : null}
        </View>

        {/* Work Performed Card */}
        {workPerformed || job.parts_used?.length > 0 ? (
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>WORK PERFORMED</Text>
            {workPerformed ? (
              <Text style={styles.workBody}>{workPerformed}</Text>
            ) : null}
            {job.parts_used?.length > 0 ? (
              <Text style={[styles.muted, { marginTop: 8 }]}>
                Parts installed:{" "}
                {job.parts_used
                  .map((p: any) => `${p.quantity}× ${p.part_name}`)
                  .join(", ")}
              </Text>
            ) : null}
          </View>
        ) : null}

        {/* Actions */}
        <TouchableOpacity
          accessibilityRole="button"
          style={styles.primaryBtn}
          onPress={() => void shareReceipt()}
        >
          <Ionicons name="share-outline" size={18} color="#FFFFFF" />
          <Text style={styles.primaryBtnText}>Share Receipt</Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          style={styles.secondaryBtn}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.secondaryBtnText}>Back to Repair Details</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

function DetailRow({
  label,
  value,
  highlightSuccess,
}: {
  label: string;
  value: string;
  highlightSuccess?: boolean;
}) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text
        style={[
          styles.detailValue,
          highlightSuccess && { color: SF_COLORS.success },
        ]}
      >
        {value}
      </Text>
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
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: SF_COLORS.bg,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: SF_COLORS.card,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  topTitle: {
    ...SF_TYPE.sectionTitle,
    color: SF_COLORS.text,
  },
  content: {
    padding: 16,
    width: "100%",
    maxWidth: 760,
    alignSelf: "center",
  },
  card: {
    backgroundColor: SF_COLORS.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 18,
    marginBottom: 14,
  },
  heroCenter: {
    alignItems: "center",
  },
  checkCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: SF_COLORS.successSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  releasedPill: {
    backgroundColor: SF_COLORS.successSoft,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginBottom: 8,
  },
  releasedPillText: {
    fontFamily: SF_FONTS.monoBold,
    fontSize: 11.5,
    letterSpacing: 0.8,
    color: SF_COLORS.success,
  },
  shopTitle: {
    ...SF_TYPE.sectionTitle,
    color: SF_COLORS.text,
  },
  jobMeta: {
    ...SF_TYPE.caption,
    color: SF_COLORS.muted,
    marginTop: 4,
  },
  jobNumber: {
    fontFamily: SF_FONTS.monoBold,
    color: SF_COLORS.blue,
  },
  totalHeroBox: {
    width: "100%",
    backgroundColor: "#F8FAFC",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: "center",
    marginTop: 14,
  },
  overline: {
    ...SF_TYPE.kicker,
    fontSize: 11,
    color: SF_COLORS.muted,
  },
  totalHeroAmount: {
    fontFamily: SF_FONTS.extrabold,
    fontSize: 30,
    lineHeight: 36,
    color: SF_COLORS.text,
    marginTop: 4,
  },
  totalCaption: {
    ...SF_TYPE.caption,
    fontSize: 12.5,
    color: SF_COLORS.muted,
    marginTop: 4,
    textAlign: "center",
  },
  dashedDivider: {
    borderBottomWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "#CBD5E1",
    marginVertical: 18,
  },
  sectionLabel: {
    ...SF_TYPE.kicker,
    color: SF_COLORS.muted,
  },
  vehicleRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 6,
  },
  vehicleTitle: {
    ...SF_TYPE.cardTitle,
    color: SF_COLORS.text,
    flexShrink: 1,
  },
  platePill: {
    backgroundColor: SF_COLORS.neutralSoft,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  platePillText: {
    fontFamily: SF_FONTS.monoBold,
    fontSize: 12.5,
    color: SF_COLORS.text,
  },
  muted: {
    ...SF_TYPE.caption,
    color: SF_COLORS.muted,
    marginTop: 4,
  },
  mutedCenter: {
    ...SF_TYPE.secondary,
    color: SF_COLORS.muted,
    textAlign: "center",
    marginTop: 6,
    marginBottom: 16,
  },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  detailLabel: {
    ...SF_TYPE.caption,
    color: SF_COLORS.muted,
    flexShrink: 0,
  },
  detailValue: {
    ...SF_TYPE.caption,
    fontFamily: SF_FONTS.semibold,
    color: SF_COLORS.text,
    flex: 1,
    textAlign: "right",
  },
  lineItemRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  lineItemTop: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  typePill: {
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  laborPill: {
    backgroundColor: SF_COLORS.blueSoft,
  },
  partPill: {
    backgroundColor: "#F3E8FF",
  },
  typePillText: {
    fontFamily: SF_FONTS.monoBold,
    fontSize: 10.5,
  },
  laborPillText: {
    color: SF_COLORS.blue,
  },
  partPillText: {
    color: "#6B21A8",
  },
  stmtTag: {
    fontFamily: SF_FONTS.mono,
    fontSize: 11.5,
    color: SF_COLORS.muted,
  },
  itemDesc: {
    ...SF_TYPE.secondaryMedium,
    color: SF_COLORS.text,
    flexShrink: 1,
    flex: 1,
    minWidth: 140,
  },
  lineItemBottom: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
  },
  itemQty: {
    ...SF_TYPE.caption,
    color: SF_COLORS.muted,
  },
  itemTotal: {
    ...SF_TYPE.secondaryMedium,
    fontFamily: SF_FONTS.bold,
    color: SF_COLORS.text,
  },
  subtotalBlock: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: SF_COLORS.border,
    gap: 6,
  },
  subtotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  subtotalLabel: {
    ...SF_TYPE.caption,
    color: SF_COLORS.muted,
  },
  subtotalValue: {
    ...SF_TYPE.caption,
    fontFamily: SF_FONTS.semibold,
    color: SF_COLORS.text,
  },
  grandTotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: SF_COLORS.blueSoft,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 6,
  },
  grandTotalLabel: {
    ...SF_TYPE.label,
    fontFamily: SF_FONTS.bold,
    color: SF_COLORS.navy,
  },
  grandTotalValue: {
    ...SF_TYPE.cardTitle,
    color: SF_COLORS.blue,
  },
  otherSection: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  otherToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 4,
  },
  otherToggleText: {
    ...SF_TYPE.caption,
    color: SF_COLORS.muted,
  },
  otherItemRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    paddingVertical: 6,
  },
  otherItemDesc: {
    ...SF_TYPE.caption,
    color: SF_COLORS.muted,
    flex: 1,
  },
  otherItemMeta: {
    ...SF_TYPE.caption,
    fontFamily: SF_FONTS.mono,
    fontSize: 11.5,
    color: SF_COLORS.muted,
  },
  workBody: {
    ...SF_TYPE.secondary,
    color: SF_COLORS.text,
    marginTop: 8,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: SF_COLORS.blue,
    borderRadius: 14,
    minHeight: 50,
    paddingHorizontal: 16,
    marginTop: 4,
  },
  primaryBtnText: {
    ...SF_TYPE.button,
    color: "#FFFFFF",
  },
  secondaryBtn: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    backgroundColor: SF_COLORS.card,
    minHeight: 48,
    paddingHorizontal: 16,
    marginTop: 10,
  },
  secondaryBtnText: {
    ...SF_TYPE.buttonSmall,
    color: SF_COLORS.text,
  },
  emptyTitle: {
    ...SF_TYPE.sectionTitle,
    color: SF_COLORS.text,
    marginTop: 12,
  },
  retryBtn: {
    backgroundColor: SF_COLORS.blue,
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
    marginBottom: 8,
  },
  retryText: {
    ...SF_TYPE.buttonSmall,
    color: "#FFFFFF",
  },
});
