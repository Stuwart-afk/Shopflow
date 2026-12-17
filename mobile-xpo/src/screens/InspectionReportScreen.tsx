import React, { useCallback, useState } from "react";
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

type Finding = {
  id?: string;
  component: string;
  description: string;
  result: string;
  severity: "low" | "medium" | "high" | "critical";
  recommendation: string;
  source: "requested_service" | "discovered_issue";
};

const SEVERITY_OPTIONS = [
  { key: "low", label: "Low", color: "#2563EB", bg: "#EFF6FF" },
  { key: "medium", label: "Medium", color: "#D97706", bg: "#FFFBEB" },
  { key: "high", label: "High", color: "#EA580C", bg: "#FFF7ED" },
  { key: "critical", label: "Critical", color: "#DC2626", bg: "#FEF2F2" },
] as const;

const SOURCE_OPTIONS = [
  { key: "requested_service", label: "Requested service" },
  { key: "discovered_issue", label: "Discovered issue" },
] as const;

const RESULT_QUICK_PICKS = [
  { value: "pass", label: "Pass" },
  { value: "attention_needed", label: "Attention needed" },
  { value: "fail", label: "Fail" },
] as const;

const FINDING_PRESETS = [
  {
    label: "Brake Pads Worn",
    component: "Brake system",
    description: "Brake pads are below safe thickness threshold.",
    result: "attention_needed",
    severity: "high" as const,
    recommendation: "Replace brake pads and inspect rotors.",
  },
  {
    label: "Fluid Leak",
    component: "Engine / Underbody",
    description: "Visible fluid seepage detected during inspection.",
    result: "attention_needed",
    severity: "medium" as const,
    recommendation: "Clean area, trace leak source, and replace worn seal/gasket.",
  },
  {
    label: "Battery Weak",
    component: "Battery & Charging",
    description: "Battery state-of-health / voltage tested low.",
    result: "attention_needed",
    severity: "medium" as const,
    recommendation: "Recommend battery replacement and charging system check.",
  },
  {
    label: "No Extra Issues",
    component: "General inspection",
    description: "Vehicle inspected; no additional defects found beyond requested service.",
    result: "pass",
    severity: "low" as const,
    recommendation: "Proceed with customer-requested service only.",
  },
];

const emptyFinding = (): Finding => ({
  component: "",
  description: "",
  result: "",
  severity: "low",
  recommendation: "",
  source: "requested_service",
});

function normalizeFinding(raw: any): Finding {
  return {
    id: raw?.id,
    component: String(raw?.component ?? ""),
    description: String(raw?.description ?? ""),
    result: String(raw?.result ?? ""),
    severity:
      raw?.severity === "medium" ||
      raw?.severity === "high" ||
      raw?.severity === "critical"
        ? raw.severity
        : "low",
    recommendation: String(raw?.recommendation ?? ""),
    source:
      raw?.source === "discovered_issue"
        ? "discovered_issue"
        : "requested_service",
  };
}

function formatApiError(requestError: any, fallback: string): string {
  const msg = requestError?.response?.data?.message;
  if (Array.isArray(msg)) {
    const joined = msg.filter(Boolean).join(" ").trim();
    if (joined) return joined;
  }
  if (typeof msg === "string" && msg.trim()) return msg.trim();
  return fallback;
}

