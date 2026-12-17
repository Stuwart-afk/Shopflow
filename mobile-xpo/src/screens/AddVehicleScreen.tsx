import {VehiclePhotoEditor} from "../components/VehiclePhoto";
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';
import { authStorage } from '../lib/authStorage';
import { SF_COLORS, SF_TYPE } from '../theme';
import { useDialog } from '../components/DialogProvider';
import {
  describePhPlate,
  formatPhPlateInput,
  isValidPhPlate,
  PH_PLATE_ERROR_MESSAGE,
  PH_PLATE_HINT,
} from '../lib/plateNumber';


export default function AddVehicleScreen({ navigation }: any) {
  const dialog = useDialog();
  // ── Form state ─────────────────────────────────────
  // Each input field gets its own useState.
  // This is different from Flutter where you'd use
  // TextEditingController for each field.
  const [plate, setPlate] = useState('');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [odometer, setOdometer] = useState('');
  const [photo,setPhoto]=useState<string|null|undefined>(undefined);
  const [loading, setLoading] = useState(false);

  const plateInfo = describePhPlate(plate);

  // ── Validation ─────────────────────────────────────
  // Returns true if all fields are valid.
  // Shows an alert if something is wrong.
  const validate = (): boolean => {
    if (!isValidPhPlate(plate)) {
      dialog.alert({
        title: 'Invalid plate',
        message: PH_PLATE_ERROR_MESSAGE,
        tone: 'warning',
      });
      return false;
    }

    if (!make.trim() || !model.trim()) {
      dialog.alert({
        title: 'Missing info',
        message: 'Please fill in vehicle make and model.',
        tone: 'warning',
      });
      return false;
    }

    const yearNum = parseInt(year);
    if (isNaN(yearNum) || yearNum < 1900 || yearNum > 2030) {
      dialog.alert({
        title: 'Invalid year',
        message: 'Year must be between 1900 and 2030.',
        tone: 'warning',
      });
      return false;
    }

    return true;
  };

  // ── Submit ─────────────────────────────────────────
  const handleSave = async () => {
    if (!validate()) return;

    setLoading(true);

    try {
      const token = await authStorage.getToken();
      if (!token) {
        navigation.replace('Login');
        return;
      }

      // Build the data object to send to the backend.
      // The backend expects: plate_number, make, model, year, odometer
      const vehicleData: any = {
        plate_number: formatPhPlateInput(plate),
        make: make.trim(),
        model: model.trim(),
        year: parseInt(year),
      };

      // Odometer is optional — only include it if the user typed something
      if (odometer.trim()) {
        vehicleData.odometer = parseFloat(odometer);
      }

      await api.createVehicle(vehicleData,photo);

      // Success! Go back to the Vehicles tab.
      // useFocusEffect in VehiclesScreen will automatically
      // re-fetch the list, so the new vehicle will appear.
      dialog.alert({
        title: 'Vehicle added',
        message: 'Your vehicle has been added to your garage.',
        tone: 'success',
        onDismiss: () => navigation.goBack(),
      });
    } catch (error: any) {
      // Check if the backend sent a specific error message
      const message =
        error.response?.data?.message || 'Could not add vehicle.';

      // Backend sends arrays of messages for validation errors,
      // so we join them into a single string if needed.
      const displayMessage = Array.isArray(message)
        ? message.join('\n')
        : message;

      dialog.alert({
        title: 'Could not add vehicle',
        message: displayMessage,
        tone: 'danger',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    // KeyboardAvoidingView pushes the form up when the
    // keyboard appears so inputs don't get hidden.
    // behavior="padding" works best on iOS.
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {/* ── Header ── */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Ionicons name="arrow-back" size={24} color="#0F172A" />
          </TouchableOpacity>
          <Text style={styles.title}>Add Vehicle</Text>
          {/* Spacer to center the title (same width as back button) */}
          <View style={{ width: 24 }} />
        </View>

        {/* ── Plate Number ── */}
        <VehiclePhotoEditor photo={photo} change={setPhoto} disabled={loading}/>
        <Text style={styles.label}>Plate Number *</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g., NCS-3463 or YX-4821"
          placeholderTextColor="#94A3B8"
          value={plate}
          onChangeText={(text) => setPlate(formatPhPlateInput(text))}
          autoCapitalize="characters"
          autoCorrect={false}
        />
        <Text style={[styles.caption, plateInfo.isValid && styles.validCaption]}>
          {plateInfo.isValid ? `✓ ${plateInfo.label}` : PH_PLATE_HINT}
        </Text>

        {/* ── Make ── */}
        <Text style={styles.label}>Make *</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g., Toyota"
          placeholderTextColor="#94A3B8"
          value={make}
          onChangeText={setMake}
          autoCapitalize="words"
        />

        {/* ── Model ── */}
        <Text style={styles.label}>Model *</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g., Vios"
          placeholderTextColor="#94A3B8"
          value={model}
          onChangeText={setModel}
          autoCapitalize="words"
        />

        {/* ── Year ── */}
        <Text style={styles.label}>Year *</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g., 2022"
          placeholderTextColor="#94A3B8"
          value={year}
          onChangeText={setYear}
          keyboardType="numeric"
          maxLength={4}
        />

        {/* ── Odometer (optional) ── */}
        <Text style={styles.label}>Odometer (km)</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g., 45000"
          placeholderTextColor="#94A3B8"
          value={odometer}
          onChangeText={setOdometer}
          keyboardType="numeric"
        />
        <Text style={styles.caption}>Optional — you can add this later.</Text>

        {/* ── Info Banner ── */}
        <View style={styles.infoBanner}>
          <Ionicons name="information-circle" size={20} color="#245FF2" />
          <Text style={styles.infoText}>
            Accurate vehicle details help our mechanics diagnose
            issues faster and order the right parts.
          </Text>
        </View>

        {/* ── Buttons ── */}
        <TouchableOpacity
          style={[styles.saveButton, loading && styles.disabledButton]}
          onPress={handleSave}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.saveButtonText}>Save Vehicle</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.cancelButton}
          onPress={() => navigation.goBack()}
          disabled={loading}
        >
          <Text style={styles.cancelButtonText}>Cancel</Text>
        </TouchableOpacity>

        <View style={{ height: 40 }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: SF_COLORS.bg,
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 24,
    marginTop: 8,
  },
  title: {
    ...SF_TYPE.sectionTitle,
    fontSize: 21,
    color: SF_COLORS.text,
  },
  label: {
    ...SF_TYPE.label,
    color: '#334155',
    marginBottom: 6,
    marginTop: 16,
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    ...SF_TYPE.input,
    color: SF_COLORS.text,
  },
  caption: {
    ...SF_TYPE.caption,
    color: SF_COLORS.muted,
    marginTop: 5,
    marginLeft: 4,
  },
  validCaption: {
    color: SF_COLORS.success,
    fontWeight: '600',
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#EAF0FF',
    padding: 16,
    borderRadius: 12,
    marginTop: 24,
    gap: 10,
  },
  infoText: {
    flex: 1,
    ...SF_TYPE.secondary,
    color: '#1E40AF',
  },
  saveButton: {
    backgroundColor: '#245FF2',
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 28,
  },
  disabledButton: {
    backgroundColor: '#93B4F8',
  },
  saveButtonText: {
    ...SF_TYPE.button,
    color: '#FFFFFF',
  },
  cancelButton: {
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 12,
  },
  cancelButtonText: {
    ...SF_TYPE.bodySemiBold,
    color: SF_COLORS.muted,
  },
});
