import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  Modal,
  Pressable,
  KeyboardAvoidingView,
  StatusBar,
  StyleSheet,
  useWindowDimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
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
  const { messages, markVisible } = c;
  const last = messages.at(-1);
  const viewport = useRef({ top: 0, height: 0 });
  const positions = useRef(new Map<number, { y: number; height: number }>());
  const nearEnd = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inspect = React.useCallback(() => {
    clearTimeout(timer.current);
    if (!active || !thread.unread) return;
    timer.current = setTimeout(() => {
      const { top, height } = viewport.current;
      if (!height) return;
      const ids = messages
        .filter((m) => {
          if (m.outgoing || m.seen) return false;
          const row = positions.current.get(m.id);
          if (!row || !row.height) return false;
          const overlap =
            Math.min(row.y + row.height, top + height) - Math.max(top, row.y);
          return overlap >= Math.min(height, row.height) * 0.6;
        })
        .map((m) => m.id);
      markVisible(ids);
    }, 450);
  }, [active, messages, markVisible, thread.unread]);
  useEffect(() => {
    inspect();
    return () => clearTimeout(timer.current);
  }, [inspect]);
  useEffect(() => {
    if (!nearEnd.current && !last?.mine) return;
    const id = requestAnimationFrame(() =>
      scroll.current?.scrollToEnd({ animated: false }),
    );
    return () => cancelAnimationFrame(id);
  }, [last?.id, last?.mine]);
  return (
    <>
      <ScrollView
        ref={scroll}
        showsVerticalScrollIndicator={false}
        onLayout={(e) => {
          viewport.current.height = e.nativeEvent.layout.height;
          if (nearEnd.current) scroll.current?.scrollToEnd({ animated: false });
          inspect();
        }}
        onScroll={({ nativeEvent: e }) => {
          viewport.current = {
            top: e.contentOffset.y,
            height: e.layoutMeasurement.height,
          };
          nearEnd.current =
            e.contentOffset.y + e.layoutMeasurement.height >=
            e.contentSize.height - 40;
          inspect();
        }}
        scrollEventThrottle={48}
        maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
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
        {messages.map((m, i) => {
          const color = m.outgoing ? "white" : navy;
          return (
            <View
              key={m.id}
              onLayout={(e) => {
                positions.current.set(m.id, e.nativeEvent.layout);
                inspect();
              }}
            >
              {(!i || day(m.at) !== day(messages[i - 1].at)) && (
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
      {c.failed && !thread.reason && (
        <View style={[s.row, { paddingVertical: 4 }]}>
          <Text style={{ color: "#b91c1c", flex: 1 }}>
            Send unconfirmed. Retry or edit below.
          </Text>
          <Pressable onPress={() => c.setDraft("")} hitSlop={10}>
            <Text style={{ color: blue }}>Discard</Text>
          </Pressable>
        </View>
      )}
      {thread.reason ? (
        <Text style={s.center}>{thread.reason} - Read only</Text>
      ) : (
        <View
          style={[s.row, { backgroundColor: "white", paddingVertical: 10 }]}
        >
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
            accessibilityLabel={c.failed ? "Retry message" : "Send message"}
            disabled={c.busy || !c.draft.trim()}
            onPress={c.send}
            style={[s.send, (!c.draft.trim() || c.busy) && { opacity: 0.45 }]}
          >
            <Ionicons
              name={c.failed ? "refresh" : "send"}
              color="white"
              size={19}
            />
          </Pressable>
        </View>
      )}
    </>
  );
}
export default function JobChat({
  jobIds,
  bottomInset = 0,
  mechanicJob,
  initialThread,
  onExit,
}: {
  jobIds: string[];
  bottomInset?: number;
  mechanicJob?: {status: string; checked_in_at?: string | null};
  initialThread?: string;
  onExit?: () => void;
}) {
  const { version, active } = useChatStream();
  const { threads, refresh, error, loaded } = useInbox(version, active);
  const [open, setOpen] = useState(!!initialThread);
  const [selected, select] = useState(
    initialThread ? "/chat/" + jobIds[0] + "/" + initialThread : "",
  );
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 370 || fontScale > 1.2;
  const list = threads.filter((t) => jobIds.includes(t.jobId));
  const current = list.find((t) => pathOf(t) === selected);
  const unread = list.reduce((n, t) => n + t.unread, 0);
  const close = () => (onExit ? onExit() : setOpen(false));
  const back = () => (current && !initialThread ? select("") : close());
  if (!initialThread && (!jobIds.length || (!mechanicJob && !list.length && !error))) return null;
  const unavailable = !loaded
    ? "Loading conversations..."
    : mechanicJob && ["delivered", "cancelled"].includes(mechanicJob.status)
      ? "This job is closed. There are no messages to show."
      : mechanicJob?.checked_in_at === null
        ? "Chat opens after the vehicle is checked in."
        : "This conversation is unavailable. Check your job assignment.";
  return (
    <>
      {!initialThread && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open messages"
          accessibilityHint={
            unread ? unread + " unread messages" : "Choose a conversation"
          }
          onPress={() => {
            setOpen(true);
            refresh();
          }}
          style={[s.floating, { bottom: bottomInset + 14 }]}
        >
          <View style={s.bubble}>
            <Ionicons name="chatbubbles-outline" color="white" size={26} />
            {!!unread && (
              <Text
                style={[s.badge, { position: "absolute", right: -3, top: -4 }]}
              >
                {unread > 99 ? "99+" : unread}
              </Text>
            )}
          </View>
        </Pressable>
      )}
      <Modal
        visible={open}
        onRequestClose={back}
        animationType="slide"
        statusBarTranslucent
        navigationBarTranslucent
      >
        <SafeAreaProvider>
          {open && <StatusBar barStyle="light-content" />}
          <SafeAreaView
            style={{ flex: 1, backgroundColor: "white" }}
            edges={["bottom"]}
          >
            <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
              <SafeAreaView
                style={{ flex: 1, backgroundColor: navy }}
                edges={["top", "left", "right"]}
              >
                <View
                  style={{
                    flex: 1,
                    backgroundColor: "#f1f5f9",
                    width: "100%",
                    maxWidth: 760,
                    alignSelf: "center",
                  }}
                >
                  <View
                    style={[
                      s.row,
                      {
                        backgroundColor: navy,
                        paddingVertical: compact ? 10 : 14,
                      },
                    ]}
                  >
                    <Pressable
                      hitSlop={10}
                      accessibilityLabel="Back"
                      onPress={back}
                    >
                      <Ionicons name="arrow-back" color="white" size={24} />
                    </Pressable>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text
                        numberOfLines={1}
                        style={{
                          fontWeight: "700",
                          fontSize: 20,
                          color: "white",
                        }}
                      >
                        {current?.name || "Messages"}
                      </Text>
                      <Text
                        numberOfLines={2}
                        style={{ fontSize: 12, color: "#bfdbfe" }}
                      >
                        {current
                          ? current.job + " / " + current.vehicle
                          : "Choose a private conversation"}
                      </Text>
                    </View>
                    {current && (
                      <Pressable
                        accessibilityLabel="Close messages"
                        hitSlop={10}
                        onPress={close}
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
                  {!error && (initialThread ? !current : !list.length) && (
                    <View>
                      <Text style={s.center}>{unavailable}</Text>
                      {loaded && <Pressable accessibilityRole="button" onPress={refresh}>
                        <Text style={[s.center, {color:blue,fontWeight:"700"}]}>Refresh conversations</Text>
                      </Pressable>}
                    </View>
                  )}
                  {open && current ? (
                    <Conversation
                      key={selected}
                      thread={current}
                      refresh={refresh}
                      active={active}
                    />
                  ) : (
                    <ScrollView
                      showsVerticalScrollIndicator={false}
                      contentContainerStyle={{ padding: 16, gap: 12 }}
                    >
                      {!initialThread &&
                        list.map((t) => {
                          const disabled = !!t.reason && !t.at;
                          return (
                            <Pressable
                              key={pathOf(t)}
                              disabled={disabled}
                              style={[
                                s.row,
                                s.card,
                                compact && { padding: 10, gap: 8 },
                                disabled && { opacity: 0.65 },
                              ]}
                              onPress={() => select(pathOf(t))}
                            >
                              <View
                                style={[s.send, { backgroundColor: "#e0edff" }]}
                              >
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
                                  style={{
                                    fontWeight: "700",
                                    color: navy,
                                    fontSize: 16,
                                  }}
                                >
                                  {t.name}
                                </Text>
                                <Text style={{ color: blue, fontSize: 12 }}>
                                  {t.job} / {t.vehicle}
                                </Text>
                                <Text
                                  numberOfLines={2}
                                  style={{ color: "#475569" }}
                                >
                                  {t.reason ||
                                    t.preview ||
                                    "Start a conversation"}
                                </Text>
                              </View>
                              {t.unread ? (
                                <Text style={s.badge}>
                                  {t.unread > 99 ? "99+" : t.unread}
                                </Text>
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
                </View>
              </SafeAreaView>
            </KeyboardAvoidingView>
          </SafeAreaView>
        </SafeAreaProvider>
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
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  floating: { position: "absolute", right: 18, zIndex: 10, width:54, height:54 },
  bubble: {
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
    minHeight: 48,
    maxHeight: 110,
    padding: 12,
    borderRadius: 16,
  },
});

export function ChatNotificationScreen({ route, navigation }: any) {
  const { jobId, thread } = route.params;
  return (
    <JobChat
      key={jobId + thread}
      jobIds={[jobId]}
      initialThread={thread}
      onExit={() => navigation.goBack()}
    />
  );
}
