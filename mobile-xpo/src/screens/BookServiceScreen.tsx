import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../api";

export default function BookServiceScreen({ navigation }: any) {
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [vehicle, setVehicle] = useState<any>();
  const [service, setService] = useState<any>();
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const [vehiclesResult, servicesResult] = await Promise.all([
        api.getVehicles(),
        api.getServices(),
      ]);
      setVehicles(vehiclesResult);
      setVehicle(vehiclesResult[0]);
      setServices(servicesResult);
      setService(servicesResult[0]);
    } catch {
      setError(
        "We could not load vehicles and services. Check your connection and try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading)
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#245FF2" size="large" />
      </View>
    );

  return (
    <View style={styles.screen}>
      <Header code="CUSTOMER / C06" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>What can we help with?</Text>
        <Text style={styles.step}>BOOK A SERVICE / 01 OF 03</Text>
        {error ? (
          <View style={styles.error}>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity onPress={load}>
              <Text style={styles.retry}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Selected vehicle</Text>
          {vehicle ? (
            <View style={styles.vehicle}>
              <View style={styles.iconBox}>
                <Ionicons name="car" size={25} color="#245FF2" />
              </View>
              <View>
                <Text style={styles.name}>
                  {vehicle.make} {vehicle.model}
                </Text>
                <Text style={styles.muted}>
                  {vehicle.year} · {vehicle.plate_number}
                </Text>
              </View>
            </View>
          ) : (
            <Text style={styles.muted}>Add a vehicle first.</Text>
          )}
          <TouchableOpacity
            onPress={() =>
              vehicle
                ? setVehicle(
                    vehicles[(vehicles.indexOf(vehicle) + 1) % vehicles.length],
                  )
                : navigation.navigate("AddVehicle")
            }
          >
            <Text style={styles.link}>
              {vehicle ? "Change vehicle⌄" : "Add a vehicle →"}
            </Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.section}>Choose a service</Text>
        {services.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="construct-outline" size={34} color="#94A3B8" />
            <Text style={styles.emptyTitle}>No services are available</Text>
            <Text style={styles.muted}>
              The workshop has not published a bookable service yet.
            </Text>
          </View>
        ) : (
          services.map((item) => (
            <TouchableOpacity
              key={item.id}
              style={[
                styles.service,
                service?.id === item.id && styles.selected,
              ]}
              onPress={() => setService(item)}
            >
              <Ionicons name="construct-outline" size={24} color="#245FF2" />
              <View style={styles.serviceCopy}>
                <Text style={styles.name}>{item.name}</Text>
                <Text style={styles.muted}>
                  {item.description || "Automotive service and inspection."}
                </Text>
                <Text style={styles.duration}>
                  Estimated duration · {item.estimated_duration_minutes} min
                </Text>
              </View>
              <Ionicons
                name={
                  service?.id === item.id
                    ? "checkmark-circle"
                    : "ellipse-outline"
                }
                size={22}
                color={service?.id === item.id ? "#245FF2" : "#94A3B8"}
              />
            </TouchableOpacity>
          ))
        )}

        <Text style={styles.section}>Customer concerns (optional)</Text>
        <TextInput
          value={notes}
          onChangeText={setNotes}
          maxLength={1000}
          multiline
          placeholder="Describe symptoms or anything the advisor should know"
          placeholderTextColor="#94A3B8"
          style={styles.notesInput}
        />
        <Text style={styles.note}>
          The appointment reserves inspection time. Any recommended repair
          requires a separate estimate and your approval.
        </Text>
        <TouchableOpacity
          style={[styles.primary, (!vehicle || !service) && styles.disabled]}
          disabled={!vehicle || !service}
          onPress={() =>
            navigation.navigate("PickTime", {
              vehicle,
              service,
              notes: notes.trim(),
            })
          }
        >
          <Text style={styles.primaryText}>Continue to date & time →</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

export function Header({ code }: { code: string }) {
  return (
    <View style={styles.header}>
      <Ionicons name="construct-outline" size={25} color="#245FF2" />
      <Text style={styles.brand}>ShopFlow.</Text>
      <Text style={styles.code}>{code}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F8FC" },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F3F8FC",
  },
  header: {
    height: 76,
    backgroundColor: "#fff",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 24,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF2F7",
  },
  brand: { fontSize: 20, fontWeight: "700", color: "#17253C", marginLeft: 8 },
  code: {
    marginLeft: "auto",
    fontSize: 9,
    fontWeight: "700",
    color: "#64748B",
  },
  content: { padding: 22, paddingBottom: 38 },
  title: { fontSize: 26, fontWeight: "700", color: "#17253C" },
  step: { fontSize: 11, color: "#64748B", marginTop: 2, marginBottom: 14 },
  error: {
    backgroundColor: "#FEF2F2",
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  errorText: { color: "#B91C1C", fontSize: 12 },
  retry: { color: "#245FF2", fontSize: 12, fontWeight: "700", marginTop: 7 },
  empty: {
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E1E7EF",
    padding: 24,
  },
  emptyTitle: {
    color: "#17253C",
    fontSize: 15,
    fontWeight: "700",
    marginTop: 9,
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E1E7EF",
    padding: 14,
  },
  cardTitle: {
    fontWeight: "700",
    color: "#17253C",
    fontSize: 15,
    marginBottom: 12,
  },
  vehicle: { flexDirection: "row", alignItems: "center" },
  iconBox: {
    width: 46,
    height: 46,
    borderRadius: 10,
    backgroundColor: "#EAF0FF",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  name: { fontWeight: "700", fontSize: 14, color: "#17253C" },
  muted: { color: "#64748B", fontSize: 11, marginTop: 4 },
  link: { color: "#245FF2", fontSize: 11, marginTop: 12 },
  section: {
    fontSize: 16,
    fontWeight: "700",
    color: "#17253C",
    marginTop: 16,
    marginBottom: 10,
  },
  service: {
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E1E7EF",
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
  },
  selected: { borderColor: "#245FF2", backgroundColor: "#F2F6FF" },
  serviceCopy: { flex: 1, marginHorizontal: 12 },
  duration: { fontSize: 11, color: "#245FF2", fontWeight: "700", marginTop: 7 },
  notesInput: {
    backgroundColor: "#fff",
    borderColor: "#E1E7EF",
    borderRadius: 10,
    borderWidth: 1,
    color: "#17253C",
    minHeight: 80,
    padding: 12,
    textAlignVertical: "top",
  },
  note: { fontSize: 11, color: "#64748B", lineHeight: 16, marginVertical: 8 },
  primary: {
    backgroundColor: "#245FF2",
    height: 48,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  primaryText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  disabled: { opacity: 0.5 },
});
