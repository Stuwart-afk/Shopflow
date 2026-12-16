import Constants from "expo-constants";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "../api";
import { authStorage } from "./authStorage";
import type { NavigationContainerRefWithCurrent } from "@react-navigation/native";

const native =
  Platform.OS !== "web" && Constants.executionEnvironment !== "storeClient";
// Keep the dependency outside try blocks so Metro resolves it at bundle time.
// The native module itself is only loaded in builds with push support.
function loadNotifications() {
  return import("expo-notifications");
}

type Navigation = NavigationContainerRefWithCurrent<any>;
let opening = false;
export async function openPendingChat(nav: Navigation) {
  if (
    !native ||
    opening ||
    !nav.isReady() ||
    nav.getCurrentRoute()?.name === "Login"
  )
    return;
  opening = true;
  try {
    const notifications = await loadNotifications();
    const response = notifications.getLastNotificationResponse();
    const data = response?.notification.request.content.data;
    if (
      !data ||
      typeof data.chat_job_id !== "string" ||
      typeof data.chat_thread !== "string"
    )
      return;
    const user = JSON.parse((await AsyncStorage.getItem("user")) || "null");
    if (!user || !nav.isReady() || nav.getCurrentRoute()?.name === "Login")
      return;
    notifications.clearLastNotificationResponse();
    if (data.recipient !== user.id) return;
    nav.navigate("ChatNotification", {
      jobId: data.chat_job_id,
      thread: data.chat_thread,
    });
    if (typeof data.notificationId === "string")
      void api.markNotificationRead(data.notificationId).catch(() => undefined);
  } catch {
    /* The in-app inbox remains available without native push. */
  } finally {
    opening = false;
  }
}
export function observeChatTaps(nav: Navigation) {
  let disposed = false;
  let sub: { remove: () => void } | undefined;
  if (native)
    void loadNotifications()
      .then((n) => {
        if (disposed) return;
        sub = n.addNotificationResponseReceivedListener(
          () => void openPendingChat(nav),
        );
        void openPendingChat(nav);
      })
      .catch(() => undefined);
  return () => {
    disposed = true;
    sub?.remove();
  };
}
export async function enableChatPush(session: string) {
  if (!native) return;
  try {
    const n = await loadNotifications();
    if (Platform.OS === "android")
      await n.setNotificationChannelAsync("default", {
        name: "Workshop updates",
        importance: n.AndroidImportance.DEFAULT,
      });
    const permission = await n.requestPermissionsAsync();
    if (!permission.granted) return;
    const projectId =
      Constants.easConfig?.projectId ??
      Constants.expoConfig?.extra?.eas?.projectId;
    if (!projectId) return;
    const token = await n.getExpoPushTokenAsync({ projectId });
    if ((await authStorage.getToken()) === session)
      await api.registerPushToken(token.data);
  } catch {
    /* Build credentials or push connectivity may be unavailable. */
  }
}
