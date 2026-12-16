import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  Modal,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useChatStream } from "../lib/useChatStream";
import {
  useInbox,
  useConversation,
  day,
  time,
  pathOf,
  type Thread,
} from "../lib/useChat";
const blue = "#155dfc",
  navy = "#101e36";
function Conversation({
  thread,
  refresh,
  active,
}: {
  thread: Thread;
  refresh: () => void;
  active: boolean;
}) {
  const c = useConversation(thread, refresh, active);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const last = c.messages.at(-1)?.id;
  useEffect(() => {
    const id = requestAnimationFrame(() =>
      scroll.current?.scrollToEnd({ animated: false }),
    );
    return () => cancelAnimationFrame(id);
  }, [last]);
  return (
    <>
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        keyboardShouldPersistTaps="handled"
      >
        {c.more && (
          <Pressable disabled={c.busy} onPress={c.loadMore}>
            <Text style={s.center}>Earlier messages</Text>
          </Pressable>
        )}
        {!last && <Text style={s.center}>No messages yet</Text>}
        {c.messages.map((m, i) => {
          const color = m.outgoing ? "white" : navy;
          return (
            <View key={m.id}>
              {(!i || day(m.at) !== day(c.messages[i - 1].at)) && (
                <Text style={s.center}>{day(m.at)}</Text>
              )}
              <View
                style={[
                  s.message,
                  m.outgoing && {
                    alignSelf: "flex-end",
                    backgroundColor: blue,
                  },
                ]}
              >
                <Text style={{ color, fontWeight: "700", fontSize: 12 }}>
                  {m.mine ? "You" : m.name}
                </Text>
                <Text style={{ color, fontSize: 16, lineHeight: 22 }}>
                  {m.body}
                </Text>
                <Text
                  style={{
                    color,
                    opacity: 0.85,
                    fontSize: 11,
                    textAlign: "right",
                  }}
                >
                  {time(m.at)} {m.outgoing && (m.read ? "Read" : "Sent")}
                </Text>
              </View>
            </View>
          );
        })}
      </ScrollView>
      {c.error && (
        <Text style={{ padding: 10, color: "#b91c1c" }}>{c.error}</Text>
      )}
      {thread.reason ? (
        <Text style={s.center}>{thread.reason} - Read only</Text>
      ) : (
        <View style={[s.row, { backgroundColor: "white" }]}>
          <TextInput
            style={s.input}
            multiline
            maxLength={2000}
            editable={!c.busy}
            value={c.draft}
            onChangeText={c.setDraft}
            placeholder="Write a message..."
            placeholderTextColor="#64748b"
          />
          <Pressable
            accessibilityLabel="Send message"
            disabled={c.busy || !c.draft.trim()}
            onPress={c.send}
            style={[s.send, (!c.draft.trim() || c.busy) && { opacity: 0.45 }]}
          >
            <Ionicons name="send" color="white" size={19} />
          </Pressable>
        </View>
      )}
    </>
  );
}
export default function JobChat({ jobIds }: { jobIds: string[] }) {
  const { version, active } = useChatStream();
  const { threads, refresh, error } = useInbox(version);
  const [open, setOpen] = useState(false);
  const [selected, select] = useState("");
  const insets = useSafeAreaInsets();
  const list = threads.filter((t) => jobIds.includes(t.jobId));
  const current = list.find((t) => pathOf(t) === selected);
  const unread = list.reduce((n, t) => n + t.unread, 0);
  const back = () => (current ? select("") : setOpen(false));
  if (!list.length && !error) return null;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open messages"
        onPress={() => {
          setOpen(true);
          refresh();
        }}
        style={s.bubble}
      >
        <Ionicons name="chatbubbles-outline" color="white" size={26} />
        {!!unread && (
          <Text style={[s.badge, { position: "absolute", right: -3, top: -4 }]}>
            {unread}
          </Text>
        )}
      </Pressable>
      <Modal visible={open} onRequestClose={back} animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{
            flex: 1,
            backgroundColor: "#f1f5f9",
            paddingBottom: insets.bottom,
          }}
        >
          <View
            style={[
              s.row,
              { backgroundColor: navy, paddingTop: insets.top + 16 },
            ]}
          >
            <Pressable hitSlop={10} accessibilityLabel="Back" onPress={back}>
              <Ionicons name="arrow-back" color="white" size={24} />
            </Pressable>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ fontWeight: "700", fontSize: 20, color: "white" }}>
                {current?.name || "Messages"}
              </Text>
              <Text style={{ fontSize: 12, color: "#bfdbfe" }}>
                {current
                  ? current.job + " / " + current.vehicle
                  : "Choose a private conversation"}
              </Text>
            </View>
            {current && (
              <Pressable
                accessibilityLabel="Close messages"
                hitSlop={10}
                onPress={() => setOpen(false)}
              >
                <Ionicons name="close" size={24} color="white" />
              </Pressable>
            )}
          </View>
          {error && (
            <Pressable onPress={refresh}>
              <Text style={s.center}>Inbox offline. Tap to retry</Text>
            </Pressable>
          )}
          {open && current ? (
            <Conversation
              key={selected}
              thread={current}
              refresh={refresh}
              active={active}
            />
          ) : (
            <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
              {list.map((t) => {
                const disabled = !!t.reason && !t.at;
                return (
                  <Pressable
                    key={pathOf(t)}
                    disabled={disabled}
                    style={[s.row, s.card, disabled && { opacity: 0.65 }]}
                    onPress={() => select(pathOf(t))}
                  >
                    <View style={[s.send, { backgroundColor: "#e0edff" }]}>
                      <Ionicons
                        name={
                          disabled
                            ? "lock-closed-outline"
                            : t.peer === "mechanic"
                              ? "construct-outline"
                              : "person-outline"
                        }
                        size={22}
                        color={blue}
                      />
                    </View>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text
                        style={{ fontWeight: "700", color: navy, fontSize: 16 }}
                      >
                        {t.name}
                      </Text>
                      <Text style={{ color: blue, fontSize: 12 }}>
                        {t.job} / {t.vehicle}
                      </Text>
                      <Text numberOfLines={2} style={{ color: "#475569" }}>
                        {t.reason || t.preview || "Start a conversation"}
                      </Text>
                    </View>
                    {t.unread ? (
                      <Text style={s.badge}>{t.unread}</Text>
                    ) : (
                      <Ionicons
                        name="chevron-forward"
                        color="#64748b"
                        size={18}
                      />
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16 },
  card: {
    backgroundColor: "white",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#dbe4f0",
  },
  send: {
    backgroundColor: blue,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  bubble: {
    position: "absolute",
    bottom: 14,
    right: 18,
    backgroundColor: blue,
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
    boxShadow: "0 5px 14px #18377140",
  },
  badge: {
    backgroundColor: "#dc2626",
    color: "white",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 14,
    fontWeight: "700",
  },
  center: { textAlign: "center", color: "#475569", padding: 14 },
  message: {
    alignSelf: "flex-start",
    maxWidth: "86%",
    backgroundColor: "white",
    borderRadius: 16,
    padding: 12,
    gap: 5,
  },
  input: {
    backgroundColor: "#f1f5f9",
    color: navy,
    fontSize: 16,
    flex: 1,
    maxHeight: 110,
    padding: 12,
    borderRadius: 16,
  },
});
