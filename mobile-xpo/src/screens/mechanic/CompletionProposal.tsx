import React, { useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../api";
import { SF_COLORS as c, SF_FONTS, SF_TYPE } from "../../theme";
import { timingState, manilaTime, type TimingJob } from "./mechanicHelpers";

// Shift the instant to Manila wall time and use UTC fields throughout the picker.
const offset = 8 * 3600000;
const dayMs = 86400000;
const wallDay = (ms: number) => Math.floor((ms + offset) / dayMs) * dayMs;
const dateLabel = (ms: number) =>
  new Date(ms).toLocaleDateString("en-PH", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  });
function FinishPicker({
  now,
  at,
  select,
}: {
  now: number;
  at: number;
  select: (next: number) => void;
}) {
  const day = wallDay(at),
    today = wallDay(now);
  const [month, setMonth] = useState(() => new Date(day).setUTCDate(1));
  const start = new Date(month);
  const next = Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1);
  const prev = Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - 1, 1);
  const minutes = Math.floor((at + offset - day) / 60000);
  const hour = Math.floor(minutes / 60),
    minute = minutes % 60;
  const choose = (h: number, m: number) =>
    select(day - offset + (h * 60 + m) * 60000);
  return (
    <View style={s.picker}>
      <View style={s.row}>
        <TouchableOpacity
          accessibilityLabel="Previous month"
          disabled={month <= today}
          onPress={() => setMonth(prev)}
          style={s.icon}
        >
          <Ionicons
            name="chevron-back"
            color={month <= today ? c.border : c.blue}
            size={20}
          />
        </TouchableOpacity>
        <Text style={s.bold}>{dateLabel(month)}</Text>
        <TouchableOpacity
          accessibilityLabel="Next month"
          onPress={() => setMonth(next)}
          style={s.icon}
        >
          <Ionicons name="chevron-forward" size={20} color={c.blue} />
        </TouchableOpacity>
      </View>
      <View style={s.grid}>
        {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
          <Text key={d} style={[s.small, s.week]}>
            {d}
          </Text>
        ))}
        {Array.from(
          { length: start.getUTCDay() + (next - month) / dayMs },
          (_, i) => {
            const d = i - start.getUTCDay(),
              ts = month + d * dayMs;
            if (d < 0) return <View key={i} style={s.day} />;
            return (
              <TouchableOpacity
                key={i}
                disabled={ts < today}
                accessibilityRole="button"
                accessibilityLabel={String(d + 1) + " " + dateLabel(month)}
                accessibilityState={{
                  selected: ts === day,
                  disabled: ts < today,
                }}
                style={[s.day, ts === day && s.selected]}
                onPress={() => select(ts + minutes * 60000 - offset)}
              >
                <Text
                  style={[
                    s.bold,
                    {
                      color:
                        ts === day
                          ? "white"
                          : ts < today
                            ? "#a0aec0"
                            : ts === today
                              ? c.blue
                              : c.text,
                    },
                  ]}
                >
                  {d + 1}
                </Text>
              </TouchableOpacity>
            );
          },
        )}
      </View>
      <View style={s.timeRow}>
        {(["Hour", "Minute", "Period"] as const).map((unit, i) => {
          const change = (delta: number) =>
            i === 0
              ? choose((hour + delta + 24) % 24, minute)
              : i === 1
                ? choose(hour, (minute + delta * 5 + 60) % 60)
                : choose((hour + 12) % 24, minute);
          return (
            <View style={s.stepper} key={unit}>
              <TouchableOpacity
                style={s.icon}
                accessibilityRole="button"
                accessibilityLabel={"Increase " + unit}
                onPress={() => change(1)}
              >
                <Ionicons name="chevron-up" size={20} color={c.blue} />
              </TouchableOpacity>
              <Text style={s.time}>
                {
                  [
                    hour % 12 || 12,
                    String(minute).padStart(2, "0"),
                    hour < 12 ? "AM" : "PM",
                  ][i]
                }
              </Text>
              <TouchableOpacity
                style={s.icon}
                accessibilityRole="button"
                accessibilityLabel={"Decrease " + unit}
                onPress={() => change(-1)}
              >
                <Ionicons name="chevron-down" size={20} color={c.blue} />
              </TouchableOpacity>
            </View>
          );
        })}
      </View>
      <Text style={s.small}>Adjust minutes in 5-minute steps</Text>
    </View>
  );
}

