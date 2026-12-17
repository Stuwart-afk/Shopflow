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
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api";
import { SF_COLORS, SF_FONTS, SF_TYPE } from "../../theme";
import { useDialog } from "../../components/DialogProvider";
import { approvedEstimateItems } from "./mechanicHelpers";

type Props = {
  visible: boolean;
  job: any;
  onClose: () => void;
  onSaved: () => Promise<void>;
};

export default function MechanicNotesModal({
  visible,
  job,
  onClose,
  onSaved,
}: Props) {
  const insets = useSafeAreaInsets();
  const dialog = useDialog();
  const [note, setNote] = useState("");
  const [visibility, setVisibility] = useState<"internal" | "customer">(
    "internal",
  );
  const [saving, setSaving] = useState(false);

  if (!job) return null;

  const approved = approvedEstimateItems(job);
  const notes = Array.isArray(job.notes) ? job.notes : [];

  const save = async () => {
    if (!note.trim()) return;
    try {
      setSaving(true);
      await api.addRepairNote(job.id, note.trim(), visibility);
      setNote("");
      await onSaved();
    } catch (e: any) {
      dialog.alert({
        title: "Could not save note",
        message: e?.response?.data?.message || "Please try again.",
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
            <Text style={styles.topKicker}>
              {job.job_number} · {job.vehicle?.plate_number || "Vehicle"}
            </Text>
            <Text style={styles.topTitle}>Repair notes</Text>
          </View>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          {approved.length > 0 ? (
            <View style={styles.scopeBanner}>
              <Text style={styles.scopeText}>
                Approved scope:{" "}
                {approved.map((item: any) => item.description).join(", ")}
              </Text>
            </View>
          ) : null}

          <Text style={styles.label}>Share this note with</Text>
          <View style={styles.segmentWrap}>
            <TouchableOpacity
              style={[
                styles.segmentBtn,
                visibility === "internal" && styles.segmentBtnActive,
              ]}
              onPress={() => setVisibility("internal")}
            >
              <Text
                style={[
                  styles.segmentText,
                  visibility === "internal" && styles.segmentTextActive,
                ]}
              >
                Internal · staff only
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.segmentBtn,
                visibility === "customer" && styles.segmentBtnActive,
              ]}
              onPress={() => setVisibility("customer")}
            >
              <Text
                style={[
                  styles.segmentText,
                  visibility === "customer" && styles.segmentTextActive,
                ]}
              >
                Customer-visible
              </Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.helper}>
            {visibility === "internal"
              ? "Only workshop staff (advisors, inspectors, admin) can see internal notes."
              : "Customers will see this update on their repair tracking screen."}
          </Text>

          <Text style={styles.label}>Note message</Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            multiline
            style={styles.input}
            placeholder={
              visibility === "internal"
                ? "Internal workshop note (e.g., caliper slide pin cleaned)"
                : "Customer update (e.g., new brake pads installed, testing now)"
            }
            placeholderTextColor="#94A3B8"
          />

          <TouchableOpacity
            disabled={saving || !note.trim()}
            style={[
              styles.saveBtn,
              (saving || !note.trim()) && styles.disabled,
            ]}
            onPress={save}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.saveBtnText}>Save work note</Text>
            )}
          </TouchableOpacity>

          <Text style={styles.logHeading}>Work log ({notes.length})</Text>
          {notes.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.muted}>No repair notes recorded yet.</Text>
            </View>
          ) : (
            notes.map((item: any) => (
              <View style={styles.noteCard} key={item.id}>
                <View style={styles.noteTop}>
                  <View
                    style={[
                      styles.visBadge,
                      item.visibility === "internal"
                        ? styles.visInternal
                        : styles.visCustomer,
                    ]}
                  >
                    <Text
                      style={[
                        styles.visText,
                        item.visibility === "internal"
                          ? styles.visTextInternal
                          : styles.visTextCustomer,
                      ]}
                    >
                      {item.visibility === "internal"
                        ? "Internal · staff only"
                        : "Customer-visible"}
                    </Text>
                  </View>
                  <Text style={styles.noteDate}>
                    {new Date(item.created_at).toLocaleString()}
                  </Text>
                </View>
                <Text style={styles.noteBody}>{item.note}</Text>
                <Text style={styles.noteAuthor}>
                  {item.author?.name || item.author?.email || "Workshop staff"}
                </Text>
              </View>
            ))
          )}
        </ScrollView>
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
  content: { padding: 20, paddingBottom: 40 },
  scopeBanner: {
    backgroundColor: SF_COLORS.successSoft,
    borderRadius: 12,
    padding: 13,
    marginBottom: 8,
  },
  scopeText: { ...SF_TYPE.secondaryMedium, color: SF_COLORS.success },
  label: {
    ...SF_TYPE.label,
    fontFamily: SF_FONTS.bold,
    color: SF_COLORS.text,
    marginTop: 14,
    marginBottom: 8,
  },
  segmentWrap: {
    flexDirection: "row",
    backgroundColor: "#E2E8F0",
    borderRadius: 10,
    padding: 3,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: "center",
    borderRadius: 8,
  },
  segmentBtnActive: { backgroundColor: "#FFFFFF" },
  segmentText: { ...SF_TYPE.label, fontSize: 13.5, color: SF_COLORS.muted },
  segmentTextActive: { color: SF_COLORS.blue, fontFamily: SF_FONTS.bold },
  helper: { ...SF_TYPE.caption, color: SF_COLORS.muted, marginTop: 6 },
  input: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    borderRadius: 10,
    padding: 12,
    minHeight: 96,
    textAlignVertical: "top",
    ...SF_TYPE.input,
    color: SF_COLORS.text,
  },
  saveBtn: {
    backgroundColor: SF_COLORS.blue,
    borderRadius: 12,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 14,
  },
  saveBtnText: { color: "#FFFFFF", ...SF_TYPE.button },
  disabled: { opacity: 0.5 },
  logHeading: {
    ...SF_TYPE.cardTitle,
    color: SF_COLORS.text,
    marginTop: 24,
    marginBottom: 10,
  },
  emptyCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 18,
    alignItems: "center",
  },
  muted: { ...SF_TYPE.secondary, color: SF_COLORS.muted },
  noteCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 14,
    marginBottom: 10,
  },
  noteTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  visBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  visInternal: { backgroundColor: "#F1F5F9" },
  visCustomer: { backgroundColor: SF_COLORS.blueSoft },
  visText: { ...SF_TYPE.caption, fontSize: 12.5 },
  visTextInternal: { color: SF_COLORS.neutralText },
  visTextCustomer: { color: SF_COLORS.blue },
  noteDate: { ...SF_TYPE.caption, fontSize: 12, color: SF_COLORS.muted },
  noteBody: { ...SF_TYPE.body, color: SF_COLORS.text, marginTop: 8 },
  noteAuthor: { ...SF_TYPE.caption, color: SF_COLORS.muted, marginTop: 6 },
});
