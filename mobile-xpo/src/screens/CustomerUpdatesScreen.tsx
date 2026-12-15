import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../api";
import { SF_COLORS, SF_FONTS, SF_TYPE, formatPeso, statusMeta } from "../theme";

type UpdatesTab = "updates" | "completed" | "history";

const formatDate = (value?: string) =>
  value ? new Date(value).toLocaleString() : "Not recorded";

export default function CustomerUpdatesScreen({ route, navigation }: any) {
  const [tab, setTab] = useState<UpdatesTab>("updates");
  const [vehicleFilter, setVehicleFilter] = useState<string | null>(null);
  const [vehicleFilterLabel, setVehicleFilterLabel] = useState<string>("");
  const [notifications, setNotifications] = useState<any[]>([]);
  const [bundle, setBundle] = useState<any>({
    vehicles: [],
    appointments: [],
    repairs: [],
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [receiptSearch, setReceiptSearch] = useState("");
  const [receiptModalJob, setReceiptModalJob] = useState<any>(null);

  useFocusEffect(useCallback(() => {
    const paramVehicleId = route?.params?.vehicleId;
    const paramVehicleLabel = route?.params?.vehicleLabel;
    const paramTab = route?.params?.initialTab as UpdatesTab | undefined;
    if (paramVehicleId || paramTab) {
      if (paramVehicleId) {
        setVehicleFilter(paramVehicleId);
        setVehicleFilterLabel(paramVehicleLabel || "");
      }
      if (paramTab) {
        setTab(paramTab);
      }
      navigation?.setParams?.({
        vehicleId: undefined,
        vehicleLabel: undefined,
        initialTab: undefined,
      });
    }
  }, [
    route?.params?.vehicleId,
    route?.params?.vehicleLabel,
    route?.params?.initialTab,
    navigation,
  ]));

  const load = useCallback(async () => {
    try {
      setError("");
      const [items, history] = await Promise.all([
        api.getNotifications(),
        api.getServiceHistory(),
      ]);
      setNotifications(items);
      setBundle(history ?? { vehicles: [], appointments: [], repairs: [] });
    } catch {
      setError("Could not load your service history. Pull down to try again.");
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

  const markRead = async (item: any) => {
    if (!item.read_at) {
      await api.markNotificationRead(item.id);
      setNotifications((current) =>
        current.map((n) =>
          n.id === item.id ? { ...n, read_at: new Date().toISOString() } : n,
        ),
      );
    }
  };

  const openNotification = async (item: any) => {
    void markRead(item);
    const type = String(item.type || "").toLowerCase();
    if (type.includes("appointment")) {
      navigation.navigate("Bookings");
      return;
    }
    const jobMatch = /SF-\d{4}-\d+/i.exec(item.message || "");
    const jobNumber = jobMatch?.[0]?.toUpperCase();
    const list = Array.isArray(bundle.repairs) ? bundle.repairs : [];
    const matched =
      (jobNumber &&
        list.find(
          (j: any) => String(j.job_number || "").toUpperCase() === jobNumber,
        )) ||
      list.find((j: any) => !["delivered", "cancelled"].includes(j.status)) ||
      list[0];
    if (matched) {
      if (type.includes("estimate") && matched.status === "awaiting_approval") {
        navigation.navigate("EstimateReview", { jobId: matched.id });
        return;
      }
      navigation.navigate("RepairTracking", { jobId: matched.id });
    }
  };

  const markAllRead = async () => {
    const now = new Date().toISOString();
    setNotifications((current) =>
      current.map((n) => (n.read_at ? n : { ...n, read_at: now })),
    );
    try {
      await api.markAllNotificationsRead();
    } catch {
      void load();
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={SF_COLORS.blue} size="large" />
        <Text style={styles.loading}>Loading your history...</Text>
      </View>
    );
  }

  const allVehicles = bundle.vehicles ?? [];
  const allAppointments = bundle.appointments ?? [];
  const allRepairs = bundle.repairs ?? [];
  const matchesVehicle = (record: any) =>
    !vehicleFilter ||
    record?.vehicle_id === vehicleFilter ||
    record?.vehicle?.id === vehicleFilter;
  const vehicles = vehicleFilter
    ? allVehicles.filter((v: any) => v.id === vehicleFilter)
    : allVehicles;
  const appointments = allAppointments.filter(matchesVehicle);
  const repairs = allRepairs.filter(matchesVehicle);
  const completed = repairs.filter((r: any) => r.status === "delivered");
  const otherRepairs = repairs.filter((r: any) => r.status !== "delivered");
  const activeVehicleObj = allVehicles.find((v: any) => v.id === vehicleFilter);
  const resolvedVehicleLabel =
    vehicleFilterLabel ||
    (activeVehicleObj
      ? `${activeVehicleObj.make} ${activeVehicleObj.model}${activeVehicleObj.plate_number ? ` · ${activeVehicleObj.plate_number}` : ""}`
      : "Selected vehicle");
  const unreadCount = notifications.filter((n) => !n.read_at).length;

  return (
    <ScrollView
      style={styles.page}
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
      <Text style={styles.title}>Updates & service history</Text>
      <Text style={styles.subtitle}>
        Workshop alerts, completed service receipts, and vehicle records.
      </Text>

      {error ? (
        <View style={styles.error}>
          <Ionicons name="alert-circle-outline" size={20} color="#B91C1C" />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.tabs}>
        {(
          [
            ["updates", `Alerts (${unreadCount})`],
            ["completed", `Receipts (${completed.length})`],
            ["history", "All records"],
          ] as const
        ).map(([key, label]) => (
          <TouchableOpacity
            key={key}
            style={[styles.tabBtn, tab === key && styles.tabBtnActive]}
            onPress={() => setTab(key)}
          >
            <Text
              style={[styles.tabText, tab === key && styles.tabTextActive]}
            >
              {label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {vehicleFilter && tab !== "updates" ? (
        <View style={styles.filterBanner}>
          <View style={{ flex: 1 }}>
            <Text style={styles.filterTitle}>Filtered by vehicle</Text>
            <Text style={styles.filterSub}>{resolvedVehicleLabel}</Text>
          </View>
          <TouchableOpacity
            style={styles.clearFilterBtn}
            onPress={() => {
              setVehicleFilter(null);
              setVehicleFilterLabel("");
            }}
          >
            <Text style={styles.clearFilterText}>Show all</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {tab === "updates" && (
        <>
          {unreadCount > 0 ? (
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <Text style={styles.muted}>
                {unreadCount} unread {unreadCount === 1 ? "alert" : "alerts"}
              </Text>
              <TouchableOpacity
                onPress={() => void markAllRead()}
                style={{
                  backgroundColor: "#EFF6FF",
                  borderWidth: 1,
                  borderColor: "#BFDBFE",
                  borderRadius: 8,
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                }}
              >
                <Text style={{ fontFamily: SF_FONTS.bold, fontSize: 12, color: SF_COLORS.blue }}>
                  Mark all as read
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}
          {notifications.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons
                name="notifications-outline"
                size={38}
                color="#94A3B8"
              />
              <Text style={styles.emptyTitle}>No alerts yet</Text>
              <Text style={styles.muted}>
                Booking confirmations, estimate alerts, and pickup updates will appear here.
              </Text>
            </View>
          ) : (
            notifications.map((item) => (
              <TouchableOpacity
                key={item.id}
                style={[styles.notification, !item.read_at && styles.unread]}
                onPress={() => void openNotification(item)}
              >
                <View style={styles.notifIconBox}>
                  <Ionicons
                    name={
                      item.read_at ? "notifications-outline" : "notifications"
                    }
                    size={19}
                    color={SF_COLORS.blue}
                  />
                </View>
                <View style={styles.cardBody}>
                  <Text style={styles.message}>{item.message}</Text>
                  <Text style={styles.date}>{formatDate(item.created_at)}</Text>
                </View>
                {!item.read_at ? <View style={styles.unreadDot} /> : null}
              </TouchableOpacity>
            ))
          )}
        </>
      )}

      {tab === "completed" && (
        <>
          {completed.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="receipt-outline" size={38} color="#94A3B8" />
              <Text style={styles.emptyTitle}>No completed services yet</Text>
              <Text style={styles.muted}>
                Completed service receipts and delivery records will appear here after pickup.
              </Text>
            </View>
          ) : (
            <>
              <TextInput
                value={receiptSearch}
                onChangeText={setReceiptSearch}
                placeholder="Search by job #, vehicle, plate, or service..."
                placeholderTextColor="#94A3B8"
                style={styles.searchInput}
              />
              {completed
                .filter((repair: any) => {
                  const q = receiptSearch.trim().toLowerCase();
                  if (!q) return true;
                  const hay =
                    `${repair.job_number || ""} ${repair.vehicle?.make || ""} ${repair.vehicle?.model || ""} ${repair.vehicle?.plate_number || ""} ${repair.appointment?.service?.name || ""}`.toLowerCase();
                  return hay.includes(q);
                })
                .map((repair: any) => {
                  const approved = repair.recommendations?.approved ?? [];
                  const total = approved.reduce(
                    (sum: number, item: any) =>
                      sum + Number(item.quantity || 0) * Number(item.unit_price || 0),
                    0,
                  );
                  return (
                    <View key={repair.id} style={styles.compactReceiptCard}>
                      <View style={styles.row}>
                        <View style={{ flex: 1, marginRight: 8 }}>
                          <Text style={styles.jobCode}>{repair.job_number}</Text>
                          <Text style={styles.cardHeading}>
                            {repair.appointment?.service?.name || "Completed service"}
                          </Text>
                          <Text style={styles.muted}>
                            {repair.vehicle?.make} {repair.vehicle?.model} ·{" "}
                            {repair.vehicle?.plate_number || "Vehicle"}
                          </Text>
                        </View>
                        <View style={{ alignItems: "flex-end" }}>
                          <View
                            style={[
                              styles.badge,
                              { backgroundColor: SF_COLORS.successSoft },
                            ]}
                          >
                            <Text style={[styles.badgeText, { color: SF_COLORS.success }]}>
                              Delivered
                            </Text>
                          </View>
                          <Text style={styles.compactTotal}>{formatPeso(total)}</Text>
                        </View>
                      </View>
                      <Text style={styles.date}>
                        Delivered: {formatDate(repair.delivery?.delivered_at)}
                      </Text>
                      <View style={styles.compactActions}>
                        <TouchableOpacity
                          style={styles.compactSecondaryBtn}
                          onPress={() =>
                            navigation.navigate("RepairTracking", {
                              vehicleId: repair.vehicle_id,
                              vehicleLabel: `${repair.vehicle?.make || ""} ${repair.vehicle?.model || ""}`.trim(),
                            })
                          }
                        >
                          <Ionicons name="construct-outline" size={14} color={SF_COLORS.blue} />
                          <Text style={styles.compactSecondaryText}>View repair job</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.compactPrimaryBtn}
                          onPress={() => setReceiptModalJob(repair)}
                        >
                          <Ionicons name="receipt-outline" size={14} color="#fff" />
                          <Text style={styles.compactPrimaryText}>View receipt</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
            </>
          )}
        </>
      )}

      {tab === "history" && (
        <>
          <Text style={styles.section}>Registered vehicles</Text>
          {vehicles.length === 0 ? (
            <Text style={styles.empty}>No registered vehicles yet.</Text>
          ) : (
            vehicles.map((vehicle: any) => (
              <View style={styles.card} key={vehicle.id}>
                <Text style={styles.cardHeading}>
                  {vehicle.make} {vehicle.model}
                </Text>
                <Text style={styles.muted}>
                  {vehicle.year} · {vehicle.plate_number || "No plate recorded"}
                </Text>
              </View>
            ))
          )}

          <Text style={styles.section}>Appointment history</Text>
          {appointments.length === 0 ? (
            <Text style={styles.empty}>No appointments recorded.</Text>
          ) : (
            appointments.map((appointment: any) => {
              const meta = statusMeta(appointment.status);
              return (
                <View style={styles.card} key={appointment.id}>
                  <View style={styles.row}>
                    <Text style={styles.cardHeading}>
                      {appointment.service?.name || "Service appointment"}
                    </Text>
                    <View style={[styles.badge, { backgroundColor: meta.bg }]}>
                      <Text style={[styles.badgeText, { color: meta.color }]}>
                        {meta.label}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.muted}>
                    {formatDate(appointment.start_at)} ·{" "}
                    {appointment.vehicle?.make} {appointment.vehicle?.model}
                  </Text>
                  {appointment.cancellation_reason ? (
                    <Text style={styles.cancelText}>
                      Cancellation: {appointment.cancellation_reason}
                    </Text>
                  ) : null}
                </View>
              );
            })
          )}

          {otherRepairs.length > 0 ? (
            <>
              <Text style={styles.section}>Active / non-delivered jobs</Text>
              {otherRepairs.map((repair: any) => {
                const meta = statusMeta(repair.status);
                return (
                  <View style={styles.card} key={repair.id}>
                    <View style={styles.row}>
                      <Text style={styles.cardHeading}>
                        {repair.appointment?.service?.name || "Repair service"}
                      </Text>
                      <View
                        style={[styles.badge, { backgroundColor: meta.bg }]}
                      >
                        <Text style={[styles.badgeText, { color: meta.color }]}>
                          {meta.label}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.muted}>
                      {repair.vehicle?.make} {repair.vehicle?.model} · Job{" "}
                      {repair.job_number}
                    </Text>
                  </View>
                );
              })}
            </>
          ) : null}
        </>
      )}
      <Modal
        visible={Boolean(receiptModalJob)}
        animationType="slide"
        transparent
        onRequestClose={() => setReceiptModalJob(null)}
      >
        <View style={styles.receiptModalBackdrop}>
          <View style={styles.receiptModalSheet}>
            <View style={styles.receiptModalHeader}>
              <Text style={styles.receiptModalTitle}>Service Receipt</Text>
              <TouchableOpacity
                onPress={() => setReceiptModalJob(null)}
                style={styles.receiptModalClose}
              >
                <Text style={styles.receiptModalCloseText}>Close</Text>
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {receiptModalJob ? (
                <CompletedReceiptCard repair={receiptModalJob} />
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

function CompletedReceiptCard({ repair }: { repair: any }) {
  const recommendations = repair.recommendations ?? {
    approved: [],
    rejected: [],
    deferred: [],
  };
  const approved = recommendations.approved ?? [];
  const rejected = recommendations.rejected ?? [];
  const deferred = recommendations.deferred ?? [];
  const laborTotal = approved
    .filter((item: any) => item.item_type === "labor")
    .reduce(
      (sum: number, item: any) =>
        sum + Number(item.quantity || 0) * Number(item.unit_price || 0),
      0,
    );
  const partsTotal = approved
    .filter((item: any) => item.item_type !== "labor")
    .reduce(
      (sum: number, item: any) =>
        sum + Number(item.quantity || 0) * Number(item.unit_price || 0),
      0,
    );
  const total = laborTotal + partsTotal;

  return (
    <View style={styles.receiptCard}>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={styles.jobCode}>{repair.job_number}</Text>
          <Text style={styles.cardHeading}>
            {repair.appointment?.service?.name || "Completed service"}
          </Text>
        </View>
        <View
          style={[
            styles.badge,
            { backgroundColor: SF_COLORS.successSoft },
          ]}
        >
          <Text style={[styles.badgeText, { color: SF_COLORS.success }]}>
            Delivered
          </Text>
        </View>
      </View>
      <Text style={styles.muted}>
        {repair.vehicle?.make} {repair.vehicle?.model} ·{" "}
        {repair.vehicle?.plate_number || "Vehicle"}
      </Text>
      <Text style={styles.date}>
        Handed over: {formatDate(repair.delivery?.delivered_at)}
      </Text>

      <View style={styles.costBox}>
        <View style={styles.costRow}>
          <Text style={styles.muted}>Approved labor</Text>
          <Text style={styles.costVal}>{formatPeso(laborTotal)}</Text>
        </View>
        <View style={styles.costRow}>
          <Text style={styles.muted}>Approved parts</Text>
          <Text style={styles.costVal}>{formatPeso(partsTotal)}</Text>
        </View>
        <View style={styles.costTotalRow}>
          <Text style={styles.costTotalLabel}>Approved repair summary</Text>
          <Text style={styles.costTotalVal}>{formatPeso(total)}</Text>
        </View>
        <Text style={styles.disclaimer}>
          Estimate summary only; not an invoice or payment record.
        </Text>
      </View>

      <ReceiptSection title="Approved work performed">
        <Text style={styles.detailText}>
          {repair.completed_work || "No work summary recorded."}
        </Text>
        {approved.map((item: any) => (
          <Text key={item.id} style={styles.bullet}>
            ✓ {item.statement_number ? `[#${item.statement_number}] ` : ""}{item.description} × {item.quantity} ({formatPeso(Number(item.quantity || 0) * Number(item.unit_price || 0))})
          </Text>
        ))}
        {repair.parts_used?.length > 0 ? (
          <Text style={styles.subLabel}>
            Parts used:{" "}
            {repair.parts_used
              .map((p: any) => `${p.quantity}× ${p.part_name}`)
              .join(", ")}
          </Text>
        ) : null}
        {repair.labor_performed?.length > 0 ? (
          <Text style={styles.subLabel}>
            Labor:{" "}
            {repair.labor_performed
              .map((l: any) => `${l.description} (${l.minutes_worked}m)`)
              .join(", ")}
          </Text>
        ) : null}
      </ReceiptSection>

      <ReceiptSection title="Quality inspection & delivery">
        <Text style={styles.detailText}>
          Mechanic: {repair.assigned_mechanic?.name || repair.mechanic?.name || "Not recorded"} · Advisor: {repair.delivery?.advisor?.name || "Service Advisor"}
        </Text>
        <Text style={styles.detailText}>
          Final QC: {repair.final_quality_result || "Not recorded"} · Recipient: {repair.delivery?.recipient_name || "Not recorded"} (
          {repair.delivery?.recipient_type?.replaceAll("_", " ") || "—"})
        </Text>
      </ReceiptSection>

      {rejected.length > 0 ? (
        <ReceiptSection title="Rejected items (not performed)">
          {rejected.map((item: any) => (
            <Text key={item.id} style={styles.excludedLine}>
              ✕ {item.description}
            </Text>
          ))}
        </ReceiptSection>
      ) : null}

      {deferred.length > 0 ? (
        <ReceiptSection title="Deferred recommendations (future visits)">
          {deferred.map((item: any) => (
            <Text key={item.id} style={styles.deferredLine}>
              • {item.description}
            </Text>
          ))}
        </ReceiptSection>
      ) : null}

      {repair.initial_inspection?.findings?.length > 0 ? (
        <ReceiptSection title="Initial inspection findings (read-only)">
          {repair.initial_inspection.findings.map((f: any) => (
            <Text key={f.id} style={styles.detailText}>
              • {f.component} ({f.severity}): {f.result}
            </Text>
          ))}
        </ReceiptSection>
      ) : null}

      <TouchableOpacity
        style={styles.shareBtn}
        onPress={() => {
          const lines = [
            `ShopFlow Service Summary — ${repair.job_number}`,
            `Vehicle: ${repair.vehicle?.make || ""} ${repair.vehicle?.model || ""} (${repair.vehicle?.plate_number || ""})`,
            `Delivered: ${formatDate(repair.delivery?.delivered_at)}`,
            `Approved Labor: ${formatPeso(laborTotal)}`,
            `Approved Parts: ${formatPeso(partsTotal)}`,
            `Total Approved Summary: ${formatPeso(total)}`,
            "",
            `Work Performed: ${repair.completed_work || "Recorded in workshop"}`,
            "(Estimate summary only; not a tax invoice.)",
          ];
          void Share.share({ message: lines.join("\n") });
        }}
      >
        <Ionicons name="share-outline" size={16} color={SF_COLORS.blue} />
        <Text style={styles.shareBtnText}>Share service summary</Text>
      </TouchableOpacity>
    </View>
  );
}

function ReceiptSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.detailBlock}>
      <Text style={styles.detailTitle}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: SF_COLORS.bg },
  content: { padding: 20, paddingBottom: 40 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: SF_COLORS.bg,
  },
  loading: { marginTop: 10, ...SF_TYPE.secondary, color: SF_COLORS.muted },
  title: { ...SF_TYPE.screenTitle, color: SF_COLORS.text },
  subtitle: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginTop: 4 },
  error: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: SF_COLORS.dangerSoft,
    borderRadius: 10,
    padding: 12,
    marginTop: 12,
  },
  errorText: { flex: 1, color: SF_COLORS.danger, ...SF_TYPE.secondaryMedium },
  tabs: {
    flexDirection: "row",
    backgroundColor: "#E2E8F0",
    borderRadius: 10,
    padding: 3,
    marginTop: 16,
    marginBottom: 16,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    alignItems: "center",
    borderRadius: 8,
  },
  tabBtnActive: { backgroundColor: "#FFFFFF" },
  tabText: { ...SF_TYPE.label, fontSize: 13.5, color: SF_COLORS.muted },
  tabTextActive: { color: SF_COLORS.blue },
  filterBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: SF_COLORS.blueSoft,
    borderRadius: 12,
    padding: 13,
    marginBottom: 14,
  },
  filterTitle: { ...SF_TYPE.caption, color: SF_COLORS.blue, fontFamily: SF_FONTS.bold },
  filterSub: { ...SF_TYPE.secondaryMedium, color: SF_COLORS.text, marginTop: 2 },
  clearFilterBtn: {
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: "#BFDBFE",
  },
  clearFilterText: { ...SF_TYPE.buttonSmall, fontSize: 13, color: SF_COLORS.blue },
  notification: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: SF_COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 14,
    marginBottom: 10,
    gap: 12,
  },
  unread: { borderColor: "#93C5FD", backgroundColor: "#F8FBFF" },
  notifIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: SF_COLORS.blueSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  cardBody: { flex: 1 },
  message: { ...SF_TYPE.secondaryMedium, fontFamily: SF_FONTS.semibold, color: SF_COLORS.text },
  date: { ...SF_TYPE.caption, color: SF_COLORS.muted, marginTop: 4 },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: SF_COLORS.blue,
  },
  section: {
    ...SF_TYPE.cardTitle,
    color: SF_COLORS.text,
    marginTop: 14,
    marginBottom: 8,
  },
  card: {
    backgroundColor: SF_COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 16,
    marginBottom: 10,
  },
  receiptCard: {
    backgroundColor: SF_COLORS.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 16,
    marginBottom: 16,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "flex-start",
    columnGap: 8,
    rowGap: 6,
  },
  jobCode: {
    ...SF_TYPE.monoBold,
    color: SF_COLORS.blue,
    flexShrink: 1,
    minWidth: 0,
  },
  cardHeading: {
    ...SF_TYPE.cardTitle,
    color: SF_COLORS.text,
    flexShrink: 1,
    minWidth: 0,
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexShrink: 0,
  },
  badgeText: { ...SF_TYPE.badge },
  muted: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginTop: 4 },
  cancelText: { ...SF_TYPE.secondaryMedium, color: SF_COLORS.danger, marginTop: 6 },
  costBox: {
    backgroundColor: "#F7FAFF",
    borderColor: "#D6E3FF",
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginTop: 12,
  },
  costRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: 10,
    rowGap: 2,
    marginBottom: 5,
  },
  costVal: { ...SF_TYPE.monoBold, color: SF_COLORS.text, flexShrink: 0 },
  costTotalRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: 10,
    rowGap: 4,
    borderTopWidth: 1,
    borderTopColor: "#D6E3FF",
    paddingTop: 8,
    marginTop: 6,
  },
  costTotalLabel: {
    ...SF_TYPE.label,
    color: SF_COLORS.text,
    flexShrink: 1,
    minWidth: 0,
  },
  costTotalVal: {
    fontFamily: SF_FONTS.monoBold,
    fontSize: 16,
    lineHeight: 22,
    color: SF_COLORS.blue,
    flexShrink: 0,
  },
  disclaimer: { ...SF_TYPE.caption, color: SF_COLORS.muted, marginTop: 6 },
  detailBlock: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  detailTitle: {
    ...SF_TYPE.kicker,
    color: SF_COLORS.muted,
    textTransform: "uppercase",
    marginBottom: 4,
  },
  detailText: { ...SF_TYPE.secondary, color: SF_COLORS.text, marginTop: 2 },
  bullet: {
    ...SF_TYPE.secondaryMedium,
    fontFamily: SF_FONTS.semibold,
    color: SF_COLORS.success,
    marginTop: 4,
  },
  subLabel: { ...SF_TYPE.caption, color: SF_COLORS.muted, marginTop: 6 },
  excludedLine: { ...SF_TYPE.secondary, color: SF_COLORS.danger, marginTop: 3 },
  deferredLine: { ...SF_TYPE.secondary, color: SF_COLORS.neutralText, marginTop: 3 },
  empty: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginBottom: 10 },
  emptyCard: {
    backgroundColor: SF_COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 36,
    alignItems: "center",
  },
  emptyTitle: {
    ...SF_TYPE.cardTitle,
    color: SF_COLORS.text,
    marginTop: 12,
  },
  shareBtn: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#BFDBFE",
    backgroundColor: SF_COLORS.blueSoft,
    paddingVertical: 10,
  },
  shareBtnText: {
    ...SF_TYPE.buttonSmall,
    color: SF_COLORS.blue,
  },
  searchInput: {
    backgroundColor: SF_COLORS.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
    color: SF_COLORS.text,
    ...SF_TYPE.input,
  },
  compactReceiptCard: {
    backgroundColor: SF_COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 15,
    marginBottom: 10,
  },
  compactTotal: {
    ...SF_TYPE.monoBold,
    fontSize: 14,
    color: SF_COLORS.text,
    marginTop: 6,
  },
  compactActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  compactSecondaryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    height: 38,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#BFDBFE",
    backgroundColor: SF_COLORS.blueSoft,
  },
  compactSecondaryText: {
    ...SF_TYPE.buttonSmall,
    color: SF_COLORS.blue,
  },
  compactPrimaryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    height: 38,
    borderRadius: 8,
    backgroundColor: SF_COLORS.blue,
  },
  compactPrimaryText: {
    ...SF_TYPE.buttonSmall,
    color: "#FFFFFF",
  },
  receiptModalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "flex-end",
  },
  receiptModalSheet: {
    maxHeight: "90%",
    backgroundColor: SF_COLORS.bg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
  },
  receiptModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  receiptModalTitle: {
    ...SF_TYPE.sectionTitle,
    color: SF_COLORS.text,
  },
  receiptModalClose: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  receiptModalCloseText: {
    ...SF_TYPE.buttonSmall,
    color: SF_COLORS.muted,
  },
});
