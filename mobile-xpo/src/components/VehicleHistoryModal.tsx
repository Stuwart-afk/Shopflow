import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../api";
import { SF_COLORS, SF_FONTS, SF_TYPE } from "../theme";

type Props = {
  visible: boolean;
  vehicleId?: string | null;
  vehicleTitle?: string;
  onClose: () => void;
};

export default function VehicleHistoryModal(props: Props) {
  const [retryKey, setRetryKey] = useState(0);
  return props.visible ? (
    <HistoryContent
      key={`${props.vehicleId ?? "none"}-${retryKey}`}
      {...props}
      onRetry={() => setRetryKey((k) => k + 1)}
    />
  ) : null;
}

function HistoryContent({
  visible,
  vehicleId,
  vehicleTitle,
  onClose,
  onRetry,
}: Props & { onRetry: () => void }) {
  const [loading, setLoading] = useState(Boolean(vehicleId));
  const [error, setError] = useState("");
  const [vehicle, setVehicle] = useState<any>(null);
  const [expandedJobs, setExpandedJobs] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!visible || !vehicleId) return;
    let cancelled = false;
    api
      .getVehicleHistory({ vehicleId })
      .then((res) => {
        if (!cancelled) setVehicle(res?.vehicles?.[0] ?? null);
      })
      .catch(() => {
        if (!cancelled) setError("Unable to load vehicle repair history.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, vehicleId]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={["top", "bottom", "left", "right"]}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>VEHICLE REPAIR HISTORY</Text>
            <Text style={styles.title} numberOfLines={1}>
              {vehicle
                ? `${vehicle.year} ${vehicle.make} ${vehicle.model}`
                : vehicleTitle || "Vehicle History"}
            </Text>
            {vehicle ? (
              <Text style={styles.sub}>
                Plate: {vehicle.plate_number} · {vehicle.customer_name}
              </Text>
            ) : null}
          </View>
          <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
            <Ionicons name="close" size={20} color={SF_COLORS.text} />
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={SF_COLORS.blue} size="large" />
          </View>
        ) : error ? (
          <View style={styles.body}>
            <View style={styles.emptyCard}>
              <Text style={styles.error}>{error}</Text>
              <TouchableOpacity
                style={styles.retryBtn}
                onPress={onRetry}
              >
                <Text style={styles.retryBtnText}>Tap to retry</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
            {!vehicle?.jobs?.length ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyText}>
                  No repair history recorded for this vehicle yet.
                </Text>
              </View>
            ) : (
              vehicle.jobs.map((job: any) => {
                const findings = job.inspection_report?.findings || [];
                const qc = job.quality_inspections?.[0];
                return (
                  <View key={job.id} style={styles.card}>
                    <View style={styles.row}>
                      <Text style={styles.jobNum}>{job.job_number}</Text>
                      <Text style={styles.status}>
                        {String(job.status || "").replaceAll("_", " ")}
                      </Text>
                    </View>
                    <Text style={styles.date}>
                      {job.created_at
                        ? new Date(job.created_at).toLocaleDateString()
                        : "—"}
                      {job.assigned_mechanic?.name
                        ? ` · Mechanic: ${job.assigned_mechanic.name}`
                        : ""}
                    </Text>
                    {job.complaint ? (
                      <Text style={styles.line}>
                        <Text style={styles.bold}>Concern: </Text>
                        {job.complaint}
                      </Text>
                    ) : null}
                    {job.work_performed ? (
                      <Text style={styles.line}>
                        <Text style={styles.bold}>Work done: </Text>
                        {job.work_performed}
                      </Text>
                    ) : null}
                    {findings.length > 0 ? (
                      <View style={styles.subBox}>
                        <Text style={styles.subTitle}>
                          Findings ({findings.length})
                        </Text>
                        {(expandedJobs[job.id] ? findings : findings.slice(0, 4)).map((f: any) => (
                          <Text key={f.id} style={styles.subLine}>
                            • {f.component} ({f.severity}):{" "}
                            {f.recommendation || f.description}
                          </Text>
                        ))}
                        {findings.length > 4 ? (
                          <TouchableOpacity
                            onPress={() =>
                              setExpandedJobs((prev) => ({
                                ...prev,
                                [job.id]: !prev[job.id],
                              }))
                            }
                            style={{ marginTop: 4 }}
                          >
                            <Text style={styles.expandText}>
                              {expandedJobs[job.id]
                                ? "Show fewer findings"
                                : `Show all ${findings.length} findings (+${findings.length - 4} more)`}
                            </Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    ) : null}
                    {(job.parts_used?.length || 0) > 0 ? (
                      <Text style={styles.line}>
                        <Text style={styles.bold}>Parts: </Text>
                        {job.parts_used
                          .map((p: any) => `${p.part_name} (×${p.quantity})`)
                          .join(", ")}
                      </Text>
                    ) : null}
                    {qc ? (
                      <Text style={styles.line}>
                        <Text style={styles.bold}>QC #{qc.attempt_number}: </Text>
                        {qc.outcome || qc.status}
                        {qc.notes ? ` · ${qc.notes}` : ""}
                      </Text>
                    ) : null}
                  </View>
                );
              })
            )}
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: SF_COLORS.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    padding: 18,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: SF_COLORS.border,
    gap: 12,
  },
  kicker: { ...SF_TYPE.kicker, color: SF_COLORS.blue },
  title: { ...SF_TYPE.sectionTitle, color: SF_COLORS.text, marginTop: 2 },
  sub: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginTop: 2 },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  body: { padding: 18, gap: 12, paddingBottom: 36 },
  error: { color: SF_COLORS.danger, ...SF_TYPE.body, textAlign: "center" },
  retryBtn: {
    marginTop: 10,
    backgroundColor: "#EFF6FF",
    borderColor: "#BFDBFE",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  retryBtnText: { ...SF_TYPE.buttonSmall, color: SF_COLORS.blue },
  expandText: {
    fontFamily: SF_FONTS.bold,
    fontSize: 12,
    color: SF_COLORS.blue,
  },
  emptyCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 20,
    alignItems: "center",
  },
  emptyText: { ...SF_TYPE.secondary, color: SF_COLORS.muted },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 14,
    gap: 6,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    columnGap: 8,
    rowGap: 4,
  },
  jobNum: {
    fontFamily: SF_FONTS.monoBold,
    color: SF_COLORS.blue,
    fontSize: 13,
    flexShrink: 1,
    minWidth: 0,
  },
  status: {
    fontFamily: SF_FONTS.bold,
    fontSize: 11,
    textTransform: "capitalize",
    color: "#334155",
    flexShrink: 0,
  },
  date: { ...SF_TYPE.secondary, color: SF_COLORS.muted, fontSize: 12 },
  line: { ...SF_TYPE.secondary, color: SF_COLORS.text, fontSize: 13, lineHeight: 18 },
  bold: { fontFamily: SF_FONTS.bold },
  subBox: {
    backgroundColor: "#F8FAFC",
    borderRadius: 10,
    padding: 10,
    gap: 3,
    marginTop: 2,
  },
  subTitle: { fontFamily: SF_FONTS.bold, fontSize: 12, color: SF_COLORS.text },
  subLine: { fontSize: 12, color: "#475569", lineHeight: 17 },
});
