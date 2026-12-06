import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';

const labels: Record<string, string> = {
  received: 'Received', inspection: 'Inspection', awaiting_approval: 'Awaiting approval',
  scheduled: 'Scheduled', in_progress: 'In progress', completed_for_quality_check: 'Repair complete · final inspection pending', quality_check: 'Final quality inspection in progress',
  ready_for_pickup: 'Ready for pickup', delivered: 'Delivered', on_hold: 'On hold',
};

export default function RepairTrackingScreen() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const load = async () => {
    try { setError(false); setJobs(await api.getRepairJobs()); }
    catch { setError(true); }
    finally { setLoading(false); setRefreshing(false); }
  };
  useFocusEffect(useCallback(() => { load(); }, []));
  const decide = async (jobId: string, decision: 'approved' | 'rejected') => {
    Alert.alert(
      decision === 'approved' ? 'Authorize this estimate?' : 'Reject this estimate?',
      decision === 'approved'
        ? 'Approval authorizes the current estimate revision only. New revisions require a new decision.'
        : 'The shop will need to revise or discuss the estimate before work can be scheduled.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: decision === 'approved' ? 'Approve' : 'Reject', style: decision === 'approved' ? 'default' : 'destructive', onPress: async () => {
          try { await api.decideEstimate(jobId, decision); await load(); }
          catch (e: any) { Alert.alert('Estimate update failed', e?.response?.data?.message || 'Please try again.'); }
        } },
      ],
    );
  };
  const decideItem = async (jobId: string, item: any, decision: 'approved' | 'rejected' | 'deferred') => {
    Alert.alert(`${decision[0].toUpperCase()}${decision.slice(1)} this repair?`, 'This decision applies only to the current estimate revision.', [
      { text: 'Cancel', style: 'cancel' },
      { text: decision, style: decision === 'rejected' ? 'destructive' : 'default', onPress: async () => {
        try { await api.decideEstimateItem(jobId, item.id, decision); await load(); }
        catch (e: any) { Alert.alert('Decision failed', e?.response?.data?.message || 'Please try again.'); }
      } },
    ]);
  };
  if (loading) return <View style={styles.center}><ActivityIndicator color="#245FF2" size="large" /></View>;
  if (error) return <View style={styles.center}>
    <Ionicons name="cloud-offline-outline" size={46} color="#94A3B8" />
    <Text style={styles.emptyTitle}>Cannot reach ShopFlow</Text>
    <Text style={styles.muted}>Check that the backend is running and your phone is on the same Wi-Fi network.</Text>
    <Text style={styles.retry} onPress={() => { setLoading(true); load(); }}>Tap to retry</Text>
  </View>;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor="#245FF2" />}>
      <Text style={styles.title}>Repair tracking</Text>
      <Text style={styles.subtitle}>Follow your vehicle's progress at the workshop.</Text>
      {jobs.length === 0 ? <View style={styles.empty}>
        <Ionicons name="construct-outline" size={42} color="#94A3B8" />
        <Text style={styles.emptyTitle}>No active repairs</Text>
        <Text style={styles.muted}>Your repair details will appear here after the shop checks in your vehicle.</Text>
      </View> : jobs.map((job) => <View style={styles.card} key={job.id}>
        <View style={styles.top}><Text style={styles.job}>{job.job_number}</Text><View style={styles.badge}><Text style={styles.badgeText}>{labels[job.status] ?? job.status}</Text></View></View>
        <Text style={styles.vehicle}>{job.vehicle?.make} {job.vehicle?.model}</Text>
        <Text style={styles.muted}>{job.vehicle?.year} · {job.vehicle?.plate_number}</Text>
        <Text style={styles.label}>Reported concern</Text><Text style={styles.complaint}>{job.complaint}</Text>
        {(job.inspection_findings || job.work_performed || job.quality_check_notes || job.parts_used?.length || job.labor_entries?.length) ? <View style={styles.documentation}><Text style={styles.estimateTitle}>Workshop documentation</Text>{job.inspection_findings && <><Text style={styles.label}>Inspection findings</Text><Text style={styles.complaint}>{job.inspection_findings}</Text></>}{job.work_performed && <><Text style={styles.label}>Work performed</Text><Text style={styles.complaint}>{job.work_performed}</Text></>}{job.parts_used?.length > 0 && <><Text style={styles.label}>Parts used</Text>{job.parts_used.map((part: any) => <Text style={styles.estimateLine} key={part.id}>{part.part_name} × {part.quantity}</Text>)}</>}{job.labor_entries?.length > 0 && <Text style={styles.estimateLine}>Labor recorded: {job.labor_entries.reduce((sum: number, entry: any) => sum + entry.minutes_worked, 0)} minutes</Text>}{job.quality_check_notes && <><Text style={styles.label}>Quality check</Text><Text style={styles.complaint}>{job.quality_check_notes}</Text></>}</View> : null}
        {job.estimate && <View style={styles.estimate}><Text style={styles.estimateTitle}>Repair estimate</Text><Text style={styles.estimateDescription}>{job.estimate.description}</Text>{job.estimate.items?.length > 0 && <View style={styles.itemBox}><Text style={styles.revisionTitle}>Proposed repairs</Text>{(job.estimate.revisions?.[job.estimate.revisions.length - 1]?.items ?? job.estimate.items).map((item: any) => <View key={item.id} style={styles.itemRow}><Text style={styles.estimateLine}>{item.description} × {item.quantity}</Text><Text style={styles.itemMeta}>{item.item_type === 'labor' ? 'Labor' : 'Part'} · ₱{Number(item.quantity * item.unit_price).toLocaleString()}</Text><Text style={styles.itemSource}>Source: {item.source_label || 'Documented requirement'} · Decision: {item.decision || 'pending'}</Text>{(!item.decision || item.decision === 'pending') && <View style={styles.estimateActions}><TouchableOpacity style={styles.approve} onPress={() => decideItem(job.id, item, 'approved')}><Text style={styles.approveText}>Approve</Text></TouchableOpacity><TouchableOpacity style={styles.reject} onPress={() => decideItem(job.id, item, 'deferred')}><Text style={styles.rejectText}>Defer</Text></TouchableOpacity><TouchableOpacity style={styles.reject} onPress={() => decideItem(job.id, item, 'rejected')}><Text style={styles.rejectText}>Reject</Text></TouchableOpacity></View>}{item.decision_at && <Text style={styles.muted}>Decided {new Date(item.decision_at).toLocaleString()}</Text>}</View>)}</View>}{job.estimate.revisions?.length > 1 && <View style={styles.revisionBox}><Text style={styles.revisionTitle}>Estimate history</Text>{job.estimate.revisions.map((revision: any) => <Text style={styles.revisionLine} key={revision.id}>Revision {revision.revision_number} · ₱{Number(revision.total_amount).toLocaleString()} · {revision.status}{revision.customer_decision_at ? ` · decided ${new Date(revision.customer_decision_at).toLocaleDateString()}` : ''}</Text>)}</View>}<Text style={styles.estimateLine}>Labor: ₱{Number(job.estimate.labor_amount).toLocaleString()}</Text><Text style={styles.estimateLine}>Parts: ₱{Number(job.estimate.parts_amount).toLocaleString()}</Text><Text style={styles.estimateTotal}>Total: ₱{Number(job.estimate.total_amount).toLocaleString()}</Text>{job.estimate.status === 'sent' && <View style={styles.estimateActions}><TouchableOpacity style={styles.approve} onPress={() => decide(job.id, 'approved')}><Text style={styles.approveText}>Approve all</Text></TouchableOpacity><TouchableOpacity style={styles.reject} onPress={() => decide(job.id, 'rejected')}><Text style={styles.rejectText}>Reject all</Text></TouchableOpacity></View>}</View>}
        <View style={styles.progress}>{(job.status_history ?? []).map((item: any) => <View key={item.id} style={styles.event}>
          <View style={styles.dot} /><View><Text style={styles.eventTitle}>{labels[item.new_status] ?? item.new_status}</Text><Text style={styles.muted}>{new Date(item.changed_at).toLocaleString()}</Text></View>
        </View>)}</View>
        {job.notes?.length > 0 && <><Text style={styles.label}>Updates from the workshop</Text>{job.notes.map((note: any) => <View style={styles.note} key={note.id}><Text style={styles.noteText}>{note.note}</Text><Text style={styles.muted}>{new Date(note.created_at).toLocaleString()}</Text></View>)}</>}
      </View>)}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F3F8FC' }, content: { padding: 22, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F3F8FC' },
  title: { fontSize: 26, fontWeight: '700', color: '#17253C' }, subtitle: { fontSize: 12, color: '#64748B', marginTop: 3, marginBottom: 16 },
  card: { backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#E1E7EF', padding: 15, marginBottom: 14 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, job: { fontFamily: 'monospace', fontSize: 11, color: '#64748B' },
  badge: { backgroundColor: '#EAF0FF', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6 }, badgeText: { color: '#245FF2', fontSize: 11, fontWeight: '700' },
  vehicle: { fontSize: 18, fontWeight: '700', color: '#17253C', marginTop: 15 }, muted: { fontSize: 10, color: '#64748B', marginTop: 4 },
  label: { fontSize: 11, fontWeight: '700', color: '#64748B', marginTop: 16 }, complaint: { fontSize: 13, color: '#17253C', marginTop: 5, lineHeight: 18 },
  progress: { borderLeftWidth: 2, borderLeftColor: '#BBD0FF', marginTop: 15, paddingLeft: 14 }, event: { flexDirection: 'row', marginBottom: 13 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#245FF2', marginLeft: -20, marginRight: 10, marginTop: 3 }, eventTitle: { fontSize: 12, fontWeight: '700', color: '#17253C' },
  note: { backgroundColor: '#F3F6FA', padding: 10, borderRadius: 8, marginTop: 7 }, noteText: { fontSize: 12, color: '#17253C', lineHeight: 17 },
  empty: { backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#E1E7EF', padding: 38, alignItems: 'center' }, emptyTitle: { fontSize: 17, fontWeight: '700', color: '#17253C', marginTop: 13 },
  retry: { color: '#245FF2', fontSize: 14, fontWeight: '700', marginTop: 18 },
  estimate: { backgroundColor: '#F7FAFF', borderColor: '#BBD0FF', borderRadius: 10, borderWidth: 1, marginTop: 16, padding: 12 }, itemBox: { backgroundColor: '#FFF', borderRadius: 8, marginTop: 10, padding: 9 }, itemRow: { borderBottomColor: '#E2E8F0', borderBottomWidth: 1, paddingBottom: 8, marginBottom: 8 }, itemMeta: { color: '#475569', fontSize: 10, marginTop: 3 }, itemSource: { color: '#245FF2', fontSize: 10, marginTop: 3 }, revisionBox: { backgroundColor: '#EEF4FF', borderRadius: 8, marginTop: 10, padding: 9 }, revisionTitle: { color: '#245FF2', fontSize: 11, fontWeight: '700' }, revisionLine: { color: '#475569', fontSize: 10, marginTop: 5 }, documentation: { backgroundColor: '#F7FAFF', borderColor: '#D6E3FF', borderRadius: 10, borderWidth: 1, marginTop: 16, padding: 12 }, estimateTitle: { color: '#17253C', fontSize: 14, fontWeight: '700' }, estimateDescription: { color: '#64748B', fontSize: 11, marginTop: 5 }, estimateLine: { color: '#17253C', fontSize: 12, marginTop: 8 }, estimateTotal: { color: '#17253C', fontSize: 15, fontWeight: '700', marginTop: 10 }, estimateActions: { flexDirection: 'row', gap: 8, marginTop: 12 }, approve: { backgroundColor: '#245FF2', borderRadius: 8, paddingHorizontal: 11, paddingVertical: 9 }, approveText: { color: '#fff', fontSize: 11, fontWeight: '700' }, reject: { borderColor: '#CBD5E1', borderRadius: 8, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 9 }, rejectText: { color: '#475569', fontSize: 11, fontWeight: '700' },
});
