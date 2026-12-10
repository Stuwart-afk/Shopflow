import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import HomeScreen from "./HomeScreen";
import VehiclesScreen from "./VehiclesScreen";
import BookingsScreen from "./BookingsScreen";
import CustomerUpdatesScreen from "./CustomerUpdatesScreen";
import ProfileScreen from "./ProfileScreen";
import { SF_COLORS, SF_FONTS } from "../theme";

// ── Bottom Tab Navigator ───────────────────────────────────────
const Tab = createBottomTabNavigator();

export default function CustomerShell() {
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 8);
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        tabBarIcon: ({ focused, color, size }) => {
          let iconName: any = "home";

          if (route.name === "Home") iconName = focused ? "home" : "home-outline";
          else if (route.name === "Bookings") iconName = focused ? "calendar" : "calendar-outline";
          else if (route.name === "Vehicles") iconName = focused ? "car" : "car-outline";
          else if (route.name === "Updates") iconName = focused ? "notifications" : "notifications-outline";
          else if (route.name === "Profile") iconName = focused ? "person" : "person-outline";

          return <Ionicons name={iconName} size={size} color={color} />;
        },
        tabBarActiveTintColor: SF_COLORS.blue,
        tabBarInactiveTintColor: SF_COLORS.muted,
        tabBarStyle: {
          height: 60 + bottomPad,
          borderTopWidth: 1,
          borderTopColor: SF_COLORS.border,
          backgroundColor: "#fff",
          paddingBottom: bottomPad,
          paddingTop: 8,
        },
        tabBarLabelStyle: {
          fontFamily: SF_FONTS.semibold,
          fontSize: 12,
          lineHeight: 16,
        },
        headerShown: false,
      })}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Bookings" component={BookingsScreen} />
      <Tab.Screen name="Vehicles" component={VehiclesScreen} />
      <Tab.Screen name="Updates" component={CustomerUpdatesScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  placeholder: {
    flex: 1,
    backgroundColor: SF_COLORS.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  placeholderText: {
    marginTop: 12,
    fontFamily: SF_FONTS.semibold,
    fontSize: 16,
    lineHeight: 24,
    color: SF_COLORS.muted,
  },
});
