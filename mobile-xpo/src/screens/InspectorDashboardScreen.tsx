import VehiclePhoto from "../components/VehiclePhoto";
import {RepairFinding,type Finding} from "../components/RepairFinding";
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
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../api";
import { authStorage } from "../lib/authStorage";
import { SF_COLORS, SF_FONTS, SF_TYPE, statusMeta } from "../theme";
import { useDialog } from "../components/DialogProvider";
import VehicleHistoryModal from "../components/VehicleHistoryModal";

type InspectorMainTab = "today" | "queue" | "lookup";
type QueueFilterTab = "initial" | "quality" | "history";

const PAGE_SIZE = 6;

const statusLabels: Record<string, string> = {
  received: "Received",
  inspection: "Initial inspection",
  awaiting_approval: "Awaiting customer",
  scheduled: "Awaiting repair",
  in_progress: "Repair in progress",
  on_hold: "On hold",
  completed_for_quality_check: "Pending final QC",
  quality_check: "Final QC in progress",
  ready_for_pickup: "Passed · ready for pickup",
  delivered: "Delivered",
};

export default function InspectorDashboardScreen({ navigation }: any) {
  const dialog = useDialog();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 8);
  const topPad = Math.max(insets.top + 8, 24);
  const [jobs, setJobs] = useState<any[]>([]);
  const [userName, setUserName] = useState("Inspector");
  const [tab, setTab] = useState<InspectorMainTab>("today");
  const [queueFilter, setQueueFilter] = useState<QueueFilterTab>("initial");
  const [search, setSearch] = useState("");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest" | "qc_first">("newest");
  const [page, setPage] = useState(1);

  const [lookupQuery, setLookupQuery] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [lookupResults, setLookupResults] = useState<any[]>([]);
  const [lookupSearched, setLookupSearched] = useState(false);

  const [historyTarget, setHistoryTarget] = useState<{
    vehicleId: string;
    title: string;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (silent = false) => {
    try {
      const [assigned, storedName] = await Promise.all([
        api.getAssignedInspectionJobs(),
        AsyncStorage.getItem("user_name"),
      ]);
      setJobs(Array.isArray(assigned) ? assigned : []);
      if (storedName) setUserName(storedName);
      setError("");
    } catch {
      if (!silent) setError("Unable to load assigned inspections.");
    } finally {
      if (!silent) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load(false);
      const poll = setInterval(() => {
        if (AppState.currentState === "active") void load(true);
      }, 6000);
      const sub = AppState.addEventListener("change", (state) => {
        if (state === "active") void load(true);
      });
      return () => {
        clearInterval(poll);
        sub.remove();
      };
    }, [load]),
  );

  const logout = () => {
    dialog.confirm({
      title: "Sign out?",
      message: "You will be signed out of the Inspector desk on this device.",
      confirmLabel: "Sign out",
      tone: "danger",
      onConfirm: async () => {
        await api.registerPushToken("").catch(() => {});
        await authStorage.clearSession();
        navigation.replace("Login");
      },
    });
  };

  const runLookup = async () => {
    const q = lookupQuery.trim();
    if (!q) return;
    setLookupLoading(true);
    setLookupError("");
    try {
      const res = await api.getVehicleHistory({ q });
      setLookupResults(res?.vehicles || []);
      setLookupSearched(true);
    } catch {
      setLookupError("Unable to search vehicle history. Please check your connection and try again.");
    } finally {
      setLookupLoading(false);
    }
  };

  const initialJobs = useMemo(
    () =>
      jobs.filter(
        (job) =>
          ["received", "inspection"].includes(job.status) ||
          (job.inspection_report?.status === "draft" &&
            ![
              "completed_for_quality_check",
              "quality_check",
              "ready_for_pickup",
              "delivered",
              "cancelled",
            ].includes(job.status)),
      ),
    [jobs],
  );
  const qualityJobs = useMemo(
    () =>
      jobs.filter(
        (job) =>
          ["completed_for_quality_check", "quality_check"].includes(job.status) ||
          (job.status === "in_progress" &&
            job.quality_inspections?.[0]?.outcome === "failed"),
      ),
    [jobs],
  );
  const historyJobs = useMemo(() => {
    const initialIds = new Set(initialJobs.map((j) => j.id));
    const qualityIds = new Set(qualityJobs.map((j) => j.id));
    return jobs.filter((job) => !initialIds.has(job.id) && !qualityIds.has(job.id));
  }, [jobs, initialJobs, qualityJobs]);
  const safetyChecksPending = useMemo(
    () =>
      jobs.flatMap((job) =>
        (job.additional_findings ?? [])
          .filter((f: Finding) => f.status === "inspection_required")
          .map((f: Finding) => ({ job, finding: f })),
      ),
    [jobs],
  );

  const priorityJob = useMemo(() => {
    const qcReady = qualityJobs.find((j) =>
      ["completed_for_quality_check", "quality_check"].includes(j.status),
    );
    if (qcReady) return qcReady;
    const initialReady = initialJobs.find(
      (j) => j.status === "inspection" && j.inspection_report?.status !== "submitted",
    );
    return initialReady || initialJobs[0] || qualityJobs[0] || null;
  }, [initialJobs, qualityJobs]);

  const filteredJobs = useMemo(() => {
    const base =
      queueFilter === "initial"
        ? initialJobs
        : queueFilter === "quality"
          ? qualityJobs
          : historyJobs;
    const q = search.trim().toLowerCase();
    const matched = q
      ? base.filter((job) =>
          `${job.job_number || ""} ${job.vehicle?.make || ""} ${job.vehicle?.model || ""} ${job.vehicle?.plate_number || ""} ${job.complaint || ""}`
            .toLowerCase()
            .includes(q),
        )
      : base;
    return [...matched].sort((a, b) => {
      if (sortOrder === "qc_first") {
        const aQc = ["completed_for_quality_check", "quality_check"].includes(a.status) ? 0 : 1;
        const bQc = ["completed_for_quality_check", "quality_check"].includes(b.status) ? 0 : 1;
        if (aQc !== bQc) return aQc - bQc;
      }
      const timeA = new Date(a.updated_at || a.created_at || 0).getTime();
      const timeB = new Date(b.updated_at || b.created_at || 0).getTime();
      return sortOrder === "oldest" ? timeA - timeB : timeB - timeA;
    });
  }, [queueFilter, initialJobs, qualityJobs, historyJobs, search, sortOrder]);

  const pageCount = Math.max(1, Math.ceil(filteredJobs.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pagedJobs = filteredJobs.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const firstName = userName.trim().split(" ")[0] || "Inspector";
  const todayFormatted = new Date().toLocaleDateString("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={SF_COLORS.blue} />
        <Text style={styles.loadingText}>Loading inspection desk...</Text>
      </View>
    );
  }

  return (
    <View style={styles.shell}>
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
            <Text style={styles.roleBadgeText}>INSPECTOR</Text>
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

      <ScrollView
          style={styles.screen}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load(false);
              }}
              tintColor={SF_COLORS.blue}
            />
          }
        >
          {tab === "today"
            ? safetyChecksPending.map(({ job, finding }) => (
                <SafetyCheck
                  key={finding.id}
                  job={job}
                  finding={finding}
                  refresh={() => load(true)}
                />
              ))
            : null}
          {tab === "queue" && safetyChecksPending.length > 0 ? (
            <TouchableOpacity
              onPress={() => setTab("today")}
              style={styles.safetyBanner}
            >
              <Ionicons name="shield-half-outline" size={18} color="#991B1B" />
              <Text style={styles.safetyBannerText}>
                {safetyChecksPending.length}{" "}
                {safetyChecksPending.length === 1
                  ? "safety verification needs"
                  : "safety verifications need"}{" "}
                your clearance on Today
              </Text>
              <Ionicons name="chevron-forward" size={16} color="#991B1B" />
            </TouchableOpacity>
          ) : null}
          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
              <TouchableOpacity
                onPress={() => {
                  setLoading(true);
                  void load(false);
                }}
              >
                <Text style={styles.retryText}>Tap to retry</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {tab === "today" ? (
            <>
              <Text style={styles.greeting}>Ready to inspect, {firstName}.</Text>
              <Text style={styles.dateSubtitle}>{todayFormatted}</Text>

              {/* 3 KPI Summary Cards */}
              <View style={styles.kpiRow}>
                <TouchableOpacity
                  style={styles.kpiCard}
                  onPress={() => {
                    setQueueFilter("initial");
                    setTab("queue");
                  }}
                >
                  <Text style={[styles.kpiNum, { color: SF_COLORS.blue }]}>
                    {initialJobs.length}
                  </Text>
                  <Text style={styles.kpiLabel}>Initial</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.kpiCard}
                  onPress={() => {
                    setQueueFilter("quality");
                    setTab("queue");
                  }}
                >
                  <Text style={[styles.kpiNum, { color: "#B45309" }]}>
                    {qualityJobs.length}
                  </Text>
                  <Text style={styles.kpiLabel}>Final QC</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.kpiCard}
                  onPress={() => {
                    setQueueFilter("history");
                    setTab("queue");
                  }}
                >
                  <Text style={[styles.kpiNum, { color: SF_COLORS.success }]}>
                    {historyJobs.length}
                  </Text>
                  <Text style={styles.kpiLabel}>Completed</Text>
                </TouchableOpacity>
              </View>

              {/* Priority Inspection Dark Hero Card */}
              {priorityJob ? (
                <View style={styles.heroCard}>
                  <View style={styles.heroTop}>
                    <Text style={styles.heroKicker}>
                      {["completed_for_quality_check", "quality_check"].includes(
                        priorityJob.status,
                      )
                        ? "PRIORITY · FINAL QC"
                        : "NEXT UP · INITIAL INSPECTION"}
                    </Text>
                    <View style={styles.heroStatusPill}>
                      <Text style={styles.heroStatusText}>
                        {statusLabels[priorityJob.status] ||
                          priorityJob.status.replaceAll("_", " ")}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.vehicleRow}>
                    <VehiclePhoto vehicle={priorityJob.vehicle} size={52} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.heroVehicle} numberOfLines={1}>
                        {priorityJob.vehicle?.year ? `${priorityJob.vehicle.year} ` : ""}
                        {priorityJob.vehicle?.make} {priorityJob.vehicle?.model}
                      </Text>
                      <Text style={styles.heroPlate}>
                        {priorityJob.job_number} ·{" "}
                        {priorityJob.vehicle?.plate_number || "No plate"}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.heroComplaint} numberOfLines={2}>
                    {priorityJob.complaint || "No customer concern recorded."}
                  </Text>

                  <View style={styles.heroActions}>
                    <TouchableOpacity
                      style={styles.heroPrimaryBtn}
                      onPress={() => {
                        if (
                          ["completed_for_quality_check", "quality_check"].includes(
                            priorityJob.status,
                          )
                        ) {
                          navigation.navigate("QualityInspection", {
                            jobId: priorityJob.id,
                          });
                        } else {
                          navigation.navigate("InspectionReport", {
                            jobId: priorityJob.id,
                          });
                        }
                      }}
                    >
                      <Text style={styles.heroPrimaryText}>
                        {["completed_for_quality_check", "quality_check"].includes(
                          priorityJob.status,
                        )
                          ? priorityJob.status === "quality_check"
                            ? "Continue Final QC →"
                            : "Start Final QC →"
                          : priorityJob.inspection_report?.status === "submitted"
                            ? "View Initial Report →"
                            : "Start Initial Inspection →"}
                      </Text>
                    </TouchableOpacity>
                    {priorityJob.vehicle_id ? (
                      <TouchableOpacity
                        style={styles.heroSecondaryBtn}
                        onPress={() =>
                          setHistoryTarget({
                            vehicleId: priorityJob.vehicle_id,
                            title: `${priorityJob.vehicle?.make || ""} ${priorityJob.vehicle?.model || ""} · ${priorityJob.vehicle?.plate_number || ""}`,
                          })
                        }
                      >
                        <Ionicons name="time-outline" size={16} color="#FFFFFF" />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              ) : (
                <View style={styles.emptyCard}>
                  <Ionicons
                    name="checkmark-done-circle-outline"
                    size={42}
                    color={SF_COLORS.success}
                  />
                  <Text style={styles.emptyTitle}>All caught up!</Text>
                  <Text style={styles.muted}>
                    No vehicles are currently waiting for your inspection.
                  </Text>
                </View>
              )}

              {/* Quick Vehicle History Lookup Card */}
              <TouchableOpacity
                style={styles.quickLookupCard}
                onPress={() => setTab("lookup")}
              >
                <View style={styles.quickLookupIcon}>
                  <Ionicons name="search" size={20} color={SF_COLORS.blue} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.quickLookupTitle}>
                    Vehicle repair history lookup
                  </Text>
                  <Text style={styles.muted}>
                    Search any plate # or job # to view past findings & parts.
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={SF_COLORS.muted} />
              </TouchableOpacity>
            </>
          ) : null}

          {tab === "queue" ? (
            <>
              <View style={styles.searchWrap}>
                <Ionicons name="search-outline" size={18} color={SF_COLORS.muted} />
                <TextInput
                  value={search}
                  onChangeText={(text) => {
                    setSearch(text);
                    setPage(1);
                  }}
                  placeholder="Search job #, plate #, vehicle..."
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
                    <Ionicons name="close-circle" size={18} color={SF_COLORS.muted} />
                  </TouchableOpacity>
                ) : null}
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.segmentScroll}
                contentContainerStyle={styles.segmentWrap}
              >
                {(
                  [
                    ["initial", `Initial (${initialJobs.length})`],
                    ["quality", `Final QC (${qualityJobs.length})`],
                    ["history", `History (${historyJobs.length})`],
                  ] as const
                ).map(([key, label]) => (
                  <TouchableOpacity
                    key={key}
                    style={[
                      styles.segmentBtn,
                      queueFilter === key && styles.segmentBtnActive,
                    ]}
                    onPress={() => {
                      setQueueFilter(key);
                      setPage(1);
                    }}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        queueFilter === key && styles.segmentTextActive,
                      ]}
                    >
                      {label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.segmentScroll}
                contentContainerStyle={styles.segmentWrap}
              >
                {(
                  [
                    ["newest", "Sort: Newest"],
                    ["oldest", "Oldest"],
                    ["qc_first", "QC priority"],
                  ] as const
                ).map(([key, label]) => (
                  <TouchableOpacity
                    key={key}
                    style={[
                      styles.sortChip,
                      sortOrder === key && styles.sortChipActive,
                    ]}
                    onPress={() => {
                      setSortOrder(key);
                      setPage(1);
                    }}
                  >
                    <Text
                      style={[
                        styles.sortChipText,
                        sortOrder === key && styles.sortChipTextActive,
                      ]}
                    >
                      {label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {pagedJobs.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Ionicons
                    name="clipboard-outline"
                    size={40}
                    color="#94A3B8"
                  />
                  <Text style={styles.emptyTitle}>No matching inspections</Text>
                  <Text style={styles.muted}>
                    Try switching the queue tab or clearing your search.
                  </Text>
                </View>
              ) : (
                <>
                  {pagedJobs.map((item) => {
                    const latest = item.quality_inspections?.[0];
                    const canInspect = [
                      "completed_for_quality_check",
                      "quality_check",
                    ].includes(item.status);
                    const returnedForCorrections =
                      item.status === "in_progress" && latest?.outcome === "failed";
                    const meta = statusMeta(item.status);

                    return (
                      <View key={item.id} style={styles.jobCard}>
                        <View style={styles.jobRow}>
                          <Text style={styles.jobNum}>{item.job_number}</Text>
                          <View style={[styles.badge, { backgroundColor: meta.bg }]}>
                            <Text style={[styles.badgeText, { color: meta.color }]}>
                              {statusLabels[item.status] ||
                                item.status.replaceAll("_", " ")}
                            </Text>
                          </View>
                        </View>
                        <View style={styles.vehicleRow}>
                          <VehiclePhoto vehicle={item.vehicle} size={46} />
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={styles.jobVehicle} numberOfLines={1}>
                              {item.vehicle?.year ? `${item.vehicle.year} ` : ""}
                              {item.vehicle?.make} {item.vehicle?.model}
                            </Text>
                            <Text style={styles.jobPlate}>
                              {item.vehicle?.plate_number || "No plate"}
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.jobComplaint} numberOfLines={2}>
                          {item.complaint || "No customer concern recorded."}
                        </Text>

                        {returnedForCorrections ? (
                          <View style={styles.failBox}>
                            <Text style={styles.failTitle}>
                              Failed QC Attempt #{latest.attempt_number} · returned to mechanic
                            </Text>
                            {latest.checklist_items
                              ?.filter((c: any) => c.result === "fail")
                              .slice(0, 2)
                              .map((c: any) => (
                                <Text key={c.id} style={styles.failLine}>
                                  • {c.label}: {c.failure_reason}
                                </Text>
                              ))}
                          </View>
                        ) : null}

                        <View style={styles.cardActions}>
                          <TouchableOpacity
                            style={styles.outlineBtn}
                            onPress={() =>
                              navigation.navigate("InspectionReport", {
                                jobId: item.id,
                              })
                            }
                          >
                            <Ionicons
                              name="document-text-outline"
                              size={15}
                              color={SF_COLORS.blue}
                            />
                            <Text style={styles.outlineBtnText}>
                              {item.inspection_report?.status === "submitted"
                                ? "Initial report"
                                : "Initial inspection"}
                            </Text>
                          </TouchableOpacity>
                          {item.vehicle_id ? (
                            <TouchableOpacity
                              style={styles.historyBtn}
                              onPress={() =>
                                setHistoryTarget({
                                  vehicleId: item.vehicle_id,
                                  title: `${item.vehicle?.make || ""} ${item.vehicle?.model || ""} · ${item.vehicle?.plate_number || ""}`,
                                })
                              }
                            >
                              <Ionicons
                                name="time-outline"
                                size={15}
                                color="#475569"
                              />
                              <Text style={styles.historyBtnText}>
                                History
                              </Text>
                            </TouchableOpacity>
                          ) : null}
                        </View>

                        {canInspect ? (
                          <TouchableOpacity
                            style={styles.qcBtn}
                            onPress={() =>
                              navigation.navigate("QualityInspection", {
                                jobId: item.id,
                              })
                            }
                          >
                            <Ionicons
                              name="shield-checkmark-outline"
                              size={16}
                              color="#FFFFFF"
                            />
                            <Text style={styles.qcBtnText}>
                              {item.status === "quality_check"
                                ? "Continue Final QC →"
                                : "Start Final QC →"}
                            </Text>
                          </TouchableOpacity>
                        ) : (item.quality_inspections?.length ?? 0) > 0 ? (
                          <TouchableOpacity
                            style={[styles.outlineBtn, { marginTop: 10, justifyContent: "center" }]}
                            onPress={() =>
                              navigation.navigate("QualityInspection", {
                                jobId: item.id,
                              })
                            }
                          >
                            <Ionicons
                              name="shield-checkmark-outline"
                              size={15}
                              color={SF_COLORS.blue}
                            />
                            <Text style={styles.outlineBtnText}>
                              View QC Report →
                            </Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    );
                  })}

                  {filteredJobs.length > PAGE_SIZE ? (
                    <View style={styles.paginationBar}>
                      <TouchableOpacity
                        disabled={safePage === 1}
                        onPress={() => setPage((p) => Math.max(1, p - 1))}
                        style={[styles.pageBtn, safePage === 1 && { opacity: 0.4 }]}
                      >
                        <Text style={styles.pageBtnText}>Previous</Text>
                      </TouchableOpacity>
                      <Text style={styles.muted}>
                        Page {safePage} of {pageCount}
                      </Text>
                      <TouchableOpacity
                        disabled={safePage >= pageCount}
                        onPress={() => setPage((p) => Math.min(pageCount, p + 1))}
                        style={[
                          styles.pageBtn,
                          safePage >= pageCount && { opacity: 0.4 },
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

          {tab === "lookup" ? (
            <>
              <Text style={styles.sectionHeading}>Vehicle repair history lookup</Text>
              <Text style={[styles.muted, { marginBottom: 12 }]}>
                Search by plate number, job number, or vehicle make/model.
              </Text>
              <View style={styles.lookupBar}>
                <View style={styles.lookupInputWrap}>
                  <TextInput
                    value={lookupQuery}
                    onChangeText={setLookupQuery}
                    placeholder="Plate # (e.g. ABC-1234) or job #..."
                    placeholderTextColor="#94A3B8"
                    style={styles.lookupInput}
                    onSubmitEditing={() => void runLookup()}
                  />
                  {lookupQuery ? (
                    <TouchableOpacity
                      onPress={() => {
                        setLookupQuery("");
                        setLookupResults([]);
                        setLookupSearched(false);
                        setLookupError("");
                      }}
                    >
                      <Ionicons name="close-circle" size={18} color={SF_COLORS.muted} />
                    </TouchableOpacity>
                  ) : null}
                </View>
                <TouchableOpacity
                  style={[
                    styles.lookupBtn,
                    (!lookupQuery.trim() || lookupLoading) && { opacity: 0.5 },
                  ]}
                  disabled={!lookupQuery.trim() || lookupLoading}
                  onPress={() => void runLookup()}
                >
                  {lookupLoading ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.lookupBtnText}>Search</Text>
                  )}
                </TouchableOpacity>
              </View>

              {lookupError ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{lookupError}</Text>
                  <TouchableOpacity onPress={() => void runLookup()}>
                    <Text style={styles.retryText}>Retry</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {lookupSearched && lookupResults.length === 0 && !lookupLoading && !lookupError ? (
                <View style={styles.emptyCard}>
                  <Ionicons name="car-outline" size={38} color="#94A3B8" />
                  <Text style={styles.emptyTitle}>No matching vehicles</Text>
                  <Text style={styles.muted}>
                    Try another plate number, job number, or model.
                  </Text>
                </View>
              ) : null}

              {lookupResults.map((v) => (
                <View key={v.id} style={styles.jobCard}>
                  <View style={styles.jobRow}>
                    <Text style={styles.jobVehicle}>
                      {v.year} {v.make} {v.model}
                    </Text>
                    <View style={[styles.badge, { backgroundColor: "#EFF6FF" }]}>
                      <Text style={[styles.badgeText, { color: SF_COLORS.blue }]}>
                        {v.jobs?.length || 0} visits
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.jobPlate}>
                    {v.plate_number} · {v.customer_name}
                  </Text>
                  <TouchableOpacity
                    style={[styles.outlineBtn, { alignSelf: "flex-start", marginTop: 12 }]}
                    onPress={() =>
                      setHistoryTarget({
                        vehicleId: v.id,
                        title: `${v.year} ${v.make} ${v.model} · ${v.plate_number}`,
                      })
                    }
                  >
                    <Ionicons name="time-outline" size={15} color={SF_COLORS.blue} />
                    <Text style={styles.outlineBtnText}>
                      View full repair history
                    </Text>
                  </TouchableOpacity>
                </View>
              ))}
            </>
          ) : null}
      </ScrollView>

      {/* Bottom Tab Bar (matching MechanicDashboardScreen) */}
      <View
        style={[
          styles.bottomBar,
          { height: 60 + bottomPad, paddingBottom: bottomPad },
        ]}
      >
        {(
          [
            ["today", "Today", "today", "today-outline"],
            ["queue", "Queue", "clipboard", "clipboard-outline"],
            ["lookup", "Lookup", "search", "search-outline"],
          ] as const
        ).map(([key, label, activeIcon, idleIcon]) => {
          const active = tab === key;
          const badgeCount =
            key === "queue" ? initialJobs.length + qualityJobs.length : 0;
          return (
            <TouchableOpacity
              key={key}
              style={styles.bottomTab}
              onPress={() => setTab(key)}
            >
              <View style={styles.iconWrap}>
                <Ionicons
                  name={(active ? activeIcon : idleIcon) as any}
                  size={22}
                  color={active ? SF_COLORS.blue : SF_COLORS.muted}
                />
                {key === "queue" && badgeCount > 0 ? (
                  <View style={styles.tabBadge}>
                    <Text style={styles.tabBadgeText}>
                      {badgeCount > 99 ? "99+" : badgeCount}
                    </Text>
                  </View>
                ) : null}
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

      <VehicleHistoryModal
        visible={Boolean(historyTarget)}
        vehicleId={historyTarget?.vehicleId}
        vehicleTitle={historyTarget?.title}
        onClose={() => setHistoryTarget(null)}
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
  loadingText: {
    color: SF_COLORS.muted,
    marginTop: 12,
    ...SF_TYPE.secondaryMedium,
  },
  appBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: SF_COLORS.border,
    paddingHorizontal: 18,
    paddingTop: 48,
    paddingBottom: 14,
  },
  appBarLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  appBarTitle: {
    fontFamily: SF_FONTS.extrabold,
    fontSize: 20,
    color: SF_COLORS.text,
  },
  appBarRight: { flexDirection: "row", alignItems: "center", gap: 10 },
  roleBadge: {
    backgroundColor: "#EFF6FF",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  roleBadgeText: {
    fontFamily: SF_FONTS.extrabold,
    fontSize: 10,
    letterSpacing: 0.8,
    color: SF_COLORS.blue,
  },
  logoutBtn: { padding: 4 },
  screen: { flex: 1 },
  content: { padding: 18, paddingBottom: 32 },
  errorBox: {
    backgroundColor: "#FEF2F2",
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  errorText: { color: "#B91C1C", ...SF_TYPE.secondaryMedium, flex: 1 },
  retryText: { color: SF_COLORS.blue, ...SF_TYPE.buttonSmall },
  greeting: {
    fontFamily: SF_FONTS.extrabold,
    fontSize: 24,
    color: SF_COLORS.text,
  },
  dateSubtitle: {
    ...SF_TYPE.secondary,
    color: SF_COLORS.muted,
    marginTop: 4,
    marginBottom: 16,
  },
  kpiRow: { flexDirection: "row", gap: 10, marginBottom: 16 },
  kpiCard: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 14,
    alignItems: "center",
  },
  kpiNum: {
    fontFamily: SF_FONTS.extrabold,
    fontSize: 22,
    color: SF_COLORS.text,
  },
  kpiLabel: {
    ...SF_TYPE.caption,
    color: SF_COLORS.muted,
    marginTop: 2,
  },
  heroCard: {
    backgroundColor: "#0B1324",
    borderRadius: 18,
    padding: 18,
    marginBottom: 16,
  },
  heroTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  heroKicker: {
    fontFamily: SF_FONTS.extrabold,
    fontSize: 10,
    letterSpacing: 1,
    color: "#60A5FA",
  },
  heroStatusPill: {
    backgroundColor: "rgba(59, 130, 246, 0.2)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  heroStatusText: {
    fontFamily: SF_FONTS.bold,
    fontSize: 11,
    color: "#93C5FD",
  },
  heroVehicle: {
    fontFamily: SF_FONTS.extrabold,
    fontSize: 19,
    color: "#FFFFFF",
  },
  heroPlate: {
    fontFamily: SF_FONTS.mono,
    fontSize: 12,
    color: "#94A3B8",
    marginTop: 3,
  },
  vehicleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 10,
  },
  heroComplaint: {
    ...SF_TYPE.secondary,
    color: "#CBD5E1",
    marginTop: 10,
  },
  heroActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 16,
  },
  heroPrimaryBtn: {
    flex: 1,
    backgroundColor: SF_COLORS.blue,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  heroPrimaryText: {
    ...SF_TYPE.buttonSmall,
    color: "#FFFFFF",
  },
  heroSecondaryBtn: {
    width: 44,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  quickLookupCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 14,
  },
  quickLookupIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#EFF6FF",
    alignItems: "center",
    justifyContent: "center",
  },
  quickLookupTitle: {
    fontFamily: SF_FONTS.bold,
    fontSize: 14,
    color: SF_COLORS.text,
  },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    ...SF_TYPE.secondary,
    color: SF_COLORS.text,
    paddingVertical: 0,
  },
  segmentScroll: { flexGrow: 0, marginBottom: 10 },
  segmentWrap: { flexDirection: "row", gap: 8, paddingRight: 8 },
  segmentBtn: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  segmentBtnActive: {
    backgroundColor: SF_COLORS.blue,
    borderColor: SF_COLORS.blue,
  },
  segmentText: {
    ...SF_TYPE.caption,
    fontFamily: SF_FONTS.bold,
    color: SF_COLORS.muted,
  },
  segmentTextActive: { color: "#FFFFFF" },
  sortChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  sortChipActive: {
    borderColor: SF_COLORS.blue,
    backgroundColor: "#EFF6FF",
  },
  sortChipText: {
    ...SF_TYPE.caption,
    fontFamily: SF_FONTS.semibold,
    color: SF_COLORS.muted,
  },
  sortChipTextActive: {
    color: SF_COLORS.blue,
    fontFamily: SF_FONTS.bold,
  },
  jobCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 16,
    marginBottom: 12,
  },
  jobRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: 8,
    rowGap: 6,
  },
  jobNum: {
    fontFamily: SF_FONTS.monoBold,
    fontSize: 14,
    color: SF_COLORS.blue,
    flexShrink: 1,
    minWidth: 0,
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    flexShrink: 0,
  },
  badgeText: { fontFamily: SF_FONTS.bold, fontSize: 11 },
  jobVehicle: {
    fontFamily: SF_FONTS.bold,
    fontSize: 16,
    color: SF_COLORS.text,
  },
  jobPlate: { fontFamily: SF_FONTS.mono, fontSize: 12, color: SF_COLORS.muted, marginTop: 2 },
  safetyBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 12,
  },
  safetyBannerText: {
    flex: 1,
    fontFamily: SF_FONTS.bold,
    fontSize: 12,
    color: "#991B1B",
  },
  jobComplaint: {
    ...SF_TYPE.secondary,
    color: "#475569",
    backgroundColor: "#F8FAFC",
    borderRadius: 10,
    padding: 10,
    marginTop: 10,
  },
  failBox: {
    backgroundColor: "#FEF2F2",
    borderRadius: 10,
    padding: 10,
    marginTop: 10,
  },
  failTitle: { fontFamily: SF_FONTS.bold, fontSize: 12, color: "#991B1B" },
  failLine: { fontSize: 12, color: "#7F1D1D", marginTop: 3 },
  cardActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  outlineBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#EFF6FF",
    borderWidth: 1,
    borderColor: "#BFDBFE",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  outlineBtnText: { ...SF_TYPE.buttonSmall, color: SF_COLORS.blue, fontSize: 12 },
  historyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#F1F5F9",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  historyBtnText: { ...SF_TYPE.buttonSmall, color: "#334155", fontSize: 12 },
  qcBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#0F766E",
    borderRadius: 10,
    paddingVertical: 11,
    marginTop: 10,
  },
  qcBtnText: { ...SF_TYPE.buttonSmall, color: "#FFFFFF" },
  paginationBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: 8,
    rowGap: 8,
    paddingVertical: 8,
  },
  pageBtn: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  pageBtnText: { ...SF_TYPE.buttonSmall, color: SF_COLORS.text },
  sectionHeading: {
    fontFamily: SF_FONTS.extrabold,
    fontSize: 18,
    color: SF_COLORS.text,
    marginBottom: 4,
  },
  lookupBar: { flexDirection: "row", gap: 8, marginBottom: 14 },
  lookupInputWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    gap: 6,
  },
  lookupInput: {
    flex: 1,
    paddingVertical: 10,
    ...SF_TYPE.secondary,
    color: SF_COLORS.text,
  },
  lookupBtn: {
    backgroundColor: SF_COLORS.blue,
    borderRadius: 12,
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  lookupBtnText: { ...SF_TYPE.buttonSmall, color: "#FFFFFF" },
  emptyCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 28,
    alignItems: "center",
    gap: 8,
    marginBottom: 14,
  },
  emptyTitle: { fontFamily: SF_FONTS.bold, fontSize: 16, color: SF_COLORS.text },
  muted: { ...SF_TYPE.secondary, color: SF_COLORS.muted },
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
  iconWrap: { position: "relative" },
  tabBadge: {
    position: "absolute",
    top: -5,
    right: -12,
    minWidth: 18,
    height: 16,
    borderRadius: 8,
    backgroundColor: SF_COLORS.blue,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  tabBadgeText: {
    color: "#FFFFFF",
    fontFamily: SF_FONTS.bold,
    fontSize: 10,
  },
});

function SafetyCheck({job,finding,refresh}:{job:any;finding:Finding;refresh:()=>Promise<void>}){
 const dialog = useDialog();
 const [note,setNote]=useState("");
 const [busy,setBusy]=useState(false);
 const [failed,setFailed]=useState(false);
 const submitDecision=async(action:string)=>{
   setBusy(true);
   setFailed(false);
   try{await api.verifyFinding(job.id,finding.id,action,note);await refresh()}
   catch{setFailed(true)}
   finally{setBusy(false)}
 };
 const decide=(action:string)=>{
   if (action === "return") {
     dialog.confirm({
       title: "Keep job on hold?",
       message: "This will keep the repair on hold and return the finding to the Service Advisor for customer follow-up.",
       confirmLabel: "Return to advisor",
       tone: "danger",
       onConfirm: () => submitDecision("return"),
     });
     return;
   }
   void submitDecision(action);
 };
 return <View style={{backgroundColor:"white",padding:16,borderRadius:16,gap:10,marginBottom:12}}>
  <Text style={{fontWeight:"700",color:"#962524"}}>Safety verification / {job.job_number} / {job.vehicle?.plate_number}</Text>
  <RepairFinding jobId={job.id} finding={finding}/>
  <Text>Inspect the vehicle and document whether approved work can safely proceed. This does not authorize declined work.</Text>
  <TextInput multiline value={note} maxLength={600} onChangeText={setNote} placeholder="Inspection evidence and conclusion" style={{padding:12,borderWidth:1,borderRadius:8,borderColor:"#CBD5E1",minHeight:72}}/>
  {failed&&<Text>Verification failed. Refresh the job and try again.</Text>}
  {["verify","return"].map(a=><TouchableOpacity key={a} disabled={busy||!note.trim()} onPress={()=>decide(a)} style={{opacity:busy||!note.trim()?0.5:1,backgroundColor:a==="verify"?"#1954C5":"#812820",padding:14,borderRadius:10}}><Text style={{color:"white",fontWeight:"700"}}>{a==="verify"?"Verified safe for approved work":"Keep on hold and return to advisor"}</Text></TouchableOpacity>)}
 </View>
}
