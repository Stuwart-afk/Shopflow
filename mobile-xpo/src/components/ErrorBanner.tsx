import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SF_COLORS, SF_TYPE } from "../theme";

export default function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  if (!message) return null;
  return (
    <View style={styles.box}>
      <View style={styles.row}>
        <Ionicons name="alert-circle-outline" size={18} color={SF_COLORS.danger} />
        <Text style={styles.text}>{message}</Text>
      </View>
      {onRetry ? (
        <TouchableOpacity onPress={onRetry} style={styles.btn}>
          <Text style={styles.btnText}>Tap to retry</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: SF_COLORS.dangerSoft,
    borderColor: "#FECACA",
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  text: {
    flex: 1,
    ...SF_TYPE.secondaryMedium,
    color: SF_COLORS.danger,
  },
  btn: {
    marginTop: 8,
    alignSelf: "flex-start",
  },
  btnText: {
    ...SF_TYPE.buttonSmall,
    color: SF_COLORS.blue,
  },
});
