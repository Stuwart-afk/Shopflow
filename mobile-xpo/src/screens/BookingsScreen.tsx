import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../api";
import { SF_COLORS, statusMeta } from "../theme";

type TabKey = "upcoming" | "past";

export default function BookingsScreen({ navigation }: any) {
  const [items, setItems] = useState<any[]>([]);
  const [tab, setTab] = useState<TabKey>("upcoming");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    try {
      setItems(await api.getAppointments());
    } catch {
      Alert.alert("Could not load", "Please check your connection.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      void load();
    }, []),
  );

  const cancel = (id: string) =>
    Alert.alert("Cancel booking?", "This appointment slot will be released.", [
      { text: "Keep booking", style: "cancel" },
      {
        text: "Cancel request",
        style: "destructive",
        onPress: async () => {
          try {
            await api.cancelAppointment(id);
            await load();
          } catch {
            Alert.alert("Unable to cancel", "Please try again.");
          }
        },
      },
    ]);

  const upcoming = useMemo(
    () =>
      items.filter((a) => ["requested", "confirmed"].includes(a.status)),
    [items],
  );
  const past = useMemo(
    () =>
      items.filter((a) => !["requested", "confirmed"].includes(a.status)),
    [items],
  );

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
            Past / Cancelled ({past.length})
          </Text>
        </TouchableOpacity>
      </View>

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
                {["requested", "confirmed"].includes(a.status) ? (
                  <TouchableOpacity onPress={() => cancel(a.id)}>
                    <Text style={styles.cancel}>Cancel booking</Text>
                  </TouchableOpacity>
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
  title: { fontSize: 26, fontWeight: "700", color: SF_COLORS.text },
  subtitle: { fontSize: 12, color: SF_COLORS.muted, marginTop: 3 },
  tabs: {
    flexDirection: "row",
    backgroundColor: "#E2E8F0",
    borderRadius: 10,
    padding: 3,
    marginBottom: 16,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: "center",
    borderRadius: 8,
  },
  tabBtnActive: { backgroundColor: "#FFFFFF" },
  tabText: { fontSize: 12, fontWeight: "700", color: SF_COLORS.muted },
  tabTextActive: { color: SF_COLORS.blue },
  card: {
    backgroundColor: SF_COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 15,
    marginBottom: 12,
  },
  top: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  date: { fontSize: 15, fontWeight: "700", color: SF_COLORS.text },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: { fontSize: 11, fontWeight: "700" },
  service: {
    fontSize: 14,
    fontWeight: "700",
    color: SF_COLORS.text,
    marginTop: 10,
  },
  muted: { fontSize: 11, color: SF_COLORS.muted, marginTop: 4 },
  notes: {
    fontSize: 11,
    color: SF_COLORS.text,
    backgroundColor: "#F8FAFC",
    borderRadius: 8,
    padding: 8,
    marginTop: 8,
  },
  cancelNote: {
    fontSize: 11,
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
  ref: { fontFamily: "monospace", fontSize: 10, color: SF_COLORS.muted },
  cancel: { fontSize: 12, color: SF_COLORS.danger, fontWeight: "700" },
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
    fontSize: 17,
    fontWeight: "700",
    color: SF_COLORS.text,
    marginTop: 12,
  },
  primary: {
    height: 48,
    borderRadius: 10,
    backgroundColor: SF_COLORS.blue,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  primaryText: { color: "#fff", fontWeight: "700", fontSize: 14 },
});
