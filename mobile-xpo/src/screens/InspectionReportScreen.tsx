import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { api } from "../api";
import { SF_COLORS, SF_FONTS, SF_TYPE } from "../theme";
import { useDialog } from "../components/DialogProvider";

type Finding = {
  id?: string;
  component: string;
  description: string;
  result: string;
  severity: string;
  recommendation: string;
  source: string;
};
const FINDING_PRESETS = [
  {
    label: "Brake Pads Worn",
    component: "Brake system",
    description: "Brake pads are below safe thickness threshold.",
    result: "attention_needed",
    severity: "high",
    recommendation: "Replace brake pads and inspect rotors.",
  },
  {
    label: "Fluid Leak",
    component: "Engine / Underbody",
    description: "Visible fluid seepage detected during inspection.",
    result: "attention_needed",
    severity: "medium",
    recommendation: "Clean area, trace leak source, and replace worn seal/gasket.",
  },
  {
    label: "Battery Weak",
    component: "Battery & Charging",
    description: "Battery state-of-health / voltage tested low.",
    result: "attention_needed",
    severity: "medium",
    recommendation: "Recommend battery replacement and charging system check.",
  },
  {
    label: "No Extra Issues",
    component: "General inspection",
    description: "Vehicle inspected; no additional defects found beyond requested service.",
    result: "pass",
    severity: "low",
    recommendation: "Proceed with customer-requested service only.",
  },
] as const;

const emptyFinding = (): Finding => ({
  component: "",
  description: "",
  result: "",
  severity: "low",
  recommendation: "",
  source: "requested_service",
});

