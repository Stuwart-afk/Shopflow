import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../api";
import { SF_COLORS, SF_FONTS, SF_TYPE, statusMeta } from "../theme";
import { useDialog } from "../components/DialogProvider";
import ErrorBanner from "../components/ErrorBanner";

type TabKey = "upcoming" | "past";
type PastFilter = "all" | "completed" | "cancelled";
type SortOrder = "desc" | "asc";

function mergeSort<T>(items: T[], compare: (a: T, b: T) => number): T[] {
  if (items.length <= 1) return items;
  const mid = Math.floor(items.length / 2);
  const left = mergeSort(items.slice(0, mid), compare);
  const right = mergeSort(items.slice(mid), compare);
  const merged: T[] = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (compare(left[i], right[j]) <= 0) {
      merged.push(left[i++]);
    } else {
      merged.push(right[j++]);
    }
  }
  while (i < left.length) merged.push(left[i++]);
  while (j < right.length) merged.push(right[j++]);
  return merged;
}

function dateKey(value?: string): string {
  if (!value) return "";
  const d = new Date(value);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function compareUpcomingFifo(a: any, b: any): number {
  const dayCmp = dateKey(a.start_at).localeCompare(dateKey(b.start_at));
  if (dayCmp !== 0) return dayCmp;
  const timeCmp =
    new Date(a.start_at).getTime() - new Date(b.start_at).getTime();
  if (timeCmp !== 0) return timeCmp;
  return (
    new Date(a.created_at || 0).getTime() -
    new Date(b.created_at || 0).getTime()
  );
}

function compareByDate(order: SortOrder) {
  return (a: any, b: any): number => {
    const diff =
      new Date(a.start_at).getTime() - new Date(b.start_at).getTime();
    return order === "asc" ? diff : -diff;
  };
}

export default function BookingsScreen({ navigation }: any) {
  const dialog = useDialog();
  const [items, setItems] = useState<any[]>([]);
  const [tab, setTab] = useState<TabKey>("upcoming");
  const [pastFilter, setPastFilter] = useState<PastFilter>("all");
  const [pastSort, setPastSort] = useState<SortOrder>("desc");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [rescheduleTarget, setRescheduleTarget] = useState<any>(null);
  const [rescheduleInput, setRescheduleInput] = useState("");
  const [rescheduling, setRescheduling] = useState(false);

  const load = async () => {
    try {
      setLoadError("");
      setItems(await api.getAppointments());
    } catch {
      setLoadError("Could not load bookings. Check your connection.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const openReschedule = (booking: any) => {
    const next = new Date(
      Math.max(new Date(booking.start_at).getTime(), Date.now()) + 24 * 60 * 60_000,
    );
    const localFormatted = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")} ${String(Math.max(8, Math.min(15, next.getHours()))).padStart(2, "0")}:00`;
    setRescheduleTarget(booking);
    setRescheduleInput(localFormatted);
  };

  const submitReschedule = async () => {
    if (!rescheduleTarget) return;
    const parsed = new Date(rescheduleInput.trim().replace(" ", "T"));
    if (Number.isNaN(parsed.getTime())) {
      dialog.alert({
        title: "Invalid date/time",
        message: "Enter date and time as YYYY-MM-DD HH:MM (e.g. 2026-12-10 10:00).",
        tone: "warning",
      });
      return;
    }
    setRescheduling(true);
    try {
      await api.rescheduleMyAppointment(rescheduleTarget.id, {
        start_at: parsed.toISOString(),
      });
      setRescheduleTarget(null);
      await load();
      dialog.alert({
        title: "Booking rescheduled",
        message: `Moved to ${parsed.toLocaleString()}.`,
        tone: "success",
      });
    } catch (e: any) {
      dialog.alert({
        title: "Unable to reschedule",
        message: e?.response?.data?.message || "Please choose another open slot.",
        tone: "danger",
      });
    } finally {
      setRescheduling(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      void load();
    }, []),
  );

  const cancel = (id: string) =>
    dialog.confirm({
      title: "Cancel booking?",
      message: "This appointment slot will be released.",
      confirmLabel: "Cancel booking",
      cancelLabel: "Keep booking",
      tone: "danger",
      onConfirm: async () => {
        try {
          await api.cancelAppointment(id);
          await load();
        } catch (e: any) {
          dialog.alert({
            title: "Unable to cancel",
            message:
              e?.response?.data?.message || "Please try again.",
            tone: "danger",
          });
        }
      },
    });

  const upcoming = useMemo(
    () =>
      mergeSort(
        items.filter(
          (a) =>
            ["requested", "confirmed"].includes(a.status) &&
            a.repair_job?.status !== "delivered",
        ),
        compareUpcomingFifo,
      ),
    [items],
  );
  const pastAll = useMemo(
    () =>
      items.filter(
        (a) =>
          !["requested", "confirmed"].includes(a.status) ||
          a.repair_job?.status === "delivered",
      ),
    [items],
  );
  const past = useMemo(() => {
    const filtered =
      pastFilter === "all"
        ? pastAll
        : pastAll.filter((a) =>
            pastFilter === "completed"
              ? a.status === "completed" || a.repair_job?.status === "delivered"
              : a.status === "cancelled",
          );
    return mergeSort(filtered, compareByDate(pastSort));
  }, [pastAll, pastFilter, pastSort]);

  const visible = tab === "upcoming" ? upcoming : past;

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={SF_COLORS.blue} size="large" />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void load();
          }}
          tintColor={SF_COLORS.blue}
        />
      }
    >
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>My bookings</Text>
          <Text style={styles.subtitle}>
            Track booking requests and advisor confirmations.
          </Text>
        </View>
        <TouchableOpacity onPress={() => navigation.navigate("BookService")}>
          <Ionicons name="add-circle" size={30} color={SF_COLORS.blue} />
        </TouchableOpacity>
      </View>

      <ErrorBanner message={loadError} onRetry={() => void load()} />

      <View style={styles.tabs}>
        <TouchableOpacity
          style={[styles.tabBtn, tab === "upcoming" && styles.tabBtnActive]}
          onPress={() => setTab("upcoming")}
        >
          <Text
            style={[
              styles.tabText,
              tab === "upcoming" && styles.tabTextActive,
            ]}
          >
            Upcoming ({upcoming.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabBtn, tab === "past" && styles.tabBtnActive]}
          onPress={() => setTab("past")}
        >
          <Text
            style={[styles.tabText, tab === "past" && styles.tabTextActive]}
          >
            Past / Cancelled ({pastAll.length})
          </Text>
        </TouchableOpacity>
      </View>

      {tab === "past" ? (
        <View style={styles.filterBar}>
          <View style={styles.filterPills}>
            {(
              [
                ["all", "All"],
                ["completed", "Completed"],
                ["cancelled", "Cancelled"],
              ] as const
            ).map(([key, label]) => (
              <TouchableOpacity
                key={key}
                style={[
                  styles.filterPill,
                  pastFilter === key && styles.filterPillActive,
                ]}
                onPress={() => setPastFilter(key)}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    pastFilter === key && styles.filterPillTextActive,
                  ]}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity
            style={styles.sortBtn}
            onPress={() =>
              setPastSort((prev) => (prev === "desc" ? "asc" : "desc"))
            }
          >
            <Ionicons
              name={pastSort === "desc" ? "arrow-down" : "arrow-up"}
              size={14}
              color={SF_COLORS.blue}
            />
            <Text style={styles.sortText}>
              {pastSort === "desc" ? "Newest" : "Oldest"}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {visible.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="calendar-outline" size={44} color="#94A3B8" />
          <Text style={styles.emptyTitle}>
            {tab === "upcoming" ? "No upcoming bookings" : "No past bookings"}
          </Text>
          <Text style={styles.muted}>
            {tab === "upcoming"
              ? "Book a service when your vehicle needs attention."
              : "Completed or cancelled bookings will appear here."}
          </Text>
        </View>
      ) : (
        visible.map((a) => {
          const meta = statusMeta(a.status);
          return (
            <View style={styles.card} key={a.id}>
              <View style={styles.top}>
                <Text style={styles.date}>
                  {new Date(a.start_at).toLocaleDateString("en-US", {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </Text>
                <View style={[styles.badge, { backgroundColor: meta.bg }]}>
                  <Text style={[styles.badgeText, { color: meta.color }]}>
                    {meta.label}
                  </Text>
                </View>
              </View>
              <Text style={styles.service}>
                {a.service?.name || "Service appointment"}
              </Text>
              <Text style={styles.muted}>
                {new Date(a.start_at).toLocaleTimeString("en-US", {
                  hour: "numeric",
                  minute: "2-digit",
                })}{" "}
                · {a.vehicle?.make} {a.vehicle?.model} ({a.vehicle?.plate_number})
              </Text>
              {a.notes ? (
                <Text style={styles.notes}>Note: {a.notes}</Text>
              ) : null}
              {a.cancellation_reason ? (
                <Text style={styles.cancelNote}>
                  Reason: {a.cancellation_reason}
                </Text>
              ) : null}
              <View style={styles.footerRow}>
                <Text style={styles.ref}>
                  AP-{a.id.slice(0, 8).toUpperCase()}
                </Text>
                {["requested", "confirmed"].includes(a.status) &&
                !a.repair_job ? (
                  <View style={styles.actionRow}>
                    <TouchableOpacity onPress={() => openReschedule(a)}>
                      <Text style={styles.reschedule}>Reschedule</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => cancel(a.id)}>
                      <Text style={styles.cancel}>Cancel</Text>
                    </TouchableOpacity>
                  </View>
                ) : a.repair_job && a.status !== "completed" ? (
                  <Text style={styles.checkedInTag}>
                    Checked in · {a.repair_job.job_number}
                  </Text>
                ) : null}
              </View>
            </View>
          );
        })
      )}

      <TouchableOpacity
        style={styles.primary}
        onPress={() => navigation.navigate("BookService")}
      >
        <Text style={styles.primaryText}>＋ Book a service</Text>
      </TouchableOpacity>

      <Modal
        visible={Boolean(rescheduleTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!rescheduling) setRescheduleTarget(null);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Reschedule booking</Text>
            <Text style={styles.modalSub}>
              Enter your new preferred date & time (YYYY-MM-DD HH:MM). Changes within 2 hours of start must be handled by the shop.
            </Text>
            <TextInput
              value={rescheduleInput}
              onChangeText={setRescheduleInput}
              placeholder="2026-12-10 10:00"
              placeholderTextColor="#94A3B8"
              style={styles.modalInput}
              autoCapitalize="none"
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                disabled={rescheduling}
                onPress={() => setRescheduleTarget(null)}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={rescheduling}
                onPress={submitReschedule}
                style={styles.modalSaveBtn}
              >
                <Text style={styles.modalSaveText}>
                  {rescheduling ? "Saving..." : "Confirm slot"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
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
  content: { padding: 22, paddingBottom: 40 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  title: { ...SF_TYPE.screenTitle, color: SF_COLORS.text },
  subtitle: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginTop: 3 },
  tabs: {
    flexDirection: "row",
    backgroundColor: "#E2E8F0",
    borderRadius: 10,
    padding: 3,
    marginBottom: 16,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    alignItems: "center",
    borderRadius: 8,
  },
  tabBtnActive: { backgroundColor: "#FFFFFF" },
  tabText: { ...SF_TYPE.label, color: SF_COLORS.muted },
  tabTextActive: { color: SF_COLORS.blue },
  filterBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 14,
  },
  filterPills: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    flex: 1,
  },
  filterPill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterPillActive: {
    backgroundColor: SF_COLORS.blue,
    borderColor: SF_COLORS.blue,
  },
  filterPillText: { ...SF_TYPE.caption, color: SF_COLORS.muted },
  filterPillTextActive: { color: "#FFFFFF", fontFamily: SF_FONTS.bold },
  sortBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#BFDBFE",
    backgroundColor: SF_COLORS.blueSoft,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  sortText: { ...SF_TYPE.caption, fontFamily: SF_FONTS.bold, color: SF_COLORS.blue },
  checkedInTag: { ...SF_TYPE.caption, color: SF_COLORS.blue, fontFamily: SF_FONTS.semibold },
  card: {
    backgroundColor: SF_COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 16,
    marginBottom: 12,
  },
  top: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  date: { ...SF_TYPE.cardTitle, color: SF_COLORS.text },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  badgeText: { ...SF_TYPE.badge },
  service: {
    ...SF_TYPE.bodySemiBold,
    color: SF_COLORS.text,
    marginTop: 10,
  },
  muted: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginTop: 4 },
  notes: {
    ...SF_TYPE.secondary,
    color: SF_COLORS.text,
    backgroundColor: "#F8FAFC",
    borderRadius: 8,
    padding: 10,
    marginTop: 8,
  },
  cancelNote: {
    ...SF_TYPE.secondaryMedium,
    color: SF_COLORS.danger,
    marginTop: 6,
  },
  footerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  ref: { ...SF_TYPE.mono, color: SF_COLORS.muted },
  actionRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  reschedule: { ...SF_TYPE.buttonSmall, color: SF_COLORS.blue },
  cancel: { ...SF_TYPE.buttonSmall, color: SF_COLORS.danger },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 20,
  },
  modalTitle: { ...SF_TYPE.sectionTitle, color: SF_COLORS.text },
  modalSub: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginTop: 6 },
  modalInput: {
    marginTop: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    borderRadius: 10,
    backgroundColor: "#F8FAFC",
    padding: 12,
    color: SF_COLORS.text,
    ...SF_TYPE.input,
  },
  modalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 18,
  },
  modalCancelBtn: {
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  modalCancelText: { ...SF_TYPE.buttonSmall, color: SF_COLORS.muted },
  modalSaveBtn: {
    backgroundColor: SF_COLORS.blue,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  modalSaveText: { ...SF_TYPE.buttonSmall, color: "#FFFFFF" },
  empty: {
    alignItems: "center",
    backgroundColor: SF_COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 36,
    marginBottom: 14,
  },
  emptyTitle: {
    ...SF_TYPE.sectionTitle,
    color: SF_COLORS.text,
    marginTop: 12,
  },
  primary: {
    height: 50,
    borderRadius: 10,
    backgroundColor: SF_COLORS.blue,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  primaryText: { color: "#fff", ...SF_TYPE.button },
});
