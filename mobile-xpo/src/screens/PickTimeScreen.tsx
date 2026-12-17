import { useSafeAreaInsets } from "react-native-safe-area-context";
import ErrorBanner from "../components/ErrorBanner";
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
import { useBookingSlots } from "../lib/useBookingSlots";
import { api } from "../api";
import { Header } from "./BookServiceScreen";
import { SF_COLORS, SF_FONTS, SF_TYPE } from "../theme";
import { useDialog } from "../components/DialogProvider";
import {
  bookableDatesToDateList,
  buildUpcomingBookableDates,
  type BookableDateSummary,
} from "../lib/bookingSlots";

const dayNames = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export default function PickTimeScreen({ route, navigation }: any) {
  const insets = useSafeAreaInsets();
  const dialog = useDialog();
  const { vehicle, service, services = [service], service_ids = [service.id], notes } = route.params;
  const [settings, setSettings] = useState<any>({
    operating_hours: [],
    closed_days: [],
  });
  const [serverBookableDates, setServerBookableDates] = useState<BookableDateSummary[] | null>(null);
  const [selectedDate, setDate] = useState<Date>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [scheduleAttempt, setScheduleAttempt] = useState(0);
  useEffect(() => {
    Promise.all([
      api.getBookingSettings(),
      api.getBookableDates(21).catch(() => null),
    ])
      .then(([sched, bookable]) => {
        setSettings(sched);
        if (Array.isArray(bookable)) setServerBookableDates(bookable);
      })
      .catch(() => setError("Could not load the workshop schedule."))
      .finally(() => setLoading(false));
  }, [scheduleAttempt]);

  const totalDuration = useMemo(
    () =>
      services.reduce(
        (total: number, item: any) =>
          total + Number(item?.estimated_duration_minutes || 0),
        0,
      ) || 60,
    [services],
  );

  const dates = useMemo(
    () =>
      serverBookableDates?.length
        ? bookableDatesToDateList(serverBookableDates, 8)
        : buildUpcomingBookableDates(settings, 8),
    [serverBookableDates, settings],
  );

  const date = selectedDate ?? dates[0];

  const {
    slots: bookableSlots, selected: picked, selectSlot, loadingSlots, slotError, retrySlots,
  } = useBookingSlots(date, totalDuration);
  const time = picked?.time;
  const disabled = !picked || saving || loadingSlots;

  const selectedHours = settings.operating_hours?.find(
    (item: any) => item.day_of_week === date?.getDay(),
  );

  const submit = async () => {
    if (disabled || !picked) return;
    setSaving(true);
    try {
      const appointment = await api.createAppointment({
        vehicle_id: vehicle.id,
        service_id: service.id,
        service_ids,
        start_at: picked.startAt,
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
    <View style={[styles.screen, {paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right}]}>
      <Header code="SCHEDULE SLOT" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <Text style={styles.title}>Pick a drop-off time.</Text>
        <Text style={styles.step}>BOOK A SERVICE / 02 OF 03</Text>
        {error ? (
          <ErrorBanner message={error} onRetry={() => { setError(""); setLoading(true); setScheduleAttempt(n => n + 1); }} />
        ) : dates.length === 0 ? (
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
                    disabled={saving}
                    onPress={() => setDate(item)}
                  >
                    <Text
                      style={[
                        styles.dayWeek,
                        item.toDateString() === date?.toDateString() &&
                          styles.white,
                      ]}
                    >
                      {item.toDateString() === new Date().toDateString()
                        ? "Today"
                        : item.toLocaleDateString("en-US", { weekday: "short" })}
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
                {services.map((s: any) => s.name).join(", ")} / {totalDuration} minutes
              </Text>
              {loadingSlots ? (
                <ActivityIndicator color={SF_COLORS.blue} style={{ marginTop: 14 }} />
              ) : slotError ? (
                <ErrorBanner message={slotError} onRetry={retrySlots} />
              ) : bookableSlots.length ? (
                <View style={styles.grid}>
                  {bookableSlots.map((slot) => {
                    const selected = slot.time === time && !slot.isFull;
                    return (
                      <TouchableOpacity
                        key={slot.time}
                        disabled={slot.isFull || saving}
                        style={[
                          styles.slot,
                          selected && styles.slotSelected,
                          slot.isFull && styles.slotFull,
                        ]}
                        onPress={() => selectSlot(slot)}
                      >
                        <Text
                          style={[
                            styles.slotText,
                            selected && styles.white,
                            slot.isFull && styles.slotFullText,
                          ]}
                        >
                          {slot.time}
                          {selected ? " ✓" : ""}
                        </Text>
                        <Text
                          style={[
                            styles.slotSub,
                            selected && styles.white,
                            slot.isFull && styles.slotFullText,
                          ]}
                        >
                          {slot.isFull ? "Full" : `${slot.remaining} left`}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ) : (
                <Text style={styles.muted}>
                  No open slots remain for this date.
                </Text>
              )}
              <Text style={styles.help}>
                Manila time. Contact the workshop for short-notice bookings. Preferred drop-off time only — actual completion depends on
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
              style={[styles.primary, disabled && styles.disabled]}
              onPress={submit}
              disabled={disabled}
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
  content: { padding: 22, paddingBottom: 76 },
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
  slotFull: { backgroundColor: "#F1F5F9", borderColor: "#E2E8F0", opacity: 0.65 },
  slotText: { ...SF_TYPE.label, fontSize: 13.5, color: SF_COLORS.text },
  slotSub: { fontFamily: SF_FONTS.medium, fontSize: 10, color: SF_COLORS.muted, marginTop: 2 },
  slotFullText: { color: "#94A3B8" },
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
