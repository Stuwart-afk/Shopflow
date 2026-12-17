import { useState } from "react";
import { Image, Text, View, TouchableOpacity } from "react-native";
import { api } from "../api";
import { SF_COLORS } from "../theme";

export type Finding = {
  number: number;
  photo_count: number;
  verification_note?: string;
  id: string;
  title: string;
  description: string;
  recommendation: string;
  severity: string;
  minutes: number;
  has_photo: boolean;
  revision_id?: string;
  blocking?: boolean;
  status?: string;
  review_note?: string;
};

export function RepairFinding({
  finding: f,
  jobId,
}: {
  finding: Finding;
  jobId: string;
}) {
  const [uri, setUri] = useState("");
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [lastIndex, setLastIndex] = useState(0);
  async function photo(index: number) {
    setLastIndex(index);
    setLoading(true);
    try {
      setUri(await api.findingPhoto(jobId, f.id, index));
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }
  return (
    <View
      style={{
        padding: 14,
        backgroundColor: "#F1F5FB",
        borderRadius: 14,
        gap: 6,
      }}
    >
      <Text style={{ fontWeight: "700", color: SF_COLORS.text }}>
        #{f.number} {f.title}
      </Text>
      <Text
        style={{
          color: f.severity === "critical" ? "#AD2424" : SF_COLORS.blue,
          fontWeight: "600",
        }}
      >
        {f.severity === "critical"
          ? "Safety-critical"
          : f.severity.toUpperCase()}
        {f.blocking ? " / Blocking" : ""}
        {f.status ? " / " + f.status.replace(/_/g, " ") : ""}
      </Text>
      <Text>{f.description}</Text>
      <Text>Recommended work: {f.recommendation}</Text>
      {f.minutes > 0 && <Text>Estimated extra time: {f.minutes} min</Text>}
      {!!f.review_note && <Text>Advisor: {f.review_note}</Text>}
      {!!f.verification_note && <Text>Inspector: {f.verification_note}</Text>}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
        {Array.from({ length: f.photo_count }, (_, i) => (
          <TouchableOpacity
            style={{ minHeight: 44, justifyContent: "center" }}
            key={i}
            onPress={() => photo(i)}
            disabled={loading}
          >
            <Text style={{ color: SF_COLORS.blue }}>Photo {i + 1}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {failed && (
        <TouchableOpacity
          onPress={() => void photo(lastIndex)}
          disabled={loading}
          style={{ paddingVertical: 6 }}
        >
          <Text style={{ color: "#B91C1C", fontWeight: "600" }}>
            Photo unavailable. Tap to retry.
          </Text>
        </TouchableOpacity>
      )}
      {!!uri && (
        <Image
          source={{ uri }}
          resizeMode="contain"
          style={{ width: "100%", height: 240 }}
          accessibilityLabel={f.title}
        />
      )}
    </View>
  );
}
