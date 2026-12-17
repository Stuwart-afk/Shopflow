import {
  Modal,
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { names, basics, extra, type Fields } from "./catalog";
type RecordInfo = Fields & {
  name?: string;
  phone?: string;
  email?: string;
  plate_number?: string;
  year?: number;
  odometer?: number;
};
export function InformationModal({
  data,
  vehicle,
  close,
  edit,
}: {
  data: RecordInfo;
  vehicle?: boolean;
  close: () => void;
  edit: () => void;
}) {
  const inset = useSafeAreaInsets();
  const fields = (labels: Record<string, string>) =>
    Object.entries(labels).map(([key, label]) => {
      const value = data[key as keyof RecordInfo];
      return (
        <View style={s.row} key={key}>
          <Text style={s.label}>
            {label.replace(" *", "").replace(" (optional)", "")}
          </Text>
          <Text selectable style={s.value}>
            {value === 0 ? 0 : value || "Not provided"}
          </Text>
        </View>
      );
    });
  return (
    <Modal
      transparent
      animationType="fade"
      onRequestClose={close}
      statusBarTranslucent
    >
      <View
        style={[
          s.overlay,
          { paddingTop: inset.top + 16, paddingBottom: inset.bottom + 16 },
        ]}
      >
        <View style={s.card}>
          <Text style={s.title}>
            {vehicle ? "Vehicle" : "Customer"} information
          </Text>
          <ScrollView showsVerticalScrollIndicator={false} style={{ flexShrink: 1 }}>
            <Text style={s.hero}>
              {vehicle
                ? [data.year, data.make, data.model].join(" ")
                : data.name}
            </Text>
            {vehicle ? (
              <>
                {fields({
                  plate_number: "Plate number",
                  make: "Make",
                  model: "Model",
                  year: "Year",
                  ...basics,
                  odometer: "Initial odometer (km)",
                })}
                <Text style={s.section}>Specifications</Text>
                {fields(extra)}
              </>
            ) : (
              fields({ ...names, email: "Email", phone: "Phone" })
            )}
          </ScrollView>
          <View style={s.actions}>
            <Pressable
              accessibilityRole="button"
              onPress={close}
              style={s.button}
            >
              <Text style={s.value}>Done</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={edit}
              style={[s.button, { backgroundColor: "#245FF2" }]}
            >
              <Text style={{ color: "white", fontWeight: "700" }}>
                {vehicle ? "Edit vehicle" : "Edit profile"}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "#0b1b35aa",
    paddingHorizontal: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  card: {
    width: "100%",
    maxWidth: 500,
    maxHeight: "100%",
    backgroundColor: "white",
    borderRadius: 22,
    padding: 18,
  },
  title: {
    color: "#0f172a",
    fontSize: 20,
    fontWeight: "700",
    marginBottom: 14,
  },
  hero: {
    backgroundColor: "#eff5ff",
    borderRadius: 12,
    padding: 14,
    fontSize: 17,
    fontWeight: "700",
    color: "#1746ab",
    marginBottom: 6,
  },
  row: {
    borderBottomWidth: 1,
    borderColor: "#e2e8f0",
    paddingVertical: 10,
    gap: 4,
  },
  label: { color: "#52637a", fontSize: 13 },
  value: { fontSize: 15, fontWeight: "600", color: "#0f172a" },
  section: { fontSize: 15, fontWeight: "700", color: "#245FF2", marginTop: 18 },
  actions: { flexDirection: "row", gap: 10, marginTop: 14 },
  button: {
    flex: 1,
    minHeight: 48,
    padding: 8,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: "#f1f5f9",
  },
});
