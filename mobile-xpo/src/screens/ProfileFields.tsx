import { useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet } from "react-native";
import { names, basics, extra, choices, type Fields } from "./catalog";
export function pickFields(source: Fields, car = false): Fields {
  return Object.fromEntries(
    Object.keys(car ? { make: "", model: "", ...basics, ...extra } : names).map(
      (k) => [k, source?.[k as keyof Fields] ?? ""],
    ),
  );
}
export function ProfileFields({
  car,
  data,
  set,
}: {
  car?: boolean;
  data: Fields;
  set: (v: Fields) => void;
}) {
  const [open, toggle] = useState(false);
  const [active, focus] = useState("");
  function group(labels: Record<string, string>) {
    return Object.entries(labels).map(([key, label]) => {
      const k = key as keyof Fields;
      const value = data[k] || "";
      const list = choices(k, data.make);
      const fixed = ["vehicle_type", "fuel_type", "transmission"].includes(k);
      const change = (v: string) =>
        set({
          ...data,
          [k]: v,
          ...(k === "make" && v !== value ? { model: "" } : {}),
        });
      const matches = list?.filter((v) =>
        v.toLowerCase().includes(value.toLowerCase()),
      );
      return (
        <View key={k} style={{ marginBottom: 15 }}>
          <Text style={s.label}>
            {label}
            {car && !(k in extra) ? " *" : ""}
          </Text>
          {fixed ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={label}
              style={s.box}
              onPress={() => focus(active === k ? "" : k)}
            >
              <Text style={s.text}>{value || "Select"} ▾</Text>
            </Pressable>
          ) : (
            <TextInput
              accessibilityLabel={label}
              style={[s.box, s.text, active === k && s.selected]}
              placeholderTextColor="#64748B"
              placeholder={
                list
                  ? "Search or type another value"
                  : k === "suffix"
                    ? "Jr., Sr., III"
                    : ""
              }
              value={value}
              onFocus={() => focus(k)}
              onChangeText={(v) => {
                change(v);
                focus(k);
              }}
              maxLength={
                k === "address" ? 240 : k === "make" || k === "model" ? 80 : 60
              }
              autoCapitalize={k.endsWith("number") ? "characters" : "words"}
            />
          )}
          {active === k && list && (
            <View style={s.wrap}>
              {(fixed ? list : matches.slice(0, 8)).map((v) => (
                <Pressable
                  key={v}
                  style={[s.pill, value === v && s.selected]}
                  onPress={() => {
                    change(v);
                    focus("");
                  }}
                >
                  <Text style={s.link}>{v}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      );
    });
  }
  return (
    <View>
      {car ? (
        <>
          {group({ make: "Make", model: "Model", ...basics })}
          <Pressable
            style={{ paddingVertical: 14 }}
            onPress={() => toggle(!open)}
          >
            <Text style={s.link}>
              {open ? "−" : "+"} Additional specifications (optional)
            </Text>
          </Pressable>
          {open && group(extra)}
        </>
      ) : (
        group(names)
      )}
    </View>
  );
}
const s = StyleSheet.create({
  label: { fontSize: 13, fontWeight: "600", color: "#334155", marginBottom: 7 },
  text: { color: "#0F172A", fontSize: 16 },
  box: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: "white",
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48,
    justifyContent: "center",
  },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 16,
    backgroundColor: "#EFF6FF",
    borderWidth: 1,
    borderColor: "#DBEAFE",
  },
  selected: { borderColor: "#2563EB" },
  link: { fontWeight: "600", color: "#1D4ED8" },
});
