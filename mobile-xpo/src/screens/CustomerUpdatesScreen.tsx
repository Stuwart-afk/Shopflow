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
    renderItem={({ item }) => {
      const revisions = item.estimate?.revisions || [];
      const approvedItems = revisions[revisions.length - 1]?.items || [];
      const total = approvedItems.reduce((sum: number, work: any) => sum + Number(work.quantity || 0) * Number(work.unit_price || 0), 0);
      const laborTotal = approvedItems.filter((work: any) => work.item_type === 'labor').reduce((sum: number, work: any) => sum + Number(work.quantity || 0) * Number(work.unit_price || 0), 0);
      const partsTotal = approvedItems.filter((work: any) => work.item_type !== 'labor').reduce((sum: number, work: any) => sum + Number(work.quantity || 0) * Number(work.unit_price || 0), 0);
      const deliveryDate = item.delivery?.delivered_at || item.delivered_at;
      return <View style={styles.history}>
        <View style={styles.row}><Text style={styles.job}>{item.appointment?.service?.name || 'Repair service'}</Text><Text style={styles.status}>{item.status === 'delivered' ? 'Delivered' : 'Cancelled'}</Text></View>
        <Text style={styles.vehicle}>{item.vehicle?.make} {item.vehicle?.model} · {item.vehicle?.plate_number || 'Vehicle'}</Text>
        {item.status === 'delivered' && deliveryDate ? <Text style={styles.date}>Delivered {new Date(deliveryDate).toLocaleString()}</Text> : <Text style={styles.date}>{new Date(item.updated_at).toLocaleDateString()}</Text>}
        {item.work_performed ? <View style={styles.detail}><Text style={styles.detailTitle}>Completed work</Text><Text style={styles.detailText}>{item.work_performed}</Text></View> : null}
        {item.parts_used?.length ? <View style={styles.detail}><Text style={styles.detailTitle}>Parts recorded</Text>{item.parts_used.map((part: any) => <Text key={part.id} style={styles.detailText}>{part.quantity} × {part.part_name}{part.part_number ? ` (${part.part_number})` : ''}</Text>)}</View> : null}
        {item.labor_entries?.length ? <View style={styles.detail}><Text style={styles.detailTitle}>Labor recorded</Text>{item.labor_entries.map((labor: any) => <Text key={labor.id} style={styles.detailText}>{labor.description} · {labor.minutes_worked} min</Text>)}</View> : null}
        {item.notes?.length ? <View style={styles.detail}><Text style={styles.detailTitle}>Service updates</Text>{item.notes.map((note: any) => <Text key={note.id} style={styles.detailText}>{note.note}</Text>)}</View> : null}
        {item.status === 'delivered' ? <View style={styles.costBox}><Text style={styles.detailTitle}>Approved repair-cost summary</Text>{approvedItems.length ? <><Text style={styles.detailText}>Labor {`₱${laborTotal.toLocaleString()}`} · Parts {`₱${partsTotal.toLocaleString()}`}</Text><Text style={styles.costTotal}>Total {`₱${total.toLocaleString()}`}</Text></> : <Text style={styles.detailText}>No approved estimate items recorded.</Text>}<Text style={styles.costDisclaimer}>Estimate summary only; not an invoice or payment status.</Text></View> : null}
      </View>;
    }}
    ListEmptyComponent={<Text style={styles.empty}>Completed services will appear here.</Text>}
  />;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F3F6FA' }, content: { padding: 20, paddingBottom: 32 }, center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F3F6FA' }, title: { fontSize: 28, fontWeight: '800', color: '#102A56' }, subtitle: { color: '#64748B', marginTop: 5, marginBottom: 22 }, section: { fontSize: 18, fontWeight: '800', color: '#102A56', marginTop: 8, marginBottom: 10 }, card: { backgroundColor: '#FFF', borderRadius: 16, padding: 15, marginBottom: 10, flexDirection: 'row', alignItems: 'flex-start' }, unread: { borderLeftWidth: 4, borderLeftColor: '#245FF2' }, cardBody: { flex: 1, marginLeft: 12 }, message: { color: '#1E293B', fontWeight: '600', lineHeight: 20 }, history: { backgroundColor: '#FFF', borderRadius: 16, padding: 15, marginBottom: 10 }, row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, job: { flex: 1, color: '#102A56', fontWeight: '800', fontSize: 16 }, status: { color: '#245FF2', fontWeight: '700', fontSize: 12 }, vehicle: { color: '#475569', marginTop: 7 }, date: { color: '#94A3B8', fontSize: 12, marginTop: 7 }, detail: { borderTopWidth: 1, borderTopColor: '#E2E8F0', marginTop: 10, paddingTop: 10 }, detailTitle: { color: '#102A56', fontSize: 12, fontWeight: '800', marginBottom: 4 }, detailText: { color: '#475569', fontSize: 13, lineHeight: 19, marginTop: 2 }, costBox: { marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: '#EFF6FF' }, costTotal: { color: '#102A56', fontWeight: '800', marginTop: 5 }, costDisclaimer: { color: '#64748B', fontSize: 11, marginTop: 5 }, empty: { color: '#64748B', marginBottom: 14 }, });
