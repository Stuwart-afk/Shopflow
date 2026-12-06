import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';

type VehicleRecord = {
  id: string;
  make: string;
  model: string;
  year: number;
  plate_number?: string;
};

const isOpenJob = (job: any) => !['delivered', 'cancelled'].includes(job.status);

export default function VehiclesScreen({ navigation }: any) {
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [activeJobs, setActiveJobs] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const fetchData = useCallback(async () => {
    try {
      setError('');
      const [vehicleList, jobs, historyBundle] = await Promise.all([
        api.getVehicles(),
        api.getRepairJobs(),
        api.getServiceHistory(),
      ]);
      setVehicles(Array.isArray(vehicleList) ? vehicleList : []);
      setActiveJobs(Array.isArray(jobs) ? jobs.filter(isOpenJob) : []);
      setHistory(
        Array.isArray(historyBundle)
          ? historyBundle
          : Array.isArray(historyBundle?.repairs)
            ? historyBundle.repairs
            : [],
      );
    } catch {
      setError('Could not load your vehicle information. Pull down to try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    fetchData();
  }, [fetchData]));

  const onRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  const removeVehicle = (id: string) => Alert.alert(
    'Delete vehicle?',
    'This removes the vehicle from your customer profile.',
    [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.deleteVehicle(id);
            await fetchData();
          } catch {
            Alert.alert('Unable to delete', 'Please try again.');
          }
        },
      },
    ],
  );

  if (loading) {
    return <View style={styles.center}><ActivityIndicator size="large" color="#245FF2" /><Text style={styles.loadingText}>Loading vehicles...</Text></View>;
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#245FF2" />}
    >
      <View style={styles.header}>
        <Text style={styles.title}>My Vehicles</Text>
        <Text style={styles.subtitle}>{vehicles.length} vehicle{vehicles.length !== 1 ? 's' : ''} registered</Text>
      </View>

      {error ? <View style={styles.errorCard}><Ionicons name="alert-circle-outline" size={20} color="#B91C1C" /><Text style={styles.errorText}>{error}</Text></View> : null}

      {vehicles.length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons name="car-outline" size={48} color="#94A3B8" />
          <Text style={styles.emptyTitle}>No vehicles yet</Text>
          <Text style={styles.emptyText}>Add your first vehicle to start booking services.</Text>
        </View>
      ) : vehicles.map((vehicle) => {
        const vehicleJobs = activeJobs.filter((job) => job.vehicle_id === vehicle.id || job.vehicle?.id === vehicle.id);
        const vehicleHistory = history.filter((job) => job.vehicle_id === vehicle.id || job.vehicle?.id === vehicle.id);
        const activeJob = vehicleJobs[0];
        const latestVisit = vehicleHistory[0];
        const vehicleLabel = `${vehicle.make} ${vehicle.model}`;

        return (
          <View key={vehicle.id} style={styles.vehicleCard}>
            <View style={styles.cardHeader}>
              <View style={styles.cardHeaderLeft}>
                <Text style={styles.vehicleName}>{vehicleLabel}</Text>
                <View style={styles.plateBadge}><Ionicons name="car-sport" size={12} color="#245FF2" /><Text style={styles.plateText}>{vehicle.plate_number || 'No plate recorded'}</Text></View>
              </View>
              <View style={styles.headerActions}><TouchableOpacity onPress={() => navigation.getParent()?.navigate('EditVehicle', { vehicle })} accessibilityLabel={`Edit ${vehicleLabel}`}><Text style={styles.editLink}>Edit</Text></TouchableOpacity><TouchableOpacity onPress={() => removeVehicle(vehicle.id)} accessibilityLabel={`Delete ${vehicleLabel}`}><Text style={styles.deleteLink}>Delete</Text></TouchableOpacity></View>
            </View>

            <View style={styles.divider} />
            <View style={styles.detailRow}><Ionicons name="calendar-outline" size={18} color="#64748B" /><Text style={styles.detailLabel}>Year</Text><Text style={styles.detailValue}>{vehicle.year}</Text></View>
            <View style={styles.detailRow}><Ionicons name="time-outline" size={18} color="#64748B" /><Text style={styles.detailLabel}>Last visit</Text><Text style={styles.detailValue}>{latestVisit ? new Date(latestVisit.updated_at).toLocaleDateString() : 'No completed visit'}</Text></View>
            <View style={styles.detailRow}><Ionicons name="construct-outline" size={18} color="#64748B" /><Text style={styles.detailLabel}>Active job</Text><Text style={styles.detailValue}>{activeJob ? activeJob.job_number || 'In progress' : 'No active job'}</Text></View>

            <View style={styles.buttonRow}>
              <TouchableOpacity style={styles.actionButton} onPress={() => navigation.getParent()?.navigate('RepairTracking')}><Ionicons name="eye-outline" size={16} color="#245FF2" /><Text style={styles.actionButtonText}>{activeJob ? 'View active repair' : 'View repairs'}</Text></TouchableOpacity>
              <TouchableOpacity style={styles.actionButton} onPress={() => navigation.navigate('Updates')}><Ionicons name="list-outline" size={16} color="#245FF2" /><Text style={styles.actionButtonText}>Service history</Text></TouchableOpacity>
            </View>
          </View>
        );
      })}

      <TouchableOpacity style={styles.addButton} onPress={() => navigation.getParent()?.navigate('AddVehicle')}><Ionicons name="add-circle-outline" size={22} color="#FFFFFF" /><Text style={styles.addButtonText}>Add another vehicle</Text></TouchableOpacity>
      <View style={styles.infoBanner}><Ionicons name="information-circle" size={20} color="#245FF2" /><Text style={styles.infoText}>Keep your vehicle details up to date so our mechanics can serve you better.</Text></View>
      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F3F8FC' }, content: { padding: 20 }, center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F3F8FC' }, loadingText: { marginTop: 12, fontSize: 14, color: '#64748B' }, header: { marginBottom: 20 }, title: { fontSize: 24, fontWeight: '700', color: '#17253C' }, subtitle: { fontSize: 14, color: '#64748B', marginTop: 4 }, errorCard: { backgroundColor: '#FEF2F2', borderColor: '#FECACA', borderWidth: 1, borderRadius: 12, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 }, errorText: { flex: 1, color: '#991B1B', fontSize: 13 }, emptyCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 40, alignItems: 'center', borderWidth: 1, borderColor: '#E1E7EF' }, emptyTitle: { fontSize: 18, fontWeight: '600', color: '#17253C', marginTop: 16 }, emptyText: { fontSize: 14, color: '#64748B', textAlign: 'center', marginTop: 8 }, vehicleCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20, marginBottom: 16, borderWidth: 1, borderColor: '#E1E7EF', shadowColor: '#17253C', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8, elevation: 2 }, cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }, cardHeaderLeft: { flex: 1 }, headerActions: { flexDirection: 'row', gap: 12 }, vehicleName: { fontSize: 18, fontWeight: '700', color: '#17253C' }, plateBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#EAF0FF', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, marginTop: 6, alignSelf: 'flex-start' }, plateText: { fontSize: 12, fontWeight: '600', color: '#245FF2', marginLeft: 4, letterSpacing: 1 }, editLink: { fontSize: 14, fontWeight: '600', color: '#245FF2' }, deleteLink: { fontSize: 14, fontWeight: '600', color: '#B91C1C' }, divider: { height: 1, backgroundColor: '#E1E7EF', marginVertical: 16 }, detailRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 }, detailLabel: { fontSize: 14, color: '#64748B', marginLeft: 10, flex: 1 }, detailValue: { fontSize: 14, fontWeight: '600', color: '#17253C', maxWidth: '55%', textAlign: 'right' }, buttonRow: { flexDirection: 'row', marginTop: 8, gap: 12 }, actionButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#EAF0FF', paddingVertical: 10, borderRadius: 10, gap: 6 }, actionButtonText: { fontSize: 13, fontWeight: '600', color: '#245FF2' }, addButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#245FF2', paddingVertical: 16, borderRadius: 14, marginTop: 8, gap: 8 }, addButtonText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' }, infoBanner: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: '#EAF0FF', padding: 16, borderRadius: 12, marginTop: 20, gap: 10 }, infoText: { flex: 1, fontSize: 13, color: '#1E40AF', lineHeight: 18 },
});
