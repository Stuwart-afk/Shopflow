import VehiclePhoto from "../components/VehiclePhoto";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  StatusBar,
  useWindowDimensions,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useInbox } from "../lib/useChat";
import { useChatStream } from "../lib/useChatStream";
import { api } from "../api";
import { Header } from "./BookServiceScreen";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  SF_COLORS,
  SF_FONTS,
  SF_TYPE,
  WORKFLOW_STEPS,
  statusMeta,
} from "../theme";

export default function RepairTrackingScreen({ navigation, route }: any) {
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 370 || fontScale > 1.2;
  const focused = useIsFocused();
  const { version, active } = useChatStream(focused);
  const { threads } = useInbox(version, active && focused);
  const [history, setHistory] = useState(false);
  const [search, setSearch] = useState("");
  const paramVehicleId: string | undefined = route?.params?.vehicleId;
  const paramVehicleLabel: string | undefined = route?.params?.vehicleLabel;
  const vehicleFilter = paramVehicleId;
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);

  const load = async () => {
    try {
      setError(false);
      setJobs(await api.getRepairJobs());
    } catch {
      setError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      if (!active) return;
      void load();
      const poll = setInterval(() => {
        void load();
      }, 10_000);
      return () => clearInterval(poll);
    }, [active]),
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={SF_COLORS.blue} size="large" />
      </View>
    );
  }

  if (error && !jobs.length) {
    return (
      <View style={styles.center}>
        <Ionicons name="cloud-offline-outline" size={46} color="#94A3B8" />
        <Text style={styles.emptyTitle}>Cannot reach ShopFlow</Text>
        <Text style={styles.muted}>
          Check your internet connection and try again.
        </Text>
        <Text
          style={styles.retry}
          onPress={() => {
            setLoading(true);
            void load();
          }}
        >
          Tap to retry
        </Text>
      </View>
    );
  }

  const filtered = vehicleFilter
    ? jobs.filter(
        (job) =>
          job.vehicle_id === vehicleFilter || job.vehicle?.id === vehicleFilter,
      )
    : jobs;
  const closed = (j: any) => ["delivered", "cancelled"].includes(j.status);
  const activeCount = filtered.filter((j) => !closed(j)).length;
  const visibleJobs = filtered
    .filter(
      (j) =>
        closed(j) === history &&
        (!history ||
          [
            j.vehicle?.plate_number,
            j.vehicle?.make,
            j.vehicle?.model,
            j.job_number,
            j.appointment?.service?.name,
          ]
            .join(" ")
            .toLowerCase()
            .includes(search.trim().toLowerCase())),
    )
    .sort((a, b) =>
      String(b.delivered_at || b.updated_at || b.created_at).localeCompare(
        String(a.delivered_at || a.updated_at || a.created_at),
      ),
    );

  return (
    <View
      style={[
        styles.screen,
        {
          paddingLeft: insets.left,
          paddingRight: insets.right,
          paddingBottom: insets.bottom,
        },
      ]}
    >
      {focused && <StatusBar barStyle="dark-content" />}
      <Header code="REPAIR TRACKING" />
      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: compact ? 12 : 20,
            paddingBottom: 8,
          },
        ]}
        keyboardShouldPersistTaps="handled"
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
        <View style={styles.backRow}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={styles.backButton}
            onPress={() => navigation.goBack()}
          >
            <Ionicons name="arrow-back" size={22} color={SF_COLORS.blue} />
          </TouchableOpacity>
          <Text style={styles.title}>Repair tracking</Text>
        </View>
        {error && (
          <Text style={styles.muted}>
            Showing the last update. Pull down to retry.
          </Text>
        )}
        {vehicleFilter ? (
          <View style={styles.filterBanner}>
            <View style={{ flex: 1 }}>
              <Text style={styles.filterTitle}>Filtered by vehicle</Text>
              <Text style={styles.filterSub}>
                {paramVehicleLabel || "Selected vehicle"}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.clearFilterBtn}
              onPress={() =>
                navigation.setParams({
                  vehicleId: undefined,
                  vehicleLabel: undefined,
                })
              }
            >
              <Text style={styles.clearFilterText}>Show all</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <View style={styles.tabs}>
          {[false, true].map((past) => (
            <TouchableOpacity
              accessibilityRole="tab"
              accessibilityState={{ selected: past === history }}
              key={String(past)}
              style={[styles.tab, past === history && styles.selected]}
              onPress={() => setHistory(past)}
            >
              <Text
                style={[styles.tabText, past === history && { color: "white" }]}
              >
                {past ? "History" : "Active (" + activeCount + ")"}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        {history && (
          <TextInput
            placeholder="Search vehicle, plate or job"
            accessibilityLabel="Search repair history"
            placeholderTextColor={SF_COLORS.muted}
            value={search}
            onChangeText={setSearch}
            style={styles.search}
          />
        )}
        {!visibleJobs.length && (
          <View style={styles.empty}>
            <Ionicons
              name={history ? "time-outline" : "car-outline"}
              size={38}
              color={SF_COLORS.blue}
            />
            <Text style={styles.emptyTitle}>
              {history
                ? search
                  ? "No matches"
                  : "No repair history"
                : "No active repairs"}
            </Text>
            <Text style={styles.muted}>
              {history
                ? "Delivered and cancelled repairs appear here."
                : "Checked-in repairs will appear here."}
            </Text>
            {!history && (
              <TouchableOpacity
                style={[
                  styles.tab,
                  styles.selected,
                  { marginTop: 16, flex: 0 },
                ]}
                onPress={() => navigation.navigate("BookService")}
              >
                <Text style={[styles.tabText, { color: "white" }]}>
                  Book a service
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        {visibleJobs.map((job) => {
          const meta = statusMeta(job.status);
          const unread = threads.reduce(
            (n, t) => n + (t.jobId === job.id ? t.unread : 0),
            0,
          );
          const step = WORKFLOW_STEPS.findIndex((x) => x.key === job.status);
          const pending =
            ["awaiting_approval","on_hold","in_progress"].includes(job.status) &&
            job.estimate?.status === "sent";
          const when = history
            ? job.delivered_at || job.delivery?.delivered_at || job.updated_at
            : job.estimated_completion_at;
          const service = job.appointment?.service?.name || job.complaint;
          return (
            <TouchableOpacity
              key={job.id}
              accessibilityRole="button"
              style={[styles.card, compact && { padding: 13 }]}
              onPress={() =>
                navigation.navigate("RepairDetails", { jobId: job.id })
              }
            >
              <View style={styles.top}>
                <VehiclePhoto vehicle={job.vehicle} size={40}/>
                <Text style={styles.vehicle}>
                  {job.vehicle?.make} {job.vehicle?.model}
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={20}
                  color={SF_COLORS.blue}
                />
              </View>
              <Text style={styles.muted}>
                {job.vehicle?.plate_number} / {job.job_number}
              </Text>
              <View style={styles.tags}>
                <Text
                  style={[
                    styles.tag,
                    { backgroundColor: meta.bg, color: meta.color },
                  ]}
                >
                  {meta.label}
                </Text>
                {pending && (
                  <Text
                    style={[
                      styles.tag,
                      { backgroundColor: "#fff4ce", color: "#864506" },
                    ]}
                  >
                    Action required
                  </Text>
                )}
                {!!unread && (
                  <Text
                    style={[
                      styles.tag,
                      {
                        color: SF_COLORS.blue,
                        backgroundColor: SF_COLORS.blueSoft,
                      },
                    ]}
                  >
                    {unread} unread
                  </Text>
                )}
              </View>
              {!history && step >= 0 && (
                <View
                  style={styles.progress}
                  accessibilityLabel={
                    "Stage " + (step + 1) + " of " + WORKFLOW_STEPS.length
                  }
                >
                  {WORKFLOW_STEPS.map((x, i) => (
                    <View
                      key={x.key}
                      style={{
                        flex: 1,
                        height: 5,
                        borderRadius: 4,
                        backgroundColor: i <= step ? SF_COLORS.blue : "#e4eaf3",
                      }}
                    />
                  ))}
                </View>
              )}
              {!!service && (
                <Text numberOfLines={2} style={styles.service}>
                  {service}
                </Text>
              )}
              {!history && job.completion_source==="review" && <Text>Completion time under review</Text>}
              {!!when && (
                <Text style={styles.muted}>
                  {history ? meta.label : "Estimated finish"}{" "}
                  {new Date(when).toLocaleString("en-PH", {
                    timeZone: "Asia/Manila",
                    dateStyle: "medium",
                    timeStyle: history ? undefined : "short",
                  })}
                </Text>
              )}
              {job.status === "delivered" && (
                <TouchableOpacity
                  accessibilityRole="button"
                  style={styles.receiptPillBtn}
                  onPress={(e) => {
                    e?.stopPropagation?.();
                    navigation.navigate("ServiceReceipt", {
                      jobId: job.id,
                      job,
                    });
                  }}
                >
                  <Ionicons
                    name="receipt-outline"
                    size={15}
                    color={SF_COLORS.success}
                  />
                  <Text style={styles.receiptPillText}>
                    View Service Receipt
                  </Text>
                </TouchableOpacity>
              )}
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SF_COLORS.bg },
  content: { width: "100%", maxWidth: 760, alignSelf: "center", paddingTop: 8 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: SF_COLORS.bg,
  },
  title: { ...SF_TYPE.screenTitle, color: SF_COLORS.text, flex: 1 },
  backRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginLeft: -8,
    marginBottom: 6,
  },
  backButton: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  filterBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: SF_COLORS.blueSoft,
    borderRadius: 12,
    padding: 13,
    marginBottom: 14,
  },
  filterTitle: {
    ...SF_TYPE.caption,
    color: SF_COLORS.blue,
    fontFamily: SF_FONTS.bold,
  },
  filterSub: {
    ...SF_TYPE.secondaryMedium,
    color: SF_COLORS.text,
    marginTop: 2,
  },
  clearFilterBtn: {
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    paddingHorizontal: 12,
    minHeight: 44,
    justifyContent: "center",
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: "#BFDBFE",
  },
  clearFilterText: {
    ...SF_TYPE.buttonSmall,
    fontSize: 13,
    color: SF_COLORS.blue,
  },
  subtitle: {
    ...SF_TYPE.secondary,
    color: SF_COLORS.muted,
    marginTop: 3,
    marginBottom: 16,
  },
  card: {
    backgroundColor: SF_COLORS.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 16,
    marginBottom: 16,
  },
  top: { flexDirection: "row", alignItems: "center", gap: 8 },
  vehicle: { ...SF_TYPE.cardTitle, color: SF_COLORS.text, flex: 1 },
  muted: { ...SF_TYPE.caption, color: SF_COLORS.muted, marginTop: 5 },
  service: { ...SF_TYPE.secondaryMedium, color: SF_COLORS.text, marginTop: 10 },
  tabs: {
    flexDirection: "row",
    backgroundColor: "#e4ebf6",
    borderRadius: 14,
    padding: 4,
    marginBottom: 16,
  },
  tab: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    flex: 1,
    padding: 8,
    borderRadius: 11,
  },
  selected: { backgroundColor: SF_COLORS.blue },
  tabText: {
    ...SF_TYPE.buttonSmall,
    color: SF_COLORS.text,
    textAlign: "center",
  },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 },
  tag: {
    ...SF_TYPE.badge,
    paddingVertical: 5,
    paddingHorizontal: 9,
    borderRadius: 12,
    maxWidth: "100%",
  },
  progress: { flexDirection: "row", gap: 3, marginTop: 12 },
  receiptPillBtn: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    backgroundColor: SF_COLORS.successSoft,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 12,
  },
  receiptPillText: {
    ...SF_TYPE.buttonSmall,
    fontSize: 13,
    color: SF_COLORS.success,
  },
  search: {
    ...SF_TYPE.input,
    color: SF_COLORS.text,
    backgroundColor: "white",
    paddingHorizontal: 12,
    minHeight: 48,
    borderRadius: 12,
    marginBottom: 12,
  },
  empty: {
    backgroundColor: SF_COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 38,
    alignItems: "center",
  },
  emptyTitle: {
    ...SF_TYPE.sectionTitle,
    color: SF_COLORS.text,
    marginTop: 13,
  },
  retry: {
    color: SF_COLORS.blue,
    ...SF_TYPE.buttonSmall,
    marginTop: 18,
  },
});
