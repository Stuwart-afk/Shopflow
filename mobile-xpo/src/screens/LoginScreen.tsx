import {enableChatPush} from "../lib/chatNotifications";
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import axios from 'axios';
import { API_URL } from '../config';
import { api } from '../api';
import { authStorage } from '../lib/authStorage';
import { SF_COLORS, SF_FONTS, SF_TYPE } from '../theme';
import { useDialog } from '../components/DialogProvider';

// ── Your computer's IP + backend port ──────────────────────────
// iPhone is a real device, so we use the actual Wi-Fi IP.
// (Android emulator would use 10.0.2.2)

export default function LoginScreen({ navigation, route }: any) {
  const dialog = useDialog();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [obscurePassword, setObscurePassword] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState(
    route?.params?.expired ? 'Your session expired. Please sign in again.' : '',
  );
  const [forgotMode, setForgotMode] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetStep, setResetStep] = useState<'email' | 'password'>('email');
  const [resetMessage, setResetMessage] = useState('');
  const [resetLoading, setResetLoading] = useState(false);

  // ── Login handler ────────────────────────────────────────────
  const handleLogin = async () => {
    setErrorMessage('');
    setIsLoading(true);

    try {
      const response = await axios.post(`${API_URL}/auth/login`, {
        email: email.trim(),
        password: password,
      });

      const { access_token, user } = response.data;

      await authStorage.saveSession(access_token, user);

      if (["customer","mechanic"].includes(user.role)) void enableChatPush(access_token);
      // Navigate based on role
      if (user.role === 'customer') {
        navigation.replace('CustomerShell');
      } else if (user.role === 'mechanic') {
        navigation.replace('MechanicDashboard');
      } else if (user.role === 'vehicle_inspector') {
        navigation.replace('InspectorDashboard');
      } else {
        setErrorMessage('This app is for customers, mechanics, and vehicle inspectors only.');
      }
    } catch (error: any) {
      const msg =
        error.response?.data?.message ||
        'Cannot connect to server. Is the backend running?';
      setErrorMessage(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRequestReset = async () => {
    setResetMessage(''); setResetLoading(true);
    try {
      const result = await api.requestPasswordReset(resetEmail.trim());
      setResetToken(result.reset_token ?? '');
      setResetMessage(result.reset_token ? 'Demo reset token created. Enter it below with your new password.' : result.message);
      setResetStep('password');
    } catch (error: any) {
      const msg = error.response?.data?.message || 'Unable to create a reset request.';
      setResetMessage(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally { setResetLoading(false); }
  };

  const handleResetPassword = async () => {
    setResetMessage(''); setResetLoading(true);
    try {
      await api.resetPassword(resetToken, newPassword);
      setForgotMode(false); setResetStep('email'); setResetToken(''); setNewPassword('');
      dialog.alert({ title: 'Password updated', message: 'Your password was reset successfully. You can now sign in.', tone: 'success' });
    } catch (error: any) {
      const msg = error.response?.data?.message || 'Unable to reset the password.';
      setResetMessage(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally { setResetLoading(false); }
  };

  return (
    <LinearGradient
      colors={['#F8FBFF', '#EEF5FF', '#EAF2FF']}
      style={styles.container}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* ── Header ─────────────────────────────────────── */}
          <View style={styles.header}>
            <Image
              source={require('../../assets/icon.png')}
              style={{ width: 32, height: 32, borderRadius: 8 }}
            />
            <Text style={styles.headerTitle}>ShopFlow</Text>
          </View>

          {/* ── Welcome text ───────────────────────────────── */}
          <Text style={styles.welcomeTitle}>Welcome</Text>
          <Text style={styles.welcomeSubtitle}>
            Sign in to continue to ShopFlow
          </Text>

          {/* ── Dark hero card ─────────────────────────────── */}
          <LinearGradient
            colors={['#101D32', '#0F2A5B', '#0A1C46']}
            start={{ x: 0.08, y: 0.02 }}
            end={{ x: 0.92, y: 0.98 }}
            style={styles.heroCard}
          >
            <Text style={styles.heroTitle}>
              Your car. Your peace of mind.
            </Text>
            <Text style={styles.heroSubtitle}>
              Book your next service, follow your repair, and know when
              your car is ready.
            </Text>

            {/* Three icon circles */}
            <View style={styles.iconRow}>
              <IconCircle icon="calendar" label="Book" />
              <IconCircle icon="build" label="Track" />
              <IconCircle icon="checkmark-circle" label="Pick up" />
            </View>
          </LinearGradient>

          {/* ── Email field ────────────────────────────────── */}
          <Text style={styles.label}>Email address</Text>
          <TextInput
            style={styles.input}
            placeholder="name@shopflow.com"
            placeholderTextColor="#94A3B8"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />

          {/* ── Password field ─────────────────────────────── */}
          <Text style={styles.label}>Password</Text>
          <View style={styles.passwordContainer}>
            <TextInput
              style={styles.passwordInput}
              placeholder="••••••••••••"
              placeholderTextColor="#94A3B8"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={obscurePassword}
              autoCapitalize="none"
            />
            <TouchableOpacity
              onPress={() => setObscurePassword(!obscurePassword)}
              style={styles.eyeButton}
            >
              <Ionicons
                name={obscurePassword ? 'eye-off' : 'eye'}
                size={18}
                color="#64748B"
              />
            </TouchableOpacity>
          </View>

          {/* ── Forgot password ────────────────────────────── */}
          <TouchableOpacity style={styles.forgotButton} onPress={() => { setForgotMode(true); setResetEmail(email); setResetMessage(''); }}>
            <Text style={styles.forgotText}>Forgot password?</Text>
          </TouchableOpacity>
          {!forgotMode&&<TouchableOpacity style={{alignSelf:'center',paddingVertical:10}} onPress={()=>{setForgotMode(true);setResetMessage('');setResetToken('');setResetStep('password')}}><Text style={styles.forgotText}>Activate walk-in account</Text></TouchableOpacity>}

          {forgotMode && (
            <View style={styles.resetCard}>
              <View style={styles.resetHeaderRow}>
                <Text style={styles.resetTitle}>{resetStep === 'email' ? 'Reset your password' : 'Choose a new password'}</Text>
                <TouchableOpacity onPress={() => setForgotMode(false)}><Ionicons name="close" size={20} color="#64748B" /></TouchableOpacity>
              </View>
              {resetStep === 'email' ? (
                <>
                  <Text style={styles.resetHint}>Enter your ShopFlow email to create a secure, expiring reset token.</Text>
                  <TextInput style={styles.input} value={resetEmail} onChangeText={setResetEmail} placeholder="name@shopflow.com" placeholderTextColor="#94A3B8" keyboardType="email-address" autoCapitalize="none" />
                  <TouchableOpacity style={styles.resetButton} onPress={handleRequestReset} disabled={resetLoading}>
                    {resetLoading ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.signInText}>Create reset token</Text>}
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <Text style={styles.resetHint}>Paste your emailed code and choose a password with at least 8 characters.</Text>
                  <TextInput style={styles.input} value={resetToken} onChangeText={setResetToken} placeholder="Email code" placeholderTextColor="#94A3B8" autoCapitalize="none" />
                  <TextInput style={[styles.input, { marginTop: 10 }]} value={newPassword} onChangeText={setNewPassword} placeholder="New password" placeholderTextColor="#94A3B8" secureTextEntry />
                  <TouchableOpacity style={styles.resetButton} onPress={handleResetPassword} disabled={resetLoading}>
                    {resetLoading ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.signInText}>Save password</Text>}
                  </TouchableOpacity>
                </>
              )}
              {resetStep==='password'&&<TouchableOpacity onPress={()=>{setResetStep('email');setResetMessage('');}}><Text style={styles.forgotText}>Request another email code</Text></TouchableOpacity>}
              {resetMessage !== '' && <Text style={styles.resetMessage}>{resetMessage}</Text>}
            </View>
          )}

          {/* ── Error message ──────────────────────────────── */}
          {errorMessage !== '' && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          )}

          {/* ── Sign in button ─────────────────────────────── */}
          <TouchableOpacity
            style={[styles.signInButton, isLoading && styles.disabledButton]}
            onPress={handleLogin}
            disabled={isLoading}
            activeOpacity={0.8}
          >
            {isLoading ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.signInText}>Sign in</Text>
            )}
          </TouchableOpacity>

          {/* ── Create account link ────────────────────────── */}
          <TouchableOpacity
            style={styles.createAccountRow}
            onPress={() => navigation.navigate('Register')}
          >
            <Text style={styles.createAccountGray}>
              Don&apos;t have an account?{'  '}
            </Text>
            <Text style={styles.createAccountBlue}>Create now.</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

// ── Reusable icon circle for the hero card ─────────────────────
function IconCircle({ icon, label }: { icon: string; label: string }) {
  return (
    <View style={styles.iconCircleWrapper}>
      <View style={styles.iconCircle}>
        <Ionicons
          name={icon as any}
          size={14}
          color="#fff"
        />
      </View>
    </View>
  );
}

// ── Styles ─────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 60,
    paddingBottom: 40,
  },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 24,
  },
  headerTitle: {
    fontFamily: SF_FONTS.bold,
    fontSize: 22,
    lineHeight: 28,
    color: SF_COLORS.navy,
    marginLeft: 10,
  },

  // Welcome
  welcomeTitle: {
    fontFamily: SF_FONTS.bold,
    fontSize: 30,
    color: SF_COLORS.text,
    lineHeight: 38,
    letterSpacing: -0.4,
  },
  welcomeSubtitle: {
    ...SF_TYPE.body,
    color: SF_COLORS.muted,
    marginTop: 8,
  },

  // Hero card
  heroCard: {
    marginTop: 16,
    padding: 20,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#245FF2',
  },
  heroTitle: {
    ...SF_TYPE.screenTitle,
    color: '#fff',
  },
  heroSubtitle: {
    ...SF_TYPE.secondary,
    color: '#D7E3F2',
    marginTop: 6,
  },
  iconRow: {
    flexDirection: 'row',
    marginTop: 16,
    gap: 12,
  },
  iconCircleWrapper: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
    height: 52,
  },
  iconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#245FF2',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Form
  label: {
    ...SF_TYPE.label,
    color: SF_COLORS.muted,
    marginTop: 16,
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    borderRadius: 10,
    padding: 14,
    ...SF_TYPE.input,
    color: SF_COLORS.text,
  },
  passwordContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    borderRadius: 10,
  },
  passwordInput: {
    flex: 1,
    padding: 14,
    ...SF_TYPE.input,
    color: SF_COLORS.text,
  },
  eyeButton: {
    padding: 14,
  },

  // Forgot
  forgotButton: {
    alignSelf: 'flex-end',
    marginTop: 10,
  },
  forgotText: {
    ...SF_TYPE.label,
    color: SF_COLORS.blue,
  },
  resetCard: { marginTop: 14, padding: 14, borderRadius: 14, backgroundColor: '#F1F5FF', borderWidth: 1, borderColor: '#C9D8FF' },
  resetHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  resetTitle: { color: SF_COLORS.text, ...SF_TYPE.cardTitle },
  resetHint: { color: SF_COLORS.muted, ...SF_TYPE.secondary, marginTop: 8, marginBottom: 10 },
  resetButton: { backgroundColor: '#245FF2', borderRadius: 10, height: 48, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  resetMessage: { color: SF_COLORS.blue, ...SF_TYPE.secondary, marginTop: 10 },

  // Error
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderRadius: 10,
    padding: 12,
    marginTop: 16,
  },
  errorText: {
    color: '#DC2626',
    ...SF_TYPE.secondaryMedium,
  },

  // Sign in button
  signInButton: {
    backgroundColor: '#245FF2',
    borderRadius: 10,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
    shadowColor: '#245FF2',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 8,
  },
  disabledButton: {
    opacity: 0.6,
  },
  signInText: {
    color: '#fff',
    ...SF_TYPE.button,
  },

  // Create account
  createAccountRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 18,
  },
  createAccountGray: {
    ...SF_TYPE.secondary,
    color: SF_COLORS.muted,
  },
  createAccountBlue: {
    ...SF_TYPE.secondaryMedium,
    fontFamily: SF_FONTS.bold,
    color: SF_COLORS.blue,
  },
});