export default function InspectionReportScreen({ route, navigation }: any) {
  const dialog = useDialog();
  const insets = useSafeAreaInsets();
  const jobId: string | undefined = route?.params?.jobId;

  const [report, setReport] = useState<any>(null);
  const [findings, setFindings] = useState<Finding[]>([emptyFinding()]);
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
      const saved = await api.getInspectionReport(jobId);
      setReport(saved);
      setFindings(
        saved?.findings?.length
          ? saved.findings.map(normalizeFinding)
          : [emptyFinding()],
      );
      setIsDirty(false);
    } catch (requestError: any) {
      if (requestError?.response?.status !== 404) {
        setError(formatApiError(requestError, "Unable to load report."));
      }
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const readOnly = report?.status === "submitted";

  const handleBack = () => {
    if (isDirty && !readOnly) {
      dialog.confirm({
        title: "Discard unsaved changes?",
        message: "You have unsaved inspection findings. Going back will lose your latest edits.",
        confirmLabel: "Discard",
        tone: "danger",
        onConfirm: () => navigation.goBack(),
      });
      return;
    }
    navigation.goBack();
  };

  const update = (index: number, key: keyof Finding, value: string) => {
    setIsDirty(true);
    setFindings((items) =>
      items.map((item, itemIndex) =>
        itemIndex === index ? ({ ...item, [key]: value } as Finding) : item,
      ),
    );
  };

  const validateFindings = () => {
    if (
      findings.length === 0 ||
      findings.some(
        (item) =>
          !item.component.trim() ||
          !item.description.trim() ||
          !item.result.trim() ||
          !item.recommendation.trim(),
      )
    ) {
      setError("Complete all required finding fields first.");
      return false;
    }
    return true;
  };

  const persistDraft = async () => {
    if (!jobId) return null;
    const saved = report
      ? await api.updateInspectionReport(jobId, findings)
      : await api.createInspectionReport(jobId, findings);
    setReport(saved);
    setFindings(
      saved?.findings?.length
        ? saved.findings.map(normalizeFinding)
        : [emptyFinding()],
    );
    setIsDirty(false);
    return saved;
  };

  const save = async () => {
    if (!validateFindings()) return;
    try {
      setSaving(true);
      setError("");
      await persistDraft();
      dialog.alert({
        title: "Draft saved",
        message: "Your inspection draft is saved.",
        tone: "success",
      });
    } catch (requestError: any) {
      setError(formatApiError(requestError, "Unable to save draft."));
    } finally {
      setSaving(false);
    }
  };

  const submit = () => {
    if (!jobId || !validateFindings()) return;
    setError("");
    dialog.confirm({
      title: "Submit inspection report?",
      message:
        "Your latest edits will be saved, locked, and sent directly to the Service Advisor.",
      confirmLabel: "Submit report",
      tone: "warning",
      onConfirm: async () => {
        try {
          setSaving(true);
          setError("");
          await persistDraft();
          const submitted = await api.submitInspectionReport(jobId);
          setReport(submitted);
          setFindings(
            submitted?.findings?.length
              ? submitted.findings.map(normalizeFinding)
              : [emptyFinding()],
          );
          setIsDirty(false);
          dialog.alert({
            title: "Report submitted",
            message: "The advisor can now review the structured findings.",
            tone: "success",
          });
        } catch (requestError: any) {
          setError(formatApiError(requestError, "Unable to submit report."));
        } finally {
          setSaving(false);
        }
      },
    });
  };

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
          <Text style={styles.kicker}>INITIAL INSPECTION</Text>
          <Text style={styles.title}>Inspection report</Text>
          <Text style={styles.subtitle}>
            {readOnly
              ? "Submitted report · read-only"
              : "Record observations and submit directly to the advisor."}
          </Text>
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {findings.map((finding, index) => (
          <View style={styles.card} key={finding.id || `finding-${index}`}>
            <View style={styles.row}>
              <Text style={styles.cardTitle}>Finding {index + 1}</Text>
              {!readOnly && findings.length > 1 ? (
                <TouchableOpacity
                  onPress={() => {
                    setIsDirty(true);
                    setFindings((items) => items.filter((_, i) => i !== index));
                  }}
                >
                  <Text style={styles.removeBtnText}>Remove</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {!readOnly ? (
              <View style={styles.presetWrap}>
                {FINDING_PRESETS.map((preset) => (
                  <TouchableOpacity
                    key={preset.label}
                    onPress={() => {
                      setIsDirty(true);
                      setFindings((items) =>
                        items.map((item, i) =>
                          i === index
                            ? {
                                ...item,
                                component: preset.component,
                                description: preset.description,
                                result: preset.result,
                                severity: preset.severity,
                                recommendation: preset.recommendation,
                                source:
                                  preset.label === "No Extra Issues"
                                    ? "requested_service"
                                    : "discovered_issue",
                              }
                            : item,
                        ),
                      );
                    }}
                    style={[
                      styles.presetChip,
                      preset.label === "No Extra Issues" &&
                        styles.presetChipGreen,
                    ]}
                  >
                    <Text
                      style={[
                        styles.presetChipText,
                        preset.label === "No Extra Issues" &&
                          styles.presetChipTextGreen,
                      ]}
                    >
                      + {preset.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            <Field
              label="Component *"
              value={finding.component}
              disabled={readOnly}
              onChangeText={(value) => update(index, "component", value)}
              placeholder="Brake system"
            />
            <Field
              label="Description *"
              value={finding.description}
              disabled={readOnly}
              onChangeText={(value) => update(index, "description", value)}
              placeholder="What was observed?"
              multiline
            />

            <Text style={styles.label}>Result *</Text>
            {!readOnly ? (
              <View style={styles.pillRow}>
                {RESULT_QUICK_PICKS.map((pick) => {
                  const selected = finding.result === pick.value;
                  return (
                    <TouchableOpacity
                      key={pick.value}
                      onPress={() => update(index, "result", pick.value)}
                      style={[
                        styles.pill,
                        selected && {
                          backgroundColor: "#0F172A",
                          borderColor: "#0F172A",
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.pillText,
                          selected && { color: "#FFFFFF" },
                        ]}
                      >
                        {pick.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}
            <TextInput
              editable={!readOnly}
              value={finding.result}
              onChangeText={(value) => update(index, "result", value)}
              placeholder="Inspection result (e.g. attention_needed, 2mm remaining)"
              placeholderTextColor="#94A3B8"
              style={[styles.input, readOnly && styles.readOnly]}
            />

            <Text style={styles.label}>Severity *</Text>
            <View style={styles.pillRow}>
              {SEVERITY_OPTIONS.map((opt) => {
                const selected = finding.severity === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    disabled={readOnly}
                    onPress={() => update(index, "severity", opt.key)}
                    style={[
                      styles.pill,
                      selected
                        ? { backgroundColor: opt.color, borderColor: opt.color }
                        : { backgroundColor: opt.bg, borderColor: SF_COLORS.border },
                      readOnly && !selected && { opacity: 0.55 },
                    ]}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        { color: selected ? "#FFFFFF" : opt.color },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Field
              label="Recommendation *"
              value={finding.recommendation}
              disabled={readOnly}
              onChangeText={(value) => update(index, "recommendation", value)}
              placeholder="Suggested action"
              multiline
            />

            <Text style={styles.label}>Source *</Text>
            <View style={styles.pillRow}>
              {SOURCE_OPTIONS.map((opt) => {
                const selected = finding.source === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    disabled={readOnly}
                    onPress={() => update(index, "source", opt.key)}
                    style={[
                      styles.pill,
                      { flex: 1 },
                      selected && {
                        backgroundColor: SF_COLORS.blue,
                        borderColor: SF_COLORS.blue,
                      },
                      readOnly && !selected && { opacity: 0.55 },
                    ]}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        selected && { color: "#FFFFFF" },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ))}

        {!readOnly ? (
          <>
            <TouchableOpacity
              onPress={() => {
                setIsDirty(true);
                setFindings((items) => [...items, emptyFinding()]);
              }}
              style={styles.addFindingBtn}
            >
              <Text style={styles.add}>+ Add another finding</Text>
            </TouchableOpacity>

            <View style={styles.actions}>
              <TouchableOpacity
                disabled={saving}
                style={styles.secondary}
                onPress={() => void save()}
              >
                <Text style={styles.secondaryText}>
                  {saving ? "Saving..." : "Save draft"}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={saving || findings.length === 0}
                style={[styles.primary, saving && styles.disabled]}
                onPress={submit}
              >
                <Text style={styles.primaryText}>Submit report</Text>
              </TouchableOpacity>
            </View>
          </>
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
          disabled && styles.readOnly,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SF_COLORS.bg },
  content: { padding: 22, paddingBottom: 80 },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: SF_COLORS.bg,
  },
  header: {
    backgroundColor: "#101D32",
    marginHorizontal: -22,
    marginTop: -22,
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
  subtitle: { color: "#C8D5E8", ...SF_TYPE.secondary, marginTop: 5 },
  error: {
    backgroundColor: "#FEF2F2",
    borderRadius: 9,
    color: "#B91C1C",
    ...SF_TYPE.secondaryMedium,
    marginTop: 16,
    padding: 12,
  },
  card: {
    backgroundColor: "#FFF",
    borderColor: SF_COLORS.border,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 16,
    padding: 16,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  cardTitle: {
    color: SF_COLORS.text,
    ...SF_TYPE.cardTitle,
    fontFamily: SF_FONTS.extrabold,
  },
  removeBtnText: { color: "#DC2626", ...SF_TYPE.buttonSmall, fontSize: 12 },
  add: { color: "#245FF2", ...SF_TYPE.buttonSmall },
  presetWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: 6,
  },
  presetChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#BFDBFE",
    backgroundColor: "#EFF6FF",
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  presetChipGreen: {
    borderColor: "#A7F3D0",
    backgroundColor: "#ECFDF5",
  },
  presetChipText: { fontSize: 11, fontWeight: "700", color: "#1D4ED8" },
  presetChipTextGreen: { color: "#047857" },
  label: { color: SF_COLORS.muted, ...SF_TYPE.label, marginTop: 14 },
  pillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 8,
  },
  pill: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    backgroundColor: "#F8FAFC",
    paddingHorizontal: 10,
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  pillText: {
    fontFamily: SF_FONTS.bold,
    fontSize: 12,
    color: "#334155",
  },
  input: {
    borderColor: SF_COLORS.border,
    borderRadius: 8,
    borderWidth: 1,
    color: SF_COLORS.text,
    ...SF_TYPE.input,
    marginTop: 6,
    padding: 11,
  },
  multiline: { minHeight: 74, textAlignVertical: "top" },
  readOnly: { backgroundColor: "#F1F5F9" },
  addFindingBtn: {
    marginTop: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#93C5FD",
    backgroundColor: "#EFF6FF",
    paddingVertical: 13,
    alignItems: "center",
  },
  actions: { flexDirection: "row", gap: 10, marginTop: 16 },
  primary: {
    backgroundColor: SF_COLORS.text,
    borderRadius: 8,
    flex: 1,
    padding: 14,
  },
  secondary: {
    backgroundColor: "#FFF",
    borderColor: "#CBD5E1",
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    padding: 14,
  },
  primaryText: {
    color: "#FFF",
    ...SF_TYPE.buttonSmall,
    textAlign: "center",
  },
  secondaryText: {
    color: SF_COLORS.text,
    ...SF_TYPE.buttonSmall,
    textAlign: "center",
  },
  disabled: { opacity: 0.5 },
});
