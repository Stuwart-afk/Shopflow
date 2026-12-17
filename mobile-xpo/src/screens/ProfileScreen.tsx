import {InformationModal} from './InformationModal';
import {ProfileFields,pickFields} from './ProfileFields';
import {full} from './catalog';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';
import { authStorage } from '../lib/authStorage';
import { SF_COLORS, SF_FONTS, SF_TYPE } from '../theme';
import { useDialog } from '../components/DialogProvider';

export default function ProfileScreen({ navigation }: any) {
  const dialog = useDialog();
  const insets = useSafeAreaInsets();
  const isStandaloneTab = !navigation?.getParent?.();
  const [viewing,view]=useState(false);
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [details,setDetails]=useState(()=>pickFields({}));
  const name=full(details);
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  const showAlert = dialog.alert;
  const load = useCallback(async () => {
    try {
      const result = await api.getProfile();
      setProfile(result);
      setDetails(pickFields(result));
      setEmail(result?.email || '');
      setPhone(result?.phone || '');
    } catch {
      showAlert({ title: 'Unable to load profile', message: 'Please try again.', tone: 'danger' });
    } finally {
      setLoading(false);
    }
  }, [showAlert]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const save = async () => {
    if (!details.first_name?.trim() || !details.last_name?.trim()) { dialog.alert({ title: 'Invalid name', message: 'Enter your full name.', tone: 'warning' }); return; }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { dialog.alert({ title: 'Invalid email', message: 'Enter a valid email address.', tone: 'warning' }); return; }
    setSaving(true);
    try {
      const result = await api.updateProfile({ ...details,name: name.trim(), email: email.trim(), phone: phone.trim() || undefined });
      const updated = { ...profile, ...result };
      setProfile(updated);
      await authStorage.saveUser({ id: updated.id, name: updated.name, email: updated.email, role: updated.role });
      setEditing(false);
      dialog.alert({ title: 'Profile updated', message: 'Your account details were saved.', tone: 'success' });
    } catch (error: any) {
      const message = error?.response?.data?.message || 'Could not update your profile.';
      dialog.alert({ title: 'Update failed', message: Array.isArray(message) ? message.join('\n') : message, tone: 'danger' });
    } finally {
      setSaving(false);
    }
  };

  const savePassword = async () => {
    if (!currentPassword.trim()) {
      dialog.alert({ title: 'Current password required', message: 'Enter your current password to continue.', tone: 'warning' });
      return;
    }
    if (newPassword.length < 8) {
      dialog.alert({ title: 'Password too short', message: 'Your new password must be at least 8 characters.', tone: 'warning' });
      return;
    }
    if (newPassword !== confirmPassword) {
      dialog.alert({ title: 'Passwords do not match', message: 'Make sure the confirmation matches your new password.', tone: 'warning' });
      return;
    }
    setChangingPassword(true);
    try {
      await api.changePassword({ current_password: currentPassword, new_password: newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordOpen(false);
      dialog.alert({ title: 'Password updated', message: 'Your password was changed successfully.', tone: 'success' });
    } catch (error: any) {
      const message = error?.response?.data?.message || 'Could not change your password.';
      dialog.alert({ title: 'Password update failed', message: Array.isArray(message) ? message.join('\n') : message, tone: 'danger' });
    } finally {
      setChangingPassword(false);
    }
  };

  const logout = async () => {
    await api.registerPushToken("").catch(()=>undefined);
    await authStorage.clearSession();
    (navigation.getParent() ?? navigation).replace('Login');
  };

  if (loading) return <View style={styles.center}><ActivityIndicator color="#245FF2" /></View>;

  return <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content, isStandaloneTab && { paddingTop: Math.max(insets.top, 18) + 12 }]} keyboardShouldPersistTaps="handled">
    <View style={styles.hero}><View style={styles.avatar}><Ionicons name="person" size={32} color="#245FF2" /></View><Text style={styles.name}>{profile?.name || 'User'}</Text><Text style={styles.email}>{profile?.email || ''}</Text></View>
    <View style={styles.card}>
      <View style={styles.cardHeader}><Text style={styles.cardTitle}>Account details</Text><TouchableOpacity hitSlop={8} accessibilityLabel={editing?'Cancel':'View customer information'} onPress={()=>editing?setEditing(false):view(true)}><Text style={styles.edit}>{editing?'Cancel':'View'}</Text></TouchableOpacity></View>
      {viewing&&profile&&<InformationModal data={profile} close={()=>view(false)} edit={()=>{view(false);setDetails(pickFields(profile));setEmail(profile.email||'');setPhone(profile.phone||'');setEditing(true)}}/>}
      {editing ? <><ProfileFields data={details} set={setDetails}/><Field label="Email"><TextInput style={styles.input} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" /></Field><Field label="Phone"><TextInput style={styles.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="Optional" placeholderTextColor="#94A3B8" /></Field><TouchableOpacity style={[styles.save, saving && styles.disabled]} onPress={save} disabled={saving}>{saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Save profile</Text>}</TouchableOpacity></> : <><Text style={styles.label}>Phone</Text><Text style={styles.value}>{profile?.phone || 'Not provided'}</Text><Text style={styles.label}>Address</Text><Text style={styles.value}>{profile?.address || "Not provided"}</Text><Text style={styles.label}>Account role</Text><Text style={styles.value}>{profile?.role || 'customer'}</Text></>}
    </View>
    <View style={[styles.card, { marginTop: 14 }]}>
      <View style={styles.cardHeader}><Text style={styles.cardTitle}>Security</Text><TouchableOpacity onPress={() => setPasswordOpen((value) => !value)}><Text style={styles.edit}>{passwordOpen ? 'Cancel' : 'Change password'}</Text></TouchableOpacity></View>
      {passwordOpen ? <>
        <Field label="Current password"><TextInput style={styles.input} value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry autoCapitalize="none" /></Field>
        <Field label="New password (min 8 chars)"><TextInput style={styles.input} value={newPassword} onChangeText={setNewPassword} secureTextEntry autoCapitalize="none" /></Field>
        <Field label="Confirm new password"><TextInput style={styles.input} value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry autoCapitalize="none" /></Field>
        <TouchableOpacity style={[styles.save, changingPassword && styles.disabled]} onPress={savePassword} disabled={changingPassword}>{changingPassword ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Update password</Text>}</TouchableOpacity>
      </> : <Text style={[styles.value, { marginTop: 10, color: SF_COLORS.muted }]}>Keep your account secure with a strong password.</Text>}
    </View>
    <TouchableOpacity style={styles.logout} onPress={logout}><Ionicons name="log-out-outline" size={20} color="#B91C1C" /><Text style={styles.logoutText}>Sign out</Text></TouchableOpacity>
  </ScrollView></KeyboardAvoidingView>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <View><Text style={styles.label}>{label}</Text>{children}</View>; }
const styles = StyleSheet.create({ page: { flex: 1, backgroundColor: SF_COLORS.bg }, content: { padding: 22, paddingBottom: 40 }, center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: SF_COLORS.bg }, hero: { alignItems: 'center', paddingVertical: 28 }, avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#EAF0FF', alignItems: 'center', justifyContent: 'center' }, name: { ...SF_TYPE.screenTitle, fontFamily: SF_FONTS.extrabold, color: '#102A56', marginTop: 14 }, email: { ...SF_TYPE.secondary, color: SF_COLORS.muted, marginTop: 5 }, card: { backgroundColor: '#FFF', borderRadius: 16, padding: 18 }, cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, cardTitle: { ...SF_TYPE.cardTitle, fontFamily: SF_FONTS.extrabold, color: '#102A56' }, edit: { color: '#245FF2', ...SF_TYPE.label, fontFamily: SF_FONTS.bold }, label: { ...SF_TYPE.label, color: SF_COLORS.muted, marginTop: 16, marginBottom: 5 }, value: { ...SF_TYPE.bodySemiBold, color: '#102A56' }, input: { backgroundColor: '#F7F9FC', borderWidth: 1, borderColor: '#D9E2EF', borderRadius: 10, padding: 12, color: '#102A56', ...SF_TYPE.input }, save: { backgroundColor: '#245FF2', borderRadius: 10, padding: 14, alignItems: 'center', marginTop: 20 }, disabled: { opacity: 0.6 }, saveText: { color: '#FFF', ...SF_TYPE.button }, logout: { marginTop: 18, backgroundColor: '#FFF1F2', borderRadius: 14, padding: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, logoutText: { color: '#B91C1C', ...SF_TYPE.button } });
