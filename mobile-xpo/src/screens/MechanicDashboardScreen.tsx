import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "../api";
import { authStorage } from "../lib/authStorage";
import { SF_COLORS, SF_FONTS, SF_TYPE, statusMeta } from "../theme";
import ProfileScreen from "./ProfileScreen";
import MechanicJobDetailModal from "./mechanic/MechanicJobDetailModal";
import {
  advisorReturnReason,
  approvedEstimateItems,
  isAdvisorReturnedJob,
  isQcReturnedJob,
  isReturnedJob,
  sortMechanicJobs,
  manilaTime,
  timingState,
} from "./mechanic/mechanicHelpers";

type MechanicTab = "today" | "jobs" | "updates" | "profile";
type JobFilterTab =
  "open" | "returned" | "active" | "scheduled" | "on_hold" | "qc" | "completed";

const PAGE_SIZE = 6;
const NOTIF_PAGE_SIZE = 8;

export default function MechanicDashboardScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 8);
  const topPad = Math.max(insets.top + 8, 24);
  const [tab, setTab] = useState<MechanicTab>("today");
  const [jobFilter, setJobFilter] = useState<JobFilterTab>("open");
  const [search, setSearch] = useState("");
  const [jobSort, setJobSort] = useState<
    "urgent" | "newest" | "oldest" | "job_number"
  >("urgent");
  const [page, setPage] = useState(1);
  const [notifPage, setNotifPage] = useState(1);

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
      const poll = setInterval(() => {
        void load();
      }, 10_000);
      const sub = AppState.addEventListener("change", (state) => {
        if (state === "active") void load();
      });
      return () => {
        clearInterval(poll);
        sub.remove();
      };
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
  const onHoldJobs = useMemo(
    () => sortedJobs.filter((j) => j.status === "on_hold"),
    [sortedJobs],
  );
  const qcPendingJobs = useMemo(
    () =>
      sortedJobs.filter((j) =>
        ["completed_for_quality_check", "quality_check"].includes(j.status),
      ),
    [sortedJobs],
  );
  const completedJobs = useMemo(
    () =>
      sortedJobs.filter((j) =>
        ["ready_for_pickup", "delivered"].includes(j.status),
      ),
    [sortedJobs],
  );
  const returnedJobs = useMemo(
    () => sortedJobs.filter(isReturnedJob),
    [sortedJobs],
  );
  const unreadNotifs = useMemo(
    () => notifications.filter((n) => !n.read_at).length,
    [notifications],
  );

  const openJobs = useMemo(
    () =>
      sortedJobs.filter((j) =>
        ["scheduled", "in_progress", "on_hold"].includes(j.status),
      ),
    [sortedJobs],
  );
  const [currentJob, nextJob] = openJobs;
  const [menu, setMenu] = useState<"status" | "sort" | null>(null);
  const filters = {
    open: ["All open", openJobs],
    scheduled: ["Awaiting repair", scheduledJobs],
    active: ["In progress", activeJobs],
    on_hold: ["On hold", onHoldJobs],
    returned: ["Rework", returnedJobs],
    qc: ["Awaiting QC", qcPendingJobs],
    completed: ["Completed", completedJobs],
  } as const;
  const sortLabels = {
    urgent: "Urgent first",
    newest: "Newest",
    oldest: "Oldest",
    job_number: "Job number",
  };
  const showJobs = (filter: JobFilterTab) => {
    setSearch("");
    setJobFilter(filter);
    setPage(1);
    setMenu(null);
    setTab("jobs");
  };
  const base = filters[jobFilter][1];
  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matched = q
      ? base.filter((j) => {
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
        })
      : base;
    if (jobSort === "urgent") return matched;
    return [...matched].sort((a, b) => {
      if (jobSort === "job_number") {
        return String(a.job_number || "").localeCompare(
          String(b.job_number || ""),
        );
      }
      const timeA = new Date(a.updated_at || a.created_at || 0).getTime();
      const timeB = new Date(b.updated_at || b.created_at || 0).getTime();
      return jobSort === "oldest" ? timeA - timeB : timeB - timeA;
    });
  }, [base, search, jobSort]);

  const notifPageCount = Math.max(
    1,
    Math.ceil(notifications.length / NOTIF_PAGE_SIZE),
  );
  const safeNotifPage = Math.min(notifPage, notifPageCount);
  const pagedNotifications = notifications.slice(
    (safeNotifPage - 1) * NOTIF_PAGE_SIZE,
    safeNotifPage * NOTIF_PAGE_SIZE,
  );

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
    timeZone: "Asia/Manila",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const logout = async () => {
    await api.registerPushToken("").catch(()=>undefined);
    await authStorage.clearSession();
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
        <View style={[styles.appBar, { paddingTop: topPad }]}>
          <View style={styles.appBarLeft}>
            <Image
              source={require("../../assets/icon.png")}
              style={{ width: 26, height: 26, borderRadius: 7 }}
            />
            <Text style={styles.appBarTitle}>ShopFlow</Text>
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
          key={tab}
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
              <Text style={styles.greeting}>
                Let&apos;s get to work, {firstName}.
              </Text>
              <Text style={styles.dateSubtitle}>{todayFormatted}</Text>

              {/* 3 KPI Summary Cards */}
              <View style={styles.kpiRow}>
                {(
                  [
                    ["open", "Open jobs", SF_COLORS.text],
                    ["active", "Active", SF_COLORS.blue],
                    ["qc", "QC queue", SF_COLORS.success],
                  ] as const
                ).map(([key, label, color]) => (
                  <TouchableOpacity
                    key={key}
                    accessibilityRole="button"
                    style={styles.kpiCard}
                    onPress={() => showJobs(key)}
                  >
                    <Text style={[styles.kpiNum, { color }]}>
                      {filters[key][1].length}
                    </Text>
                    <Text style={styles.kpiLabel}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Priority Rework Banner if QC or Advisor returned any job */}
              {returnedJobs.length > 0 && (
                <View style={styles.reworkBanner}>
                  <View style={styles.reworkHeader}>
                    <Ionicons
                      name="warning-outline"
                      size={18}
                      color={SF_COLORS.danger}
                    />
                    <Text style={styles.reworkTitle}>
                      {returnedJobs.length} job
                      {returnedJobs.length === 1 ? "" : "s"} returned for
                      attention
                    </Text>
                  </View>
                  <Text style={styles.reworkText}>
                    {returnedJobs[0].job_number} ·{" "}
                    {returnedJobs[0].vehicle?.make}{" "}
                    {returnedJobs[0].vehicle?.model}{" "}
                    {isAdvisorReturnedJob(returnedJobs[0])
                      ? `was returned by Advisor${advisorReturnReason(returnedJobs[0]) ? `: ${advisorReturnReason(returnedJobs[0])}` : "."}`
                      : "needs QC rework before pickup."}
                  </Text>
                  <TouchableOpacity
                    style={styles.reworkBtn}
                    onPress={() => setSelectedJobId(returnedJobs[0].id)}
                  >
                    <Text style={styles.reworkBtnText}>
                      Open returned job →
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Current Job Dark Hero Card */}
              {currentJob ? (
                <View style={styles.heroCard}>
                  <View style={styles.heroTop}>
                    <Text style={styles.heroKicker}>
                      {isQcReturnedJob(currentJob)
                        ? "QC RETURNED · PRIORITY"
                        : isAdvisorReturnedJob(currentJob)
                          ? "ADVISOR RETURNED · PRIORITY"
                          : currentJob.status === "in_progress"
                            ? "CURRENT JOB"
                            : currentJob.status === "on_hold"
                              ? "ON HOLD"
                              : "NEXT ASSIGNED JOB"}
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
                  <TimingLine job={currentJob} dark />
                  <View style={styles.heroScopePill}>
                    <Text style={styles.heroScopeText}>
                      {approvedEstimateItems(currentJob).length} approved item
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
                        ? "Continue repair"
                        : currentJob.status === "on_hold"
                          ? "Review paused repair"
                          : "Review assigned job"}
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
                  <Text style={styles.emptyTitle}>
                    No active jobs right now
                  </Text>
                  <Text style={styles.muted}>
                    New jobs assigned by your service advisor will appear here.
                  </Text>
                </View>
              )}

              {/* Today&apos;s workload card */}
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Workshop queue</Text>
                {(
                  [
                    "scheduled",
                    "returned",
                    "on_hold",
                    "qc",
                    "completed",
                  ] as const
                ).map((key) => (
                  <TouchableOpacity
                    accessibilityRole="button"
                    key={key}
                    style={styles.workloadRow}
                    onPress={() => showJobs(key)}
                  >
                    <Text style={[styles.muted, { flex: 1 }]}>
                      {filters[key][0]}
                    </Text>
                    <Text style={styles.workloadVal}>
                      {filters[key][1].length}
                    </Text>
                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color={SF_COLORS.muted}
                    />
                  </TouchableOpacity>
                ))}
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
                  onPress={() => showJobs("open")}
                >
                  <Text style={styles.secondaryBtnText}>
                    View open jobs ({openJobs.length})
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

              <View style={styles.controls}>
                {(["status", "sort"] as const).map((key) => (
                  <TouchableOpacity
                    key={key}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: menu === key }}
                    style={styles.filter}
                    onPress={() => setMenu(menu === key ? null : key)}
                  >
                    <Text style={styles.filterText}>
                      {key === "status"
                        ? filters[jobFilter][0] + " (" + base.length + ")"
                        : sortLabels[jobSort]}
                    </Text>
                    <Ionicons
                      name={menu === key ? "chevron-up" : "chevron-down"}
                      size={16}
                      color={SF_COLORS.blue}
                    />
                  </TouchableOpacity>
                ))}
              </View>
              {menu && (
                <View style={styles.card}>
                  {(menu === "status"
                    ? Object.keys(filters)
                    : Object.keys(sortLabels)
                  ).map((key) => {
                    const filter = key as JobFilterTab,
                      sort = key as keyof typeof sortLabels;
                    const selected =
                      menu === "status" ? jobFilter === key : jobSort === key;
                    return (
                      <TouchableOpacity
                        key={key}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        style={styles.workloadRow}
                        onPress={() => {
                          if (menu === "status") setJobFilter(filter);
                          else setJobSort(sort);
                          setMenu(null);
                          setPage(1);
                        }}
                      >
                        <Text
                          style={[
                            styles.muted,
                            selected && { color: SF_COLORS.blue },
                          ]}
                        >
                          {menu === "status"
                            ? filters[filter][0] +
                              " (" +
                              filters[filter][1].length +
                              ")"
                            : sortLabels[sort]}
                        </Text>
                        {selected && (
                          <Ionicons
                            name="checkmark"
                            size={20}
                            color={SF_COLORS.blue}
                          />
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
              {pagedJobs.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Ionicons
                    name="clipboard-outline"
                    size={40}
                    color="#94A3B8"
                  />
                  <Text style={styles.emptyTitle}>No matching jobs</Text>
                  <Text style={styles.muted}>
                    Change the status filter or clear your search.
                  </Text>
                </View>
              ) : (
                pagedJobs.map((job) => {
                  const approvedCount = approvedEstimateItems(job).length;
                  const meta = statusMeta(job.status);
                  const qcReturned = isQcReturnedJob(job);
                  const advisorReturned = isAdvisorReturnedJob(job);
                  const returnReason = advisorReturnReason(job);
                  const anyReturned = qcReturned || advisorReturned;
                  return (
                    <TouchableOpacity
                      key={job.id}
                      style={[
                        styles.jobCard,
                        anyReturned && styles.jobCardReturned,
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
                      {["scheduled", "in_progress", "on_hold"].includes(
                        job.status,
                      ) && <TimingLine job={job} />}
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
                      ) : advisorReturned ? (
                        <View style={styles.qcAlertPill}>
                          <Ionicons
                            name="arrow-undo-circle"
                            size={15}
                            color={SF_COLORS.danger}
                          />
                          <Text style={styles.qcAlertText} numberOfLines={2}>
                            Returned by Advisor
                            {returnReason
                              ? `: ${returnReason}`
                              : " · review notes"}
                          </Text>
                        </View>
                      ) : null}
                      <View style={styles.jobCardFooter}>
                        <Text style={styles.scopeCount}>
                          {approvedCount} approved {approvedCount === 1 ? "item" : "items"}
                        </Text>
                        <Text style={styles.openLink}>View job →</Text>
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
                      style={[styles.pageBtn, safePage <= 1 && styles.disabled]}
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

              {returnedJobs.length > 0 ? (
                <>
                  <Text style={styles.sectionHeading}>
                    Action required · Returned jobs
                  </Text>
                  {returnedJobs.map((job) => {
                    const isAdv = isAdvisorReturnedJob(job);
                    const advReason = advisorReturnReason(job);
                    return (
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
                          {isAdv
                            ? `Returned by Advisor${advReason ? `: ${advReason}` : ". Tap to review work details."}`
                            : `Failed QC Attempt #${job.quality_inspections?.[0]?.attempt_number}. Tap to review failed checks.`}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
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
                <>
                  {pagedNotifications.map((item) => (
                    <TouchableOpacity
                      key={item.id}
                      style={[
                        styles.notifCard,
                        !item.read_at && styles.notifUnread,
                      ]}
                      onPress={() => {
                        void markRead(item)
                        if(item.chat_job_id&&item.chat_thread)navigation.navigate("ChatNotification",{jobId:item.chat_job_id,thread:item.chat_thread})
                      }}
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
                  ))}
                  {notifications.length > NOTIF_PAGE_SIZE ? (
                    <View style={styles.paginationBar}>
                      <TouchableOpacity
                        disabled={safeNotifPage === 1}
                        onPress={() => setNotifPage((p) => Math.max(1, p - 1))}
                        style={[
                          styles.pageBtn,
                          safeNotifPage === 1 && { opacity: 0.4 },
                        ]}
                      >
                        <Text style={styles.pageBtnText}>Previous</Text>
                      </TouchableOpacity>
                      <Text style={styles.muted}>
                        Page {safeNotifPage} of {notifPageCount}
                      </Text>
                      <TouchableOpacity
                        disabled={safeNotifPage >= notifPageCount}
                        onPress={() =>
                          setNotifPage((p) => Math.min(notifPageCount, p + 1))
                        }
                        style={[
                          styles.pageBtn,
                          safeNotifPage >= notifPageCount && { opacity: 0.4 },
                        ]}
                      >
                        <Text style={styles.pageBtnText}>Next</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </>
              )}
            </>
          ) : null}
        </ScrollView>
      )}

      {/* Bottom Tab Bar */}
      <View
        style={[
          styles.bottomBar,
          { height: 60 + bottomPad, paddingBottom: bottomPad },
        ]}
      >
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
            key === "updates" ? unreadNotifs + returnedJobs.length : 0;
          return (
            <TouchableOpacity
              key={key}
              style={styles.bottomTab}
              onPress={() => (key === "jobs" ? showJobs("open") : setTab(key))}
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
        key={selectedJobId ?? "closed"}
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

function TimingLine({
  job,
  dark = false,
}: {
  job: Parameters<typeof timingState>[0];
  dark?: boolean;
}) {
  const { label, tone, at } = timingState(job);
  const color = dark
    ? {
        danger: "#fda4af",
        warning: "#fcd34d",
        success: "#6ee7b7",
        muted: "#bfdbfe",
      }[tone]
    : SF_COLORS[tone];
  return (
    <View
      style={{
        flexDirection: "row",
        gap: 6,
        alignItems: "center",
        marginTop: 9,
      }}
    >
      <Ionicons name="time-outline" size={16} color={color} />
      <Text style={{ ...SF_TYPE.caption, color, flex: 1 }}>
        {label}
        {at ? "  /  " + manilaTime(at) : ""}
      </Text>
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
  reworkBanner: {
    backgroundColor: SF_COLORS.dangerSoft,
    borderColor: "#FECACA",
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
  },
  reworkHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  reworkTitle: {
    ...SF_TYPE.cardTitle,
    color: SF_COLORS.danger,
  },
  reworkText: {
    ...SF_TYPE.secondary,
    color: SF_COLORS.text,
    marginTop: 6,
  },
  reworkBtn: {
    marginTop: 10,
    alignSelf: "flex-start",
    backgroundColor: SF_COLORS.danger,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  reworkBtnText: {
    ...SF_TYPE.buttonSmall,
    color: "#FFFFFF",
  },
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
  heroKicker: { flexShrink: 1, ...SF_TYPE.kicker, color: "#93B4F8" },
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
    minHeight: 44,
    gap: 8,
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
  controls: { flexDirection: "row", gap: 8, marginBottom: 12 },
  filter: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    backgroundColor: "white",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  filterText: {
    ...SF_TYPE.caption,
    fontFamily: SF_FONTS.bold,
    flex: 1,
    color: SF_COLORS.blue,
  },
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
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    columnGap: 8,
    rowGap: 6,
  },
  jobCode: {
    ...SF_TYPE.monoBold,
    color: SF_COLORS.muted,
    flexShrink: 1,
    minWidth: 0,
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    flexShrink: 0,
  },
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
    flexShrink: 1,
    minWidth: 0,
  },
  jobCardFooter: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    columnGap: 10,
    rowGap: 6,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  scopeCount: {
    ...SF_TYPE.caption,
    color: SF_COLORS.muted,
    flexShrink: 1,
    minWidth: 0,
  },
  openLink: { ...SF_TYPE.buttonSmall, color: SF_COLORS.blue, flexShrink: 0 },
  paginationBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    columnGap: 8,
    rowGap: 8,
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
  bottomTab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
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
