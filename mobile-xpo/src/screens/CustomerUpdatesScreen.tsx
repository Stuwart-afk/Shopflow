import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';

export default function CustomerUpdatesScreen() {
  const [notifications, setNotifications] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try { const [items, completed] = await Promise.all([api.getNotifications(), api.getServiceHistory()]); setNotifications(items); setHistory(completed); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);
  React.useEffect(() => { load(); }, [load]);

  const markRead = async (item: any) => { if (!item.read_at) { await api.markNotificationRead(item.id); setNotifications((current) => current.map((n) => n.id === item.id ? { ...n, read_at: new Date().toISOString() } : n)); } };
  if (loading) return <View style={styles.center}><ActivityIndicator color="#245FF2" /></View>;
  return <FlatList
    style={styles.page}
    contentContainerStyle={styles.content}
    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
    ListHeaderComponent={<>
      <Text style={styles.title}>Updates</Text>
      <Text style={styles.subtitle}>Stay informed about your vehicle service.</Text>
      <Text style={styles.section}>Notifications</Text>
      {notifications.length === 0 && <Text style={styles.empty}>No notifications yet.</Text>}
      {notifications.map((item) => <TouchableOpacity key={item.id} style={[styles.card, !item.read_at && styles.unread]} onPress={() => markRead(item)}>
        <Ionicons name={item.read_at ? 'notifications-outline' : 'notifications'} size={22} color="#245FF2" />
        <View style={styles.cardBody}><Text style={styles.message}>{item.message}</Text><Text style={styles.date}>{new Date(item.created_at).toLocaleString()}</Text></View>
      </TouchableOpacity>)}
      <Text style={styles.section}>Service history</Text>
    </>}
    data={history}
    keyExtractor={(item) => item.id}
    renderItem={({ item }) => <View style={styles.history}><View style={styles.row}><Text style={styles.job}>{item.appointment?.service?.name || 'Repair service'}</Text><Text style={styles.status}>{item.status === 'delivered' ? 'Completed' : 'Cancelled'}</Text></View><Text style={styles.vehicle}>{item.vehicle?.make} {item.vehicle?.model} · {item.vehicle?.plate_number || item.vehicle?.license_plate || 'Vehicle'}</Text><Text style={styles.date}>{new Date(item.updated_at).toLocaleDateString()}</Text></View>}
    ListEmptyComponent={<Text style={styles.empty}>Completed services will appear here.</Text>}
  />;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F3F6FA' }, content: { padding: 20, paddingBottom: 32 }, center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F3F6FA' }, title: { fontSize: 28, fontWeight: '800', color: '#102A56' }, subtitle: { color: '#64748B', marginTop: 5, marginBottom: 22 }, section: { fontSize: 18, fontWeight: '800', color: '#102A56', marginTop: 8, marginBottom: 10 }, card: { backgroundColor: '#FFF', borderRadius: 16, padding: 15, marginBottom: 10, flexDirection: 'row', alignItems: 'flex-start' }, unread: { borderLeftWidth: 4, borderLeftColor: '#245FF2' }, cardBody: { flex: 1, marginLeft: 12 }, message: { color: '#1E293B', fontWeight: '600', lineHeight: 20 }, history: { backgroundColor: '#FFF', borderRadius: 16, padding: 15, marginBottom: 10 }, row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, job: { flex: 1, color: '#102A56', fontWeight: '800', fontSize: 16 }, status: { color: '#245FF2', fontWeight: '700', fontSize: 12 }, vehicle: { color: '#475569', marginTop: 7 }, date: { color: '#94A3B8', fontSize: 12, marginTop: 7 }, empty: { color: '#64748B', marginBottom: 14 }, });
