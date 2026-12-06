import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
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
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "../api";
import { SF_COLORS, SF_FONTS, SF_TYPE, statusMeta } from "../theme";
import ProfileScreen from "./ProfileScreen";
import MechanicJobDetailModal from "./mechanic/MechanicJobDetailModal";
import {
  approvedEstimateItems,
  isQcReturnedJob,
  sortMechanicJobs,
} from "./mechanic/mechanicHelpers";

type MechanicTab = "today" | "jobs" | "updates" | "profile";
type JobFilterTab = "active" | "scheduled" | "submitted";

const PAGE_SIZE = 6;

export default function MechanicDashboardScreen({ navigation }: any) {
  const [tab, setTab] = useState<MechanicTab>("today");
  const [jobFilter, setJobFilter] = useState<JobFilterTab>("active");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [userName, setUserName] = useState("Mechanic");
  const [jobs, setJobs] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      const storedName = await AsyncStorage.getItem("user_name");
      if (storedName) setUserName(storedName);
      const [assignedJobs, notifs] = await Promise.all([
        api.getAssignedRepairJobs(),
        api.getNotifications().catch(() => []),
      ]);
      setJobs(Array.isArray(assignedJobs) ? assignedJobs : []);
      setNotifications(Array.isArray(notifs) ? notifs : []);
    } catch (e: any) {
      setError(
        e?.response?.data?.message ||
          "Cannot reach ShopFlow. Check the backend and Wi-Fi.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const sortedJobs = useMemo(() => sortMechanicJobs(jobs), [jobs]);
  const activeJobs = useMemo(
    () => sortedJobs.filter((j) => j.status === "in_progress"),
    [sortedJobs],
  );
  const scheduledJobs = useMemo(
    () => sortedJobs.filter((j) => j.status === "scheduled"),
    [sortedJobs],
  );
  const submittedJobs = useMemo(
    () =>
      sortedJobs.filter((j) =>
        [
          "completed_for_quality_check",
          "quality_check",
          "ready_for_pickup",
          "delivered",
        ].includes(j.status),
      ),
    [sortedJobs],
  );
  const qcReturnedJobs = useMemo(
    () => sortedJobs.filter(isQcReturnedJob),
    [sortedJobs],
  );
  const unreadNotifs = useMemo(
    () => notifications.filter((n) => !n.read_at).length,
    [notifications],
  );

  const currentJob = activeJobs[0] || scheduledJobs[0] || null;
  const nextJob =
    (currentJob
      ? [...activeJobs, ...scheduledJobs].find((j) => j.id !== currentJob.id)
      : null) || null;

  const filteredJobs = useMemo(() => {
    const base =
      jobFilter === "active"
        ? activeJobs
        : jobFilter === "scheduled"
          ? scheduledJobs
          : submittedJobs;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((j) => {
      const text = [
        j.job_number,
        j.vehicle?.make,
        j.vehicle?.model,
        j.vehicle?.plate_number,
        j.complaint,
        j.appointment?.customer?.user?.name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return text.includes(q);
    });
  }, [activeJobs, scheduledJobs, submittedJobs, jobFilter, search]);

  const pageCount = Math.max(1, Math.ceil(filteredJobs.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pagedJobs = filteredJobs.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const selectedJob = useMemo(
    () => jobs.find((j) => j.id === selectedJobId) || null,
    [jobs, selectedJobId],
  );

  const firstName = userName.trim().split(" ")[0] || "Mechanic";
  const todayFormatted = new Date().toLocaleDateString("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const logout = async () => {
    await AsyncStorage.multiRemove([
      "access_token",
      "user",
      "user_role",
      "user_name",
    ]);
    navigation.replace("Login");
  };

  const markRead = async (item: any) => {
    if (item.read_at) return;
    try {
      await api.markNotificationRead(item.id);
      setNotifications((prev) =>
        prev.map((n) =>
          n.id === item.id ? { ...n, read_at: new Date().toISOString() } : n,
        ),
      );
    } catch {
      // Ignore transient mark-read failure
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={SF_COLORS.blue} />
        <Text style={styles.loadingText}>Loading workshop queue...</Text>
      </View>
    );
  }

  return (
    <View style={styles.shell}>
      {tab !== "profile" ? (
        <View style={styles.appBar}>
          <View style={styles.appBarLeft}>
            <Ionicons name="construct" size={22} color={SF_COLORS.blue} />
            <Text style={styles.appBarTitle}>ShopFlow.</Text>
          </View>
          <View style={styles.appBarRight}>
            <View style={styles.roleBadge}>
              <Text style={styles.roleBadgeText}>MECHANIC</Text>
            </View>
            <TouchableOpacity
              accessibilityLabel="Sign out"
              onPress={logout}
              style={styles.logoutBtn}
            >
              <Ionicons
                name="log-out-outline"
                size={22}
                color={SF_COLORS.text}
              />
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {tab === "profile" ? (
        <View style={{ flex: 1 }}>
          <ProfileScreen navigation={navigation} />
        </View>
      ) : (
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
          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
              <TouchableOpacity
                onPress={() => {
                  setLoading(true);
                  void load();
                }}
              >
                <Text style={styles.retryText}>Tap to retry</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {tab === "today" ? (
            <>
              <Text style={styles.greeting}>Let's get to work, {firstName}.</Text>
              <Text style={styles.dateSubtitle}>{todayFormatted}</Text>

              {/* 3 KPI Summary Cards */}
              <View style={styles.kpiRow}>
                <View style={styles.kpiCard}>
                  <Text style={styles.kpiNum}>{jobs.length}</Text>
                  <Text style={styles.kpiLabel}>Assigned</Text>
                </View>
                <View style={styles.kpiCard}>
                  <Text style={[styles.kpiNum, { color: SF_COLORS.blue }]}>
                    {activeJobs.length}
                  </Text>
                  <Text style={styles.kpiLabel}>In progress</Text>
                </View>
                <View style={styles.kpiCard}>
                  <Text style={[styles.kpiNum, { color: SF_COLORS.success }]}>
                    {submittedJobs.length}
                  </Text>
                  <Text style={styles.kpiLabel}>Handed off</Text>
                </View>
              </View>

              {/* Current Job Dark Hero Card */}
              {currentJob ? (
                <View style={styles.heroCard}>
                  <View style={styles.heroTop}>
                    <Text style={styles.heroKicker}>
                      {isQcReturnedJob(currentJob)
                        ? "QC RETURNED · PRIORITY"
                        : currentJob.status === "in_progress"
                          ? "CURRENT JOB"
                          : "NEXT SCHEDULED JOB"}
                    </Text>
                    <View style={styles.heroBadge}>
                      <Text style={styles.heroBadgeText}>
                        {statusMeta(currentJob.status).label}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.heroVehicle}>
                    {currentJob.vehicle?.make} {currentJob.vehicle?.model}
                  </Text>
                  <Text style={styles.heroMeta}>
                    {currentJob.vehicle?.plate_number || "No plate"} ·{" "}
                    {currentJob.job_number}
                  </Text>
                  <Text style={styles.heroComplaint} numberOfLines={2}>
                    {currentJob.appointment?.service?.name ||
                      currentJob.complaint}
                  </Text>
                  <View style={styles.heroScopePill}>
                    <Text style={styles.heroScopeText}>
                      {approvedEstimateItems(currentJob).length} approved scope
                      item
                      {approvedEstimateItems(currentJob).length === 1
                        ? ""
                        : "s"}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.heroBtn}
                    onPress={() => setSelectedJobId(currentJob.id)}
                  >
                    <Text style={styles.heroBtnText}>
                      {currentJob.status === "in_progress"
                        ? "Continue job →"
                        : "Open & start job →"}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.emptyCard}>
                  <Ionicons
                    name="construct-outline"
                    size={40}
                    color="#94A3B8"
                  />
                  <Text style={styles.emptyTitle}>No active jobs right now</Text>
                  <Text style={styles.muted}>
                    New jobs assigned by your service advisor will appear here.
                  </Text>
                </View>
              )}

              {/* Today's workload card */}
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Today's workload</Text>
                <View style={styles.workloadRow}>
                  <Text style={styles.muted}>Scheduled queue</Text>
                  <Text style={styles.workloadVal}>
                    {scheduledJobs.length} job
                    {scheduledJobs.length === 1 ? "" : "s"}
                  </Text>
                </View>
                <View style={styles.workloadRow}>
                  <Text style={styles.muted}>QC returned for fix</Text>
                  <Text
                    style={[
                      styles.workloadVal,
                      qcReturnedJobs.length > 0 && { color: SF_COLORS.danger },
                    ]}
                  >
                    {qcReturnedJobs.length}
                  </Text>
                </View>
                <View style={styles.workloadRow}>
                  <Text style={styles.muted}>Submitted for final QC</Text>
                  <Text style={styles.workloadVal}>{submittedJobs.length}</Text>
                </View>
              </View>

              {/* Next assigned work */}
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Next assigned work</Text>
                {nextJob ? (
                  <>
                    <Text style={styles.nextVehicle}>
                      {nextJob.vehicle?.make} {nextJob.vehicle?.model} ·{" "}
                      {nextJob.job_number}
                    </Text>
                    <Text style={styles.muted} numberOfLines={2}>
                      {nextJob.complaint}
                    </Text>
                  </>
                ) : (
                  <Text style={styles.muted}>
                    Your advisor will notify you when another job is assigned.
                  </Text>
                )}
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => setTab("jobs")}
                >
                  <Text style={styles.secondaryBtnText}>
                    View assigned jobs ({jobs.length})
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          ) : null}

          {tab === "jobs" ? (
            <>
              <Text style={styles.screenTitle}>Assigned jobs</Text>
              <Text style={styles.dateSubtitle}>
                Tap a job to view scope, record parts & labor, or submit for QC.
              </Text>

              <View style={styles.searchBox}>
                <Ionicons name="search" size={18} color={SF_COLORS.muted} />
                <TextInput
                  value={search}
                  onChangeText={(value) => {
                    setSearch(value);
                    setPage(1);
                  }}
                  placeholder="Search job ID, vehicle, or plate..."
                  placeholderTextColor="#94A3B8"
                  style={styles.searchInput}
                />
                {search ? (
                  <TouchableOpacity
                    onPress={() => {
                      setSearch("");
                      setPage(1);
                    }}
                  >
                    <Ionicons
                      name="close-circle"
                      size={18}
                      color={SF_COLORS.muted}
                    />
                  </TouchableOpacity>
                ) : null}
              </View>

              <View style={styles.segmentWrap}>
                {(
                  [
                    ["active", `Active (${activeJobs.length})`],
                    ["scheduled", `Scheduled (${scheduledJobs.length})`],
                    ["submitted", `Submitted (${submittedJobs.length})`],
                  ] as const
                ).map(([key, label]) => (
                  <TouchableOpacity
                    key={key}
                    style={[
                      styles.segmentBtn,
                      jobFilter === key && styles.segmentBtnActive,
                    ]}
                    onPress={() => {
                      setJobFilter(key);
                      setPage(1);
                    }}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        jobFilter === key && styles.segmentTextActive,
                      ]}
                    >
                      {label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {pagedJobs.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Ionicons
                    name="clipboard-outline"
                    size={40}
                    color="#94A3B8"
                  />
                  <Text style={styles.emptyTitle}>No matching jobs</Text>
                  <Text style={styles.muted}>
                    Try switching the status tab or clearing your search.
                  </Text>
                </View>
              ) : (
                pagedJobs.map((job) => {
                  const meta = statusMeta(job.status);
                  const qcReturned = isQcReturnedJob(job);
                  return (
                    <TouchableOpacity
                      key={job.id}
                      style={[
                        styles.jobCard,
                        qcReturned && styles.jobCardReturned,
                      ]}
                      activeOpacity={0.85}
                      onPress={() => setSelectedJobId(job.id)}
                    >
                      <View style={styles.jobCardTop}>
                        <Text style={styles.jobCode}>
                          {job.job_number} ·{" "}
                          {job.vehicle?.plate_number || "No plate"}
                        </Text>
                        <View
                          style={[styles.badge, { backgroundColor: meta.bg }]}
                        >
                          <Text
                            style={[styles.badgeText, { color: meta.color }]}
                          >
                            {meta.label}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.jobVehicle}>
                        {job.vehicle?.year} {job.vehicle?.make}{" "}
                        {job.vehicle?.model}
                      </Text>
                      <Text style={styles.muted} numberOfLines={2}>
                        {job.complaint || "No concern noted."}
                      </Text>
                      {qcReturned ? (
                        <View style={styles.qcAlertPill}>
                          <Ionicons
                            name="alert-circle"
                            size={15}
                            color={SF_COLORS.danger}
                          />
                          <Text style={styles.qcAlertText}>
                            Returned from QC · corrections required
                          </Text>
                        </View>
                      ) : null}
                      <View style={styles.jobCardFooter}>
                        <Text style={styles.scopeCount}>
                          {approvedEstimateItems(job).length} approved items
                        </Text>
                        <Text style={styles.openLink}>Open assigned job →</Text>
                      </View>
                    </TouchableOpacity>
                  );
                })
              )}

              {filteredJobs.length > PAGE_SIZE ? (
                <View style={styles.paginationBar}>
                  <Text style={styles.muted}>
                    Showing {(safePage - 1) * PAGE_SIZE + 1}–
                    {Math.min(safePage * PAGE_SIZE, filteredJobs.length)} of{" "}
                    {filteredJobs.length}
                  </Text>
                  <View style={styles.pageBtns}>
                    <TouchableOpacity
                      disabled={safePage <= 1}
                      style={[
                        styles.pageBtn,
                        safePage <= 1 && styles.disabled,
                      ]}
                      onPress={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <Text style={styles.pageBtnText}>Prev</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      disabled={safePage >= pageCount}
                      style={[
                        styles.pageBtn,
                        safePage >= pageCount && styles.disabled,
                      ]}
                      onPress={() => setPage((p) => Math.min(pageCount, p + 1))}
                    >
                      <Text style={styles.pageBtnText}>Next</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}
            </>
          ) : null}

          {tab === "updates" ? (
            <>
              <Text style={styles.screenTitle}>Workshop updates</Text>
              <Text style={styles.dateSubtitle}>
                QC feedback and assignment alerts.
              </Text>

              {qcReturnedJobs.length > 0 ? (
                <>
                  <Text style={styles.sectionHeading}>
                    Action required · QC returned
                  </Text>
                  {qcReturnedJobs.map((job) => (
                    <TouchableOpacity
                      key={job.id}
                      style={styles.returnedAlertCard}
                      onPress={() => setSelectedJobId(job.id)}
                    >
                      <Text style={styles.returnedTitle}>
                        {job.job_number} · {job.vehicle?.make}{" "}
                        {job.vehicle?.model}
                      </Text>
                      <Text style={styles.returnedDesc}>
                        Failed QC Attempt #
                        {job.quality_inspections?.[0]?.attempt_number}. Tap to
                        review failed checks.
                      </Text>
                    </TouchableOpacity>
                  ))}
                </>
              ) : null}

              <Text style={styles.sectionHeading}>
                Notifications ({unreadNotifs} unread)
              </Text>
              {notifications.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Ionicons
                    name="notifications-outline"
                    size={38}
                    color="#94A3B8"
                  />
                  <Text style={styles.emptyTitle}>No alerts yet</Text>
                  <Text style={styles.muted}>
                    New job assignments and QC updates will appear here.
                  </Text>
                </View>
              ) : (
                notifications.map((item) => (
                  <TouchableOpacity
                    key={item.id}
                    style={[
                      styles.notifCard,
                      !item.read_at && styles.notifUnread,
                    ]}
                    onPress={() => void markRead(item)}
                  >
                    <View style={styles.notifIconBox}>
                      <Ionicons
                        name={
                          item.read_at
                            ? "notifications-outline"
                            : "notifications"
                        }
                        size={19}
                        color={SF_COLORS.blue}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.notifMessage}>{item.message}</Text>
                      <Text style={styles.muted}>
                        {new Date(item.created_at).toLocaleString()}
                      </Text>
                    </View>
                    {!item.read_at ? <View style={styles.unreadDot} /> : null}
                  </TouchableOpacity>
                ))
              )}
            </>
          ) : null}
        </ScrollView>
      )}

      {/* Bottom Tab Bar */}
      <View style={styles.bottomBar}>
        {(
          [
            ["today", "Today", "today", "today-outline"],
            ["jobs", "Jobs", "clipboard", "clipboard-outline"],
            ["updates", "Updates", "notifications", "notifications-outline"],
            ["profile", "Profile", "person", "person-outline"],
          ] as const
        ).map(([key, label, activeIcon, idleIcon]) => {
          const active = tab === key;
          const badgeCount =
            key === "updates" ? unreadNotifs + qcReturnedJobs.length : 0;
          return (
            <TouchableOpacity
              key={key}
              style={styles.bottomTab}
              onPress={() => setTab(key)}
            >
              <View>
                <Ionicons
                  name={(active ? activeIcon : idleIcon) as any}
                  size={22}
                  color={active ? SF_COLORS.blue : SF_COLORS.muted}
                />
                {badgeCount > 0 ? <View style={styles.tabDot} /> : null}
              </View>
              <Text
                style={[styles.bottomLabel, active && styles.bottomLabelActive]}
              >
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <MechanicJobDetailModal
        visible={Boolean(selectedJob)}
        job={selectedJob}
        onClose={() => setSelectedJobId(null)}
        onRefresh={load}
        onDoneToToday={() => {
          setSelectedJobId(null);
          setTab("today");
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: SF_COLORS.bg },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: SF_COLORS.bg,
  },
  loadingText: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginTop: 12 },
  appBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FFFFFF",
    paddingTop: 48,
    paddingBottom: 12,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: SF_COLORS.border,
  },
  appBarLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  appBarTitle: {
    fontFamily: SF_FONTS.bold,
    fontSize: 21,
    lineHeight: 28,
    color: SF_COLORS.navy,
  },
  appBarRight: { flexDirection: "row", alignItems: "center", gap: 10 },
  roleBadge: {
    backgroundColor: SF_COLORS.bg,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  roleBadgeText: { ...SF_TYPE.kicker, color: SF_COLORS.muted },
  logoutBtn: { padding: 4 },
  screen: { flex: 1 },
  content: { padding: 20, paddingBottom: 32 },
  greeting: { ...SF_TYPE.heroTitle, color: SF_COLORS.text },
  screenTitle: { ...SF_TYPE.screenTitle, color: SF_COLORS.text },
  dateSubtitle: {
    ...SF_TYPE.secondary,
    color: SF_COLORS.muted,
    marginTop: 4,
    marginBottom: 16,
  },
  errorBox: {
    backgroundColor: SF_COLORS.dangerSoft,
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
  },
  errorText: { ...SF_TYPE.secondaryMedium, color: SF_COLORS.danger },
  retryText: { ...SF_TYPE.buttonSmall, color: SF_COLORS.blue, marginTop: 8 },
  kpiRow: { flexDirection: "row", gap: 10, marginBottom: 14 },
  kpiCard: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 14,
  },
  kpiNum: {
    fontFamily: SF_FONTS.extrabold,
    fontSize: 24,
    lineHeight: 30,
    color: SF_COLORS.text,
  },
  kpiLabel: { ...SF_TYPE.caption, color: SF_COLORS.muted, marginTop: 2 },
  heroCard: {
    backgroundColor: SF_COLORS.navy,
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
  },
  heroTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  heroKicker: { ...SF_TYPE.kicker, color: "#93B4F8" },
  heroBadge: {
    backgroundColor: SF_COLORS.blueSoft,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  heroBadgeText: { ...SF_TYPE.badge, color: SF_COLORS.blue },
  heroVehicle: { ...SF_TYPE.screenTitle, color: "#FFFFFF", marginTop: 10 },
  heroMeta: { ...SF_TYPE.mono, color: "#B8C7DE", marginTop: 3 },
  heroComplaint: { ...SF_TYPE.secondary, color: "#D7E3F2", marginTop: 10 },
  heroScopePill: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(255,255,255,0.1)",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginTop: 12,
  },
  heroScopeText: { ...SF_TYPE.caption, color: "#FFFFFF" },
  heroBtn: {
    backgroundColor: SF_COLORS.blue,
    borderRadius: 10,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 14,
  },
  heroBtnText: { ...SF_TYPE.button, color: "#FFFFFF" },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 16,
    marginBottom: 14,
  },
  cardTitle: { ...SF_TYPE.cardTitle, color: SF_COLORS.text, marginBottom: 8 },
  workloadRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 5,
  },
  workloadVal: {
    ...SF_TYPE.label,
    fontFamily: SF_FONTS.bold,
    color: SF_COLORS.text,
  },
  nextVehicle: {
    ...SF_TYPE.bodySemiBold,
    color: SF_COLORS.text,
    marginBottom: 4,
  },
  muted: { ...SF_TYPE.secondary, color: SF_COLORS.muted },
  secondaryBtn: {
    marginTop: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    backgroundColor: "#F8FAFC",
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: { ...SF_TYPE.buttonSmall, color: SF_COLORS.text },
  emptyCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 32,
    alignItems: "center",
    marginBottom: 14,
  },
  emptyTitle: {
    ...SF_TYPE.sectionTitle,
    color: SF_COLORS.text,
    marginTop: 12,
    marginBottom: 4,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 48,
    marginBottom: 12,
  },
  searchInput: { flex: 1, ...SF_TYPE.input, color: SF_COLORS.text },
  segmentWrap: {
    flexDirection: "row",
    backgroundColor: "#E2E8F0",
    borderRadius: 10,
    padding: 3,
    marginBottom: 14,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    alignItems: "center",
    borderRadius: 8,
  },
  segmentBtnActive: { backgroundColor: "#FFFFFF" },
  segmentText: { ...SF_TYPE.caption, color: SF_COLORS.muted },
  segmentTextActive: { color: SF_COLORS.blue, fontFamily: SF_FONTS.bold },
  jobCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 16,
    marginBottom: 12,
  },
  jobCardReturned: { borderColor: "#FCA5A5" },
  jobCardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  jobCode: { ...SF_TYPE.monoBold, color: SF_COLORS.muted, flex: 1 },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { ...SF_TYPE.badge },
  jobVehicle: {
    ...SF_TYPE.sectionTitle,
    color: SF_COLORS.text,
    marginTop: 8,
    marginBottom: 4,
  },
  qcAlertPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: SF_COLORS.dangerSoft,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: 10,
  },
  qcAlertText: {
    ...SF_TYPE.caption,
    fontFamily: SF_FONTS.bold,
    color: SF_COLORS.danger,
  },
  jobCardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  scopeCount: { ...SF_TYPE.caption, color: SF_COLORS.muted },
  openLink: { ...SF_TYPE.buttonSmall, color: SF_COLORS.blue },
  paginationBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 6,
  },
  pageBtns: { flexDirection: "row", gap: 8 },
  pageBtn: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  pageBtnText: { ...SF_TYPE.buttonSmall, color: SF_COLORS.text },
  disabled: { opacity: 0.45 },
  sectionHeading: {
    ...SF_TYPE.cardTitle,
    color: SF_COLORS.text,
    marginTop: 6,
    marginBottom: 10,
  },
  returnedAlertCard: {
    backgroundColor: SF_COLORS.dangerSoft,
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  returnedTitle: {
    ...SF_TYPE.bodySemiBold,
    fontFamily: SF_FONTS.bold,
    color: SF_COLORS.danger,
  },
  returnedDesc: { ...SF_TYPE.secondary, color: "#7F1D1D", marginTop: 4 },
  notifCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
  },
  notifUnread: { borderColor: "#93C5FD", backgroundColor: "#F8FBFF" },
  notifIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: SF_COLORS.blueSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  notifMessage: {
    ...SF_TYPE.secondaryMedium,
    fontFamily: SF_FONTS.semibold,
    color: SF_COLORS.text,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: SF_COLORS.blue,
  },
  bottomBar: {
    flexDirection: "row",
    height: 68,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: SF_COLORS.border,
    paddingTop: 8,
    paddingBottom: 8,
  },
  bottomTab: { flex: 1, alignItems: "center", justifyContent: "center", gap: 3 },
  bottomLabel: { ...SF_TYPE.caption, fontSize: 12, color: SF_COLORS.muted },
  bottomLabelActive: { color: SF_COLORS.blue, fontFamily: SF_FONTS.bold },
  tabDot: {
    position: "absolute",
    top: -2,
    right: -4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: SF_COLORS.danger,
  },
});
