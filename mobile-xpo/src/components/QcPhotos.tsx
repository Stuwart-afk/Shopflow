import React, { useState } from "react";
import { Image, Modal, Pressable, View, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../api";
export default function QcPhotos({
  photos,
  job,
  check,
}: {
  photos?: { uri: string }[];
  job?: string;
  check?: string;
}) {
  const [loaded, set] = useState<{ uri: string }[]>(),
    [zoom, view] = useState(""),
    [error, fail] = useState(false);
  const insets = useSafeAreaInsets();
  if (!photos && !loaded && job && check)
    return (
      <Pressable
        style={{ paddingVertical: 12 }}
        onPress={() =>
          api
            .qcPhotos(job, check)
            .then(set)
            .catch(() => fail(true))
        }
      >
        <Text style={{ color: "#1753bb", fontWeight: "600" }}>
          {error ? "Retry photos" : "View failure photos"}
        </Text>
      </Pressable>
    );
  if (!(photos ?? loaded)?.length) return null;
  return (
    <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
      {(photos ?? loaded)?.map(({ uri }, i) => (
        <Pressable
          accessibilityLabel={"View evidence " + (i + 1)}
          key={i}
          onPress={() => view(uri)}
        >
          <Image
            source={{ uri }}
            style={{ width: 76, height: 62, borderRadius: 8 }}
          />
        </Pressable>
      ))}
      <Modal
        visible={!!zoom}
        animationType="fade"
        onRequestClose={() => view("")}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "#101f39",
            paddingTop: insets.top + 12,
            paddingBottom: insets.bottom + 12,
          }}
        >
          <Pressable onPress={() => view("")} style={{ padding: 17 }}>
            <Text style={{ color: "white", fontWeight: "700" }}>
              Close photo
            </Text>
          </Pressable>
          {!!zoom && (
            <Image
              source={{ uri: zoom }}
              style={{ flex: 1 }}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>
    </View>
  );
}
