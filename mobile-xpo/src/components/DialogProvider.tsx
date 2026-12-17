import React, { createContext, useCallback, useContext, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SF_COLORS, SF_FONTS, SF_TYPE } from "../theme";

type DialogTone = "info" | "success" | "warning" | "danger";

type AlertOptions = {
  title: string;
  message: string;
  tone?: DialogTone;
  buttonLabel?: string;
  onDismiss?: () => void;
};

type ConfirmOptions = {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: DialogTone;
  onConfirm: () => void | Promise<void>;
};

type DialogState =
  | ({ kind: "alert" } & AlertOptions)
  | ({ kind: "confirm" } & ConfirmOptions)
  | null;

type DialogContextValue = {
  alert: (options: AlertOptions) => void;
  confirm: (options: ConfirmOptions) => void;
};

const DialogContext = createContext<DialogContextValue | null>(null);

export function useDialog(): DialogContextValue {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    throw new Error("useDialog must be used inside DialogProvider");
  }
  return ctx;
}

export function DialogProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<DialogState>(null);
  const [busy, setBusy] = useState(false);

  const alert = useCallback((options: AlertOptions) => {
    setBusy(false);
    setState({ kind: "alert", ...options });
  }, []);

  const confirm = useCallback((options: ConfirmOptions) => {
    setBusy(false);
    setState({ kind: "confirm", ...options });
  }, []);

  const close = () => {
    if (busy) return;
    const current = state;
    setState(null);
    if (current?.kind === "alert" && current.onDismiss) {
      current.onDismiss();
    }
  };

  const handleConfirm = async () => {
    if (!state || state.kind !== "confirm" || busy) return;
    try {
      setBusy(true);
      await state.onConfirm();
      setState(null);
    } finally {
      setBusy(false);
    }
  };

  const tone: DialogTone = state?.tone ?? "info";
  const toneMeta =
    tone === "success"
      ? {
          icon: "checkmark-circle" as const,
          color: SF_COLORS.success,
          bg: SF_COLORS.successSoft,
          btn: SF_COLORS.success,
        }
      : tone === "danger"
        ? {
            icon: "alert-circle" as const,
            color: SF_COLORS.danger,
            bg: SF_COLORS.dangerSoft,
            btn: SF_COLORS.danger,
          }
        : tone === "warning"
          ? {
              icon: "warning" as const,
              color: SF_COLORS.warning,
              bg: SF_COLORS.warningSoft,
              btn: SF_COLORS.warning,
            }
          : {
              icon: "information-circle" as const,
              color: SF_COLORS.blue,
              bg: SF_COLORS.blueSoft,
              btn: SF_COLORS.blue,
            };

  return (
    <DialogContext.Provider value={{ alert, confirm }}>
      {children}
      <Modal
        visible={Boolean(state)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (state?.kind !== "confirm") close();
        }}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => {
            if (state?.kind !== "confirm") close();
          }}
        >
          <Pressable
            style={styles.card}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={[styles.iconWrap, { backgroundColor: toneMeta.bg }]}>
              <Ionicons name={toneMeta.icon} size={26} color={toneMeta.color} />
            </View>

            <Text style={styles.title}>{state?.title}</Text>
            <Text style={styles.message}>{state?.message}</Text>

            {state?.kind === "alert" ? (
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: toneMeta.btn }]}
                onPress={close}
              >
                <Text style={styles.primaryBtnText}>
                  {state.buttonLabel || "OK"}
                </Text>
              </TouchableOpacity>
            ) : state?.kind === "confirm" ? (
              <View style={styles.actionsRow}>
                <TouchableOpacity
                  disabled={busy}
                  style={[styles.cancelBtn, busy && styles.disabled]}
                  onPress={close}
                >
                  <Text style={styles.cancelBtnText}>
                    {state.cancelLabel || "Cancel"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={busy}
                  style={[
                    styles.confirmBtn,
                    { backgroundColor: toneMeta.btn },
                    busy && styles.disabled,
                  ]}
                  onPress={() => void handleConfirm()}
                >
                  {busy ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.primaryBtnText}>
                      {state.confirmLabel || "Confirm"}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </DialogContext.Provider>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(16, 29, 50, 0.56)",
    justifyContent: "center",
    padding: 24,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 22,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
  },
  iconWrap: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  title: {
    ...SF_TYPE.sectionTitle,
    color: SF_COLORS.text,
  },
  message: {
    ...SF_TYPE.secondary,
    color: SF_COLORS.muted,
    marginTop: 8,
  },
  actionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 22,
  },
  cancelBtn: {
    flex: 1,
    minWidth: 100,
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  cancelBtnText: {
    ...SF_TYPE.buttonSmall,
    color: SF_COLORS.text,
    textAlign: "center",
  },
  confirmBtn: {
    flex: 1,
    minWidth: 120,
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtn: {
    marginTop: 22,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: {
    ...SF_TYPE.buttonSmall,
    fontFamily: SF_FONTS.bold,
    color: "#FFFFFF",
    textAlign: "center",
  },
  disabled: {
    opacity: 0.55,
  },
});
