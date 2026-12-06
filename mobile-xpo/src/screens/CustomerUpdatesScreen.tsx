import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';

const money = (value: number) => `₱${value.toLocaleString()}`;
const date = (value?: string) => value ? new Date(value).toLocaleString() : 'Not recorded';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={styles.detail}><Text style={styles.detailTitle}>{title}</Text>{children}</View>;
}

function ItemList({ items, empty = 'None recorded.' }: { items?: any[]; empty?: string }) {
  if (!items?.length) return <Text style={styles.muted}>{empty}</Text>;
  return <View>{items.map((item) => <Text key={item.id} style={styles.detailText}>{item.description || item.label || item.note}</Text>)}</View>;
}

export default function CustomerUpdatesScreen() {
  const [notifications, setNotifications] = useState<any[]>([]);
  const [bundle, setBundle] = useState<any>({ vehicles: [], appointments: [], repairs: [] });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const [items, history] = await Promise.all([api.getNotifications(), api.getServiceHistory()]);
      setNotifications(items);
      setBundle(history ?? { vehicles: [], appointments: [], repairs: [] });
    } catch {
      setError('Could not load your service history. Pull down to try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const markRead = async (item: any) => {
    if (!item.read_at) {
      await api.markNotificationRead(item.id);
      setNotifications((current) => current.map((notification) => notification.id === item.id ? { ...notification, read_at: new Date().toISOString() } : notification));
    }
  };

  if (loading) return <View style={styles.center}><ActivityIndicator color="#245FF2" /><Text style={styles.loading}>Loading your history...</Text></View>;

  const vehicles = bundle.vehicles ?? [];
  const appointments = bundle.appointments ?? [];
  const repairs = bundle.repairs ?? [];
  const completed = repairs.filter((repair: any) => repair.status === 'delivered');
  const otherRepairs = repairs.filter((repair: any) => repair.status !== 'delivered');

  return <ScrollView
    style={styles.page}
    contentContainerStyle={styles.content}
    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor="#245FF2" />}
  >
    <Text style={styles.title}>Vehicle & service history</Text>
    <Text style={styles.subtitle}>A reliable record of your vehicles, appointments, and repair activity.</Text>
    {error ? <View style={styles.error}><Ionicons name="alert-circle-outline" size={20} color="#B91C1C" /><Text style={styles.errorText}>{error}</Text></View> : null}

    <Text style={styles.section}>Notifications</Text>
    {notifications.length === 0 ? <Text style={styles.empty}>No notifications yet.</Text> : notifications.map((item) => <TouchableOpacity key={item.id} style={[styles.notification, !item.read_at && styles.unread]} onPress={() => markRead(item)}>
      <Ionicons name={item.read_at ? 'notifications-outline' : 'notifications'} size={21} color="#245FF2" />
      <View style={styles.cardBody}><Text style={styles.message}>{item.message}</Text><Text style={styles.date}>{date(item.created_at)}</Text></View>
    </TouchableOpacity>)}

    <Text style={styles.section}>Registered vehicles</Text>
    {vehicles.length === 0 ? <Text style={styles.empty}>No registered vehicles yet.</Text> : vehicles.map((vehicle: any) => <View style={styles.vehicleCard} key={vehicle.id}>
      <Text style={styles.cardHeading}>{vehicle.make} {vehicle.model}</Text>
      <Text style={styles.muted}>{vehicle.year} · {vehicle.plate_number || 'No plate recorded'}</Text>
    </View>)}

    <Text style={styles.section}>Appointment history</Text>
    {appointments.length === 0 ? <Text style={styles.empty}>No appointments recorded.</Text> : appointments.map((appointment: any) => <View style={styles.card} key={appointment.id}>
      <View style={styles.row}><Text style={styles.cardHeading}>{appointment.service?.name || 'Service appointment'}</Text><Text style={styles.badge}>{appointment.status}</Text></View>
      <Text style={styles.muted}>{date(appointment.start_at)} · {appointment.vehicle?.make} {appointment.vehicle?.model}</Text>
      {appointment.cancellation_reason ? <Text style={styles.muted}>Cancellation: {appointment.cancellation_reason}</Text> : null}
    </View>)}

    <Text style={styles.section}>Completed services</Text>
    {completed.length === 0 ? <Text style={styles.empty}>No completed services yet. Completed repairs will appear here after delivery.</Text> : completed.map((repair: any) => <RepairCard key={repair.id} repair={repair} />)}

    {otherRepairs.length > 0 ? <>
      <Text style={styles.section}>Other repair records</Text>
      <Text style={styles.helper}>Active and cancelled repairs are shown separately and are not counted as completed services.</Text>
      {otherRepairs.map((repair: any) => <View style={styles.card} key={repair.id}>
        <View style={styles.row}><Text style={styles.cardHeading}>{repair.appointment?.service?.name || 'Repair service'}</Text><Text style={[styles.badge, repair.status === 'cancelled' ? styles.cancelled : styles.active]}>{repair.status.replaceAll('_', ' ')}</Text></View>
        <Text style={styles.muted}>{repair.vehicle?.make} {repair.vehicle?.model} · Job {repair.job_number}</Text>
      </View>)}
    </> : null}
  </ScrollView>;
}

