import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../api";
import { useQc, type Check } from "../lib/useQc";
import { pickPhoto } from "../lib/pickPhoto";
import QcPhotos from "../components/QcPhotos";
function Button({
  label,
  press,
  disabled,
  active,
  tone = "plain",
  grow = false,
}: {
  label: string;
  press: () => void;
  disabled?: boolean;
  active?: boolean;
  tone?: "pass" | "fail" | "blue" | "plain";
  grow?: boolean;
}) {
  const color = {
    pass: "#006849",
    fail: "#b0233d",
    plain: "#24416b",
    blue: "#1759e8",
  }[tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!active, disabled }}
      disabled={disabled}
      onPress={press}
      style={({ pressed }) => [
        s.button,
        grow && { flexGrow: 1 },
        {
          backgroundColor:
            tone === "blue" ? color : active ? color + "14" : "white",
          borderColor: active || tone === "blue" ? color : "#d6dfed",
          opacity: pressed ? 0.7 : disabled && !active ? 0.5 : 1,
        },
      ]}
    >
      <Text
        style={[
          s.bold,
          { color: tone === "blue" ? "white" : color, textAlign: "center" },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}
export default function QualityInspectionScreen({ route, navigation }: any) {
  const insets = useSafeAreaInsets(),
    q = useQc(api, route.params.jobId);
  const { job, a, busy, editable, panel, selected } = q;
  const [context, expand] = useState(false),
    [history, show] = useState("");
  const pending = q.pending.length,
    failed = q.failed.length;
  const v = job?.vehicle;
  const attempts = (q.startable ? job?.quality_inspections : q.prior) ?? [];
  const scope = (job as any)?.estimate;
  const approved = (
    scope?.revisions?.length
      ? scope.revisions.flatMap((r: any) => r.items ?? [])
      : (scope?.items ?? [])
  ).filter((i: any) => i.decision === "approved");
  const error = !!q.error && (
    <Text accessibilityRole="alert" style={s.red}>
      {q.error}
    </Text>
  );
  async function addPhoto(camera: boolean) {
    q.setError("");
    q.picking(true);
    try {
      const uri = await pickPhoto(camera, true);
      if (uri) q.setPhotos([...q.photos, { uri }]);
    } catch (e) {
      q.setError(e instanceof Error ? e.message : "Unable to add photo.");
    } finally {
      q.picking(false);
    }
  }
  function records(checks: Check[]) {
    return checks.map((c) => (
      <View style={s.item} key={c.id}>
        <Text style={s.bold}>{c.label}</Text>
        <Text style={c.result === "fail" ? s.red : s.body}>
          {c.result === "pass"
            ? "Passed"
            : c.result === "fail"
              ? "Failed"
              : "Pending"}
        </Text>
        {!!c.notes && <Text style={s.body}>{c.notes}</Text>}
        {!!c.failure_reason && <Text style={s.red}>{c.failure_reason}</Text>}
        <QcPhotos photos={c.photos} />
      </View>
    ));
  }
  const status = q.startable
    ? "Verify all approved repairs."
    : editable
      ? q.summary
      : a?.outcome === "passed"
        ? "Vehicle ready for pickup."
        : a?.outcome === "failed"
          ? "Waiting for corrected work to be resubmitted."
          : "Awaiting mechanic handoff.";
  return (
    <View
      style={[
        s.page,
        {
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <View style={[s.split, { padding: 14 }]}>
        <Button
          label="‹ Back"
          disabled={busy}
          press={() => navigation.goBack()}
        />
        <View style={{ flex: 1 }}>
          <Text style={s.kicker}>
            {job?.job_number} · ATTEMPT{" "}
            {(a?.attempt_number ?? 0) + (q.startable ? 1 : 0)}
          </Text>
          <Text style={s.title}>Final inspection</Text>
        </View>
        <Button label="Refresh" disabled={busy} press={q.load} />
      </View>
      <ScrollView
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
      >
        {!job && busy && <ActivityIndicator />}
        {job && (
          <>
            <View style={s.card}>
              <Text style={s.title}>
                {v?.year} {v?.make} {v?.model}
              </Text>
              <Text style={s.body}>
                {v?.plate_number}
                {job.odometer_reading != null
                  ? " · " + job.odometer_reading.toLocaleString() + " km"
                  : ""}
              </Text>
              <Text style={s.kicker}>
                MECHANIC HANDOFF · {job.assigned_mechanic?.name || "Workshop"}
              </Text>
              <Text style={s.body}>
                {job.work_performed || "No work summary recorded."}
              </Text>
            </View>
            <View style={[s.card, { padding: 0, overflow: "hidden" }]}>
              <View style={{ padding: 14, gap: 12 }}>
                <Text style={s.title}>
                  {q.startable ? "Approved work" : "Repair verification"}
                </Text>
                {!q.startable && !!a && (
                  <View style={s.row}>
                    {["All", "Pending", "Failed"].map((t, i) => (
                      <Button
                        key={t}
                        grow
                        label={t + " " + [q.rows.length, pending, failed][i]}
                        active={q.filter === t}
                        disabled={busy}
                        press={() => q.tab(t)}
                      />
                    ))}
                  </View>
                )}
              </View>
              {q.startable
                ? approved.map((i: any) => (
                    <Text key={i.id} style={[s.body, { padding: 14 }]}>
                      {i.description}
                    </Text>
                  ))
                : q.visible.map((c) => {
                    const old = q.previous(c);
                    return (
                      <View
                        key={c.id}
                        style={[
                          s.item,
                          c.result === "fail" && {
                            backgroundColor: "#fff6f6",
                            borderLeftColor: "#df4561",
                            borderLeftWidth: 3,
                          },
                        ]}
                      >
                        <Text style={s.bold}>{c.label}</Text>
                        <Text style={s.small}>
                          {c.estimate_revision_item_id
                            ? "Approved work"
                            : "Inspector check"}{" "}
                          · {c.is_required === false ? "Optional" : "Required"}
                        </Text>
                        {old && (
                          <Text style={s.amber}>
                            Previous failure · {old.failure_reason}
                          </Text>
                        )}
                        {editable ? (
                          <View style={s.row}>
                            <Button
                              grow
                              tone="pass"
                              label="✓ Pass"
                              active={c.result === "pass"}
                              disabled={busy || c.result === "pass"}
                              press={() => q.pass(c)}
                            />
                            <Button
                              grow
                              tone="fail"
                              label="✕ Fail"
                              active={c.result === "fail"}
                              disabled={busy}
                              press={() => q.open("fail", c)}
                            />
                            <Button
                              label={c.notes ? "Edit note" : "+ Note"}
                              disabled={busy}
                              press={() => q.open("note", c)}
                            />
                          </View>
                        ) : (
                          <Text style={s.bold}>
                            {c.result === "fail"
                              ? "Failed"
                              : c.result === "pass"
                                ? "Passed"
                                : "Pending"}
                          </Text>
                        )}
                        {!!c.notes && <Text style={s.body}>{c.notes}</Text>}
                        {c.result === "fail" && (
                          <>
                            <Text style={s.red}>{c.failure_reason}</Text>
                            <QcPhotos photos={c.photos} />
                            {editable && (
                              <Button
                                label="Edit reason and photos"
                                disabled={busy}
                                press={() => q.open("fail", c)}
                              />
                            )}
                          </>
                        )}
                      </View>
                    );
                  })}
              {!q.startable && !q.visible.length && (
                <Text style={[s.small, { padding: 14 }]}>
                  No checks to show.
                </Text>
              )}
              {editable && (
                <View style={[s.row, { padding: 12 }]}>
                  <Button
                    grow
                    label="＋ Add check"
                    disabled={busy}
                    press={() => q.open("add")}
                  />
                  <Button
                    grow
                    label="Inspection notes"
                    disabled={busy}
                    press={() => q.open("note")}
                  />
                </View>
              )}
              {!q.startable && !!a?.notes && (
                <Text style={[s.body, { padding: 14 }]}>{a.notes}</Text>
              )}
            </View>
            <View style={s.card}>
              <Text style={s.title}>QC summary</Text>
              {!q.startable && (
                <>
                  <View style={{ flexDirection: "row", gap: 4 }}>
                    {q.rows.map((c) => (
                      <View
                        key={c.id}
                        style={{
                          height: 7,
                          borderRadius: 6,
                          flex: 1,
                          backgroundColor:
                            c.result === "fail"
                              ? "#e44659"
                              : c.result === "pass"
                                ? "#05976f"
                                : "#dce5f2",
                        }}
                      />
                    ))}
                  </View>
                  <Text style={s.bold}>
                    {q.passed.length} passed · {failed} failed · {pending}{" "}
                    pending
                  </Text>
                </>
              )}
              <Text style={s.body}>{status}</Text>
            </View>
            <Button
              label="Customer concern & initial findings"
              press={() => expand(!context)}
            />
            {context && (
              <View style={s.card}>
                <Text style={s.body}>{job.complaint}</Text>
                {!!job.inspection_report?.no_issue_note && (
                  <Text>{job.inspection_report.no_issue_note}</Text>
                )}
                {job.inspection_report?.findings?.map((f, i) => (
                  <Text key={i} style={s.body}>
                    {f.component} · {f.description} {f.recommendation}
                  </Text>
                ))}
              </View>
            )}
            {attempts.map((prev) => (
              <View key={prev.id}>
                <Button
                  label={
                    "Attempt " +
                    prev.attempt_number +
                    " · " +
                    prev.outcome +
                    " · View details"
                  }
                  press={() => show(history === prev.id ? "" : prev.id)}
                />
                {history === prev.id && (
                  <View style={s.card}>
                    {records(prev.checklist_items ?? [])}
                    {!!prev.notes && <Text>{prev.notes}</Text>}
                  </View>
                )}
              </View>
            ))}
          </>
        )}
      </ScrollView>
      <View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}>
        {!panel && error}
        {!!job && (
          <View style={s.split}>
            <View style={{ flex: 1, minWidth: 125 }}>
              <Text style={failed && !q.startable ? s.red : s.bold}>
                {q.result}
              </Text>
              {editable && (
                <Text style={s.small}>
                  {busy
                    ? "Saving…"
                    : pending + " pending · " + failed + " failed"}
                </Text>
              )}
            </View>
            {q.startable ? (
              <Button
                tone="blue"
                label={a ? "Start reinspection" : "Start final inspection"}
                disabled={busy}
                press={q.start}
              />
            ) : (
              !!a && (
                <Button
                  tone="blue"
                  label={editable ? "Review →" : "View report"}
                  disabled={busy}
                  press={() => q.open("review")}
                />
              )
            )}
          </View>
        )}
      </View>
      <Modal
        transparent
        visible={!!panel}
        onRequestClose={q.close}
        animationType="slide"
      >
        <KeyboardAvoidingView
          enabled={Platform.OS === "ios"}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: "#0c1c3888",
            paddingTop: Platform.OS === "android" ? 10 : insets.top + 10,
          }}
        >
          <View
            style={{
              backgroundColor: "white",
              flex: 1,
              borderTopLeftRadius: 22,
              borderTopRightRadius: 22,
            }}
          >
            <View style={[s.split, { padding: 16 }]}>
              <Text style={s.title}>{q.heading}</Text>
              <Button label="Close" disabled={busy} press={q.close} />
            </View>
            <ScrollView
              style={{ flex: 1 }}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={s.content}
            >
              {panel === "review" ? (
                <>
                  <Text style={s.bold}>
                    {v?.plate_number} · Attempt {a?.attempt_number}
                  </Text>
                  {records(q.rows)}
                  {!!a?.notes && <Text style={s.body}>{a.notes}</Text>}
                  <Text style={s.body}>{status}</Text>
                </>
              ) : (
                <>
                  {!!selected && <Text style={s.bold}>{selected.label}</Text>}
                  {panel === "pass" ? (
                    <Text style={s.body}>
                      Only confirm after verification. This removes the draft
                      failure reason and photos.
                    </Text>
                  ) : (
                    <>
                      <Text style={s.bold}>
                        {panel === "fail"
                          ? "What failed and what needs correction?"
                          : panel === "add"
                            ? "Check name"
                            : "Notes"}
                      </Text>
                      <TextInput
                        style={s.input}
                        multiline
                        maxLength={
                          panel === "add"
                            ? 200
                            : panel === "note" && !selected
                              ? 5000
                              : 2000
                        }
                        value={q.text}
                        onChangeText={q.setText}
                        editable={!busy}
                        placeholder="Enter details"
                        placeholderTextColor="#60718c"
                      />
                      {panel === "fail" && (
                        <>
                          <Text style={s.small}>
                            At least 15 characters. The mechanic will see your
                            reason and photos.
                          </Text>
                          <Text style={s.bold}>
                            Optional photos ({q.photos.length}/3)
                          </Text>
                          <QcPhotos photos={q.photos} />
                          <View style={s.row}>
                            {q.photos.map((_, i) => (
                              <Button
                                key={i}
                                label={"Remove " + (i + 1)}
                                disabled={busy}
                                press={() =>
                                  q.setPhotos(
                                    q.photos.filter((_, j) => j !== i),
                                  )
                                }
                              />
                            ))}
                          </View>
                          {q.photos.length < 3 && (
                            <View style={s.row}>
                              <Button
                                grow
                                label="Camera"
                                disabled={busy}
                                press={() => addPhoto(true)}
                              />
                              <Button
                                grow
                                label="Gallery"
                                disabled={busy}
                                press={() => addPhoto(false)}
                              />
                            </View>
                          )}
                        </>
                      )}
                    </>
                  )}
                </>
              )}
            </ScrollView>
            <View
              style={[
                s.footer,
                {
                  paddingBottom:
                    Platform.OS === "android" ? 12 : insets.bottom + 12,
                },
              ]}
            >
              {error}
              {panel === "review" && pending > 0 && editable ? (
                <Button
                  tone="blue"
                  label="Show pending checks"
                  press={() => {
                    q.close();
                    q.tab("Pending");
                  }}
                />
              ) : (
                (panel !== "review" || editable) && (
                  <Button
                    tone="blue"
                    disabled={busy}
                    label={busy ? "Saving…" : q.action}
                    press={q.submit}
                  />
                )
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#f3f6fb" },
  content: { padding: 14, paddingTop: 0, gap: 14, paddingBottom: 22 },
  split: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 9,
  },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 7 },
  card: {
    borderRadius: 17,
    padding: 16,
    gap: 8,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#dce4ef",
  },
  item: { padding: 14, gap: 9, borderTopWidth: 1, borderColor: "#e1e9f4" },
  button: {
    minHeight: 46,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderWidth: 1,
    borderRadius: 11,
    justifyContent: "center",
    alignItems: "center",
  },
  bold: { fontSize: 14, color: "#142647", fontWeight: "700" },
  title: { fontSize: 18, fontWeight: "700", color: "#142647" },
  small: { fontSize: 13, color: "#52637d" },
  body: { fontSize: 15, lineHeight: 22, color: "#304765" },
  kicker: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.45,
    color: "#1954c5",
  },
  red: { color: "#aa233c", fontSize: 14, fontWeight: "600" },
  amber: {
    color: "#865100",
    backgroundColor: "#fff6d9",
    padding: 10,
    borderRadius: 9,
  },
  footer: {
    backgroundColor: "white",
    borderTopWidth: 1,
    borderColor: "#dde4f0",
    padding: 13,
    gap: 7,
  },
  input: {
    fontSize: 16,
    minHeight: 100,
    borderWidth: 1,
    borderColor: "#cbd6ea",
    borderRadius: 12,
    textAlignVertical: "top",
    padding: 12,
    color: "#122849",
  },
});
