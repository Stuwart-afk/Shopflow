import React from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import LoginScreen from "./src/screens/LoginScreen";
import CustomerShell from "./src/screens/CustomerShell";
import AddVehicleScreen from "./src/screens/AddVehicleScreen";
import EditVehicleScreen from "./src/screens/EditVehicleScreen";
import RegisterScreen from "./src/screens/RegisterScreen";
import BookServiceScreen from "./src/screens/BookServiceScreen";
import PickTimeScreen from "./src/screens/PickTimeScreen";
import BookingConfirmationScreen from "./src/screens/BookingConfirmationScreen";
import RepairTrackingScreen from "./src/screens/RepairTrackingScreen";
import EstimateReviewScreen from "./src/screens/EstimateReviewScreen";
import MechanicDashboardScreen from "./src/screens/MechanicDashboardScreen";
import InspectorDashboardScreen from "./src/screens/InspectorDashboardScreen";
import InspectionReportScreen from "./src/screens/InspectionReportScreen";
import QualityInspectionScreen from "./src/screens/QualityInspectionScreen";

const Stack = createNativeStackNavigator();

export default function App() {
  return (
    <NavigationContainer>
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
  );
}
