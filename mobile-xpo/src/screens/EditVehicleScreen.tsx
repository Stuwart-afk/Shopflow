import {VehiclePhotoEditor} from "../components/VehiclePhoto";
import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';
import { SF_COLORS, SF_TYPE } from '../theme';
import { useDialog } from '../components/DialogProvider';
import {
  describePhPlate,
  formatPhPlateInput,
  isValidPhPlate,
  PH_PLATE_ERROR_MESSAGE,
  PH_PLATE_HINT,
} from '../lib/plateNumber';

export default function EditVehicleScreen({ navigation, route }: any) {
  const dialog = useDialog();
  const vehicle = route.params?.vehicle;
  const [plate, setPlate] = useState(vehicle?.plate_number || '');
  const [make, setMake] = useState(vehicle?.make || '');
  const [model, setModel] = useState(vehicle?.model || '');
  const [year, setYear] = useState(vehicle?.year ? String(vehicle.year) : '');
  const [photo,setPhoto]=useState<string|null|undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const plateInfo = describePhPlate(plate);

  const save = async () => {
    const normalizedPlate = formatPhPlateInput(plate);
    const yearNumber = Number(year);
    if (!isValidPhPlate(normalizedPlate)) {
      dialog.alert({ title: 'Invalid plate', message: PH_PLATE_ERROR_MESSAGE, tone: 'warning' });
      return;
    }
    if (!make.trim() || !model.trim()) {
      dialog.alert({ title: 'Missing information', message: 'Enter the vehicle make and model.', tone: 'warning' });
      return;
    }
    if (!Number.isInteger(yearNumber) || yearNumber < 1900 || yearNumber > 2030) {
      dialog.alert({ title: 'Invalid year', message: 'Year must be between 1900 and 2030.', tone: 'warning' });
      return;
    }
    setLoading(true);
    try {
      await api.updateVehicle(vehicle.id, { plate_number: normalizedPlate, make: make.trim(), model: model.trim(), year: yearNumber },photo);
      dialog.alert({ title: 'Vehicle updated', message: 'Your vehicle details were saved.', tone: 'success', onDismiss: () => navigation.goBack() });
    } catch (error: any) {
      const message = error?.response?.data?.message || 'Could not update vehicle.';
      dialog.alert({ title: 'Update failed', message: Array.isArray(message) ? message.join('\n') : message, tone: 'danger' });
    } finally {
      setLoading(false);
    }
  };

  return <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.header}><TouchableOpacity onPress={() => navigation.goBack()}><Ionicons name="arrow-back" size={24} color="#0F172A" /></TouchableOpacity><Text style={styles.title}>Edit Vehicle</Text><View style={{ width: 24 }} /></View>
      <VehiclePhotoEditor vehicle={vehicle} photo={photo} change={setPhoto} disabled={loading}/>
      <Field label="Plate number">
        <TextInput
          style={styles.input}
          value={plate}
          onChangeText={(text) => setPlate(formatPhPlateInput(text))}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder="NCS-3463 or YX-4821"
          placeholderTextColor="#94A3B8"
        />
        <Text style={[styles.caption, plateInfo.isValid && styles.validCaption]}>
          {plateInfo.isValid ? `✓ ${plateInfo.label}` : PH_PLATE_HINT}
        </Text>
      </Field>
      <Field label="Make"><TextInput style={styles.input} value={make} onChangeText={setMake} autoCapitalize="words" placeholder="Toyota" placeholderTextColor="#94A3B8" /></Field>
      <Field label="Model"><TextInput style={styles.input} value={model} onChangeText={setModel} autoCapitalize="words" placeholder="Vios" placeholderTextColor="#94A3B8" /></Field>
      <Field label="Year"><TextInput style={styles.input} value={year} onChangeText={setYear} keyboardType="numeric" maxLength={4} placeholder="2022" placeholderTextColor="#94A3B8" /></Field>
      <View style={styles.info}><Ionicons name="information-circle" size={20} color="#245FF2" /><Text style={styles.infoText}>Only the stored vehicle details are shown here. Service history and repair progress come from your workshop records.</Text></View>
      <TouchableOpacity style={[styles.save, loading && styles.disabled]} onPress={save} disabled={loading}>{loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Save changes</Text>}</TouchableOpacity>
      <TouchableOpacity style={styles.cancel} onPress={() => navigation.goBack()} disabled={loading}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity>
    </ScrollView>
  </KeyboardAvoidingView>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <View><Text style={styles.label}>{label}</Text>{children}</View>; }
const styles = StyleSheet.create({ page: { flex: 1, backgroundColor: SF_COLORS.bg }, content: { padding: 20 }, header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, marginBottom: 24 }, title: { ...SF_TYPE.sectionTitle, fontSize: 21, color: SF_COLORS.text }, label: { ...SF_TYPE.label, color: '#334155', marginBottom: 6, marginTop: 16 }, input: { backgroundColor: '#FFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 14, ...SF_TYPE.input, color: SF_COLORS.text }, caption: { ...SF_TYPE.caption, color: SF_COLORS.muted, marginTop: 5, marginLeft: 4 }, validCaption: { color: SF_COLORS.success, fontWeight: '600' }, info: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: '#EAF0FF', padding: 16, borderRadius: 12, marginTop: 24, gap: 10 }, infoText: { flex: 1, ...SF_TYPE.secondary, color: '#1E40AF' }, save: { backgroundColor: '#245FF2', paddingVertical: 16, borderRadius: 14, alignItems: 'center', marginTop: 28 }, disabled: { backgroundColor: '#93B4F8' }, saveText: { ...SF_TYPE.button, color: '#FFF' }, cancel: { paddingVertical: 16, alignItems: 'center', marginTop: 12 }, cancelText: { ...SF_TYPE.bodySemiBold, color: SF_COLORS.muted } });
