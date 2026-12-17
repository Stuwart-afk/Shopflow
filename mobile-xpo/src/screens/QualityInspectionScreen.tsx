import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../api";
import { SF_COLORS, SF_FONTS, SF_TYPE } from "../theme";
import { useDialog } from "../components/DialogProvider";

type Check = {
  id: string;
  label: string;
  is_required: boolean;
  result: "pass" | "fail" | null;
  notes?: string | null;
  failure_reason?: string | null;
};

function formatApiError(requestError: any, fallback: string): string {
  const msg = requestError?.response?.data?.message;
  if (Array.isArray(msg)) {
    const joined = msg.filter(Boolean).join(" ").trim();
    if (joined) return joined;
  }
  if (typeof msg === "string" && msg.trim()) return msg.trim();
  return fallback;
}

export default function QualityInspectionScreen({ route, navigation }: any) {
  const dialog = useDialog();
  const insets = useSafeAreaInsets();
  const jobId: string | undefined = route?.params?.jobId;

  const [job, setJob] = useState<any>(null);
  const [attempt, setAttempt] = useState<any>(null);
  const [checks, setChecks] = useState<Check[]>([]);
  const [notes, setNotes] = useState("");
  const [extraLabel, setExtraLabel] = useState("");
  const [loading, setLoading] = useState(Boolean(jobId));
  const [saving, setSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!jobId) {
      setLoading(false);
      return;
    }
    try {
      setError("");
      const data = await api.getQualityInspectionContext(jobId);
      setJob(data);
      const latest = data.quality_inspections?.[0] ?? null;
      setAttempt(latest);
      setChecks(latest?.checklist_items ?? []);
      setNotes(latest?.notes ?? "");
      setIsDirty(false);
    } catch (requestError: any) {
      setError(
        formatApiError(requestError, "Unable to load final-inspection details."),
      );
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const canEdit = job?.status === "quality_check" && attempt?.status === "draft";
  const readOnly = Boolean(attempt && attempt.status !== "draft");

  const handleBack = () => {
    if (isDirty && canEdit) {
      dialog.confirm({
        title: "Discard unsaved changes?",
        message:
          "You have unsaved QC checklist updates. Going back will lose your latest edits.",
        confirmLabel: "Discard",
        tone: "danger",
        onConfirm: () => navigation.goBack(),
      });
      return;
    }
    navigation.goBack();
  };

  const start = async () => {
    if (!jobId) return;
    try {
      setSaving(true);
      setError("");
      await api.startQualityInspection(jobId);
      await load();
    } catch (requestError: any) {
      setError(formatApiError(requestError, "Unable to start final inspection."));
    } finally {
      setSaving(false);
    }
  };

  const buildUpdatePayload = () => ({
    notes,
    checklist_items: checks.map((check) => ({
      id: check.id,
      ...(check.result ? { result: check.result } : {}),
      ...(check.notes !== undefined ? { notes: check.notes ?? "" } : {}),
      failure_reason: check.result === "pass" ? null : check.failure_reason ?? null,
    })),
  });

  const saveDraft = async (opts: { notify?: boolean } = {}) => {
    if (!jobId || !attempt || !canEdit) return null;
    try {
      setSaving(true);
      setError("");
      const saved = await api.updateQualityInspection(
        jobId,
        attempt.id,
        buildUpdatePayload(),
      );
      setAttempt(saved);
      setChecks(saved.checklist_items ?? []);
      setNotes(saved.notes ?? "");
      setIsDirty(false);
      if (opts.notify) {
        dialog.alert({
          title: "Draft saved",
          message: "Your final QC checklist draft has been saved.",
          tone: "success",
        });
      }
      return saved;
    } catch (requestError: any) {
      setError(
        formatApiError(requestError, "Unable to save the inspection draft."),
      );
      return null;
    } finally {
      setSaving(false);
    }
  };

  const addCheck = async () => {
    if (!jobId || !attempt || !canEdit) return;
    if (!extraLabel.trim()) {
      setError("Enter a name for the additional inspection check.");
      return;
    }
    try {
      setSaving(true);
      setError("");
      if (isDirty) {
        await api.updateQualityInspection(
          jobId,
          attempt.id,
          buildUpdatePayload(),
        );
      }
      const saved = await api.addQualityInspectionCheck(
        jobId,
        attempt.id,
        extraLabel.trim(),
        true,
      );
      setAttempt(saved);
      setChecks(saved.checklist_items ?? []);
      setExtraLabel("");
      setIsDirty(false);
    } catch (requestError: any) {
      setError(
        formatApiError(requestError, "Unable to add the inspection check."),
      );
    } finally {
      setSaving(false);
    }
  };

  const submit = () => {
    if (!jobId || !attempt || !canEdit) return;
    if (checks.some((check) => check.is_required && !check.result)) {
      const msg =
        "Mark every required checklist item pass or fail before submitting.";
      setError(msg);
      dialog.alert({
        title: "Incomplete checklist",
        message: msg,
        tone: "warning",
      });
      return;
    }
    if (
      checks.some(
        (check) =>
          check.result === "fail" &&
          (check.failure_reason ?? "").trim().length < 15,
      )
    ) {
      const msg =
        "Each failed item needs a meaningful reason of at least 15 characters.";
      setError(msg);
      dialog.alert({
        title: "Failure reason required",
        message: msg,
        tone: "warning",
      });
      return;
    }
    dialog.confirm({
      title: "Submit final inspection?",
      message:
        "Your latest updates will be saved and locked. A failed result returns the repair to the mechanic; a passing result makes it ready for pickup.",
      confirmLabel: "Submit pass / fail",
      tone: "warning",
      onConfirm: async () => {
        const saved = await saveDraft({ notify: false });
        if (!saved) return;
        try {
          setSaving(true);
          const submitted = await api.submitQualityInspection(jobId, saved.id);
          await load();
          dialog.alert({
            title:
              submitted.outcome === "passed"
                ? "Inspection passed"
                : "Corrections required",
            message:
              submitted.outcome === "passed"
                ? "The repair is now ready for pickup."
                : "The repair has been returned to the mechanic. A new inspection attempt is required after corrections.",
            tone: submitted.outcome === "passed" ? "success" : "warning",
          });
        } catch (requestError: any) {
          setError(
            formatApiError(requestError, "Unable to submit the final inspection."),
          );
        } finally {
          setSaving(false);
        }
      },
    });
  };

  const updateCheck = (index: number, patch: Partial<Check>) => {
    setIsDirty(true);
    setChecks((items) =>
      items.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    );
  };

  const passAllRemaining = () => {
    setIsDirty(true);
    setChecks((items) =>
      items.map((item) =>
        !item.result ? { ...item, result: "pass", failure_reason: null } : item,
      ),
    );
  };

  const totalChecks = checks.length;
  const checkedCount = useMemo(
    () => checks.filter((c) => c.result === "pass" || c.result === "fail").length,
    [checks],
  );
  const failCount = useMemo(
    () => checks.filter((c) => c.result === "fail").length,
    [checks],
  );
  const hasUnmarked = checkedCount < totalChecks;

  if (!jobId) {
    return (
      <View style={[styles.center, { padding: 24 }]}>
        <Text style={[styles.error, { width: "100%", textAlign: "center" }]}>
          Repair job ID was not provided.
        </Text>
        <TouchableOpacity
          style={[styles.primary, { flex: 0, marginTop: 16, paddingHorizontal: 24 }]}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.primaryText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#245FF2" />
      </View>
    );
  }

  const revisions = job?.estimate?.revisions ?? [];
  const currentRevision = revisions[revisions.length - 1];
  const approvedItems = (currentRevision?.items ?? []).filter(
    (item: any) => item.decision === "approved",
  );
  const canStart =
    job?.status === "completed_for_quality_check" ||
    (job?.status === "quality_check" && !attempt);
  const latestFailedChecks = (attempt?.checklist_items ?? []).filter(
    (check: Check) => check.result === "fail",
  );

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        style={styles.screen}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom + 64, 80) },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View
          style={[
            styles.header,
            { paddingTop: Math.max(insets.top + 12, 26) },
          ]}
        >
          <TouchableOpacity onPress={handleBack}>
            <Text style={styles.back}>‹ Back</Text>
          </TouchableOpacity>
          <Text style={styles.kicker}>VEHICLE INSPECTOR · FINAL QUALITY</Text>
          <Text style={styles.title}>Final inspection</Text>
          <Text style={styles.subtitle}>
            {job?.job_number} · {job?.vehicle?.make} {job?.vehicle?.model} ·{" "}
            {job?.vehicle?.plate_number}
          </Text>
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.statusCard}>
          <Text style={styles.sectionTitle}>Repair status</Text>
          <Text style={styles.body}>
            {String(job?.status ?? "").replaceAll("_", " ")}
          </Text>
          {attempt ? (
            <Text style={styles.muted}>
              Attempt {attempt.attempt_number} ·{" "}
              {attempt.status === "draft"
                ? "Draft"
                : attempt.outcome === "passed"
                  ? "Passed"
                  : "Failed"}
            </Text>
          ) : null}
          {canStart ? (
            <TouchableOpacity
              disabled={saving}
              style={styles.primary}
              onPress={start}
            >
              <Text style={styles.primaryText}>
                {saving
                  ? "Starting..."
                  : job.status === "quality_check"
                    ? "Start legacy inspection"
                    : "Start final inspection"}
              </Text>
            </TouchableOpacity>
          ) : null}
          {job?.status === "in_progress" && attempt?.outcome === "failed" ? (
            <Text style={styles.warningText}>
              The mechanic is correcting failed items. Reinspection becomes
              available after work is resubmitted.
            </Text>
          ) : null}
        </View>

        {job?.inspection_report?.status === "submitted" ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Initial inspection findings</Text>
            {(job.inspection_report.findings ?? []).map((finding: any) => (
              <View key={finding.id} style={styles.listRow}>
                <Text style={styles.itemTitle}>
                  {finding.component} · {finding.severity}
                </Text>
                <Text style={styles.body}>{finding.description}</Text>
                <Text style={styles.muted}>
                  Recommendation: {finding.recommendation}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Initial inspection findings</Text>
            <Text style={styles.muted}>
              No submitted initial inspection report is available.
            </Text>
          </View>
        )}

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Current approved repair scope</Text>
          {approvedItems.length ? (
            approvedItems.map((item: any) => (
              <View key={item.id} style={styles.scopeRow}>
                <Text style={styles.itemTitle}>{item.description}</Text>
                <Text style={styles.muted}>
                  {item.item_type} · approved in revision{" "}
                  {currentRevision.revision_number}
                </Text>
              </View>
            ))
          ) : (
            <Text style={styles.warningText}>
              No approved items were returned for the current estimate revision.
            </Text>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Mechanic work records</Text>
          <Text style={styles.label}>Completion summary</Text>
          <Text style={styles.body}>
            {job?.work_performed || "No completion summary recorded."}
          </Text>
          <Text style={styles.label}>Parts recorded</Text>
          {(job?.parts_used ?? []).length ? (
            job.parts_used.map((part: any) => (
              <Text key={part.id} style={styles.listText}>
                {part.part_name} × {part.quantity}
                {part.notes ? ` · ${part.notes}` : ""}
              </Text>
            ))
          ) : (
            <Text style={styles.muted}>No parts recorded.</Text>
          )}
          <Text style={styles.label}>Labor recorded</Text>
          {(job?.labor_entries ?? []).length ? (
            job.labor_entries.map((labor: any) => (
              <Text key={labor.id} style={styles.listText}>
                {labor.description} · {labor.minutes_worked} min
              </Text>
            ))
          ) : (
            <Text style={styles.muted}>No labor entries recorded.</Text>
          )}
        </View>

        {attempt ? (
          <View style={styles.card}>
            <View style={styles.checklistHeaderRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionTitle}>
                  Checklist · attempt {attempt.attempt_number}
                </Text>
                <Text style={styles.muted}>
                  {checkedCount} / {totalChecks} checked
                </Text>
              </View>
              {canEdit && hasUnmarked ? (
                <TouchableOpacity
                  disabled={saving}
                  onPress={passAllRemaining}
                  style={styles.passAllBtn}
                >
                  <Text style={styles.passAllText}>Pass all remaining</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${totalChecks > 0 ? Math.round((checkedCount / totalChecks) * 100) : 0}%`,
                    backgroundColor: failCount > 0 ? "#D97706" : "#059669",
                  },
                ]}
              />
            </View>

            {(checks ?? []).map((check, index) => {
              const failLen = (check.failure_reason ?? "").trim().length;
              return (
                <View key={check.id} style={styles.checkCard}>
                  <View style={styles.checkHeader}>
                    <Text style={styles.itemTitle}>{check.label}</Text>
                    <Text style={styles.required}>
                      {check.is_required ? "REQUIRED" : "OPTIONAL"}
                    </Text>
                  </View>
                  <View style={styles.resultRow}>
                    <TouchableOpacity
                      disabled={!canEdit || saving}
                      onPress={() =>
                        updateCheck(index, {
                          result: "pass",
                          failure_reason: null,
                        })
                      }
                      style={[
                        styles.resultButton,
                        check.result === "pass" && styles.passSelected,
                        (readOnly || !canEdit) && styles.disabled,
                      ]}
                    >
                      <Text
                        style={[
                          styles.resultText,
                          check.result === "pass" && styles.selectedText,
                        ]}
                      >
                        Pass
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      disabled={!canEdit || saving}
                      onPress={() => updateCheck(index, { result: "fail" })}
                      style={[
                        styles.resultButton,
                        check.result === "fail" && styles.failSelected,
                        (readOnly || !canEdit) && styles.disabled,
                      ]}
                    >
                      <Text
                        style={[
                          styles.resultText,
                          check.result === "fail" && styles.selectedText,
                        ]}
                      >
                        Fail
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {check.result === "fail" ? (
                    <View>
                      <Field
                        label="Failure reason (required)"
                        value={check.failure_reason ?? ""}
                        disabled={!canEdit}
                        onChangeText={(value) =>
                          updateCheck(index, { failure_reason: value })
                        }
                        placeholder="Describe what failed and what must be corrected (min 15 chars)"
                        multiline
                      />
                      <Text
                        style={[
                          styles.charCounter,
                          { color: failLen >= 15 ? "#047857" : "#B91C1C" },
                        ]}
                      >
                        {failLen} / 15 minimum characters
                      </Text>
                    </View>
                  ) : null}

                  {canEdit ? (
                    <Field
                      label="Check notes"
                      value={check.notes ?? ""}
                      disabled={false}
                      onChangeText={(value) =>
                        updateCheck(index, { notes: value })
                      }
                      placeholder="Optional inspection note"
                      multiline
                    />
                  ) : check.notes?.trim() ? (
                    <View style={styles.readOnlyNoteBox}>
                      <Text style={styles.readOnlyNoteLabel}>Check note</Text>
                      <Text style={styles.listText}>{check.notes}</Text>
                    </View>
                  ) : null}
                </View>
              );
            })}

            {canEdit ? (
              <View style={styles.addCheckBox}>
                <Field
                  label="Additional inspector check"
                  value={extraLabel}
                  disabled={saving}
                  onChangeText={setExtraLabel}
                  placeholder="e.g. Road-test braking response"
                />
                <TouchableOpacity
                  disabled={saving}
                  style={styles.secondary}
                  onPress={addCheck}
                >
                  <Text style={styles.secondaryText}>
                    {saving ? "Working..." : "Add required check"}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {canEdit ? (
              <Field
                label="Overall inspection notes"
                value={notes}
                disabled={false}
                onChangeText={(val) => {
                  setIsDirty(true);
                  setNotes(val);
                }}
                placeholder="Record any relevant final-inspection observations"
                multiline
              />
            ) : notes.trim() ? (
              <View style={{ marginTop: 12 }}>
                <Text style={styles.label}>Overall inspection notes</Text>
                <Text style={styles.body}>{notes}</Text>
              </View>
            ) : null}

            {readOnly ? (
              <View
                style={
                  attempt.outcome === "passed" ? styles.passBox : styles.failBox
                }
              >
                <Text
                  style={
                    attempt.outcome === "passed"
                      ? styles.passTitle
                      : styles.failTitle
                  }
                >
                  Submitted · {attempt.outcome === "passed" ? "PASS" : "FAIL"}
                </Text>
                {attempt.outcome === "failed"
                  ? latestFailedChecks.map((check: Check) => (
                      <Text key={check.id} style={styles.failBody}>
                        {check.label}: {check.failure_reason}
                      </Text>
                    ))
                  : null}
                <Text style={styles.muted}>
                  Submitted{" "}
                  {attempt.submitted_at
                    ? new Date(attempt.submitted_at).toLocaleString()
                    : ""}
                </Text>
              </View>
            ) : null}

            {canEdit ? (
              <View style={styles.actions}>
                <TouchableOpacity
                  disabled={saving}
                  style={styles.secondary}
                  onPress={() => void saveDraft({ notify: true })}
                >
                  <Text style={styles.secondaryText}>
                    {saving ? "Saving..." : "Save draft"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={saving}
                  style={styles.primary}
                  onPress={submit}
                >
                  <Text style={styles.primaryText}>
                    {saving ? "Submitting..." : "Submit pass / fail"}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        ) : null}

        {job?.quality_inspections?.length > 1 ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Earlier attempts</Text>
            {job.quality_inspections.slice(1).map((prior: any) => (
              <View key={prior.id} style={styles.listRow}>
                <Text style={styles.itemTitle}>
                  Attempt {prior.attempt_number} ·{" "}
                  {prior.outcome === "passed"
                    ? "Passed"
                    : prior.outcome === "failed"
                      ? "Failed"
                      : "Draft"}
                </Text>
                <Text style={styles.muted}>
                  {prior.submitted_at
                    ? new Date(prior.submitted_at).toLocaleString()
                    : "Not submitted"}
                </Text>
                {(prior.checklist_items ?? [])
                  .filter((check: any) => check.result === "fail")
                  .map((check: any) => (
                    <Text key={check.id} style={styles.failBody}>
                      {check.label}: {check.failure_reason}
                    </Text>
                  ))}
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({
  label,
  value,
  disabled,
  onChangeText,
  placeholder,
  multiline,
}: {
  label: string;
  value: string;
  disabled: boolean;
  onChangeText: (value: string) => void;
  placeholder: string;
  multiline?: boolean;
}) {
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        editable={!disabled}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#94A3B8"
        multiline={multiline}
        style={[
          styles.input,
          multiline && styles.multiline,
          disabled && styles.disabled,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SF_COLORS.bg },
  content: { padding: 20, paddingBottom: 80 },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: SF_COLORS.bg,
  },
  header: {
    backgroundColor: "#101D32",
    marginHorizontal: -20,
    marginTop: -20,
    padding: 22,
    paddingTop: 26,
  },
  back: { color: "#8FB2FF", ...SF_TYPE.buttonSmall, marginBottom: 18 },
  kicker: { color: "#8FB2FF", ...SF_TYPE.kicker },
  title: {
    color: "#FFF",
    ...SF_TYPE.heroTitle,
    fontFamily: SF_FONTS.extrabold,
    marginTop: 5,
  },
  subtitle: { color: "#C8D5E8", ...SF_TYPE.secondary, marginTop: 6 },
  error: {
    backgroundColor: "#FEF2F2",
    borderRadius: 9,
    color: "#B91C1C",
    ...SF_TYPE.secondaryMedium,
    marginTop: 14,
    padding: 12,
  },
  statusCard: {
    backgroundColor: "#EFF6FF",
    borderColor: "#BFDBFE",
    borderWidth: 1,
    borderRadius: 13,
    marginTop: 16,
    padding: 16,
  },
  card: {
    backgroundColor: "#FFF",
    borderColor: SF_COLORS.border,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 14,
    padding: 16,
  },
  sectionTitle: {
    color: SF_COLORS.text,
    ...SF_TYPE.cardTitle,
    fontFamily: SF_FONTS.extrabold,
  },
  checklistHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  passAllBtn: {
    backgroundColor: "#ECFDF5",
    borderColor: "#A7F3D0",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  passAllText: {
    fontFamily: SF_FONTS.bold,
    fontSize: 12,
    color: "#047857",
  },
  progressTrack: {
    height: 7,
    backgroundColor: "#E2E8F0",
    borderRadius: 999,
    overflow: "hidden",
    marginTop: 10,
  },
  progressFill: {
    height: "100%",
    borderRadius: 999,
  },
  body: {
    color: "#334155",
    ...SF_TYPE.body,
    fontSize: 15,
    lineHeight: 22,
    marginTop: 7,
  },
  muted: { color: SF_COLORS.muted, ...SF_TYPE.secondary, marginTop: 5 },
  label: { color: SF_COLORS.muted, ...SF_TYPE.label, marginTop: 13 },
  input: {
    borderColor: SF_COLORS.border,
    borderRadius: 8,
    borderWidth: 1,
    color: SF_COLORS.text,
    ...SF_TYPE.input,
    marginTop: 6,
    padding: 11,
    backgroundColor: "#FFF",
  },
  multiline: { minHeight: 74, textAlignVertical: "top" },
  charCounter: {
    fontFamily: SF_FONTS.semibold,
    fontSize: 11,
    marginTop: 4,
  },
  readOnlyNoteBox: {
    marginTop: 10,
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  readOnlyNoteLabel: {
    fontFamily: SF_FONTS.bold,
    fontSize: 11,
    color: SF_COLORS.muted,
  },
  itemTitle: {
    color: SF_COLORS.text,
    ...SF_TYPE.bodySemiBold,
    fontFamily: SF_FONTS.bold,
  },
  listRow: {
    borderTopColor: "#E2E8F0",
    borderTopWidth: 1,
    marginTop: 11,
    paddingTop: 11,
  },
  scopeRow: {
    borderTopColor: "#E2E8F0",
    borderTopWidth: 1,
    marginTop: 10,
    paddingTop: 10,
  },
  listText: { color: "#334155", ...SF_TYPE.secondary, marginTop: 4 },
  warningText: {
    color: "#92400E",
    ...SF_TYPE.secondaryMedium,
    marginTop: 10,
  },
  checkCard: {
    backgroundColor: "#F8FAFC",
    borderColor: "#E2E8F0",
    borderWidth: 1,
    borderRadius: 10,
    marginTop: 12,
    padding: 13,
  },
  checkHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  required: { color: "#475569", ...SF_TYPE.kicker },
  resultRow: { flexDirection: "row", gap: 8, marginTop: 11 },
  resultButton: {
    alignItems: "center",
    borderColor: "#CBD5E1",
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    padding: 11,
  },
  resultText: { color: "#475569", ...SF_TYPE.buttonSmall },
  passSelected: { backgroundColor: "#059669", borderColor: "#059669" },
  failSelected: { backgroundColor: "#B91C1C", borderColor: "#B91C1C" },
  selectedText: { color: "#FFF" },
  addCheckBox: {
    borderTopColor: "#E2E8F0",
    borderTopWidth: 1,
    marginTop: 15,
    paddingTop: 5,
  },
  actions: { flexDirection: "row", gap: 9, marginTop: 16 },
  primary: {
    alignItems: "center",
    backgroundColor: SF_COLORS.text,
    borderRadius: 8,
    flex: 1,
    justifyContent: "center",
    marginTop: 12,
    padding: 13,
  },
  primaryText: { color: "#FFF", ...SF_TYPE.buttonSmall },
  secondary: {
    alignItems: "center",
    borderColor: "#CBD5E1",
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    justifyContent: "center",
    marginTop: 12,
    padding: 13,
  },
  secondaryText: { color: "#334155", ...SF_TYPE.buttonSmall },
  passBox: {
    backgroundColor: "#ECFDF5",
    borderRadius: 9,
    marginTop: 12,
    padding: 13,
  },
  failBox: {
    backgroundColor: "#FEF2F2",
    borderRadius: 9,
    marginTop: 12,
    padding: 13,
  },
  passTitle: {
    color: "#047857",
    ...SF_TYPE.label,
    fontFamily: SF_FONTS.extrabold,
  },
  failTitle: {
    color: "#991B1B",
    ...SF_TYPE.label,
    fontFamily: SF_FONTS.extrabold,
  },
  failBody: { color: "#7F1D1D", ...SF_TYPE.secondary, marginTop: 6 },
  disabled: { opacity: 0.65 },
});
