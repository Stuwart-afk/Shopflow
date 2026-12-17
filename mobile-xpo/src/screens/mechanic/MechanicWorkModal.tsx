import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import * as SecureStore from "expo-secure-store";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api";
import { SF_COLORS, SF_FONTS, SF_TYPE } from "../../theme";
import { useDialog } from "../../components/DialogProvider";
import { approvedEstimateItems, summaryMinimum } from "./mechanicHelpers";

type Props = {
  visible: boolean;
  job: any;
  onClose: () => void;
  onSaved: () => Promise<void>;
};

export default function MechanicWorkModal({
  visible,
  job,
  onClose,
  onSaved,
}: Props) {
  const insets = useSafeAreaInsets();
  const dialog = useDialog();
  const [inspection, setInspection] = useState<string>(job?.inspection_findings || "");
  const [workPerformed, setWorkPerformed] = useState<string>(job?.work_performed || "");
  const [partDrafts, setPartDrafts] = useState<
    Record<string, { part_name: string; quantity: string }>
  >({});
  const [laborDrafts, setLaborDrafts] = useState<
    Record<string, { description: string; minutes: string }>
  >({});
  const hasRecords=Boolean(job?.parts_used?.length || job?.labor_entries?.length ||
    Object.keys(partDrafts).length || Object.keys(laborDrafts).length);
  const remaining=Math.max(0,summaryMinimum(hasRecords)-workPerformed.trim().length);
  const [saving, setSaving] = useState(false);

  const jobId = job?.id;
  const draftKey = jobId && job?.assigned_mechanic_id
    ? `work.${job.assigned_mechanic_id}.${jobId}` : null;
  const [draftMessage, setDraftMessage] = useState("");
  const [draftBusy, setDraftBusy] = useState(false);

  // Keep only narrative fields. Parts and labor are append-only on the server.
  const handleDraft = async (action: "save" | "restore" | "discard") => {
    if (!draftKey || draftBusy || saving) return;
    setDraftBusy(true);
    try {
      if (action === "save") {
        await SecureStore.setItemAsync(draftKey, JSON.stringify({ inspection, workPerformed }));
        setDraftMessage("Summary and findings saved on this device. Parts and labor are excluded.");
      } else if (action === "discard") {
        await SecureStore.deleteItemAsync(draftKey);
        setDraftMessage("Local draft removed.");
      } else {
        const raw = await SecureStore.getItemAsync(draftKey);
        if (!raw) return setDraftMessage("No draft saved for this job.");
        const draft = JSON.parse(raw);
        setInspection(draft.inspection);
        setWorkPerformed(draft.workPerformed);
        setDraftMessage("Draft restored. Review both fields before submitting.");
      }
    } catch {
      setDraftMessage("Could not " + action + " this draft. Keep the form open and try again.");
    } finally {
      setDraftBusy(false);
    }
  };

  if (!job) return null;

  const approvedParts = approvedEstimateItems(job).filter(
    (item) => item.item_type === "part",
  );
  const approvedLabor = approvedEstimateItems(job).filter(
    (item) => item.item_type === "labor",
  );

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

  const save = async () => {
    try {
      setSaving(true);
      const parts_used = Object.entries(partDrafts).map(
        ([estimate_revision_item_id, draft]) => {
          const quantity = Number(draft.quantity);
          if (
            !draft.part_name.trim() ||
            !Number.isInteger(quantity) ||
            quantity < 1
          ) {
            throw new Error(
              "Enter a valid part name and positive quantity for every selected part.",
            );
          }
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
          ) {
            throw new Error(
              "Enter a meaningful labor description (8+ characters) and positive minutes.",
            );
          }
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

      await api.updateRepairDocumentation(job.id, payload);
      if (draftKey) {
        await SecureStore.deleteItemAsync(draftKey).catch(() => {
          dialog.alert({ title: "Work saved", message: "The local draft could not be removed. Discard it before restoring.", tone: "warning" });
        });
      }
      await onSaved();
      onClose();
    } catch (e: any) {
      dialog.alert({
        title: "Could not save documentation",
        message:
          e?.response?.data?.message ||
          e?.message ||
          "Please check your parts, labor, and summary details.",
        tone: "danger",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 14) }]}>
          <TouchableOpacity onPress={onClose} style={styles.backBtn}>
            <Ionicons name="close" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.topKicker}>{job.job_number}</Text>
            <Text style={styles.topTitle}>Work, parts & labor</Text>
          </View>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          <View style={styles.infoBanner}>
            <Ionicons
              name="shield-checkmark-outline"
              size={18}
              color={SF_COLORS.blue}
            />
            <Text style={styles.infoText}>
              Add only new parts and labor. Previously saved entries stay on the job.
            </Text>
          </View>

          <Text style={styles.sectionTitle}>Completion summary (required for QC)</Text>
          <TextInput
            value={workPerformed}
            onChangeText={setWorkPerformed}
            multiline
            style={[styles.input, styles.multiline]}
            placeholder="Describe the completed work and checks"
            placeholderTextColor="#94A3B8"
          />

          <Text accessibilityLiveRegion="polite" style={[SF_TYPE.caption,{marginTop:6,marginBottom:6,color:remaining?SF_COLORS.muted:SF_COLORS.success}]}>
            {remaining ? (hasRecords?"Add "+remaining+" more characters for QC.":"If no parts or labor were needed, explain why ("+remaining+" more characters)."):"Summary meets the QC length requirement."}
          </Text>

          <Text style={styles.sectionTitle}>Workshop inspection findings</Text>
          <TextInput
            value={inspection}
            onChangeText={setInspection}
            multiline
            style={[styles.input, styles.multiline]}
            placeholder="What did you observe during repair?"
            placeholderTextColor="#94A3B8"
          />

          {draftKey && (
            <View style={{ marginVertical: 14 }}>
              <Text style={styles.historyTitle}>Offline draft / summary and findings</Text>
              <Text style={styles.muted}>Restore replaces both text fields. Parts and labor stay in this form only.</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
                {(["save", "restore", "discard"] as const).map(action => (
                  <TouchableOpacity key={action} disabled={saving || draftBusy} onPress={() => void handleDraft(action)}>
                    <Text style={{ ...SF_TYPE.label, color: SF_COLORS.blue, paddingVertical: 14, textTransform: "capitalize" }}>
                      {action} draft
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {!!draftMessage && <Text accessibilityLiveRegion="polite" style={styles.muted}>{draftMessage}</Text>}
            </View>
          )}
          <Text style={styles.sectionTitle}>
            Approved parts used ({approvedParts.length})
          </Text>
          {approvedParts.length === 0 ? (
            <Text style={styles.muted}>
              No approved replacement parts in this estimate revision.
            </Text>
          ) : (
            approvedParts.map((item) => {
              const draft = partDrafts[item.id];
              return (
                <View
                  key={item.id}
                  style={[styles.selectCard, draft && styles.selectCardActive]}
                >
                  <TouchableOpacity
                    style={styles.selectHeader}
                    onPress={() => togglePart(item)}
                  >
                    <Ionicons
                      name={draft ? "checkmark-circle" : "ellipse-outline"}
                      size={22}
                      color={draft ? SF_COLORS.blue : "#94A3B8"}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{item.description}</Text>
                      <Text style={styles.muted}>
                        Approved quantity: {item.quantity}
                      </Text>
                    </View>
                  </TouchableOpacity>
                  {draft ? (
                    <View style={styles.draftRow}>
                      <Text style={styles.draftLabel}>Quantity used</Text>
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
                        placeholder="1"
                        placeholderTextColor="#94A3B8"
                      />
                    </View>
                  ) : null}
                </View>
              );
            })
          )}

          <Text style={styles.sectionTitle}>
            Approved labor performed ({approvedLabor.length})
          </Text>
          {approvedLabor.length === 0 ? (
            <Text style={styles.muted}>
              No approved labor lines in this estimate revision.
            </Text>
          ) : (
            approvedLabor.map((item) => {
              const draft = laborDrafts[item.id];
              return (
                <View
                  key={item.id}
                  style={[styles.selectCard, draft && styles.selectCardActive]}
                >
                  <TouchableOpacity
                    style={styles.selectHeader}
                    onPress={() => toggleLabor(item)}
                  >
                    <Ionicons
                      name={draft ? "checkmark-circle" : "ellipse-outline"}
                      size={22}
                      color={draft ? SF_COLORS.blue : "#94A3B8"}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{item.description}</Text>
                    </View>
                  </TouchableOpacity>
                  {draft ? (
                    <View style={styles.draftStack}>
                      <Text style={styles.draftLabel}>Work description</Text>
                      <TextInput
                        value={draft.description}
                        onChangeText={(description) =>
                          setLaborDrafts((current) => ({
                            ...current,
                            [item.id]: { ...current[item.id], description },
                          }))
                        }
                        style={styles.compactInput}
                        placeholder="Describe work performed"
                        placeholderTextColor="#94A3B8"
                      />
                      <Text style={styles.draftLabel}>Minutes worked</Text>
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
                        placeholder="30"
                        placeholderTextColor="#94A3B8"
                      />
                    </View>
                  ) : null}
                </View>
              );
            })
          )}

          {(job.parts_used?.length > 0 || job.labor_entries?.length > 0) && (
            <View style={{ marginVertical: 14 }}>
              <Text style={styles.historyTitle}>Previously recorded</Text>
              {(job.parts_used || []).map((part: any) => (
                <Text style={styles.historyLine} key={part.id}>
                  • {part.part_name} × {part.quantity}
                </Text>
              ))}
              {(job.labor_entries || []).map((entry: any) => (
                <Text style={styles.historyLine} key={entry.id}>
                  • {entry.description} ({entry.minutes_worked} min)
                </Text>
              ))}
            </View>
          )}
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity
            disabled={saving || draftBusy}
            style={[styles.primaryBtn, saving && styles.disabled]}
            onPress={save}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>Save work documentation</Text>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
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
  content: { padding: 20, paddingBottom: 36 },
  infoBanner: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    backgroundColor: SF_COLORS.blueSoft,
    borderRadius: 12,
    padding: 13,
  },
  infoText: { flex: 1, ...SF_TYPE.secondary, color: SF_COLORS.blue },
  sectionTitle: {
    ...SF_TYPE.label,
    fontFamily: SF_FONTS.bold,
    color: SF_COLORS.text,
    marginTop: 18,
    marginBottom: 8,
  },
  input: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    borderRadius: 10,
    padding: 12,
    ...SF_TYPE.input,
    color: SF_COLORS.text,
  },
  multiline: { minHeight: 88, textAlignVertical: "top" },
  muted: { ...SF_TYPE.secondary, color: SF_COLORS.muted },
  selectCard: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    borderRadius: 12,
    padding: 13,
    marginBottom: 10,
  },
  selectCardActive: {
    borderColor: SF_COLORS.blue,
    backgroundColor: "#F5F8FF",
  },
  selectHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  itemTitle: { ...SF_TYPE.bodySemiBold, color: SF_COLORS.text },
  draftRow: { marginTop: 10, gap: 6 },
  draftStack: { marginTop: 10, gap: 6 },
  draftLabel: { ...SF_TYPE.caption, color: SF_COLORS.muted },
  compactInput: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    borderRadius: 8,
    padding: 10,
    ...SF_TYPE.input,
    color: SF_COLORS.text,
  },
  historyCard: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    borderRadius: 12,
    padding: 14,
    marginTop: 16,
  },
  historyTitle: {
    ...SF_TYPE.label,
    fontFamily: SF_FONTS.bold,
    color: SF_COLORS.text,
    marginBottom: 6,
  },
  historyLine: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginTop: 3 },
  footer: {
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: SF_COLORS.border,
    padding: 16,
    paddingBottom: 26,
  },
  primaryBtn: {
    backgroundColor: SF_COLORS.blue,
    borderRadius: 12,
    height: 50,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: { color: "#FFFFFF", ...SF_TYPE.button },
  disabled: { opacity: 0.55 },
});
