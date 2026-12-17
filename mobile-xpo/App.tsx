import {openPendingChat,observeChatTaps} from "./src/lib/chatNotifications";
import React, { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { useFonts } from "expo-font";
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from "@expo-google-fonts/plus-jakarta-sans";
import {
  JetBrainsMono_500Medium,
  JetBrainsMono_700Bold,
} from "@expo-google-fonts/jetbrains-mono";
import {
  NavigationContainer,
  createNavigationContainerRef,
} from "@react-navigation/native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { setSessionExpiredHandler } from "./src/api";
import { SF_COLORS } from "./src/theme";
import { DialogProvider } from "./src/components/DialogProvider";
import LiveNotificationBanner from "./src/components/LiveNotificationBanner";
import LoginScreen from "./src/screens/LoginScreen";
import CustomerShell from "./src/screens/CustomerShell";
import AddVehicleScreen from "./src/screens/AddVehicleScreen";
import EditVehicleScreen from "./src/screens/EditVehicleScreen";
import RegisterScreen from "./src/screens/RegisterScreen";
import BookServiceScreen from "./src/screens/BookServiceScreen";
import PickTimeScreen from "./src/screens/PickTimeScreen";
import BookingConfirmationScreen from "./src/screens/BookingConfirmationScreen";
import { ChatNotificationScreen } from "./src/components/JobChat";
import RepairDetailsScreen from "./src/screens/RepairDetailsScreen";
import ServiceReceiptScreen from "./src/screens/ServiceReceiptScreen";
import RepairTrackingScreen from "./src/screens/RepairTrackingScreen";
import EstimateReviewScreen from "./src/screens/EstimateReviewScreen";
import MechanicDashboardScreen from "./src/screens/MechanicDashboardScreen";
import InspectorDashboardScreen from "./src/screens/InspectorDashboardScreen";
import InspectionReportScreen from "./src/screens/InspectionReportScreen";
import QualityInspectionScreen from "./src/screens/QualityInspectionScreen";

const Stack = createNativeStackNavigator();
const navigationRef = createNavigationContainerRef<any>();

export default function App() {
  useEffect(()=>observeChatTaps(navigationRef),[]);
  useEffect(() => {
    setSessionExpiredHandler(() => {
      if (navigationRef.isReady()) {
        navigationRef.reset({
          index: 0,
          routes: [{ name: "Login", params: { expired: true } }],
        });
      }
    });
    return () => setSessionExpiredHandler(null);
  }, []);
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    JetBrainsMono_500Medium,
    JetBrainsMono_700Bold,
  });

  if (!fontsLoaded && !fontError) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
          backgroundColor: SF_COLORS.bg,
        }}
      >
        <ActivityIndicator size="large" color={SF_COLORS.blue} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <DialogProvider>
        <LiveNotificationBanner navigationRef={navigationRef} />
        <NavigationContainer ref={navigationRef} onStateChange={()=>void openPendingChat(navigationRef)}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="CustomerShell" component={CustomerShell} />
        <Stack.Screen name="AddVehicle" component={AddVehicleScreen} />
        <Stack.Screen name="EditVehicle" component={EditVehicleScreen} />
        <Stack.Screen name="Register" component={RegisterScreen} />
        <Stack.Screen name="BookService" component={BookServiceScreen} />
        <Stack.Screen name="PickTime" component={PickTimeScreen} />
        <Stack.Screen
          name="BookingConfirmation"
          component={BookingConfirmationScreen}
        />
        <Stack.Screen name="ChatNotification" component={ChatNotificationScreen} />
        <Stack.Screen name="RepairDetails" component={RepairDetailsScreen} />
        <Stack.Screen name="ServiceReceipt" component={ServiceReceiptScreen} />
        <Stack.Screen name="RepairTracking" component={RepairTrackingScreen} />
        <Stack.Screen name="EstimateReview" component={EstimateReviewScreen} />
        <Stack.Screen
          name="MechanicDashboard"
          component={MechanicDashboardScreen}
        />
        <Stack.Screen
          name="InspectorDashboard"
          component={InspectorDashboardScreen}
        />
        <Stack.Screen
          name="InspectionReport"
          component={InspectionReportScreen}
        />
        <Stack.Screen
          name="QualityInspection"
          component={QualityInspectionScreen}
        />
      </Stack.Navigator>
    </NavigationContainer>
    </DialogProvider>
    </SafeAreaProvider>
  );
}
