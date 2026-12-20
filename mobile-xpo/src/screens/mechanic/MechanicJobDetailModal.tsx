import QcPhotos from '../../components/QcPhotos';
import VehiclePhoto from "../../components/VehiclePhoto";
import ReportFinding from "./ReportFinding";
import { RepairFinding, type Finding } from "../../components/RepairFinding";
import JobChat from "../../components/JobChat";
import CompletionProposal from "./CompletionProposal";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api";
import { SF_COLORS, SF_FONTS, SF_TYPE, statusMeta } from "../../theme";
import { useDialog } from "../../components/DialogProvider";
import {
  qcRequirement,
  advisorReturnReason,
  approvedEstimateItems,
  decisionLabel,
  excludedEstimateItems,
  isAdvisorReturnedJob,
  isQcReturnedJob,
  MECHANIC_STATUS_LABELS,
} from "./mechanicHelpers";
import MechanicWorkModal from "./MechanicWorkModal";
import MechanicNotesModal from "./MechanicNotesModal";
import MechanicQcHandoffModal from "./MechanicQcHandoffModal";
import VehicleHistoryModal from "../../components/VehicleHistoryModal";

const HOLD_PRESETS = [
  "Waiting for parts",
  "Bay / lift needed",
  "Complex tear-down / diagnostics",
] as const;

type Props = {
  visible: boolean;
  job: any;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onDoneToToday: () => void;
};

