import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  AppState,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import type { NavigationContainerRefWithCurrent } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../api";
import { authStorage } from "../lib/authStorage";
import { SF_COLORS, SF_FONTS, SF_TYPE } from "../theme";

type NotificationItem = {
  chat_job_id?:string;chat_thread?:string;
  id: string;
  type?: string;
  message: string;
  read_at?: string | null;
};

const COOLDOWN_MS = 4500;
const POLL_MS = 5000;

function formatNotificationBadge(type?: string): string {
  const key = (type || "").toLowerCase();
  if (key.includes("appointment")) return "APPOINTMENT";
  if (key.includes("estimate")) return "ESTIMATE";
  if (key.includes("message") || key.includes("note")) return "MESSAGE";
  if (key.includes("quality") || key.includes("qc")) return "QUALITY CHECK";
  if (key.includes("delivered") || key.includes("pickup")) return "READY / RELEASE";
  if (key.includes("repair")) return "REPAIR UPDATE";
  return "WORKSHOP UPDATE";
}

export default function LiveNotificationBanner({
  navigationRef,
}: {
  navigationRef?: NavigationContainerRefWithCurrent<any>;
}) {
  const insets = useSafeAreaInsets();
  const [activeNotif, setActiveNotif] = useState<NotificationItem | null>(null);
  const [slideAnim] = useState(() => new Animated.Value(-120));
  const [opacityAnim] = useState(() => new Animated.Value(0));
  const [progressAnim] = useState(() => new Animated.Value(1));
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const initializedTokenRef = useRef<string | null>(null);
  const queueRef = useRef<NotificationItem[]>([]);
  const showingRef = useRef(false);

  const hideBanner = useCallback(
    (onDone?: () => void) => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: -120,
          duration: 220,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start(() => {
        showingRef.current = false;
        setActiveNotif(null);
        onDone?.();
      });
    },
    [opacityAnim, slideAnim],
  );

  const showNext = useCallback(function showNext() {
    if (showingRef.current || queueRef.current.length === 0) return;
    const next = queueRef.current.shift()!;
    showingRef.current = true;
    setActiveNotif(next);
    progressAnim.setValue(1);

    Animated.parallel([
      Animated.spring(slideAnim, {
        toValue: 0,
        useNativeDriver: true,
        tension: 65,
        friction: 10,
      }),
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
    ]).start();

    Animated.timing(progressAnim, {
      toValue: 0,
      duration: COOLDOWN_MS,
      useNativeDriver: false,
    }).start();

    timerRef.current = setTimeout(() => {
      hideBanner(() => {
        showNext();
      });
    }, COOLDOWN_MS);
  }, [hideBanner, opacityAnim, progressAnim, slideAnim]);

  useEffect(() => {
    let active = true;

    const poll = async () => {
      if (!active || AppState.currentState !== "active") return;
      try {
        const token = await authStorage.getToken();
        if (!token) {
          initializedTokenRef.current = null;
          seenIdsRef.current.clear();
          queueRef.current = [];
          return;
        }

        const list = await api.getNotifications();
        const items: NotificationItem[] = Array.isArray(list) ? list : [];

        if (initializedTokenRef.current !== token) {
          initializedTokenRef.current = token;
          seenIdsRef.current = new Set(items.map((n) => n.id));
          return;
        }

        const fresh = items.filter(
          (n) => !n.read_at && !seenIdsRef.current.has(n.id),
        );
        for (const item of items) {
          seenIdsRef.current.add(item.id);
        }
        if (fresh.length > 0) {
          queueRef.current.push(...fresh.slice(0, 3));
          showNext();
        }
      } catch {
        // Ignore transient background poll errors
      }
    };

    void poll();
    const interval = setInterval(() => void poll(), POLL_MS);
    const appSub = AppState.addEventListener("change", (state) => {
      if (state === "active") void poll();
    });

    return () => {
      active = false;
      clearInterval(interval);
      appSub.remove();
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [showNext]);

  const handleBannerPress = async (notif: NotificationItem) => {
    void api.markNotificationRead(notif.id).catch(() => undefined);
    hideBanner(() => showNext());
    if (!navigationRef?.isReady()) return;
    if(notif.chat_job_id&&notif.chat_thread){
      navigationRef.navigate("ChatNotification",{jobId:notif.chat_job_id,thread:notif.chat_thread})
      return
    }

    try {
      const role = await AsyncStorage.getItem("user_role");
      const type = (notif.type || "").toLowerCase();
      const jobMatch = /SF-\d{4}-\d+/i.exec(notif.message || "");
      const jobNumber = jobMatch?.[0]?.toUpperCase();

      if (role === "mechanic") {
        navigationRef.navigate("MechanicDashboard");
        return;
      }

      if (role === "vehicle_inspector") {
        if (jobNumber) {
          const jobs = await api.getAssignedInspectionJobs().catch(() => []);
          const found = (Array.isArray(jobs) ? jobs : []).find(
            (j: any) => String(j.job_number || "").toUpperCase() === jobNumber,
          );
          if (found) {
            if (
              type.includes("quality") ||
              ["completed_for_quality_check", "quality_check"].includes(found.status)
            ) {
              navigationRef.navigate("QualityInspection", { jobId: found.id });
              return;
            }
            navigationRef.navigate("InspectionReport", { jobId: found.id });
            return;
          }
        }
        navigationRef.navigate("InspectorDashboard");
        return;
      }

      if (role === "customer") {
        if (type.includes("appointment")) {
          navigationRef.navigate("CustomerShell", { screen: "Bookings" });
          return;
        }
        const jobs = await api.getRepairJobs().catch(() => []);
        const list = Array.isArray(jobs) ? jobs : [];
        const matched =
          (jobNumber &&
            list.find(
              (j: any) => String(j.job_number || "").toUpperCase() === jobNumber,
            )) ||
          list.find((j: any) => !["delivered", "cancelled"].includes(j.status)) ||
          list[0];
        if (matched) {
          if (type.includes("estimate") && (matched.status === "awaiting_approval" || matched.estimate?.status === "sent")) {
            navigationRef.navigate("EstimateReview", { jobId: matched.id });
            return;
          }
          navigationRef.navigate("RepairDetails", { jobId: matched.id });
          return;
        }
        navigationRef.navigate("CustomerShell", { screen: "Home" });
      }
    } catch {
      // Non-blocking fallback
    }
  };

  if (!activeNotif) return null;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        {
          top: Math.max(insets.top + 8, Platform.OS === "ios" ? 54 : 38),
          opacity: opacityAnim,
          transform: [{ translateY: slideAnim }],
        },
      ]}
    >
      <TouchableOpacity
        activeOpacity={0.92}
        onPress={() => void handleBannerPress(activeNotif)}
        style={styles.card}
      >
        <View style={styles.row}>
          <View style={styles.iconWrap}>
            <Ionicons name="notifications" size={18} color={SF_COLORS.blue} />
          </View>
          <View style={styles.copy}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                {formatNotificationBadge(activeNotif.type)}
              </Text>
            </View>
            <Text style={styles.message} numberOfLines={2}>
              {activeNotif.message}
            </Text>
          </View>
          <TouchableOpacity
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            onPress={() => hideBanner(() => showNext())}
          >
            <Ionicons name="close" size={18} color="#94A3B8" />
          </TouchableOpacity>
        </View>
        <View style={styles.track}>
          <Animated.View
            style={[
              styles.fill,
              {
                width: progressAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: ["0%", "100%"],
                }),
              },
            ]}
          />
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    top: Platform.OS === "ios" ? 54 : 38,
    left: 14,
    right: 14,
    zIndex: 9999,
  },
  card: {
    backgroundColor: "#0F172A",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#1E293B",
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#1E293B",
    alignItems: "center",
    justifyContent: "center",
  },
  copy: { flex: 1 },
  badge: {
    alignSelf: "flex-start",
    backgroundColor: "#1D4ED8",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    marginBottom: 4,
  },
  badgeText: {
    fontFamily: SF_FONTS.bold,
    fontSize: 9,
    letterSpacing: 0.8,
    color: "#FFFFFF",
  },
  message: {
    ...SF_TYPE.secondaryMedium,
    color: "#F8FAFC",
    fontSize: 13,
    lineHeight: 18,
  },
  track: {
    height: 3,
    backgroundColor: "#1E293B",
  },
  fill: {
    height: 3,
    backgroundColor: SF_COLORS.blue,
  },
});
