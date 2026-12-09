import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";

const TOKEN_KEY = "access_token";
const META_KEYS = ["user", "user_role", "user_name"] as const;

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: string;
};

export const authStorage = {
  async saveSession(token: string, user: SessionUser) {
    if (Platform.OS === "web") {
      await AsyncStorage.setItem(TOKEN_KEY, token);
    } else {
      await SecureStore.setItemAsync(TOKEN_KEY, token);
      await AsyncStorage.removeItem(TOKEN_KEY);
    }
    await AsyncStorage.multiSet([
      ["user", JSON.stringify(user)],
      ["user_role", user.role],
      ["user_name", user.name],
    ]);
  },

  async getToken(): Promise<string | null> {
    if (Platform.OS === "web") {
      return AsyncStorage.getItem(TOKEN_KEY);
    }
    const secure = await SecureStore.getItemAsync(TOKEN_KEY);
    if (secure) return secure;

    // Seamless migration for users already signed in via AsyncStorage
    const legacy = await AsyncStorage.getItem(TOKEN_KEY);
    if (legacy) {
      await SecureStore.setItemAsync(TOKEN_KEY, legacy);
      await AsyncStorage.removeItem(TOKEN_KEY);
      return legacy;
    }
    return null;
  },

  async saveUser(user: SessionUser) {
    await AsyncStorage.multiSet([
      ["user", JSON.stringify(user)],
      ["user_role", user.role],
      ["user_name", user.name],
    ]);
  },

  async clearSession() {
    if (Platform.OS !== "web") {
      await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => undefined);
    }
    await AsyncStorage.multiRemove([TOKEN_KEY, ...META_KEYS]);
  },
};