export default function CompletionProposal({
  job,
  refresh,
  now,
}: {
  job: TimingJob;
  now: number;
  refresh: () => Promise<void>;
}) {
  const p = job.completion_proposal;
  const { label, tone } = timingState(job, now);
  const suggestion = Date.parse(job.suggested_completion_at || "");
  const available = suggestion > now;
  const [custom, setCustom] = useState<number | null>(null);
  const expired = !!p && Date.parse(p.at) <= now;
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const at = custom ?? (available ? suggestion : NaN);
  const choose = (next: number | null) => {
    setCustom(next);
    setError("");
  };
  const submit = async () => {
    if (busy) return;
    if (!Number.isFinite(at) || at <= Date.now()) {
      setError("Choose a future time during workshop hours.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.proposeCompletion(
        job.id,
        new Date(at).toISOString(),
        note.trim(),
      );
      await refresh();
      setEditing(false);
      setNote("");
    } catch (e: any) {
      setError(
        e?.response?.data?.message ||
          "Could not send the time. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };
  const colors = {
    muted: [c.muted, c.neutralSoft],
    success: [c.success, c.successSoft],
    warning: [c.warning, c.warningSoft],
    danger: [c.danger, c.dangerSoft],
  };
  const [color, backgroundColor] = colors[tone];
  return (
    <View style={s.card}>
      <View style={[s.row, { flexWrap: "wrap" }]}>
        <Text style={s.title}>Estimated finish</Text>
        <Text style={[s.badge, { color, backgroundColor }]}>{label}</Text>
      </View>
      {job.estimated_completion_at && (
        <Text style={s.body}>
          Shared with customer: {manilaTime(job.estimated_completion_at)}
        </Text>
      )}
      {p?.state === "pending" && (
        <Text style={s.body}>
          Proposed {manilaTime(p.at)}.
          {job.status === "scheduled" && tone !== "danger"
            ? " You can start while the advisor reviews it."
            : ""}
        </Text>
      )}
      {p?.state === "clarification" && (
        <Text style={s.body}>Advisor feedback: {p.feedback}</Text>
      )}
      {job.eta_review === "required" && (
        <View style={s.group}>
          <Text style={s.body}>
            Additional work approved. Review the remaining work and any delays.
            The suggestion uses the full reported duration ({job.eta_minutes}{" "}
            min). Adjust it for partial approvals.
          </Text>
          {!!job.estimated_completion_at &&
            Date.parse(job.estimated_completion_at) > now && (
              <TouchableOpacity
                style={s.option}
                onPress={() => choose(Date.parse(job.estimated_completion_at!))}
              >
                <Text style={s.bold}>Keep current finish time</Text>
              </TouchableOpacity>
            )}
        </View>
      )}
      {editing || !p || p.state === "clarification" || expired ? (
        <View style={s.group}>
          {available && (
            <TouchableOpacity
              accessibilityRole="radio"
              accessibilityState={{ checked: custom === null }}
              style={[s.option, custom === null && s.chosen]}
              onPress={() => choose(null)}
            >
              <Ionicons
                name={custom === null ? "radio-button-on" : "radio-button-off"}
                size={20}
                color={c.blue}
              />
              <View style={{ flex: 1 }}>
                <Text style={s.small}>Workshop suggestion</Text>
                <Text style={s.bold}>
                  {manilaTime(job.suggested_completion_at!)}
                </Text>
              </View>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            accessibilityRole="radio"
            accessibilityState={{ checked: custom !== null }}
            style={[s.option, custom !== null && s.chosen]}
            onPress={() =>
              choose(
                custom ??
                  Math.ceil(
                    (available ? suggestion : Date.now() + 3600000) / 300000,
                  ) * 300000,
              )
            }
          >
            <Ionicons
              name={custom !== null ? "radio-button-on" : "radio-button-off"}
              size={20}
              color={c.blue}
            />
            <Text style={[s.bold, { flex: 1 }]}>
              {custom !== null
                ? manilaTime(new Date(custom).toISOString())
                : "Choose another time"}
            </Text>
            <Ionicons name="calendar-outline" size={18} color={c.blue} />
          </TouchableOpacity>
          {custom !== null && (
            <FinishPicker now={now} at={custom} select={choose} />
          )}
          <TextInput
            style={s.field}
            accessibilityLabel="Private note for advisor"
            placeholder="Private note for advisor (optional)"
            placeholderTextColor={c.muted}
            multiline
            maxLength={500}
            value={note}
            onChangeText={setNote}
          />
          <Text style={s.small}>
            Manila time. The advisor reviews it before sharing with the
            customer.
          </Text>
          {error ? (
            <Text accessibilityRole="alert" style={{ color: c.danger }}>
              {error}
            </Text>
          ) : null}
          <TouchableOpacity
            accessibilityRole="button"
            disabled={busy || !Number.isFinite(at)}
            onPress={submit}
            style={[
              s.button,
              (busy || !Number.isFinite(at)) && { opacity: 0.5 },
            ]}
          >
            {busy ? (
              <ActivityIndicator color="white" />
            ) : (
              <Text style={{ ...SF_TYPE.buttonSmall, color: "white" }}>
                Submit time to advisor
              </Text>
            )}
          </TouchableOpacity>
          {p && p.state !== "clarification" && !expired && (
            <TouchableOpacity style={s.icon} onPress={() => setEditing(false)}>
              <Text style={s.link}>Cancel revision</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <TouchableOpacity
          style={{ paddingVertical: 12 }}
          onPress={() => setEditing(true)}
        >
          <Text style={s.link}>Propose a revised time</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  card: {
    backgroundColor: "white",
    padding: 16,
    borderRadius: 16,
    borderColor: c.border,
    borderWidth: 1,
    marginBottom: 14,
    gap: 10,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  group: { gap: 10 },
  title: { ...SF_TYPE.cardTitle, color: c.text },
  body: { ...SF_TYPE.secondary, color: c.text },
  small: { ...SF_TYPE.caption, color: c.muted },
  badge: {
    ...SF_TYPE.caption,
    fontFamily: SF_FONTS.bold,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  bold: { ...SF_TYPE.label, color: c.text },
  link: { ...SF_TYPE.label, color: c.blue },
  field: {
    ...SF_TYPE.secondary,
    color: c.text,
    minHeight: 48,
    padding: 12,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 10,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.border,
  },
  chosen: { backgroundColor: c.blueSoft, borderColor: c.blue },
  picker: { gap: 6 },
  icon: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  week: { width: "14.285%", textAlign: "center", paddingVertical: 6 },
  day: {
    width: "14.285%",
    minHeight: 42,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  selected: { backgroundColor: c.blue },
  timeRow: { flexDirection: "row", gap: 8 },
  stepper: {
    flex: 1,
    alignItems: "center",
    backgroundColor: c.bg,
    borderRadius: 12,
  },
  time: { fontFamily: SF_FONTS.monoBold, fontSize: 19, color: c.navy },
  button: {
    backgroundColor: c.blue,
    borderRadius: 12,
    minHeight: 48,
    justifyContent: "center",
    alignItems: "center",
  },
});