function RepairCard({ repair }: { repair: any }) {
  const recommendations = repair.recommendations ?? { approved: [], rejected: [], deferred: [] };
  const approved = recommendations.approved ?? [];
  const laborTotal = approved.filter((item: any) => item.item_type === 'labor').reduce((sum: number, item: any) => sum + Number(item.quantity || 0) * Number(item.unit_price || 0), 0);
  const partsTotal = approved.filter((item: any) => item.item_type !== 'labor').reduce((sum: number, item: any) => sum + Number(item.quantity || 0) * Number(item.unit_price || 0), 0);
  const total = laborTotal + partsTotal;
  return <View style={styles.historyCard}>
    <View style={styles.row}><Text style={styles.cardHeading}>{repair.appointment?.service?.name || 'Repair service'}</Text><Text style={styles.badge}>Delivered</Text></View>
    <Text style={styles.muted}>{repair.vehicle?.make} {repair.vehicle?.model} · {repair.vehicle?.plate_number || 'Vehicle'}</Text>
    <Text style={styles.date}>Delivered {date(repair.delivery?.delivered_at)}</Text>

    <Section title="Initial inspection findings"><ItemList items={repair.initial_inspection?.findings} empty="No submitted initial findings." /></Section>
    <Section title="Repair recommendations"><Text style={styles.subheading}>Approved</Text><ItemList items={recommendations.approved} /><Text style={styles.subheading}>Rejected</Text><ItemList items={recommendations.rejected} /><Text style={styles.subheading}>Deferred</Text><ItemList items={recommendations.deferred} /></Section>
    <Section title="Completed work"><Text style={styles.detailText}>{repair.completed_work || 'No work summary recorded.'}</Text>{repair.parts_used?.length ? <><Text style={styles.subheading}>Parts used</Text><ItemList items={repair.parts_used.map((part: any) => ({ ...part, description: `${part.quantity} × ${part.part_name}${part.part_number ? ` (${part.part_number})` : ''}` }))} /></> : null}{repair.labor_performed?.length ? <><Text style={styles.subheading}>Labor performed</Text><ItemList items={repair.labor_performed.map((labor: any) => ({ ...labor, description: `${labor.description} · ${labor.minutes_worked} min` }))} /></> : null}</Section>
    <Section title="Assigned mechanic"><Text style={styles.detailText}>{repair.mechanic?.name || 'Not recorded'}</Text></Section>
    <Section title="Quality inspection history"><ItemList items={(repair.quality_inspections ?? []).map((attempt: any) => ({ ...attempt, description: `Attempt ${attempt.attempt_number}: ${attempt.outcome || attempt.status}` }))} empty="No quality inspection attempts recorded." /><Text style={styles.finalResult}>Final result: {repair.final_quality_result || 'Not recorded'}</Text></Section>
    <Section title="Vehicle delivery information"><Text style={styles.detailText}>Delivered {date(repair.delivery?.delivered_at)}</Text><Text style={styles.detailText}>Recipient: {repair.delivery?.recipient_name || 'Not recorded'} ({repair.delivery?.recipient_type?.replaceAll('_', ' ') || 'Not recorded'})</Text></Section>
    <Section title="Approved repair-cost summary"><Text style={styles.detailText}>Labor {money(laborTotal)} · Parts {money(partsTotal)}</Text><Text style={styles.costTotal}>Total {money(total)}</Text><Text style={styles.disclaimer}>Estimate summary only; this is not an invoice or payment status.</Text></Section>
    {repair.service_notes?.length ? <Section title="Service updates"><ItemList items={repair.service_notes} /></Section> : null}
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F3F6FA' }, content: { padding: 20, paddingBottom: 40 }, center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F3F6FA' }, loading: { color: '#64748B', marginTop: 10 }, title: { fontSize: 27, fontWeight: '800', color: '#102A56' }, subtitle: { color: '#64748B', marginTop: 5, marginBottom: 16 }, section: { fontSize: 19, fontWeight: '800', color: '#102A56', marginTop: 18, marginBottom: 10 }, helper: { color: '#64748B', fontSize: 12, lineHeight: 18, marginBottom: 8 }, empty: { color: '#64748B', marginBottom: 8 }, error: { backgroundColor: '#FEF2F2', borderColor: '#FECACA', borderWidth: 1, borderRadius: 12, padding: 12, flexDirection: 'row', gap: 8, marginBottom: 8 }, errorText: { color: '#991B1B', flex: 1 }, notification: { backgroundColor: '#FFF', borderRadius: 14, padding: 14, marginBottom: 8, flexDirection: 'row', alignItems: 'flex-start' }, unread: { borderLeftWidth: 4, borderLeftColor: '#245FF2' }, cardBody: { flex: 1, marginLeft: 10 }, message: { color: '#1E293B', fontWeight: '600', lineHeight: 20 }, card: { backgroundColor: '#FFF', borderRadius: 14, padding: 14, marginBottom: 8 }, vehicleCard: { backgroundColor: '#FFF', borderRadius: 14, padding: 14, marginBottom: 8, borderLeftWidth: 4, borderLeftColor: '#245FF2' }, historyCard: { backgroundColor: '#FFF', borderRadius: 16, padding: 15, marginBottom: 12 }, row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }, cardHeading: { flex: 1, color: '#102A56', fontSize: 15, fontWeight: '800' }, badge: { color: '#166534', backgroundColor: '#DCFCE7', borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5, fontSize: 11, fontWeight: '800' }, active: { color: '#92400E', backgroundColor: '#FEF3C7' }, cancelled: { color: '#991B1B', backgroundColor: '#FEE2E2' }, muted: { color: '#64748B', fontSize: 12, marginTop: 5 }, date: { color: '#94A3B8', fontSize: 12, marginTop: 7 }, detail: { borderTopWidth: 1, borderTopColor: '#E2E8F0', marginTop: 13, paddingTop: 11 }, detailTitle: { color: '#102A56', fontSize: 13, fontWeight: '800', marginBottom: 5 }, detailText: { color: '#475569', fontSize: 13, lineHeight: 19, marginTop: 2 }, subheading: { color: '#245FF2', fontSize: 12, fontWeight: '800', marginTop: 7, marginBottom: 2 }, finalResult: { color: '#166534', fontSize: 12, fontWeight: '800', marginTop: 8 }, costTotal: { color: '#102A56', fontWeight: '800', marginTop: 5 }, disclaimer: { color: '#64748B', fontSize: 11, marginTop: 5 },
});
