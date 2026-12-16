import { useSafeAreaInsets } from "react-native-safe-area-context";
import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../api";
import { formatPeso, SF_COLORS, SF_FONTS, SF_TYPE } from "../theme";

export default function BookServiceScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [vehicle, setVehicle] = useState<any>();
  const [vehiclePickerOpen, setVehiclePickerOpen] = useState(false);
  const [selected, setSelected] = useState<any[]>([]);
  const [categoryId, setCategoryId] = useState("all");
  const [serviceSearch, setServiceSearch] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(6);
  const [notes, setNotes] = useState("");
  const [showGuidance, setShowGuidance] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (keepSelections = false) => {
    if (!keepSelections) {
      setLoading(true);
    }
    setError("");
    try {
      const [v, s, c] = await Promise.all([
        api.getVehicles(),
        api.getServices(),
        api.getServiceCategories(),
      ]);
      const nextVehicles = Array.isArray(v) ? v : [];
      setVehicles(nextVehicles);
      setVehicle((prev: any) => {
        if (prev && nextVehicles.some((item: any) => item.id === prev.id)) {
          return nextVehicles.find((item: any) => item.id === prev.id);
        }
        return nextVehicles[0];
      });
      setServices(Array.isArray(s) ? s : []);
      setCategories(Array.isArray(c) ? c : []);
    } catch {
      setError(
        "We could not load the catalog. Check your connection and try again.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load(services.length > 0);
    }, [load, services.length]),
  );

  const visible = useMemo(() => {
    const query = serviceSearch.trim().toLowerCase();
    return services.filter((s) => {
      const matchesCategory =
        categoryId === "all" ||
        s.category_id === categoryId ||
        s.category?.id === categoryId;
      if (!matchesCategory) return false;
      if (!query) return true;
      return `${s.name || ""} ${s.description || ""}`
        .toLowerCase()
        .includes(query);
    });
  }, [services, categoryId, serviceSearch]);
  const pagedServices = useMemo(
    () => visible.slice(0, visibleLimit),
    [visible, visibleLimit],
  );
  const totalMinutes = selected.reduce(
    (n, s) => n + Number(s.estimated_duration_minutes || 0),
    0,
  );
  const totalPrice = selected.reduce(
    (n, s) => n + Number(s.labor_price ?? s.price ?? 0),
    0,
  );
  const toggle = (item: any) =>
    setSelected((old) =>
      old.some((s) => s.id === item.id)
        ? old.filter((s) => s.id !== item.id)
        : [...old, item],
    );

  const scrollToConcerns = () => {
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 180);
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={SF_COLORS.blue} size="large" />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.screen, {paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right}]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 12 : 0}
    >
      <Header code="BOOK SERVICE" />
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <Text style={styles.title}>What can we help with?</Text>
        <Text style={styles.step}>BOOK A SERVICE / 01 OF 03</Text>

        {error ? (
          <View style={styles.error}>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity onPress={() => void load(false)}>
              <Text style={styles.retry}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Selected vehicle</Text>
          {vehicle ? (
            <TouchableOpacity
              style={styles.vehicleDropdown}
              activeOpacity={0.75}
              onPress={() => setVehiclePickerOpen(true)}
            >
              <View style={styles.iconBox}>
                <Ionicons name="car" size={24} color={SF_COLORS.blue} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>
                  {vehicle.make} {vehicle.model}
                </Text>
                <Text style={styles.muted}>
                  {vehicle.year} · {vehicle.plate_number || "No plate recorded"}
                </Text>
              </View>
              <View style={styles.dropdownPill}>
                <Text style={styles.dropdownPillText}>Change</Text>
                <Ionicons
                  name="chevron-down"
                  size={16}
                  color={SF_COLORS.blue}
                />
              </View>
            </TouchableOpacity>
          ) : (
            <View>
              <Text style={styles.muted}>Add a vehicle first.</Text>
              <TouchableOpacity
                onPress={() => navigation.navigate("AddVehicle")}
              >
                <Text style={styles.link}>Add a vehicle →</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        <TouchableOpacity
          style={styles.guidance}
          onPress={() => setShowGuidance(!showGuidance)}
        >
          <Ionicons
            name="help-circle-outline"
            size={22}
            color={SF_COLORS.blue}
          />
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={styles.name}>Not sure what service you need?</Text>
            <Text style={styles.muted}>
              Tell us what you noticed and an advisor can guide you.
            </Text>
          </View>
          <Ionicons
            name={showGuidance ? "chevron-up" : "chevron-down"}
            size={18}
            color={SF_COLORS.muted}
          />
        </TouchableOpacity>

        {showGuidance ? (
          <View style={styles.guidanceBox}>
            <Text style={styles.muted}>
              Choose a concern to share with the workshop. This does not
              diagnose your vehicle or approve repairs.
            </Text>
            <View style={styles.chips}>
              {[
                "Warning light",
                "Unusual noise",
                "Vibration",
                "Routine maintenance",
              ].map((x) => (
                <TouchableOpacity
                  key={x}
                  style={styles.chip}
                  onPress={() => setNotes((n) => (n ? `${n}; ${x}` : x))}
                >
                  <Text style={styles.chipText}>{x}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ) : null}

        <View style={styles.sectionHeader}>
          <Text style={styles.section}>Browse services</Text>
          <Text style={styles.countText}>
            Showing {pagedServices.length} of {visible.length}
          </Text>
        </View>
        <View style={styles.searchWrap}>
          <Ionicons name="search-outline" size={17} color={SF_COLORS.muted} />
          <TextInput
            value={serviceSearch}
            onChangeText={(text) => {
              setServiceSearch(text);
              setVisibleLimit(6);
            }}
            placeholder="Search services (e.g. oil, brake, tune-up)..."
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
          />
          {serviceSearch ? (
            <TouchableOpacity
              onPress={() => {
                setServiceSearch("");
                setVisibleLimit(6);
              }}
            >
              <Ionicons name="close-circle" size={17} color="#94A3B8" />
            </TouchableOpacity>
          ) : null}
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginBottom: 10 }}
        >
          <TouchableOpacity
            style={[styles.filter, categoryId === "all" && styles.filterActive]}
            onPress={() => {
              setCategoryId("all");
              setVisibleLimit(6);
            }}
          >
            <Text
              style={
                categoryId === "all"
                  ? styles.filterTextActive
                  : styles.filterText
              }
            >
              All
            </Text>
          </TouchableOpacity>
          {categories.map((c) => (
            <TouchableOpacity
              key={c.id}
              style={[
                styles.filter,
                categoryId === c.id && styles.filterActive,
              ]}
              onPress={() => {
                setCategoryId(c.id);
                setVisibleLimit(6);
              }}
            >
              <Text
                style={
                  categoryId === c.id
                    ? styles.filterTextActive
                    : styles.filterText
                }
              >
                {c.name}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {pagedServices.length === 0 ? (
          <View style={styles.emptyServices}>
            <Text style={styles.muted}>
              No services match &quot;{serviceSearch}&quot;.
            </Text>
          </View>
        ) : null}

        {pagedServices.map((item) => {
          const on = selected.some((s) => s.id === item.id);
          return (
            <TouchableOpacity
              key={item.id}
              style={[styles.service, on && styles.selected]}
              onPress={() => toggle(item)}
            >
              <Ionicons
                name="construct-outline"
                size={23}
                color={SF_COLORS.blue}
              />
              <View style={styles.serviceCopy}>
                <Text style={styles.name}>{item.name}</Text>
                <Text style={styles.muted}>
                  {item.description || "Automotive service and inspection."}
                </Text>
                <Text style={styles.duration}>
                  {item.estimated_duration_minutes} min · Catalog labor{" "}
                  {formatPeso(item.labor_price ?? item.price ?? 0)}
                </Text>
              </View>
              <Ionicons
                name={on ? "checkmark-circle" : "ellipse-outline"}
                size={22}
                color={on ? SF_COLORS.blue : "#94A3B8"}
              />
            </TouchableOpacity>
          );
        })}

        {visible.length > pagedServices.length ? (
          <TouchableOpacity
            style={styles.showMoreBtn}
            onPress={() => setVisibleLimit((n) => n + 6)}
          >
            <Text style={styles.showMoreText}>
              Show more ({visible.length - pagedServices.length} remaining)
            </Text>
          </TouchableOpacity>
        ) : visible.length > 6 ? (
          <TouchableOpacity
            style={styles.showMoreBtn}
            onPress={() => setVisibleLimit(6)}
          >
            <Text style={styles.showMoreText}>Show fewer services</Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.review}>
          <Text style={styles.cardTitle}>Review selected services</Text>
          {selected.length ? (
            selected.map((s) => (
              <Text key={s.id} style={styles.muted}>
                ✓ {s.name}
              </Text>
            ))
          ) : (
            <Text style={styles.muted}>
              Select one or more services to continue.
            </Text>
          )}
          <Text style={styles.summary}>
            {selected.length} service{selected.length === 1 ? "" : "s"} ·{" "}
            {totalMinutes} min · Catalog labor {formatPeso(totalPrice)}
          </Text>
        </View>

        <Text style={styles.section}>Customer concerns (optional)</Text>
        <TextInput
          value={notes}
          onChangeText={setNotes}
          onFocus={scrollToConcerns}
          onContentSizeChange={scrollToConcerns}
          maxLength={1000}
          multiline
          placeholder="Describe symptoms or anything the advisor should know"
          placeholderTextColor="#94A3B8"
          style={styles.notesInput}
        />
        <Text style={styles.note}>
          Your selections are booking requests. Final recommendations and prices
          may change after inspection. Approved repairs still require a separate
          estimate and your approval.
        </Text>

        <TouchableOpacity
          style={[
            styles.primary,
            (!vehicle || !selected.length) && styles.disabled,
          ]}
          disabled={!vehicle || !selected.length}
          onPress={() =>
            navigation.navigate("PickTime", {
              vehicle,
              service: selected[0],
              services: selected,
              service_ids: selected.map((s) => s.id),
              notes: notes.trim(),
            })
          }
        >
          <Text style={styles.primaryText}>Continue to date & time →</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal
        visible={vehiclePickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setVehiclePickerOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setVehiclePickerOpen(false)}
        >
          <Pressable
            style={styles.modalCard}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select a vehicle</Text>
              <TouchableOpacity
                onPress={() => setVehiclePickerOpen(false)}
                accessibilityLabel="Close vehicle selector"
              >
                <Ionicons name="close" size={22} color={SF_COLORS.muted} />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSubtitle}>
              Choose which registered vehicle this booking is for.
            </Text>

            <ScrollView style={styles.modalList}>
              {vehicles.map((item) => {
                const isSelected = vehicle?.id === item.id;
                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[
                      styles.modalOption,
                      isSelected && styles.modalOptionActive,
                    ]}
                    onPress={() => {
                      setVehicle(item);
                      setVehiclePickerOpen(false);
                    }}
                  >
                    <View style={styles.modalIconBox}>
                      <Ionicons
                        name="car-sport"
                        size={20}
                        color={SF_COLORS.blue}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name}>
                        {item.make} {item.model}
                      </Text>
                      <Text style={styles.muted}>
                        {item.year} ·{" "}
                        {item.plate_number || "No plate recorded"}
                      </Text>
                    </View>
                    <Ionicons
                      name={
                        isSelected ? "checkmark-circle" : "ellipse-outline"
                      }
                      size={22}
                      color={isSelected ? SF_COLORS.blue : "#94A3B8"}
                    />
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <TouchableOpacity
              style={styles.modalAddBtn}
              onPress={() => {
                setVehiclePickerOpen(false);
                navigation.navigate("AddVehicle");
              }}
            >
              <Ionicons
                name="add-circle-outline"
                size={20}
                color={SF_COLORS.blue}
              />
              <Text style={styles.modalAddText}>Add another vehicle</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

export function Header({ code }: { code: string }) {
  const { top } = useSafeAreaInsets();
  return (
    <View style={[styles.header, {paddingTop: top + 10, minHeight: top + 56}]}>
      <Image
        source={require("../../assets/icon.png")}
        style={{ width: 26, height: 26, borderRadius: 7 }}
      />
      <Text style={styles.brand}>ShopFlow</Text>
      <Text style={styles.code}>{code}</Text>
    </View>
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
  header: {
    paddingBottom: 10,
    backgroundColor: "#fff",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF2F7",
  },
  brand: {
    fontFamily: SF_FONTS.bold,
    fontSize: 21,
    lineHeight: 28,
    color: SF_COLORS.text,
    marginLeft: 8,
  },
  code: { marginLeft: "auto", paddingLeft: 8, flexShrink: 1, textAlign: "right", ...SF_TYPE.kicker, color: SF_COLORS.muted },
  content: { padding: 22, paddingBottom: 56 },
  title: { ...SF_TYPE.screenTitle, color: SF_COLORS.text },
  step: {
    ...SF_TYPE.kicker,
    color: SF_COLORS.muted,
    marginTop: 4,
    marginBottom: 14,
  },
  error: {
    backgroundColor: "#FEF2F2",
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  errorText: { color: "#B91C1C", ...SF_TYPE.secondaryMedium },
  retry: { color: "#245FF2", ...SF_TYPE.buttonSmall, marginTop: 7 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 16,
  },
  cardTitle: {
    ...SF_TYPE.cardTitle,
    color: SF_COLORS.text,
    marginBottom: 10,
  },
  vehicleDropdown: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    borderRadius: 12,
    padding: 12,
    gap: 12,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: "#EAF0FF",
    alignItems: "center",
    justifyContent: "center",
  },
  dropdownPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#EAF0FF",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  dropdownPillText: { ...SF_TYPE.buttonSmall, fontSize: 13, color: SF_COLORS.blue },
  name: { ...SF_TYPE.bodySemiBold, color: SF_COLORS.text },
  muted: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginTop: 3 },
  link: { color: "#245FF2", ...SF_TYPE.label, marginTop: 12 },
  guidance: {
    backgroundColor: "#EEF4FF",
    borderRadius: 12,
    padding: 14,
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
  },
  guidanceBox: {
    backgroundColor: "#fff",
    padding: 14,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  chip: {
    borderWidth: 1,
    borderColor: "#B9CCFF",
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipText: { color: "#245FF2", ...SF_TYPE.buttonSmall, fontSize: 13 },
  section: {
    ...SF_TYPE.sectionTitle,
    color: SF_COLORS.text,
    marginTop: 18,
    marginBottom: 10,
  },
  filter: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#D7DFEA",
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 8,
    backgroundColor: "#fff",
  },
  filterActive: { backgroundColor: "#245FF2", borderColor: "#245FF2" },
  filterText: { ...SF_TYPE.label, fontSize: 13.5, color: SF_COLORS.muted },
  filterTextActive: {
    ...SF_TYPE.label,
    fontSize: 13.5,
    fontFamily: SF_FONTS.bold,
    color: "#fff",
  },
  service: {
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
  },
  selected: { borderColor: "#245FF2", backgroundColor: "#F2F6FF" },
  serviceCopy: { flex: 1, marginHorizontal: 12 },
  duration: {
    ...SF_TYPE.caption,
    fontFamily: SF_FONTS.bold,
    color: "#245FF2",
    marginTop: 7,
  },
  review: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "#D7DFEA",
  },
  summary: {
    ...SF_TYPE.label,
    fontFamily: SF_FONTS.bold,
    color: SF_COLORS.text,
    marginTop: 10,
  },
  notesInput: {
    backgroundColor: "#fff",
    borderColor: SF_COLORS.border,
    borderRadius: 10,
    borderWidth: 1,
    color: SF_COLORS.text,
    ...SF_TYPE.input,
    minHeight: 96,
    padding: 13,
    textAlignVertical: "top",
  },
  note: { ...SF_TYPE.caption, color: SF_COLORS.muted, marginVertical: 10 },
  primary: {
    backgroundColor: "#245FF2",
    height: 50,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  primaryText: { color: "#fff", ...SF_TYPE.button },
  disabled: { opacity: 0.5 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(16, 29, 50, 0.52)",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 20,
    maxHeight: "75%",
    borderWidth: 1,
    borderColor: SF_COLORS.border,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  modalTitle: { ...SF_TYPE.sectionTitle, color: SF_COLORS.text },
  modalSubtitle: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginTop: 4 },
  modalList: { marginTop: 14, maxHeight: 300 },
  modalOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    backgroundColor: "#FFFFFF",
  },
  modalOptionActive: {
    borderColor: SF_COLORS.blue,
    backgroundColor: "#F2F6FF",
  },
  modalIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: SF_COLORS.blueSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  modalAddBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: SF_COLORS.border,
    paddingTop: 14,
    marginTop: 4,
  },
  modalAddText: { ...SF_TYPE.buttonSmall, color: SF_COLORS.blue },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 18,
    marginBottom: 8,
  },
  countText: {
    ...SF_TYPE.secondary,
    color: SF_COLORS.muted,
    fontSize: 12,
  },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    ...SF_TYPE.body,
    fontSize: 14,
    color: SF_COLORS.text,
    paddingVertical: 0,
  },
  emptyServices: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 16,
    marginBottom: 10,
  },
  showMoreBtn: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#BFDBFE",
    backgroundColor: "#EFF6FF",
    paddingVertical: 11,
    marginBottom: 10,
  },
  showMoreText: {
    ...SF_TYPE.buttonSmall,
    color: SF_COLORS.blue,
  },
});
