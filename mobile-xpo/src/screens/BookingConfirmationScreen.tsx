import { useSafeAreaInsets } from "react-native-safe-area-context";
import React from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Header } from "./BookServiceScreen";
import { SF_COLORS, SF_FONTS, SF_TYPE, statusMeta } from "../theme";

export default function BookingConfirmationScreen({ route, navigation }: any) {
  const insets = useSafeAreaInsets();
  const a = route.params?.appointment;
  const date = a ? new Date(a.start_at) : new Date();
  const status = a?.status || "requested";
  const meta = statusMeta(status);
  const isConfirmed = status === "confirmed";

  return (
    <View style={[styles.screen, {paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right}]}>
      <Header code="BOOKING STATUS" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <Text style={styles.title}>
          {isConfirmed ? "Appointment confirmed." : "Booking request sent."}
        </Text>
        <Text style={styles.subtitle}>
          {isConfirmed
            ? "Your workshop has confirmed this appointment."
            : "Waiting for a Service Advisor to review and confirm your slot."}
        </Text>

        <View
          style={[
            styles.statusBanner,
            {
              backgroundColor: isConfirmed
                ? SF_COLORS.successSoft
                : SF_COLORS.warningSoft,
            },
          ]}
        >
          <View
            style={[
              styles.iconCircle,
              {
                borderColor: isConfirmed
                  ? SF_COLORS.success
                  : SF_COLORS.warning,
              },
            ]}
          >
            <Ionicons
              name={isConfirmed ? "checkmark" : "time-outline"}
              size={26}
              color={isConfirmed ? SF_COLORS.success : SF_COLORS.warning}
            />
          </View>
          <Text style={styles.bannerTitle}>
            {isConfirmed
              ? `See you on ${date.toLocaleDateString("en-US", { timeZone:"Asia/Manila", weekday: "long" })}.`
              : `Requested for ${date.toLocaleDateString("en-US", { timeZone:"Asia/Manila",
                  weekday: "long",
                  month: "short",
                  day: "numeric",
                })}`}
          </Text>
          <View style={[styles.badge, { backgroundColor: "#FFFFFF" }]}>
            <Text style={[styles.badgeText, { color: meta.color }]}>
              {a?.id
                ? `AP-${a.id.slice(0, 8).toUpperCase()} · ${meta.label}`
                : meta.label}
            </Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Request summary</Text>
          <Row
            label="Requested date"
            value={date.toLocaleDateString("en-US", { timeZone:"Asia/Manila",
              weekday: "long",
              day: "numeric",
              month: "short",
              year: "numeric",
            })}
          />
          <Row
            label="Requested time"
            value={date.toLocaleTimeString("en-US", { timeZone:"Asia/Manila",
              hour: "numeric",
              minute: "2-digit",
            })}
          />
          <Row
            label="Service"
            value={a?.service?.name ?? "Selected service"}
          />
          {a?.notes ? <Row label="Notes" value={a.notes} /> : null}
          <View style={styles.vehicle}>
            <View style={styles.vehicleIcon}>
              <Ionicons name="car" size={20} color={SF_COLORS.blue} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.bold}>
                {a?.vehicle?.make} {a?.vehicle?.model}
              </Text>
              <Text style={styles.muted}>
                {a?.vehicle?.year} · {a?.vehicle?.plate_number}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.info}>
          <Ionicons
            name="information-circle-outline"
            size={18}
            color={SF_COLORS.blue}
          />
          <Text style={styles.infoText}>
            This booking is currently a request, not an approved repair. After check-in and inspection, any proposed repair estimate will be sent for your approval before work starts.
          </Text>
        </View>

        <TouchableOpacity
          style={styles.primary}
          onPress={() =>
            navigation.navigate("CustomerShell", { screen: "Bookings" })
          }
        >
          <Text style={styles.primaryText}>View my bookings →</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.secondary}
          onPress={() => navigation.navigate("CustomerShell")}
        >
          <Text style={styles.secondaryText}>Back to home</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={[styles.bold, { maxWidth: "60%", textAlign: "right" }]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SF_COLORS.bg },
  content: { padding: 22, paddingBottom: 76 },
  title: { ...SF_TYPE.screenTitle, color: SF_COLORS.text },
  subtitle: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginTop: 4 },
  statusBanner: {
    borderRadius: 16,
    alignItems: "center",
    padding: 22,
    marginTop: 16,
    marginBottom: 14,
  },
  iconCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  bannerTitle: {
    ...SF_TYPE.sectionTitle,
    color: SF_COLORS.text,
    marginTop: 14,
    textAlign: "center",
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginTop: 10,
  },
  badgeText: { ...SF_TYPE.badge },
  card: {
    backgroundColor: SF_COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 16,
  },
  cardTitle: {
    ...SF_TYPE.cardTitle,
    color: SF_COLORS.text,
    marginBottom: 12,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: 10,
    rowGap: 4,
    marginBottom: 10,
  },
  bold: {
    ...SF_TYPE.label,
    fontFamily: SF_FONTS.bold,
    color: SF_COLORS.text,
    flexShrink: 1,
    minWidth: 0,
  },
  muted: {
    ...SF_TYPE.secondary,
    color: SF_COLORS.muted,
    flexShrink: 1,
    minWidth: 0,
  },
  vehicle: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    marginTop: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: SF_COLORS.border,
  },
  vehicleIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: SF_COLORS.blueSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  info: {
    flexDirection: "row",
    gap: 8,
    alignItems: "flex-start",
    backgroundColor: SF_COLORS.blueSoft,
    borderRadius: 12,
    padding: 14,
    marginTop: 14,
  },
  infoText: {
    flex: 1,
    ...SF_TYPE.secondary,
    color: SF_COLORS.blue,
  },
  primary: {
    height: 50,
    borderRadius: 10,
    backgroundColor: SF_COLORS.blue,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 16,
  },
  primaryText: { color: "#fff", ...SF_TYPE.button },
  secondary: {
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    backgroundColor: SF_COLORS.card,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 10,
  },
  secondaryText: { color: SF_COLORS.text, ...SF_TYPE.buttonSmall },
});
