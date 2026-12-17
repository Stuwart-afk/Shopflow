import { useEffect, useState } from "react";
import { View, Image, Text, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../api";
import { pickPhoto } from "../lib/pickPhoto";

type Vehicle = { id?: string; photo_version?: string | null };
export default function VehiclePhoto({
  vehicle,
  size = 50,
  wide = false,
  preview,
}: {
  vehicle?: Vehicle | null;
  size?: number;
  wide?: boolean;
  preview?: string | null;
}) {
  const id = vehicle?.id,
    version = vehicle?.photo_version;
  const [result, set] = useState<{
    id: string;
    version: string;
    uri: string;
  }>();
  useEffect(() => {
    if (!id || !version || preview !== undefined) return;
    let live = true;
    api
      .vehiclePhoto(id)
      .then((uri) => {
        if (live) set({ id, version, uri });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [id, version, preview]);
  const uri =
    preview !== undefined
      ? preview
      : result?.id === id && result?.version === version
        ? result?.uri
        : null;
  return (
    <View
      style={{
        backgroundColor: "#EDF3FF",
        height: wide ? 160 : size,
        width: wide ? "100%" : size,
        borderRadius: 14,
        overflow: "hidden",
        justifyContent: "center",
        alignItems: "center",
        marginBottom: wide ? 12 : 0,
      }}
    >
      {uri ? (
        <Image
          source={{ uri }}
          accessibilityLabel="Vehicle photo"
          style={{ width: "100%", height: "100%" }}
          resizeMode="cover"
        />
      ) : (
        <Ionicons
          name="car-sport"
          color="#245FF2"
          size={wide ? 60 : size * 0.55}
        />
      )}
    </View>
  );
}

export function VehiclePhotoEditor({
  vehicle,
  photo,
  change,
  disabled,
}: {
  vehicle?: Vehicle;
  photo?: string | null;
  change: (value: string | null | undefined) => void;
  disabled: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function select(camera: boolean) {
    setBusy(true);
    setError("");
    try {
      const uri = await pickPhoto(camera);
      if (uri) change(uri);
    } catch {
      setError(
        "Photo unavailable. Check camera permission or choose another photo.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ marginBottom: 16 }}>
      <Text style={{ fontWeight: "700", color: "#17284B", marginBottom: 10 }}>
        Vehicle photo (optional)
      </Text>
      <VehiclePhoto vehicle={vehicle} preview={photo} wide />
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {[
          "Camera",
          "Gallery",
          ...(photo || (vehicle?.photo_version && photo !== null)
            ? ["Remove"]
            : photo === null
              ? ["Undo"]
              : []),
        ].map((label) => (
          <TouchableOpacity
            key={label}
            disabled={busy || disabled}
            style={{
              padding: 13,
              minHeight: 46,
              borderRadius: 10,
              backgroundColor: "#E6EFFF",
            }}
            onPress={() =>
              label === "Remove"
                ? change(vehicle?.photo_version ? null : undefined)
                : label === "Undo"
                  ? change(undefined)
                  : select(label === "Camera")
            }
          >
            <Text style={{ color: "#164CB5", fontWeight: "600" }}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={{ fontSize: 12, color: "#576782", marginTop: 6 }}>
        Visible to you and workshop staff handling your vehicle.
      </Text>
      {!!error && <Text style={{ color: "#AD2424" }}>{error}</Text>}
    </View>
  );
}
