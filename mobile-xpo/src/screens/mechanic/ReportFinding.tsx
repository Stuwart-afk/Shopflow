import { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Modal,
  Image,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Switch,
} from "react-native";
import { pickPhoto } from "../../lib/pickPhoto";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api";
import { SF_COLORS } from "../../theme";

const empty = {
  title: "",
  description: "",
  recommendation: "",
  minutes: "",
  severity: "minor",
  photos: [] as string[],
  blocking: false,
};
export default function ReportFinding({
  jobId,
  existing,
  refresh,
}: {
  jobId: string;
  existing?: import("../../components/RepairFinding").Finding;
  refresh: () => Promise<void>;
}) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [draft, set] = useState(
    existing
      ? {
          ...empty,
          ...existing,
          minutes: String(existing.minutes),
          blocking: !!existing.blocking,
        }
      : empty,
  );
  const [requestKey, renew] = useState(
    () => Date.now().toString(36) + "_" + Math.random().toString(36).slice(2),
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const critical = draft.severity === "critical";
  const blocking = critical || draft.blocking;
  function change(fields: Partial<typeof draft>) {
    set((current) => ({ ...current, ...fields }));
    setError("");
  }
  async function pick(camera: boolean) {
    setSaving(true);
    try {
      const uri = await pickPhoto(camera);
      if (uri) change({ photos: [...draft.photos, uri].slice(0, 3) });
    } catch {
      setError("Cannot open that photo. Try another image.");
    } finally {
      setSaving(false);
    }
  }
  async function submit() {
    if (
      !draft.title.trim() ||
      !draft.recommendation.trim() ||
      !draft.description.trim()
    )
      return setError("Enter the title, observations and recommended work.");
    if (!draft.minutes.trim())
      return setError("Enter extra minutes or choose no additional time.");
    if (
      draft.severity !== "minor" &&
      !draft.photos.length &&
      !existing?.has_photo
    )
      return setError("Attach photo evidence before submitting.");
    const data = new FormData();
    for (const field of [
      "title",
      "description",
      "recommendation",
      "severity",
    ] as const)
      data.append(field, draft[field].trim());
    data.append("minutes", draft.minutes || "0");
    data.append("blocking", String(blocking));
    if (existing) data.append("edit_id", existing.id);
    else data.append("request_key", requestKey);
    for (const uri of draft.photos)
      data.append("photo", {
        uri,
        name: "finding.jpg",
        type: "image/jpeg",
      } as unknown as Blob);
    setSaving(true);
    try {
      await api.reportFinding(jobId, data);
      if (!existing) set(empty);
      renew(
        Date.now().toString(36) + "_" + Math.random().toString(36).slice(2),
      );
      setOpen(false);
      setError("");
    } catch {
      setError(
        "Submission failed. Check your connection and refresh the job before retrying.",
      );
      return;
    } finally {
      setSaving(false);
    }
    await refresh();
  }
  return (
    <>
      <TouchableOpacity style={s.primary} onPress={() => setOpen(true)}>
        <Text style={s.white}>
          {existing
            ? "Correct finding #" + existing.number
            : "+ Report new finding"}
        </Text>
      </TouchableOpacity>
      <Modal
        visible={open}
        animationType="slide"
        onRequestClose={() => {
          if (!saving) setOpen(false);
        }}
      >
        <KeyboardAvoidingView
          style={{ flex: 1, paddingTop: insets.top }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: 18,
            }}
          >
            <Text style={{ fontSize: 19, fontWeight: "700", flex: 1 }}>
              Report new finding
            </Text>
            <TouchableOpacity
              disabled={saving}
              style={s.choice}
              onPress={() => setOpen(false)}
            >
              <Text>Close</Text>
            </TouchableOpacity>
          </View>
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              padding: 18,
              gap: 12,
              paddingBottom: insets.bottom + 28,
            }}
          >
            <Text style={s.label}>Finding title</Text>
            <TextInput
              style={s.input}
              placeholder="e.g. Cracked lower bushing"
              value={draft.title}
              maxLength={100}
              onChangeText={(title) => change({ title })}
            />
            <Text style={s.label}>What did you find?</Text>
            <TextInput
              style={[s.input, { minHeight: 90 }]}
              multiline
              maxLength={1200}
              value={draft.description}
              onChangeText={(description) => change({ description })}
            />
            <Text style={s.label}>Recommended work</Text>
            <TextInput
              style={s.input}
              multiline
              maxLength={500}
              value={draft.recommendation}
              onChangeText={(recommendation) => change({ recommendation })}
            />
            <Text style={s.label}>Extra time in minutes (required)</Text>
            <TouchableOpacity
              style={s.choice}
              onPress={() => change({ minutes: "0" })}
            >
              <Text>No additional time</Text>
            </TouchableOpacity>
            <TextInput
              style={s.input}
              keyboardType="number-pad"
              maxLength={4}
              value={draft.minutes}
              onChangeText={(v) =>
                change({ minutes: v.replace(/[^0-9]/g, "") })
              }
            />
            <Text style={s.label}>Severity</Text>
            <View style={s.row}>
              {["minor", "major", "critical"].map((value) => (
                <TouchableOpacity
                  accessibilityRole="radio"
                  accessibilityState={{ checked: draft.severity === value }}
                  key={value}
                  onPress={() => change({ severity: value })}
                  style={draft.severity === value ? s.primary : s.choice}
                >
                  <Text style={draft.severity === value ? s.white : s.label}>
                    {value === "critical"
                      ? "Safety-critical"
                      : value === "major"
                        ? "Major"
                        : "Minor"}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={s.label}>
              Photo evidence{" "}
              {draft.severity === "minor" ? "(optional)" : "(required)"}
            </Text>
            {!!existing?.has_photo && (
              <Text>
                Existing photos are kept unless you select replacements.
              </Text>
            )}
            {draft.photos.map((uri, i) => (
              <Image
                key={i}
                source={{ uri }}
                style={{ width: "100%", height: 180, borderRadius: 12 }}
                resizeMode="contain"
              />
            ))}
            <View style={s.row}>
              {draft.photos.length < 3 &&
                ["Camera", "Gallery"].map((label, i) => (
                  <TouchableOpacity
                    key={label}
                    style={s.choice}
                    disabled={saving}
                    onPress={() => pick(i === 0)}
                  >
                    <Text>{label}</Text>
                  </TouchableOpacity>
                ))}
              {draft.photos.length > 0 && (
                <TouchableOpacity
                  style={s.choice}
                  disabled={saving}
                  onPress={() => change({ photos: draft.photos.slice(0, -1) })}
                >
                  <Text>Remove last</Text>
                </TouchableOpacity>
              )}
            </View>
            <View style={s.row}>
              <Text style={[s.label, { flex: 1 }]}>
                Pause the entire repair
              </Text>
              <Switch
                disabled={critical || !!existing?.blocking}
                value={blocking}
                onValueChange={(v) => change({ blocking: v })}
              />
            </View>
            <Text>
              {critical
                ? "A safety-critical finding automatically blocks work."
                : blocking
                  ? "You can resume after resolution."
                  : "Only unrelated, previously approved work may continue."}{" "}
              The customer sees this report and photo if the advisor sends a
              quotation.
            </Text>
            {!!error && (
              <Text accessibilityRole="alert" style={{ color: "#AD2424" }}>
                {error}
              </Text>
            )}
            <TouchableOpacity
              style={s.primary}
              disabled={saving}
              onPress={submit}
            >
              <Text style={s.white}>
                {saving
                  ? "Please wait..."
                  : blocking
                    ? "Submit and pause repair"
                    : "Submit to advisor"}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
const s = StyleSheet.create({
  primary: {
    borderRadius: 12,
    minHeight: 46,
    justifyContent: "center",
    alignItems: "center",
    padding: 12,
    backgroundColor: SF_COLORS.blue,
  },
  choice: {
    borderRadius: 12,
    minHeight: 46,
    justifyContent: "center",
    padding: 12,
    backgroundColor: "#EEF3FA",
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  white: { fontWeight: "700", color: "white" },
  label: { fontWeight: "600", color: SF_COLORS.text },
  input: {
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    minHeight: 48,
    textAlignVertical: "top",
    color: SF_COLORS.text,
  },
});