export default function MechanicJobDetailModal({
  visible,
  job,
  onClose,
  onRefresh,
  onDoneToToday,
}: Props) {
  const insets = useSafeAreaInsets();
  const dialog = useDialog();
  const [showFindings, setShowFindings] = useState(false);
  const [showExcluded, setShowExcluded] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [holdModalOpen, setHoldModalOpen] = useState(false);
  const [holdReason, setHoldReason] = useState<string>(HOLD_PRESETS[0]);
  const [showHistory, setShowHistory] = useState(false);
  const [workOpen, setWorkOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [qcOpen, setQcOpen] = useState(false);
  const scroll = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [atEstimate, setAtEstimate] = useState(false);
  const estimateY = React.useRef(0);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!visible) return;
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [visible]);
  const [starting, setStarting] = useState(false);

  if (!job) return null;

  const canStart = Boolean(
    job.completion_proposal &&
    job.completion_proposal.state !== "clarification" &&
    Date.parse(job.completion_proposal.at) > now,
  );
  const meta = statusMeta(job.status);
  const approved = approvedEstimateItems(job);
  const excluded = excludedEstimateItems(job);
  const qcReturned = isQcReturnedJob(job);
  const advisorReturned = isAdvisorReturnedJob(job);
  const advisorReason = advisorReturnReason(job);
  const findings = job.inspection_report?.findings ?? [];
  const history = job.status_history ?? [];
  const additional: Finding[] = job.additional_findings ?? [];
  const unresolved = additional.filter((f) =>
    [
      "inspection_required",
      "pending_review",
      "under_review",
      "awaiting_customer",
      "clearance_required",
    ].includes(f.status ?? ""),
  );
  const blocked =
    unresolved.some((f) => f.blocking) || job.eta_review === "required";
  const qcNeeded =
    job.eta_review === "pending"
      ? "Waiting for advisor confirmation of the revised finish."
      : job.eta_review === "required"
        ? "Review the estimated finish before quality check."
        : unresolved.length
          ? "Resolve additional findings before quality check."
          : qcRequirement(job);
  const elapsedMinutes = job.work_started_at
    ? Math.max(
        0,
        Math.floor((now - new Date(job.work_started_at).getTime()) / 60_000),
      )
    : null;
  const elapsedLabel =
    elapsedMinutes === null
      ? null
      : elapsedMinutes >= 60
        ? `${Math.floor(elapsedMinutes / 60)}h ${elapsedMinutes % 60}m`
        : `${elapsedMinutes}m`;

  const transitionStatus = async (status: string, failTitle: string) => {
    try {
      setStarting(true);
      await api.updateRepairStatus(job.id, status);
      await onRefresh();
    } catch (e: any) {
      dialog.alert({
        title: failTitle,
        message: e?.response?.data?.message || "Please try again.",
        tone: "danger",
      });
    } finally {
      setStarting(false);
    }
  };

  const startWork = () =>
    transitionStatus("in_progress", "Unable to start work");
  const pauseWork = () => {
    setHoldReason(HOLD_PRESETS[0]);
    setHoldModalOpen(true);
  };
  const confirmPauseWork = async () => {
    setHoldModalOpen(false);
    try {
      setStarting(true);
      await api.addRepairNote(
        job.id,
        `Job paused (On hold): ${holdReason}`,
        "internal",
      );
      await transitionStatus("on_hold", "Unable to put job on hold");
    } catch (e: any) {
      dialog.alert({
        title: "Unable to put job on hold",
        message: e?.response?.data?.message || "Please refresh and try again.",
        tone: "danger",
      });
    } finally {
      setStarting(false);
    }
  };

  const hideFooter = job.status === "scheduled" && !canStart && atEstimate;
  const bottomInset = hideFooter ? insets.bottom : 0;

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
            accessibilityLabel="Back to jobs"
            hitSlop={6}
            onPress={onClose}
            style={styles.backBtn}
          >
            <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.topKicker}>{job.job_number}</Text>
            <Text style={styles.topTitle} numberOfLines={1}>
              Job details
            </Text>
          </View>
          <View style={[styles.badge, { backgroundColor: meta.bg }]}>
            <Text
              style={[styles.badgeText, { color: meta.color }]}
              numberOfLines={1}
            >
              {meta.label}
            </Text>
          </View>
        </View>

        <View style={{ flex: 1 }}>
          <ScrollView
            ref={scroll}
            showsVerticalScrollIndicator={false}
            automaticallyAdjustKeyboardInsets
            scrollEventThrottle={100}
            onScroll={({
              nativeEvent: { contentOffset, layoutMeasurement },
            }) => {
              if (estimateY.current > 0)
                setAtEstimate(
                  contentOffset.y + layoutMeasurement.height >
                    estimateY.current + 160,
                );
            }}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[
              styles.content,
              { paddingBottom: 82 + bottomInset },
            ]}
          >
            {/* Vehicle card */}
            <View style={styles.card}>
              <View style={styles.vehicleRow}>
                <VehiclePhoto vehicle={job.vehicle} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.vehicleName}>
                    {job.vehicle?.year} {job.vehicle?.make} {job.vehicle?.model}
                  </Text>
                  <Text style={styles.plateText}>
                    {job.vehicle?.plate_number || "No plate recorded"}
                  </Text>
                </View>
              </View>
              {job.appointment?.customer?.user?.name ? (
                <Text style={styles.metaLine}>
                  Customer:{" "}
                  <Text style={styles.metaStrong}>
                    {job.appointment.customer.user.name}
                  </Text>
                </Text>
              ) : null}
              {job.appointment?.service?.name ? (
                <Text style={styles.metaLine}>
                  Booked service:{" "}
                  <Text style={styles.metaStrong}>
                    {job.appointment.service.name}
                  </Text>
                </Text>
              ) : null}
              {elapsedLabel &&
              (job.status === "in_progress" || job.status === "on_hold") ? (
                <Text style={styles.metaLine}>
                  Since start:{" "}
                  <Text style={styles.metaStrong}>{elapsedLabel}</Text>
                </Text>
              ) : null}
            </View>

            {/* Returned for correction alert */}
            {qcReturned ? (
              <View style={styles.failBox}>
                <View style={styles.failHeader}>
                  <Ionicons
                    name="alert-circle"
                    size={20}
                    color={SF_COLORS.danger}
                  />
                  <Text style={styles.failTitle}>
                    Returned for correction · Attempt{" "}
                    {job.quality_inspections[0].attempt_number}
                  </Text>
                </View>
                <Text style={styles.failDesc}>
                  Fix these failed checks, update your work documentation, and
                  resubmit for quality inspection.
                </Text>
                {job.quality_inspections[0].checklist_items
                  ?.filter((check: any) => check.result === "fail")
                  .map((check: any) => (
                    <View style={styles.failItem} key={check.id}>
                      <Text style={styles.failItemLabel}>{check.label}</Text>
                      <Text style={styles.failItemReason}>
                        {check.failure_reason}
                      </Text>
                      {!!check._count?.photos&&<QcPhotos job={job.id} check={check.id}/>}
                    </View>
                  ))}
              </View>
            ) : advisorReturned ? (
              <View style={styles.failBox}>
                <View style={styles.failHeader}>
                  <Ionicons
                    name="arrow-undo-circle"
                    size={20}
                    color={SF_COLORS.danger}
                  />
                  <Text style={styles.failTitle}>
                    Returned by Service Advisor
                  </Text>
                </View>
                <Text style={styles.failDesc}>
                  {advisorReason
                    ? `Advisor reason: ${advisorReason}`
                    : "Returned for mechanic review. Check workshop notes and resubmit for QC once ready."}
                </Text>
              </View>
            ) : null}

            {/* Complaint & findings */}
            <View style={styles.card}>
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                <Text
                  style={[styles.cardTitle, { marginBottom: 0, flexShrink: 1 }]}
                >
                  Customer concern
                </Text>
                {job.vehicle_id ? (
                  <TouchableOpacity
                    onPress={() => setHistoryOpen(true)}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      backgroundColor: "#EFF6FF",
                      borderRadius: 8,
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                    }}
                  >
                    <Ionicons
                      name="time-outline"
                      size={14}
                      color={SF_COLORS.blue}
                    />
                    <Text
                      style={{
                        fontFamily: SF_FONTS.bold,
                        fontSize: 12,
                        color: SF_COLORS.blue,
                      }}
                    >
                      Vehicle history
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              <Text style={styles.body}>
                {job.complaint || "No customer concern recorded."}
              </Text>

              {job.inspection_report?.status==="submitted" && !!job.inspection_report.no_issue_note && <Text style={styles.muted}>No issue found · {job.inspection_report.no_issue_note}</Text>}
              {job.inspection_report?.status === "submitted" &&
              findings.length > 0 ? (
                <View style={styles.collapseBlock}>
                  <TouchableOpacity
                    style={styles.collapseHeader}
                    onPress={() => setShowFindings((v) => !v)}
                  >
                    <Text style={styles.collapseTitle}>
                      Initial inspection findings ({findings.length})
                    </Text>
                    <Ionicons
                      name={showFindings ? "chevron-up" : "chevron-down"}
                      size={18}
                      color={SF_COLORS.blue}
                    />
                  </TouchableOpacity>
                  {showFindings ? (
                    <View style={styles.collapseBody}>
                      <Text style={styles.contextHint}>
                        Context only · findings do not authorize extra repairs.
                      </Text>
                      {findings.map((finding: any) => (
                        <View style={styles.subItem} key={finding.id}>
                          <Text style={styles.subItemTitle}>
                            {finding.component} · {finding.severity}
                          </Text>
                          <Text style={styles.muted}>
                            {finding.description}
                          </Text>
                          {finding.recommendation ? (
                            <Text style={styles.muted}>
                              Recommendation: {finding.recommendation}
                            </Text>
                          ) : null}
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>

            {/* Approved work */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                Approved work ({approved.length})
              </Text>
              <Text style={styles.contextHint}>
                Only the items below are approved for repair.
              </Text>
              {approved.length === 0 ? (
                <Text style={styles.muted}>
                  No approved work items in the current estimate revision.
                </Text>
              ) : (
                approved.map((item: any) => (
                  <View style={styles.approvedItem} key={item.id}>
                    <View style={styles.approvedTop}>
                      <Ionicons
                        name="checkmark-circle"
                        size={18}
                        color={SF_COLORS.success}
                      />
                      <Text style={styles.approvedName}>
                        {item.description}
                      </Text>
                    </View>
                    <Text style={styles.approvedMeta}>
                      {item.item_type} · Qty {item.quantity}
                    </Text>
                  </View>
                ))
              )}

              {excluded.length > 0 ? (
                <View style={styles.collapseBlock}>
                  <TouchableOpacity
                    style={styles.collapseHeader}
                    onPress={() => setShowExcluded((v) => !v)}
                  >
                    <Text style={styles.collapseTitleMuted}>
                      Excluded / not authorized ({excluded.length})
                    </Text>
                    <Ionicons
                      name={showExcluded ? "chevron-up" : "chevron-down"}
                      size={18}
                      color={SF_COLORS.muted}
                    />
                  </TouchableOpacity>
                  {showExcluded ? (
                    <View style={styles.collapseBody}>
                      {excluded.map((item: any) => (
                        <View style={styles.subItem} key={item.id}>
                          <Text style={styles.subItemTitle}>
                            {item.description} · {item.item_type}
                          </Text>
                          <Text style={styles.warningText}>
                            {decisionLabel(item.decision)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>

            {["scheduled", "in_progress", "on_hold"].includes(job.status) && (
              <View
                onLayout={(event) => {
                  estimateY.current = event.nativeEvent.layout.y;
                }}
              >
                <CompletionProposal
                  key={job.id + (job.completion_proposal?.id ?? "")}
                  job={job}
                  now={now}
                  refresh={onRefresh}
                />
              </View>
            )}
            {(additional.length > 0 ||
              job.status === "in_progress" ||
              job.status === "on_hold") && (
              <View style={[styles.card, { gap: 12 }]}>
                <Text style={styles.cardTitle}>Additional findings</Text>
                {additional.map((f) => (
                  <View key={f.id}>
                    <RepairFinding jobId={job.id} finding={f} />
                    {f.status === "pending_review" && (
                      <ReportFinding
                        jobId={job.id}
                        existing={f}
                        refresh={onRefresh}
                      />
                    )}
                  </View>
                ))}
                {blocked && (
                  <Text style={styles.warningText}>
                    {job.eta_review === "required"
                      ? "Submit a completion time to the advisor."
                      : "Work paused until the blocking finding is resolved."}
                  </Text>
                )}
                {job.work_started_at &&
                  ["in_progress", "on_hold"].includes(job.status) && (
                    <ReportFinding
                      key={job.id}
                      jobId={job.id}
                      refresh={onRefresh}
                    />
                  )}
              </View>
            )}
            {/* Work status summary */}
            {job.status === "in_progress" || job.status === "on_hold" ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Work summary & records</Text>
                <Text style={styles.body}>
                  {job.work_performed?.trim()
                    ? job.work_performed
                    : "No work summary saved yet."}
                </Text>
                <Text style={styles.metaLine}>
                  Parts: {job.parts_used?.length ?? 0} · Labor entries:{" "}
                  {job.labor_entries?.length ?? 0} · Notes:{" "}
                  {job.notes?.length ?? 0}
                </Text>
              </View>
            ) : null}

            {/* Collapsible progress history */}
            {history.length > 0 ? (
              <View style={styles.card}>
                <TouchableOpacity
                  style={styles.collapseHeader}
                  onPress={() => setShowHistory((v) => !v)}
                >
                  <Text
                    style={[
                      styles.cardTitle,
                      { marginBottom: 0, flexShrink: 1 },
                    ]}
                  >
                    Progress history ({history.length})
                  </Text>
                  <Ionicons
                    name={showHistory ? "chevron-up" : "chevron-down"}
                    size={18}
                    color={SF_COLORS.muted}
                  />
                </TouchableOpacity>
                {showHistory ? (
                  <View style={styles.collapseBody}>
                    {history.map((item: any) => (
                      <Text style={styles.historyLine} key={item.id}>
                        •{" "}
                        {MECHANIC_STATUS_LABELS[item.new_status] ??
                          item.new_status}{" "}
                        · {new Date(item.changed_at).toLocaleString()}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}
          </ScrollView>

          {visible && (
            <JobChat
              mechanicJob={job}
              bottomInset={bottomInset}
              jobIds={[job.id]}
            />
          )}
        </View>
        {/* Bottom action bar */}
        <View
          style={[
            styles.footer,
            { paddingBottom: Math.max(insets.bottom + 12, 20) },
            hideFooter && { display: "none" },
          ]}
        >
          {job.status === "scheduled" ? (
            <TouchableOpacity
              accessibilityRole="button"
              disabled={starting}
              style={[styles.primaryBtn, starting && styles.disabled]}
              onPress={() =>
                canStart
                  ? startWork()
                  : scroll.current?.scrollTo({
                      y: Math.max(0, estimateY.current - 10),
                      animated: true,
                    })
              }
            >
              {starting ? (
                <ActivityIndicator color="white" />
              ) : (
                <Text style={styles.primaryBtnText}>
                  {canStart ? "Start repair" : "Set estimated finish"}
                </Text>
              )}
            </TouchableOpacity>
          ) : job.status === "in_progress" || job.status === "on_hold" ? (
            <View style={styles.actionStack}>
              {job.status === "in_progress" && (
                <TouchableOpacity
                  accessibilityRole="button"
                  style={
                    qcNeeded
                      ? styles.primaryBtn
                      : [styles.secondaryBtn, { flex: 0, flexBasis: "auto" }]
                  }
                  onPress={() => setWorkOpen(true)}
                >
                  <Text
                    style={
                      qcNeeded ? styles.primaryBtnText : styles.secondaryBtnText
                    }
                  >
                    Record work, parts &amp; labor
                  </Text>
                </TouchableOpacity>
              )}
              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => setNotesOpen(true)}
                >
                  <Ionicons
                    name="chatbubble-outline"
                    size={17}
                    color={SF_COLORS.blue}
                  />
                  <Text style={styles.secondaryBtnText}>
                    Notes ({job.notes?.length ?? 0})
                  </Text>
                </TouchableOpacity>
                {job.status === "in_progress" ? (
                  <TouchableOpacity
                    style={[styles.holdBtn, { flex: 1 }]}
                    onPress={pauseWork}
                    disabled={starting}
                  >
                    <Ionicons
                      name="pause-outline"
                      size={18}
                      color={SF_COLORS.warning}
                    />
                    <Text style={styles.holdBtnText}>Pause repair</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={[styles.primaryBtn, { flex: 1 }]}
                    disabled={starting || blocked}
                    onPress={startWork}
                  >
                    <Text style={styles.primaryBtnText}>
                      {blocked ? "On hold" : "Resume"}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
              {job.status === "in_progress" &&
                (qcNeeded ? (
                  <Text style={{ ...SF_TYPE.caption, color: SF_COLORS.muted }}>
                    {qcNeeded}
                  </Text>
                ) : (
                  <TouchableOpacity
                    accessibilityRole="button"
                    style={styles.primaryBtn}
                    onPress={() => setQcOpen(true)}
                  >
                    <Text style={styles.primaryBtnText}>
                      Review for quality check
                    </Text>
                  </TouchableOpacity>
                ))}
            </View>
          ) : (
            <View style={styles.lockedBanner}>
              <Ionicons
                name="lock-closed-outline"
                size={18}
                color={SF_COLORS.muted}
              />
              <Text style={styles.lockedText}>
                {job.status === "completed_for_quality_check" ||
                job.status === "quality_check"
                  ? "Submitted for independent final inspection. Editing is locked."
                  : `Status: ${MECHANIC_STATUS_LABELS[job.status] ?? job.status}. No mechanic actions available.`}
              </Text>
            </View>
          )}
        </View>
      </View>

      {workOpen && (
        <MechanicWorkModal
          key={job.id}
          visible={workOpen}
          job={job}
          onClose={() => setWorkOpen(false)}
          onSaved={onRefresh}
        />
      )}
      <MechanicNotesModal
        visible={notesOpen}
        job={job}
        onClose={() => setNotesOpen(false)}
        onSaved={onRefresh}
      />
      {qcOpen && (
        <MechanicQcHandoffModal
          key={job.id}
          visible={qcOpen}
          job={job}
          onClose={() => setQcOpen(false)}
          onSubmitted={onRefresh}
          onDoneToToday={() => {
            setQcOpen(false);
            onDoneToToday();
          }}
        />
      )}
      <VehicleHistoryModal
        visible={historyOpen}
        vehicleId={job.vehicle_id}
        vehicleTitle={`${job.vehicle?.make || ""} ${job.vehicle?.model || ""} · ${job.vehicle?.plate_number || ""}`}
        onClose={() => setHistoryOpen(false)}
      />
      <Modal
        visible={holdModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setHoldModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{
            flex: 1,
            backgroundColor: "rgba(15, 23, 42, 0.55)",
            justifyContent: "center",
            padding: 18,
          }}
        >
          <View
            style={{
              backgroundColor: "#FFFFFF",
              borderRadius: 16,
              padding: 18,
              maxHeight: "88%",
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 4,
              }}
            >
              <Text
                style={{
                  fontFamily: SF_FONTS.bold,
                  fontSize: 17,
                  color: SF_COLORS.text,
                }}
              >
                Pause work (On hold)
              </Text>
              <TouchableOpacity
                onPress={() => Keyboard.dismiss()}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text
                  style={{
                    fontFamily: SF_FONTS.semibold,
                    fontSize: 12,
                    color: SF_COLORS.blue,
                  }}
                >
                  Hide keyboard
                </Text>
              </TouchableOpacity>
            </View>
            <Text
              style={{
                ...SF_TYPE.secondary,
                color: SF_COLORS.muted,
                marginBottom: 10,
              }}
            >
              Select a quick reason to notify the advisor:
            </Text>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingBottom: 8 }}
            >
              {HOLD_PRESETS.map((preset) => {
                const active = holdReason === preset;
                return (
                  <TouchableOpacity
                    key={preset}
                    onPress={() => setHoldReason(preset)}
                    style={{
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: active ? SF_COLORS.blue : SF_COLORS.border,
                      backgroundColor: active ? "#EFF6FF" : "#F8FAFC",
                      paddingHorizontal: 12,
                      paddingVertical: 10,
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: active ? SF_FONTS.bold : SF_FONTS.medium,
                        fontSize: 13,
                        color: active ? SF_COLORS.blue : SF_COLORS.text,
                      }}
                    >
                      {preset}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View
              style={{
                flexDirection: "row",
                gap: 10,
                marginTop: 10,
                paddingTop: 10,
                borderTopWidth: 1,
                borderTopColor: "#F1F5F9",
              }}
            >
              <TouchableOpacity
                onPress={() => {
                  Keyboard.dismiss();
                  setHoldModalOpen(false);
                }}
                style={{
                  flex: 1,
                  alignItems: "center",
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: SF_COLORS.border,
                  paddingVertical: 11,
                }}
              >
                <Text
                  style={{ fontFamily: SF_FONTS.bold, color: SF_COLORS.text }}
                >
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  Keyboard.dismiss();
                  void confirmPauseWork();
                }}
                style={{
                  flex: 1,
                  alignItems: "center",
                  borderRadius: 10,
                  backgroundColor: "#B45309",
                  paddingVertical: 11,
                }}
              >
                <Text style={{ fontFamily: SF_FONTS.bold, color: "#FFFFFF" }}>
                  Put on hold
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Modal>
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
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexShrink: 0,
    maxWidth: "45%",
  },
  badgeText: { ...SF_TYPE.badge },
  content: { padding: 18 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 16,
    marginBottom: 14,
  },
  vehicleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  vehicleIcon: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: SF_COLORS.blueSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  vehicleName: { ...SF_TYPE.sectionTitle, color: SF_COLORS.text },
  plateText: { ...SF_TYPE.mono, color: SF_COLORS.muted, marginTop: 2 },
  metaLine: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginTop: 10 },
  metaStrong: { fontFamily: SF_FONTS.semibold, color: SF_COLORS.text },
  cardTitle: { ...SF_TYPE.cardTitle, color: SF_COLORS.text, marginBottom: 6 },
  body: {
    ...SF_TYPE.body,
    fontSize: 15,
    lineHeight: 22,
    color: SF_COLORS.text,
  },
  muted: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginTop: 3 },
  contextHint: {
    ...SF_TYPE.caption,
    color: SF_COLORS.muted,
    marginBottom: 8,
  },
  failBox: {
    backgroundColor: SF_COLORS.dangerSoft,
    borderColor: "#FECACA",
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
  },
  failHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  failTitle: {
    ...SF_TYPE.cardTitle,
    color: SF_COLORS.danger,
    flex: 1,
  },
  failDesc: { ...SF_TYPE.secondary, color: "#7F1D1D", marginTop: 6 },
  failItem: {
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    padding: 11,
    marginTop: 10,
  },
  failItemLabel: { ...SF_TYPE.label, color: SF_COLORS.text },
  failItemReason: {
    ...SF_TYPE.secondary,
    color: SF_COLORS.danger,
    marginTop: 3,
  },
  approvedItem: {
    backgroundColor: "#F5FAF7",
    borderColor: "#CBEAD9",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginTop: 8,
  },
  approvedTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  approvedName: { ...SF_TYPE.bodySemiBold, color: SF_COLORS.text, flex: 1 },
  approvedMeta: {
    ...SF_TYPE.caption,
    color: SF_COLORS.success,
    marginTop: 4,
    marginLeft: 26,
  },
  collapseBlock: {
    borderTopWidth: 1,
    borderTopColor: SF_COLORS.border,
    marginTop: 14,
    paddingTop: 12,
  },
  collapseHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  collapseTitle: { ...SF_TYPE.buttonSmall, color: SF_COLORS.blue },
  collapseTitleMuted: { ...SF_TYPE.buttonSmall, color: SF_COLORS.muted },
  collapseBody: { marginTop: 10 },
  subItem: {
    backgroundColor: "#F8FAFC",
    borderRadius: 10,
    padding: 11,
    marginTop: 8,
  },
  subItemTitle: { ...SF_TYPE.label, color: SF_COLORS.text },
  warningText: { ...SF_TYPE.caption, color: SF_COLORS.warning, marginTop: 4 },
  historyLine: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginTop: 6 },
  footer: {
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: SF_COLORS.border,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 20,
  },
  actionStack: { gap: 8 },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  secondaryBtn: {
    flex: 1,
    minWidth: 100,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#BFDBFE",
    backgroundColor: SF_COLORS.blueSoft,
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  secondaryBtnText: {
    ...SF_TYPE.buttonSmall,
    color: SF_COLORS.blue,
    flexShrink: 1,
  },
  holdBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#FCD34D",
    backgroundColor: "#FEF3C7",
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  holdBtnText: { flexShrink: 1, ...SF_TYPE.buttonSmall, color: "#B45309" },
  primaryBtn: {
    backgroundColor: SF_COLORS.blue,
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },

  primaryBtnText: { textAlign: "center", color: "#FFFFFF", ...SF_TYPE.button },
  disabled: { opacity: 0.55 },
  lockedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#F1F5F9",
    borderRadius: 12,
    padding: 12,
  },
  lockedText: { flex: 1, ...SF_TYPE.secondary, color: SF_COLORS.muted },
});
