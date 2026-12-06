import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { api } from "../api";

export default function InspectorDashboardScreen({ navigation }: any) {
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const load = async (refresh = false) => {
    refresh ? setRefreshing(true) : setLoading(true);
    try {
      setJobs(await api.getAssignedInspectionJobs());
      setError("");
    } catch {
      setError("Unable to load assigned inspections.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };
  useFocusEffect(
    useCallback(() => {
      load();
    }, []),
  );
  if (loading)
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color="#245FF2" />
      </SafeAreaView>
    );
  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.kicker}>VEHICLE INSPECTOR</Text>
      <Text style={styles.title}>Assigned inspections</Text>
      <Text style={styles.subtitle}>Your assigned repair jobs only</Text>
      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : (
        <FlatList
          data={jobs}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => load(true)}
            />
          }
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <Text style={styles.empty}>No assigned inspections.</Text>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.row}>
                <Text style={styles.job}>{item.job_number}</Text>
                <Text style={styles.status}>{item.status}</Text>
              </View>
              <Text style={styles.vehicle}>
                {item.vehicle?.make} {item.vehicle?.model}
              </Text>
              <Text style={styles.plate}>{item.vehicle?.plate_number}</Text>
              <Text style={styles.complaint}>{item.complaint}</Text>
              <Text
                style={styles.open}
                onPress={() =>
                  navigation.navigate("InspectionReport", { jobId: item.id })
                }
              >
                Open inspection report
              </Text>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F8FAFC", padding: 24 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  kicker: {
    color: "#245FF2",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1,
  },
  title: { color: "#0F172A", fontSize: 28, fontWeight: "800", marginTop: 8 },
  subtitle: { color: "#64748B", marginTop: 6 },
  list: { paddingTop: 24, paddingBottom: 24 },
  card: {
    backgroundColor: "#FFF",
    borderColor: "#E2E8F0",
    borderWidth: 1,
    borderRadius: 14,
    padding: 18,
    marginBottom: 12,
  },
  row: { flexDirection: "row", justifyContent: "space-between" },
  job: { color: "#0F172A", fontSize: 17, fontWeight: "800" },
  status: { color: "#245FF2", fontSize: 12, fontWeight: "700" },
  vehicle: { color: "#334155", fontSize: 15, marginTop: 14 },
  plate: { color: "#64748B", fontSize: 12, marginTop: 3 },
  complaint: { color: "#475569", fontSize: 13, marginTop: 12 },
  open: { color: "#245FF2", fontSize: 13, fontWeight: "700", marginTop: 16 },
  empty: { color: "#64748B", textAlign: "center", marginTop: 40 },
  error: { color: "#B91C1C", marginTop: 24 },
});
