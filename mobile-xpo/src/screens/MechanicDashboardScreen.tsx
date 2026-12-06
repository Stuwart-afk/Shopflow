import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "../api";
import { SF_COLORS, SF_FONTS, SF_TYPE } from "../theme";

const labels: Record<string, string> = {
  received: "Received",
  inspection: "Inspection",
  awaiting_approval: "Awaiting approval",
  scheduled: "Scheduled",
  in_progress: "In progress",
  completed_for_quality_check: "Final inspection pending",
  quality_check: "Final inspection in progress",
  ready_for_pickup: "Ready for pickup",
  delivered: "Delivered",
  on_hold: "On hold",
  cancelled: "Cancelled",
};
const nextStatuses: Record<string, string[]> = {
  scheduled: ["in_progress"],
  in_progress: ["completed_for_quality_check"],
};

const currentEstimateItems = (job: any) =>
  job.estimate?.revisions?.[job.estimate.revisions.length - 1]?.items ?? [];
const decisionLabel = (decision?: string) =>
  decision === "approved"
    ? "Approved work"
    : decision === "rejected"
      ? "Rejected · not authorized"
      : decision === "deferred"
        ? "Deferred · not authorized"
        : "Pending · not authorized";

export default function MechanicDashboardScreen({ navigation }: any) {
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [noteJob, setNoteJob] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [structuredJob, setStructuredJob] = useState<string | null>(null);
  const [inspection, setInspection] = useState("");
  const [workPerformed, setWorkPerformed] = useState("");
  const [partDrafts, setPartDrafts] = useState<
    Record<string, { part_name: string; quantity: string }>
  >({});
  const [laborDrafts, setLaborDrafts] = useState<
    Record<string, { description: string; minutes: string }>
  >({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [noteVisibility, setNoteVisibility] = useState<"internal" | "customer">(
    "customer",
  );
  const load = async () => {
    try {
      setError("");
      setJobs(await api.getAssignedRepairJobs());
    } catch (e: any) {
      setError(
        e?.response?.data?.message ||
          "Cannot reach ShopFlow. Check the backend and Wi-Fi.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };
  useFocusEffect(
    useCallback(() => {
      load();
    }, []),
  );
  const changeStatus = async (job: any, status: string) => {
    if (
      status === "completed_for_quality_check" &&
      !job.work_performed?.trim()
    ) {
      Alert.alert(
        "Work summary required",
        "Save a meaningful work summary before submitting this job for quality inspection.",
      );
      return;
    }
    try {
      setSaving(true);
      await api.updateRepairStatus(job.id, status);
      await load();
    } catch (e: any) {
      Alert.alert(
        "Status update failed",
        e?.response?.data?.message || "Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };
  const openStructured = (job: any) => {
    setStructuredJob(structuredJob === job.id ? null : job.id);
    setInspection(job.inspection_findings || "");
    setWorkPerformed(job.work_performed || "");
    setPartDrafts({});
    setLaborDrafts({});
  };
  const togglePart = (item: any) =>
    setPartDrafts((current) => {
      if (current[item.id]) {
        const next = { ...current };
        delete next[item.id];
        return next;
      }
      return {
        ...current,
        [item.id]: {
          part_name: item.description,
          quantity: String(item.quantity || 1),
        },
      };
    });
  const toggleLabor = (item: any) =>
    setLaborDrafts((current) => {
      if (current[item.id]) {
        const next = { ...current };
        delete next[item.id];
        return next;
      }
      return {
        ...current,
        [item.id]: { description: item.description, minutes: "30" },
      };
    });
  const saveStructured = async (jobId: string) => {
    try {
      setSaving(true);
      const parts_used = Object.entries(partDrafts).map(
        ([estimate_revision_item_id, draft]) => {
          const quantity = Number(draft.quantity);
          if (
            !draft.part_name.trim() ||
            !Number.isInteger(quantity) ||
            quantity < 1
          )
            throw new Error(
              "Enter a part name and a positive quantity for every selected part.",
            );
          return {
            estimate_revision_item_id,
            part_name: draft.part_name.trim(),
            quantity,
          };
        },
      );
      const labor_entries = Object.entries(laborDrafts).map(
        ([estimate_revision_item_id, draft]) => {
          const minutes_worked = Number(draft.minutes);
          if (
            draft.description.trim().length < 8 ||
            !Number.isInteger(minutes_worked) ||
            minutes_worked < 1
          )
            throw new Error(
              "Enter a meaningful labor description and positive minutes for every selected labor item.",
            );
          return {
            estimate_revision_item_id,
            description: draft.description.trim(),
            minutes_worked,
          };
        },
      );
      const payload: any = {
        inspection_findings: inspection.trim() || undefined,
        work_performed: workPerformed.trim() || undefined,
      };
      if (parts_used.length) payload.parts_used = parts_used;
      if (labor_entries.length) payload.labor_entries = labor_entries;
      await api.updateRepairDocumentation(jobId, payload);
      setStructuredJob(null);
      await load();
    } catch (e: any) {
      Alert.alert(
        "Documentation failed",
        e?.response?.data?.message ||
          e?.message ||
          "Please check the approved item IDs and parts/labor values.",
      );
    } finally {
      setSaving(false);
    }
  };
  const saveNote = async (jobId: string) => {
    if (!note.trim()) return;
    try {
      setSaving(true);
      await api.addRepairNote(jobId, note.trim(), noteVisibility);
      setNote("");
      setNoteJob(null);
      await load();
    } catch (e: any) {
      Alert.alert(
        "Note failed",
        e?.response?.data?.message || "Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };
  const logout = async () => {
    await AsyncStorage.multiRemove([
      "access_token",
      "user",
      "user_role",
      "user_name",
    ]);
    navigation.replace("Login");
  };
  if (loading)
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#245FF2" />
      </View>
    );
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            load();
          }}
          tintColor="#245FF2"
        />
      }
    >
      <View style={styles.header}>
        <View>
          <Text style={styles.kicker}>WORKSHOP / MECHANIC</Text>
          <Text style={styles.title}>Assigned jobs</Text>
          <Text style={styles.subtitle}>
            Update the repair record as you work.
          </Text>
        </View>
        <TouchableOpacity accessibilityLabel="Sign out" onPress={logout}>
          <Ionicons name="log-out-outline" size={23} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
      {error ? (
        <View style={styles.error}>
          <Text style={styles.errorText}>{error}</Text>
          <Text
            style={styles.retry}
            onPress={() => {
              setLoading(true);
              load();
            }}
          >
            Retry
          </Text>
        </View>
      ) : null}
      {jobs.length === 0 && !error ? (
        <View style={styles.empty}>
          <Ionicons name="construct-outline" size={42} color="#94A3B8" />
          <Text style={styles.emptyTitle}>No assigned jobs</Text>
          <Text style={styles.muted}>
            New jobs assigned to you will appear here.
          </Text>
        </View>
      ) : (
        jobs.map((job) => (
          <View style={styles.card} key={job.id}>
            <View style={styles.row}>
              <Text style={styles.job}>{job.job_number}</Text>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {labels[job.status] ?? job.status}
                </Text>
              </View>
            </View>
            <Text style={styles.vehicle}>
              {job.vehicle?.year} {job.vehicle?.make} {job.vehicle?.model}
            </Text>
            <Text style={styles.muted}>{job.vehicle?.plate_number}</Text>
            <Text style={styles.label}>Customer concern</Text>
            <Text style={styles.complaint}>{job.complaint}</Text>
            <View style={styles.docBox}>
              <Text style={styles.fieldLabel}>Authorized repair scope</Text>
              <Text style={styles.muted}>
                Only approved estimate items are authorized. Inspection findings
                are context only and never authorize repairs.
              </Text>
              {currentEstimateItems(job).filter(
                (item: any) => item.decision === "approved",
              ).length === 0 ? (
                <Text style={styles.muted}>
                  No approved work items in the current estimate revision.
                </Text>
              ) : (
                currentEstimateItems(job)
                  .filter((item: any) => item.decision === "approved")
                  .map((item: any) => (
                    <View style={styles.note} key={item.id}>
                      <Text style={styles.noteText}>
                        {item.description} · {item.item_type} · Qty{" "}
                        {item.quantity}
                      </Text>
                      <Text style={styles.noteButtonText}>
                        {decisionLabel(item.decision)} · Reference {item.id}
                      </Text>
                    </View>
                  ))
              )}
              {currentEstimateItems(job).filter(
                (item: any) => item.decision !== "approved",
              ).length > 0 && (
                <>
                  <Text style={styles.fieldLabel}>
                    Excluded · not authorized
                  </Text>
                  {currentEstimateItems(job)
                    .filter((item: any) => item.decision !== "approved")
                    .map((item: any) => (
                      <View style={styles.note} key={item.id}>
                        <Text style={styles.noteText}>
                          {item.description} · {item.item_type}
                        </Text>
                        <Text
                          style={[styles.noteButtonText, { color: "#B45309" }]}
                        >
                          {decisionLabel(item.decision)}
                        </Text>
                      </View>
                    ))}
                </>
              )}
            </View>
            {job.inspection_report?.status === "submitted" && (
              <View style={styles.docBox}>
                <Text style={styles.fieldLabel}>
                  Submitted inspection findings · context only
                </Text>
                {(job.inspection_report.findings || []).map((finding: any) => (
                  <View style={styles.note} key={finding.id}>
                    <Text style={styles.noteText}>
                      {finding.component} · {finding.severity}
                    </Text>
                    <Text style={styles.muted}>{finding.description}</Text>
                    <Text style={styles.muted}>{finding.result}</Text>
                    <Text style={styles.muted}>
                      Recommendation: {finding.recommendation}
                    </Text>
                  </View>
                ))}
                <Text style={styles.muted}>
                  These findings do not authorize additional repair work.
                </Text>
              </View>
            )}
            {job.status === "in_progress" &&
              job.quality_inspections?.[0]?.outcome === "failed" && (
                <View style={styles.failBox}>
                  <Text style={styles.failTitle}>
                    Returned for correction · attempt{" "}
                    {job.quality_inspections[0].attempt_number}
                  </Text>
                  <Text style={styles.muted}>
                    Correct these failed checks, update the work record, then
                    submit again for independent reinspection.
                  </Text>
                  {job.quality_inspections[0].checklist_items
                    ?.filter((check: any) => check.result === "fail")
                    .map((check: any) => (
                      <View style={styles.note} key={check.id}>
                        <Text style={styles.noteText}>{check.label}</Text>
                        <Text style={styles.failText}>
                          {check.failure_reason}
                        </Text>
                      </View>
                    ))}
                </View>
              )}
            {job.status_history?.length > 0 && (
              <View style={styles.docBox}>
                <Text style={styles.fieldLabel}>Progress history</Text>
                {job.status_history.map((item: any) => (
                  <Text style={styles.muted} key={item.id}>
                    {labels[item.new_status] ?? item.new_status} ·{" "}
                    {new Date(item.changed_at).toLocaleString()} · Staff{" "}
                    {item.changed_by}
                  </Text>
                ))}
              </View>
            )}
            <Text style={styles.label}>Work documentation</Text>
            <TouchableOpacity
              disabled={job.status !== "in_progress"}
              onPress={() => openStructured(job)}
            >
              <Text
                style={[
                  styles.docToggle,
                  job.status !== "in_progress" && styles.muted,
                ]}
              >
                {structuredJob === job.id
                  ? "Hide documentation form"
                  : "Open work, parts & labor form"}
              </Text>
            </TouchableOpacity>
            {job.status === "completed_for_quality_check" && (
              <Text style={styles.muted}>
                Submitted for independent final inspection. Work is locked while
                inspection is active.
              </Text>
            )}
            {structuredJob === job.id && job.status === "in_progress" && (
              <View style={styles.docBox}>
                <Text style={styles.fieldLabel}>
                  Select approved parts used
                </Text>
                {currentEstimateItems(job)
                  .filter(
                    (item: any) =>
                      item.decision === "approved" && item.item_type === "part",
                  )
                  .map((item: any) => {
                    const draft = partDrafts[item.id];
                    return (
                      <View key={item.id} style={styles.selectionCard}>
                        <TouchableOpacity onPress={() => togglePart(item)}>
                          <Text style={styles.noteButtonText}>
                            {draft ? "✓ Selected" : "Select part"}
                          </Text>
                          <Text style={styles.noteText}>
                            {item.description} · approved quantity{" "}
                            {item.quantity}
                          </Text>
                        </TouchableOpacity>
                        {draft ? (
                          <TextInput
                            value={draft.quantity}
                            onChangeText={(quantity) =>
                              setPartDrafts((current) => ({
                                ...current,
                                [item.id]: { ...current[item.id], quantity },
                              }))
                            }
                            keyboardType="number-pad"
                            style={styles.compactInput}
                            placeholder="Quantity used"
                            placeholderTextColor="#94A3B8"
                          />
                        ) : null}
                      </View>
                    );
                  })}
                <Text style={styles.fieldLabel}>
                  Select approved labor performed
                </Text>
                {currentEstimateItems(job)
                  .filter(
                    (item: any) =>
                      item.decision === "approved" &&
                      item.item_type === "labor",
                  )
                  .map((item: any) => {
                    const draft = laborDrafts[item.id];
                    return (
                      <View key={item.id} style={styles.selectionCard}>
                        <TouchableOpacity onPress={() => toggleLabor(item)}>
                          <Text style={styles.noteButtonText}>
                            {draft ? "✓ Selected" : "Select labor"}
                          </Text>
                          <Text style={styles.noteText}>
                            {item.description}
                          </Text>
                        </TouchableOpacity>
                        {draft ? (
                          <>
                            <TextInput
                              value={draft.description}
                              onChangeText={(description) =>
                                setLaborDrafts((current) => ({
                                  ...current,
                                  [item.id]: {
                                    ...current[item.id],
                                    description,
                                  },
                                }))
                              }
                              style={styles.compactInput}
                              placeholder="Describe work performed"
                              placeholderTextColor="#94A3B8"
                            />
                            <TextInput
                              value={draft.minutes}
                              onChangeText={(minutes) =>
                                setLaborDrafts((current) => ({
                                  ...current,
                                  [item.id]: { ...current[item.id], minutes },
                                }))
                              }
                              keyboardType="number-pad"
                              style={styles.compactInput}
                              placeholder="Minutes worked"
                              placeholderTextColor="#94A3B8"
                            />
                          </>
                        ) : null}
                      </View>
                    );
                  })}
                <Text style={styles.fieldLabel}>Previously recorded parts</Text>
                {(job.parts_used || []).map((part: any) => (
                  <Text style={styles.muted} key={part.id}>
                    {part.part_name} × {part.quantity} · Estimate item{" "}
                    {part.estimate_revision_item_id}
                  </Text>
                ))}
                <Text style={styles.fieldLabel}>Previously recorded labor</Text>
                {(job.labor_entries || []).map((entry: any) => (
                  <Text style={styles.muted} key={entry.id}>
                    {entry.description} · {entry.minutes_worked} min · Estimate
                    item {entry.estimate_revision_item_id}
                  </Text>
                ))}
                <Text style={styles.fieldLabel}>Inspection findings</Text>
                <TextInput
                  value={inspection}
                  onChangeText={setInspection}
                  multiline
                  style={styles.noteInput}
                  placeholder="What did you find?"
                  placeholderTextColor="#94A3B8"
                />
                <Text style={styles.fieldLabel}>Completion summary</Text>
                <TextInput
                  value={workPerformed}
                  onChangeText={setWorkPerformed}
                  multiline
                  style={styles.noteInput}
                  placeholder="Describe the completed repair; explain if no parts or labor were required"
                  placeholderTextColor="#94A3B8"
                />
                <Text style={styles.muted}>
                  New rows are appended; existing work records are preserved.
                  Select only approved items from the current estimate revision.
                </Text>
                <TouchableOpacity
                  disabled={saving}
                  style={[styles.saveButton, saving && styles.disabled]}
                  onPress={() => saveStructured(job.id)}
                >
                  <Text style={styles.saveText}>
                    {saving ? "Saving..." : "Save work documentation"}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
            <Text style={styles.label}>Repair progress</Text>
            {job.status === "in_progress" && !job.work_performed?.trim() && (
              <Text style={styles.muted}>
                Save a meaningful work summary before quality-inspection
                handoff.
              </Text>
            )}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.statusRow}
            >
              {(nextStatuses[job.status] ?? []).map((status) => (
                <TouchableOpacity
                  disabled={
                    saving ||
                    (status === "completed_for_quality_check" &&
                      !job.work_performed?.trim())
                  }
                  key={status}
                  style={[
                    styles.statusButton,
                    (saving ||
                      (status === "completed_for_quality_check" &&
                        !job.work_performed?.trim())) &&
                      styles.disabled,
                  ]}
                  onPress={() => changeStatus(job, status)}
                >
                  <Text style={styles.statusButtonText}>
                    {status === "in_progress"
                      ? "Start work"
                      : status === "completed_for_quality_check"
                        ? "Submit for quality inspection"
                        : labels[status]}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TouchableOpacity
              style={styles.noteButton}
              onPress={() => setNoteJob(noteJob === job.id ? null : job.id)}
            >
              <Ionicons name="chatbubble-outline" size={16} color="#245FF2" />
              <Text style={styles.noteButtonText}>Add note</Text>
            </TouchableOpacity>
            {noteJob === job.id && (
              <View style={styles.noteComposer}>
                <View style={styles.statusRow}>
                  <TouchableOpacity
                    style={[
                      styles.statusButton,
                      noteVisibility !== "internal" && {
                        backgroundColor: "#E2E8F0",
                      },
                    ]}
                    onPress={() => setNoteVisibility("internal")}
                  >
                    <Text
                      style={[
                        styles.statusButtonText,
                        noteVisibility !== "internal" && { color: "#475569" },
                      ]}
                    >
                      Internal
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.statusButton,
                      noteVisibility !== "customer" && {
                        backgroundColor: "#E2E8F0",
                      },
                    ]}
                    onPress={() => setNoteVisibility("customer")}
                  >
                    <Text
                      style={[
                        styles.statusButtonText,
                        noteVisibility !== "customer" && { color: "#475569" },
                      ]}
                    >
                      Customer-visible
                    </Text>
                  </TouchableOpacity>
                </View>
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  placeholder={
                    noteVisibility === "internal"
                      ? "Internal workshop note (not shown to customers)"
                      : "Describe the latest customer update"
                  }
                  placeholderTextColor="#94A3B8"
                  multiline
                  style={styles.noteInput}
                />
                <TouchableOpacity
                  disabled={saving || !note.trim()}
                  style={[
                    styles.saveButton,
                    (!note.trim() || saving) && styles.disabled,
                  ]}
                  onPress={() => saveNote(job.id)}
                >
                  <Text style={styles.saveText}>
                    {saving ? "Saving..." : "Save note"}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
            {job.notes?.map((item: any) => (
              <View style={styles.note} key={item.id}>
                <Text style={styles.noteButtonText}>
                  {item.visibility === "internal"
                    ? "Internal note"
                    : "Customer-visible update"}
                </Text>
                <Text style={styles.noteText}>{item.note}</Text>
                <Text style={styles.muted}>
                  {item.author?.name || item.author?.email || "Workshop staff"}{" "}
                  · {new Date(item.created_at).toLocaleString()}
                </Text>
              </View>
            ))}
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#EEF4F8" },
  content: { padding: 22, paddingBottom: 44 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F3F8FC",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 18,
    backgroundColor: "#101D32",
    marginHorizontal: -22,
    marginTop: -22,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 20,
  },
  kicker: {
    color: "#8FB2FF",
    ...SF_TYPE.kicker,
  },
  title: { color: "#FFFFFF", ...SF_TYPE.heroTitle, marginTop: 4 },
  subtitle: { color: "#C8D5E8", ...SF_TYPE.secondary, marginTop: 4 },
  card: {
    backgroundColor: "#fff",
    borderColor: SF_COLORS.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  job: { color: SF_COLORS.muted, ...SF_TYPE.monoBold },
  badge: {
    backgroundColor: "#EAF0FF",
    borderRadius: 20,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  badgeText: { color: "#245FF2", ...SF_TYPE.badge },
  vehicle: { color: SF_COLORS.text, ...SF_TYPE.sectionTitle, marginTop: 15 },
  muted: { color: SF_COLORS.muted, ...SF_TYPE.secondary, marginTop: 4 },
  label: { color: SF_COLORS.muted, ...SF_TYPE.kicker, marginTop: 16 },
  fieldLabel: {
    color: SF_COLORS.muted,
    ...SF_TYPE.label,
    marginTop: 10,
  },
  complaint: { color: SF_COLORS.text, ...SF_TYPE.body, fontSize: 15, lineHeight: 22, marginTop: 5 },
  docToggle: {
    color: "#245FF2",
    ...SF_TYPE.buttonSmall,
    marginTop: 8,
  },
  docBox: {
    backgroundColor: "#F8FAFC",
    borderRadius: 10,
    marginTop: 10,
    padding: 12,
  },
  selectionCard: {
    backgroundColor: "#FFFFFF",
    borderColor: "#D8E2EF",
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 8,
    padding: 12,
  },
  compactInput: {
    backgroundColor: "#FFFFFF",
    borderColor: "#D8E2EF",
    borderRadius: 8,
    borderWidth: 1,
    color: SF_COLORS.text,
    ...SF_TYPE.input,
    fontSize: 15,
    marginTop: 8,
    padding: 10,
  },
  failBox: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
    borderWidth: 1,
    borderRadius: 10,
    marginTop: 10,
    padding: 12,
  },
  failTitle: { color: "#991B1B", ...SF_TYPE.label, fontFamily: SF_FONTS.extrabold },
  failText: { color: "#7F1D1D", ...SF_TYPE.secondary, marginTop: 5 },
  statusRow: { gap: 8, paddingTop: 8 },
  statusButton: {
    backgroundColor: "#245FF2",
    borderRadius: 8,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  statusButtonText: { color: "#fff", ...SF_TYPE.buttonSmall, fontSize: 13 },
  noteButton: {
    alignItems: "center",
    flexDirection: "row",
    gap: 7,
    marginTop: 17,
  },
  noteButtonText: { color: "#245FF2", ...SF_TYPE.buttonSmall },
  noteComposer: { marginTop: 10 },
  noteInput: {
    backgroundColor: "#FFF",
    borderColor: SF_COLORS.border,
    borderRadius: 8,
    borderWidth: 1,
    color: SF_COLORS.text,
    ...SF_TYPE.input,
    minHeight: 68,
    padding: 11,
    textAlignVertical: "top",
  },
  singleInput: {
    backgroundColor: "#FFF",
    borderColor: SF_COLORS.border,
    borderRadius: 8,
    borderWidth: 1,
    color: SF_COLORS.text,
    ...SF_TYPE.input,
    padding: 11,
  },
  saveButton: {
    alignSelf: "flex-end",
    backgroundColor: SF_COLORS.text,
    borderRadius: 8,
    marginTop: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  saveText: { color: "#fff", ...SF_TYPE.buttonSmall, fontSize: 13 },
  disabled: { opacity: 0.5 },
  note: {
    backgroundColor: "#F3F6FA",
    borderRadius: 8,
    marginTop: 9,
    padding: 11,
  },
  noteText: { color: SF_COLORS.text, ...SF_TYPE.secondary },
  empty: {
    alignItems: "center",
    backgroundColor: "#fff",
    borderColor: SF_COLORS.border,
    borderRadius: 14,
    borderWidth: 1,
    padding: 38,
  },
  emptyTitle: {
    color: SF_COLORS.text,
    ...SF_TYPE.sectionTitle,
    marginTop: 13,
  },
  error: {
    backgroundColor: "#FEF2F2",
    borderRadius: 10,
    marginBottom: 14,
    padding: 12,
  },
  errorText: { color: "#B91C1C", ...SF_TYPE.secondaryMedium },
  retry: { color: "#245FF2", ...SF_TYPE.buttonSmall, marginTop: 8 },
});
