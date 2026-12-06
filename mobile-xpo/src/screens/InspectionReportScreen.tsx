import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { api } from "../api";

type Finding = {
  id?: string;
  component: string;
  description: string;
  result: string;
  severity: string;
  recommendation: string;
  source: string;
};
const emptyFinding = (): Finding => ({
  component: "",
  description: "",
  result: "",
  severity: "low",
  recommendation: "",
  source: "requested_service",
});

export default function InspectionReportScreen({ route, navigation }: any) {
  const jobId = route.params?.jobId;
  const [report, setReport] = useState<any>(null);
  const [findings, setFindings] = useState<Finding[]>([emptyFinding()]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const load = async () => {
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
  };
  useFocusEffect(
    useCallback(() => {
      load();
    }, [jobId]),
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
      Alert.alert("Draft saved", "Your inspection draft is saved.");
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || "Unable to save draft.");
    } finally {
      setSaving(false);
    }
  };
  const submit = () => {
    if (!report) return setError("Save the draft before submitting.");
    Alert.alert("Submit report?", "Submitted findings cannot be edited.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Submit",
        style: "destructive",
        onPress: async () => {
          try {
            setSaving(true);
            const submitted = await api.submitInspectionReport(jobId);
            setReport(submitted);
            setFindings(submitted.findings);
            Alert.alert(
              "Report submitted",
              "The advisor can now review the structured findings.",
            );
          } catch (requestError: any) {
            setError(
              requestError.response?.data?.message ||
                "Unable to submit report.",
            );
          } finally {
            setSaving(false);
          }
        },
      },
    ]);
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
  screen: { flex: 1, backgroundColor: "#EEF4F8" },
  content: { padding: 22, paddingBottom: 44 },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  header: {
    backgroundColor: "#101D32",
    marginHorizontal: -22,
    marginTop: -22,
    padding: 22,
    paddingTop: 26,
  },
  back: { color: "#8FB2FF", fontSize: 13, fontWeight: "700", marginBottom: 22 },
  kicker: {
    color: "#8FB2FF",
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1,
  },
  title: { color: "#FFF", fontSize: 27, fontWeight: "800", marginTop: 5 },
  subtitle: { color: "#C8D5E8", fontSize: 12, marginTop: 5 },
  error: {
    backgroundColor: "#FEF2F2",
    borderRadius: 9,
    color: "#B91C1C",
    marginTop: 16,
    padding: 12,
  },
  card: {
    backgroundColor: "#FFF",
    borderColor: "#E1E7EF",
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 16,
    padding: 15,
  },
  row: { flexDirection: "row", justifyContent: "space-between" },
  cardTitle: { color: "#17253C", fontSize: 16, fontWeight: "800" },
  add: { color: "#245FF2", fontSize: 12, fontWeight: "700" },
  label: { color: "#64748B", fontSize: 11, fontWeight: "700", marginTop: 14 },
  input: {
    borderColor: "#E1E7EF",
    borderRadius: 8,
    borderWidth: 1,
    color: "#17253C",
    marginTop: 6,
    padding: 10,
  },
  multiline: { minHeight: 68, textAlignVertical: "top" },
  readOnly: { backgroundColor: "#F1F5F9" },
  actions: { flexDirection: "row", gap: 10, marginTop: 18 },
  primary: {
    backgroundColor: "#17253C",
    borderRadius: 8,
    flex: 1,
    padding: 13,
  },
  secondary: {
    backgroundColor: "#FFF",
    borderColor: "#CBD5E1",
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    padding: 13,
  },
  primaryText: {
    color: "#FFF",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
  secondaryText: {
    color: "#17253C",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
  disabled: { opacity: 0.5 },
  note: { color: "#64748B", fontSize: 11, marginTop: 18 },
});
