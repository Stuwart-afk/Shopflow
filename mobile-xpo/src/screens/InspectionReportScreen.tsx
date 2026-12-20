import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../api";
import { pickPhoto } from "../lib/pickPhoto";
import { useSheet, blank, type Finding } from "../lib/useSheet";
type Job = {
  id: string;
  job_number: string;
  complaint?: string;
  odometer_reading?: number;
  vehicle?: { make: string; model: string; year: number; plate_number: string };
  appointment?: {
    service?: { name: string };
    services?: { service?: { name: string } }[];
  };
};
const colors: Record<string, string> = {
  low: "#1457ab",
  medium: "#865000",
  high: "#a33e07",
  critical: "#ae192c",
};
function Button({
  label,
  press,
  primary,
  disabled,
  danger,
}: {
  label: string;
  press: () => void;
  primary?: boolean;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={press}
      style={({ pressed }) => [
        s.btn,
        primary && s.blue,
        { opacity: disabled ? 0.45 : pressed ? 0.7 : 1 },
      ]}
    >
      <Text
        style={[
          s.bold,
          {
            color: primary ? "white" : danger ? "#b21c31" : "#214374",
            textAlign: "center",
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}
export default function InspectionReportScreen({ route, navigation }: any) {
  const id = route.params?.jobId,
    insets = useSafeAreaInsets();
  const {
    report,
    setReport,
    busy,
    error,
    setError,
    items,
    note,
    locked,
    commit,
  } = useSheet(api, id);
  const [job, setJob] = useState<Job>(),
    [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<"edit" | "review" | "note" | null>(null),
    [draft, set] = useState(blank),
    [index, select] = useState(-1),
    [text, setText] = useState(""),
    [photo, show] = useState(""),
    [upload, picking] = useState(false);
  const saving = busy || upload;
  useEffect(() => {
    let active = true;
    Promise.all([api.getAssignedInspectionJobs(), api.getInspectionReport(id)])
      .then(([jobs, r]) => {
        if (active) {
          setJob(jobs.find((j: Job) => j.id === id));
          setReport(r || null);
        }
      })
      .catch(() => {
        if (active)
          setError("Could not load inspection. Reopen the job to retry.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, setError, setReport]);
  function close() {
    if (photo) {
      show("");
      return;
    }
    if (!saving) {
      setMode(null);
      setError("");
    }
  }
  function edit(i: number) {
    setError("");
    set(items[i] || blank());
    select(i);
    setMode("edit");
  }
  async function persist(rows: Finding[], noIssue = "", submit = false) {
    if (await commit(rows, noIssue, submit)) {
      setMode(null);
      if (submit)
        Alert.alert(
          "Report submitted",
          "The service advisor can now review this inspection.",
        );
    }
  }
  function save() {
    if (mode === "review") return persist(items, note, true);
    if (mode === "note") {
      if (!text.trim()) return setError("Describe the checks performed.");
      return persist([], text);
    }
    if (
      !draft.component.trim() ||
      !draft.description.trim() ||
      !draft.recommendation.trim() ||
      !draft.severity
    )
      return setError(
        "Enter the component, severity, finding and recommendation.",
      );
    return persist(
      index < 0
        ? [...items, draft]
        : items.map((f, i) => (index === i ? draft : f)),
    );
  }
  async function addPhoto(camera: boolean) {
    if (saving || (draft.photos?.length ?? 0) >= 3) return;
    picking(true);
    setError("");
    try {
      const uri = await pickPhoto(camera, true);
      if (uri) set((d) => ({ ...d, photos: [...(d.photos ?? []), { uri }] }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to add photo.");
    } finally {
      picking(false);
    }
  }
  function field(
    key: "component" | "description" | "recommendation",
    label: string,
    hint: string,
  ) {
    return (
      <View style={s.stack}>
        <Text style={s.bold}>{label}</Text>
        <TextInput
          accessibilityLabel={label}
          style={[s.input, key !== "component" && s.area]}
          multiline={key !== "component"}
          value={draft[key]}
          placeholder={hint}
          placeholderTextColor="#63768d"
          maxLength={
            key === "component" ? 200 : key === "description" ? 3000 : 2000
          }
          onChangeText={(v) => set((d) => ({ ...d, [key]: v }))}
        />
      </View>
    );
  }
  function photos(f: Finding, editable = false) {
    return (
      !!f.photos?.length && (
        <View style={s.row}>
          {f.photos.map(({ uri }, i) => (
            <View key={i}>
              <Pressable
                onPress={() => show(uri)}
                accessibilityLabel={"View photo " + (i + 1)}
              >
                <Image
                  source={{ uri }}
                  style={{ width: 78, height: 68, borderRadius: 10 }}
                />
              </Pressable>
              {editable && (
                <Pressable
                  style={{ paddingVertical: 12 }}
                  disabled={saving}
                  onPress={() =>
                    set((d) => ({
                      ...d,
                      photos: d.photos?.filter((_, n) => n !== i),
                    }))
                  }
                >
                  <Text style={s.error}>Remove</Text>
                </Pressable>
              )}
            </View>
          ))}
        </View>
      )
    );
  }
  function cards() {
    return items.map((f, i) => (
      <View key={f.id || i} style={s.card}>
        <View style={s.split}>
          <View style={{ flex: 1, gap: 5 }}>
            <View style={s.row}>
              <Text style={s.title}>{f.component}</Text>
              <Text
                style={[
                  s.badge,
                  {
                    color: colors[f.severity],
                    backgroundColor: colors[f.severity] + "13",
                  },
                ]}
              >
                {f.severity}
              </Text>
            </View>
            <Text style={s.small}>
              {f.source === "discovered_issue"
                ? "Discovered issue"
                : "Requested service"}
            </Text>
          </View>
          {!locked && (
            <Pressable
              disabled={saving}
              style={s.btn}
              accessibilityLabel={"Edit " + f.component}
              onPress={() => edit(i)}
            >
              <Ionicons name="pencil-outline" size={18} color="#1643a6" />
            </Pressable>
          )}
        </View>
        <Text style={s.kicker}>FINDING</Text>
        <Text style={s.body}>{f.description}</Text>
        {!!f.result && (
          <Text style={s.small}>Previous result · {f.result}</Text>
        )}
        <Text style={s.kicker}>RECOMMENDATION</Text>
        <Text style={s.body}>{f.recommendation}</Text>
        {photos(f)}
      </View>
    ));
  }
  const v = job?.vehicle,
    services =
      job?.appointment?.services
        ?.map((a) => a.service?.name)
        .filter(Boolean)
        .join(", ") || job?.appointment?.service?.name;
  const warning = !!error && (
    <Text accessibilityRole="alert" style={s.error}>
      {error}
    </Text>
  );
  const viewer = (
    <View
      style={{
        flex: 1,
        backgroundColor: "#0a162a",
        paddingTop: insets.top + 12,
        paddingBottom: insets.bottom + 12,
      }}
    >
      <Button label="Close photo" press={() => show("")} />
      {!!photo && (
        <Image
          resizeMode="contain"
          source={{ uri: photo }}
          style={{ flex: 1 }}
        />
      )}
    </View>
  );
  return (
    <View
      style={{ flex: 1, backgroundColor: "#f3f6fb", paddingTop: insets.top }}
    >
      <View style={[s.split, { padding: 14 }]}>
        <Pressable
          disabled={saving}
          accessibilityLabel="Back"
          onPress={() => navigation.goBack()}
          style={s.btn}
        >
          <Ionicons name="arrow-back" size={21} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={s.kicker}>{job?.job_number}</Text>
          <Text style={s.title}>Initial inspection</Text>
        </View>
        <Text style={s.badge}>{locked ? "Submitted" : "Draft"}</Text>
      </View>
      <ScrollView
        contentContainerStyle={{
          padding: 14,
          paddingTop: 0,
          gap: 14,
          paddingBottom: insets.bottom + 24,
        }}
      >
        {!mode && warning}
        {loading ? (
          <ActivityIndicator />
        ) : !job ? (
          <Text>Inspection unavailable. Check your assignments.</Text>
        ) : (
          <>
            <View style={s.card}>
              <Text style={s.title}>
                {v?.year} {v?.make} {v?.model}
              </Text>
              <Text style={s.small}>
                {v?.plate_number}
                {job.odometer_reading != null
                  ? " · " + job.odometer_reading.toLocaleString() + " km"
                  : ""}
              </Text>
              <Text style={s.kicker}>
                REQUESTED SERVICE · {services || "General inspection"}
              </Text>
              <Text style={s.body}>
                {job.complaint || "No concern recorded"}
              </Text>
            </View>
            <View style={s.split}>
              <Text style={s.title}>Findings ({items.length})</Text>
              {!locked && (
                <Button
                  label="＋ Add finding"
                  primary
                  disabled={saving}
                  press={() => edit(-1)}
                />
              )}
            </View>
            {items.length ? (
              cards()
            ) : (
              <View style={s.card}>
                <Text style={s.title}>
                  {note ? "No issue found" : "No findings recorded"}
                </Text>
                <Text style={s.body}>
                  {note ||
                    "Add a finding or describe what you checked if no issue was found."}
                </Text>
                {!locked && (
                  <Button
                    label={
                      note ? "Edit inspection note" : "Document no issue found"
                    }
                    disabled={saving}
                    press={() => {
                      setText(note);
                      setError("");
                      setMode("note");
                    }}
                  />
                )}
              </View>
            )}
            {locked && (
              <Text style={s.small}>Submitted to advisor · Read only</Text>
            )}
          </>
        )}
      </ScrollView>
      {!!job && !locked && (
        <View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}>
          <Text style={s.small}>
            {busy
              ? "Saving…"
              : report
                ? "Saved · " + new Date(report.updated_at!).toLocaleTimeString()
                : "Draft"}
          </Text>
          <View style={s.row}>
            <Button
              label="Save draft"
              disabled={saving || (!items.length && !note)}
              press={() => persist(items, note)}
            />
            <Button
              primary
              label="Review report →"
              disabled={saving || (!items.length && !note)}
              press={() => {
                setError("");
                setMode("review");
              }}
            />
          </View>
        </View>
      )}
      <Modal
        transparent
        visible={!!mode || !!photo}
        onRequestClose={close}
        animationType="slide"
      >
        {photo ? (
          viewer
        ) : (
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            style={{
              flex: 1,
              justifyContent: "flex-end",
              backgroundColor: "#10214288",
              paddingTop: insets.top + 12,
            }}
          >
            <View
              style={{
                maxHeight: "100%",
                backgroundColor: "white",
                borderTopLeftRadius: 22,
                borderTopRightRadius: 22,
              }}
            >
              <View style={[s.split, { padding: 16 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={s.kicker}>
                    {v?.plate_number} · {job?.job_number}
                  </Text>
                  <Text style={s.title}>
                    {mode === "review"
                      ? "Advisor report"
                      : mode === "note"
                        ? "No issue found"
                        : index < 0
                          ? "Add finding"
                          : "Edit finding"}
                  </Text>
                </View>
                <Button label="✕" press={close} disabled={saving} />
              </View>
              <ScrollView
                key={mode + String(index)}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ padding: 16, gap: 15 }}
              >
                {mode === "review" ? (
                  <>
                    <Text style={s.body}>
                      Submission locks this report and sends it to the advisor.
                      Repair work still requires approval.
                    </Text>
                    {!!note && <Text>No issue found · {note}</Text>}
                    {cards()}
                  </>
                ) : mode === "note" ? (
                  <>
                    <Text style={s.bold}>What did you inspect?</Text>
                    <TextInput
                      multiline
                      style={[s.input, s.area]}
                      value={text}
                      onChangeText={setText}
                      maxLength={3000}
                    />
                  </>
                ) : (
                  <>
                    {!!note && (
                      <Text>
                        Saving a finding will replace the no-issue note.
                      </Text>
                    )}
                    {field("component", "Component", "Front brake pads")}
                    <Text style={s.bold}>Severity</Text>
                    <View style={s.row}>
                      {Object.keys(colors).map((k) => (
                        <Pressable
                          key={k}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: draft.severity === k }}
                          onPress={() => set({ ...draft, severity: k })}
                          style={[
                            s.btn,
                            { paddingHorizontal: 9 },
                            draft.severity === k && {
                              backgroundColor: colors[k],
                            },
                          ]}
                        >
                          <Text
                            style={{
                              fontWeight: "600",
                              textTransform: "capitalize",
                              color: draft.severity === k ? "white" : colors[k],
                            }}
                          >
                            {k}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    {field(
                      "description",
                      "Finding",
                      "What did you observe and why does it matter?",
                    )}
                    {field(
                      "recommendation",
                      "Recommendation",
                      "What work or further checks do you recommend?",
                    )}
                    <View style={s.split}>
                      <Text style={[s.body, { flex: 1 }]}>
                        Outside the requested service
                      </Text>
                      <Switch
                        value={draft.source === "discovered_issue"}
                        onValueChange={(v) =>
                          set({
                            ...draft,
                            source: v
                              ? "discovered_issue"
                              : "requested_service",
                          })
                        }
                      />
                    </View>
                    <Text style={s.bold}>
                      Optional photos ({draft.photos?.length ?? 0}/3)
                    </Text>
                    {photos(draft, true)}
                    {(draft.photos?.length ?? 0) < 3 && (
                      <View style={s.row}>
                        {[true, false].map((camera) => (
                          <Button
                            key={String(camera)}
                            disabled={saving}
                            label={camera ? "Camera" : "Gallery"}
                            press={() => addPhoto(camera)}
                          />
                        ))}
                      </View>
                    )}
                  </>
                )}
              </ScrollView>
              <View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}>
                {warning}
                <View style={s.split}>
                  {mode === "edit" && index >= 0 ? (
                    <Button
                      danger
                      label="Remove"
                      disabled={saving}
                      press={() =>
                        Alert.alert("Remove finding?", draft.component, [
                          { text: "Cancel" },
                          {
                            text: "Remove",
                            style: "destructive",
                            onPress: () =>
                              void persist(items.filter((_, i) => i !== index)),
                          },
                        ])
                      }
                    />
                  ) : (
                    <Button label="Cancel" disabled={saving} press={close} />
                  )}
                  <Button
                    primary
                    disabled={saving}
                    label={
                      saving
                        ? "Please wait…"
                        : mode === "review"
                          ? "Submit to advisor"
                          : mode === "note"
                            ? "Save note"
                            : index < 0
                              ? "Add finding"
                              : "Save changes"
                    }
                    press={save}
                  />
                </View>
              </View>
            </View>
          </KeyboardAvoidingView>
        )}
      </Modal>
    </View>
  );
}
const s = StyleSheet.create({
  split: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  btn: {
    paddingHorizontal: 14,
    minHeight: 46,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#d7e0ef",
    borderRadius: 11,
    backgroundColor: "white",
  },
  blue: { backgroundColor: "#1759e7", borderColor: "#1759e7" },
  bold: { fontSize: 14, fontWeight: "600", color: "#152641" },
  card: {
    backgroundColor: "white",
    borderRadius: 17,
    borderWidth: 1,
    borderColor: "#dde5f0",
    padding: 16,
    gap: 7,
  },
  title: { fontSize: 17, fontWeight: "700", color: "#152641", flexShrink: 1 },
  small: { fontSize: 13, color: "#55677e" },
  kicker: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.65,
    color: "#2452a7",
    marginTop: 5,
  },
  body: { fontSize: 15, lineHeight: 22, color: "#243653" },
  badge: {
    fontSize: 12,
    textTransform: "capitalize",
    color: "#31517e",
    fontWeight: "600",
    backgroundColor: "#e6edfa",
    borderRadius: 7,
    padding: 6,
  },
  error: { color: "#a12532" },
  footer: {
    padding: 14,
    backgroundColor: "white",
    gap: 9,
    borderTopWidth: 1,
    borderTopColor: "#dce5ef",
  },
  stack: { gap: 6 },
  input: {
    borderColor: "#cdd8ea",
    borderWidth: 1,
    padding: 12,
    borderRadius: 10,
    fontSize: 16,
    color: "#142644",
  },
  area: { minHeight: 86, textAlignVertical: "top" },
});
