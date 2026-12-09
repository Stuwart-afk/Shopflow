import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../api";
import { Header } from "./BookServiceScreen";
import { SF_COLORS, SF_FONTS, SF_TYPE } from "../theme";
import { useDialog } from "../components/DialogProvider";

const dayNames = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const formatTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export default function PickTimeScreen({ route, navigation }: any) {
  const dialog = useDialog();
  const { vehicle, service, services = [service], service_ids = [service.id], notes } = route.params;
  const [settings, setSettings] = useState<any>({
    operating_hours: [],
    closed_days: [],
  });
  const [date, setDate] = useState<Date>();
  const [time, setTime] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .getBookingSettings()
      .then(setSettings)
      .catch(() => setError("Could not load the workshop schedule."))
      .finally(() => setLoading(false));
  }, []);

  const dates = useMemo(() => {
    const result: Date[] = [];
    for (let offset = 1; offset <= 21 && result.length < 8; offset += 1) {
      const candidate = new Date();
      candidate.setHours(0, 0, 0, 0);
      candidate.setDate(candidate.getDate() + offset);
      const closed = settings.closed_days?.some(
        (item: any) =>
          new Date(item.date).toDateString() === candidate.toDateString(),
      );
      const hours = settings.operating_hours?.find(
        (item: any) => item.day_of_week === candidate.getDay(),
      );
      if (!closed && hours && !hours.is_closed) result.push(candidate);
    }
    return result;
  }, [settings]);

  useEffect(() => {
    if (!date && dates.length) setDate(dates[0]);
  }, [date, dates]);
  const selectedHours = settings.operating_hours?.find(
    (item: any) => item.day_of_week === date?.getDay(),
  );
  const times = useMemo(() => {
    if (!selectedHours || selectedHours.is_closed) return [];
    const [openHour, openMinute] = String(selectedHours.open_time)
      .split(":")
      .map(Number);
    const [closeHour, closeMinute] = String(selectedHours.close_time)
      .split(":")
      .map(Number);
    const openMinutes = openHour * 60 + openMinute;
    const closeMinutes = closeHour * 60 + closeMinute;
    const totalDuration = services.reduce((total: number, item: any) => total + Number(item.estimated_duration_minutes || 0), 0);
    const latestStart = closeMinutes - totalDuration;
    const now = new Date();
    const isToday = date?.toDateString() === now.toDateString();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    return Array.from(
      { length: Math.max(0, Math.floor((latestStart - openMinutes) / 30) + 1) },
      (_, index) => openMinutes + index * 30,
    )
      .filter((minutes) => !isToday || minutes > nowMinutes)
      .map((minutes) => formatTime(minutes));
  }, [date, selectedHours, services]);

  useEffect(() => {
    if (!times.includes(time)) setTime(times[0] || "");
  }, [time, times]);
  const submit = async () => {
    if (!date || !time) return;
    setSaving(true);
    try {
      const [h, m] = time.split(":").map(Number);
      const start = new Date(date);
      start.setHours(h, m, 0, 0);
      const appointment = await api.createAppointment({
        vehicle_id: vehicle.id,
        service_id: service.id,
        service_ids,
        start_at: start.toISOString(),
        notes,
      });
      navigation.replace("BookingConfirmation", { appointment });
    } catch (error: any) {
      const msg =
        error.response?.data?.message ??
        "That slot is unavailable. Please choose another time.";
      dialog.alert({
        title: "Booking unavailable",
        message: Array.isArray(msg) ? msg.join("\n") : msg,
        tone: "warning",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading)
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#245FF2" size="large" />
      </View>
    );
  return (
    <View style={styles.screen}>
      <Header code="SCHEDULE SLOT" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Pick a drop-off time.</Text>
        <Text style={styles.step}>BOOK A SERVICE / 02 OF 03</Text>
        {error ? (
          <View style={styles.error}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}
        {dates.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="calendar-outline" size={38} color="#94A3B8" />
            <Text style={styles.emptyTitle}>No bookable dates available</Text>
            <Text style={styles.muted}>
              The workshop has no open schedule in the next three weeks.
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Choose a day</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {dates.map((item) => (
                  <TouchableOpacity
                    key={item.toISOString()}
                    style={[
                      styles.day,
                      item.toDateString() === date?.toDateString() &&
                        styles.daySelected,
                    ]}
                    onPress={() => setDate(item)}
                  >
                    <Text
                      style={[
                        styles.dayWeek,
                        item.toDateString() === date?.toDateString() &&
                          styles.white,
                      ]}
                    >
                      {item.toLocaleDateString("en-US", { weekday: "short" })}
                    </Text>
                    <Text
                      style={[
                        styles.dayNum,
                        item.toDateString() === date?.toDateString() &&
                          styles.white,
                      ]}
                    >
                      {item.getDate()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <Text style={styles.tz}>
                {selectedHours
                  ? `${dayNames[date?.getDay() ?? 0]} · ${selectedHours.open_time}–${selectedHours.close_time}`
                  : "Closed"}
              </Text>
            </View>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                {date?.toLocaleDateString("en-US", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                })}
              </Text>
              <Text style={styles.muted}>
                {service.name} / {service.estimated_duration_minutes} minutes
              </Text>
              {times.length ? (
                <View style={styles.grid}>
                  {times.map((item) => (
                    <TouchableOpacity
                      key={item}
                      style={[
                        styles.slot,
                        item === time && styles.slotSelected,
                      ]}
                      onPress={() => setTime(item)}
                    >
                      <Text
                        style={[styles.slotText, item === time && styles.white]}
                      >
                        {item}
                        {item === time ? " ✓" : ""}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : (
                <Text style={styles.muted}>
                  No slots are available for this date.
                </Text>
              )}
              <Text style={styles.help}>
                Preferred drop-off time only — actual completion depends on
                inspection and your estimate approval. The workshop checks
                capacity and vehicle conflicts before confirming.
              </Text>
            </View>
            <View style={styles.summary}>
              <Text style={styles.summaryTitle}>
                Your booking / {vehicle.make} {vehicle.model}
              </Text>
              <Text style={styles.muted}>
                Preferred drop-off /{" "}
                {date?.toLocaleDateString("en-US", {
                  day: "numeric",
                  month: "short",
                })}{" "}
                · {time || "Choose a time"}
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.primary, (!time || saving) && styles.disabled]}
              onPress={submit}
              disabled={!time || saving}
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryText}>
                  Request this appointment →
                </Text>
              )}
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SF_COLORS.bg },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: SF_COLORS.bg,
  },
  content: { padding: 22, paddingBottom: 38 },
  title: { ...SF_TYPE.screenTitle, color: SF_COLORS.text },
  step: { ...SF_TYPE.kicker, color: SF_COLORS.muted, marginTop: 4, marginBottom: 14 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 16,
    marginBottom: 12,
  },
  cardTitle: {
    ...SF_TYPE.cardTitle,
    color: SF_COLORS.text,
    marginBottom: 12,
  },
  day: {
    width: 60,
    alignItems: "center",
    paddingVertical: 10,
    borderRadius: 10,
    marginRight: 7,
  },
  daySelected: { backgroundColor: "#245FF2" },
  dayWeek: { ...SF_TYPE.caption, color: SF_COLORS.muted },
  dayNum: { fontFamily: SF_FONTS.bold, fontSize: 19, lineHeight: 24, color: SF_COLORS.text, marginTop: 4 },
  white: { color: "#fff" },
  tz: { ...SF_TYPE.caption, color: SF_COLORS.muted, marginTop: 10 },
  muted: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginTop: 4 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  slot: {
    width: "23%",
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
  },
  slotSelected: { backgroundColor: "#245FF2", borderColor: "#245FF2" },
  slotText: { ...SF_TYPE.label, fontSize: 13.5, color: SF_COLORS.text },
  help: { ...SF_TYPE.caption, color: SF_COLORS.muted, marginTop: 12 },
  summary: {
    backgroundColor: "#EAF0FF",
    borderRadius: 12,
    padding: 15,
    marginBottom: 12,
  },
  summaryTitle: { ...SF_TYPE.label, fontFamily: SF_FONTS.bold, color: "#245FF2" },
  primary: {
    height: 50,
    borderRadius: 10,
    backgroundColor: "#245FF2",
    alignItems: "center",
    justifyContent: "center",
  },
  disabled: { opacity: 0.5 },
  primaryText: { color: "#fff", ...SF_TYPE.button },
  error: {
    backgroundColor: "#FEF2F2",
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  errorText: { color: "#B91C1C", ...SF_TYPE.secondaryMedium },
  empty: {
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 36,
    alignItems: "center",
  },
  emptyTitle: {
    ...SF_TYPE.sectionTitle,
    color: SF_COLORS.text,
    marginTop: 12,
  },
});