export default function InspectionReportScreen({ route, navigation }: any) {
  const dialog = useDialog();
  const jobId = route.params?.jobId;
  const [report, setReport] = useState<any>(null);
  const [findings, setFindings] = useState<Finding[]>([emptyFinding()]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setError("");
      const saved = await api.getInspectionReport(jobId);
      setReport(saved);
      setFindings(saved?.findings?.length ? saved.findings : [emptyFinding()]);
    } catch (requestError: any) {
      if (requestError.response?.status !== 404)
        setError(
          requestError.response?.data?.message || "Unable to load report.",
        );
    } finally {
      setLoading(false);
    }
  }, [jobId]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  const update = (index: number, key: keyof Finding, value: string) =>
    setFindings((items) =>
      items.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [key]: value } : item,
      ),
    );
  const save = async () => {
    if (
      findings.some(
        (item) =>
          !item.component.trim() ||
          !item.description.trim() ||
          !item.result.trim() ||
          !item.recommendation.trim(),
      )
    ) {
      setError("Complete all required finding fields first.");
      return;
    }
    try {
      setSaving(true);
      const saved = report
        ? await api.updateInspectionReport(jobId, findings)
        : await api.createInspectionReport(jobId, findings);
      setReport(saved);
      setFindings(saved.findings);
      dialog.alert({
        title: "Draft saved",
        message: "Your inspection draft is saved.",
        tone: "success",
      });
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || "Unable to save draft.");
    } finally {
      setSaving(false);
    }
  };
  const submit = () => {
    if (!report) return setError("Save the draft before submitting.");
    dialog.confirm({
      title: "Submit inspection report?",
      message: "Submitted findings are locked and sent directly to the Service Advisor.",
      confirmLabel: "Submit report",
      tone: "warning",
      onConfirm: async () => {
        try {
          setSaving(true);
          const submitted = await api.submitInspectionReport(jobId);
          setReport(submitted);
          setFindings(submitted.findings);
          dialog.alert({
            title: "Report submitted",
            message: "The advisor can now review the structured findings.",
            tone: "success",
          });
        } catch (requestError: any) {
          setError(
            requestError.response?.data?.message ||
              "Unable to submit report.",
          );
        } finally {
          setSaving(false);
        }
      },
    });
  };
  if (loading)
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#245FF2" />
      </View>
    );
  const readOnly = report?.status === "submitted";
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Text style={styles.back}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.kicker}>INITIAL INSPECTION</Text>
        <Text style={styles.title}>Inspection report</Text>
        <Text style={styles.subtitle}>
          {readOnly
            ? "Submitted report · read-only"
            : "Save a draft, then submit when complete."}
        </Text>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {findings.map((finding, index) => (
        <View style={styles.card} key={finding.id || index}>
          <View style={styles.row}>
            <Text style={styles.cardTitle}>Finding {index + 1}</Text>
            {!readOnly && index === findings.length - 1 ? (
              <Text
                style={styles.add}
                onPress={() =>
                  setFindings((items) => [...items, emptyFinding()])
                }
              >
                + Add
              </Text>
            ) : null}
          </View>
          {!readOnly ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
              {FINDING_PRESETS.map((preset) => (
                <TouchableOpacity
                  key={preset.label}
                  onPress={() =>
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
                    )
                  }
                  style={{
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: "#BFDBFE",
                    backgroundColor: "#EFF6FF",
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: "700", color: "#1D4ED8" }}>
                    + {preset.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
          <Field
            label="Component"
            value={finding.component}
            disabled={readOnly}
            onChangeText={(value) => update(index, "component", value)}
            placeholder="Brake system"
          />
          <Field
            label="Description"
            value={finding.description}
            disabled={readOnly}
            onChangeText={(value) => update(index, "description", value)}
            placeholder="What was observed?"
            multiline
          />
          <Field
            label="Result"
            value={finding.result}
            disabled={readOnly}
            onChangeText={(value) => update(index, "result", value)}
            placeholder="Inspection result"
          />
          <Field
            label="Severity"
            value={finding.severity}
            disabled={readOnly}
            onChangeText={(value) => update(index, "severity", value)}
            placeholder="low / medium / high / critical"
          />
          <Field
            label="Recommendation"
            value={finding.recommendation}
            disabled={readOnly}
            onChangeText={(value) => update(index, "recommendation", value)}
            placeholder="Suggested action"
            multiline
          />
          <Field
            label="Source"
            value={finding.source}
            disabled={readOnly}
            onChangeText={(value) => update(index, "source", value)}
            placeholder="requested_service or discovered_issue"
          />
        </View>
      ))}
      {!readOnly && (
        <View style={styles.actions}>
          <TouchableOpacity
            disabled={saving}
            style={styles.secondary}
            onPress={save}
          >
            <Text style={styles.secondaryText}>
              {saving ? "Saving..." : "Save draft"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            disabled={saving || !report}
            style={[styles.primary, (!report || saving) && styles.disabled]}
            onPress={submit}
          >
            <Text style={styles.primaryText}>Submit report</Text>
          </TouchableOpacity>
        </View>
      )}
      <Text style={styles.note}>
        Attachments are unavailable because no file-storage service is
        configured in ShopFlow.
      </Text>
    </ScrollView>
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
  center: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: SF_COLORS.bg },
  header: {
    backgroundColor: "#101D32",
    marginHorizontal: -22,
    marginTop: -22,
    padding: 22,
    paddingTop: 26,
  },
  back: { color: "#8FB2FF", ...SF_TYPE.buttonSmall, marginBottom: 22 },
  kicker: {
    color: "#8FB2FF",
    ...SF_TYPE.kicker,
  },
  title: { color: "#FFF", ...SF_TYPE.heroTitle, fontFamily: SF_FONTS.extrabold, marginTop: 5 },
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
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cardTitle: { color: SF_COLORS.text, ...SF_TYPE.cardTitle, fontFamily: SF_FONTS.extrabold },
  add: { color: "#245FF2", ...SF_TYPE.buttonSmall },
  label: { color: SF_COLORS.muted, ...SF_TYPE.label, marginTop: 14 },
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
  actions: { flexDirection: "row", gap: 10, marginTop: 18 },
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
  note: { color: SF_COLORS.muted, ...SF_TYPE.caption, marginTop: 18 },
});
