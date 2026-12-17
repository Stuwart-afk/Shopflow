import {ProfileFields,pickFields} from './ProfileFields';
import {full} from './catalog';
import React, { useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import axios from "axios";
import { API_URL } from "../config";
import { authStorage } from "../lib/authStorage";
import { SF_COLORS, SF_FONTS, SF_TYPE } from "../theme";
import { useDialog } from "../components/DialogProvider";

export default function RegisterScreen({ navigation }: any) {
  const dialog = useDialog();
  const [details,setDetails]=useState(()=>pickFields({}));
  const name=full(details);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!details.first_name?.trim() || !details.last_name?.trim() || !phone.trim() || !email.trim() || !password)
      return dialog.alert({
        title: "Missing details",
        message: "Please complete the required fields.",
        tone: "warning",
      });
    if(!/^09[0-9]{9}$/.test(phone.trim()))return dialog.alert({title:"Check mobile number",message:"Enter 11 digits starting with 09.",tone:"warning"});
    if (
      password.length < 8 ||
      !/[A-Za-z]/.test(password) ||
      !/\d/.test(password)
    )
      return dialog.alert({
        title: "Invalid password",
        message: "Use at least 8 characters with a letter and a number.",
        tone: "warning",
      });
    if (password !== confirm)
      return dialog.alert({
        title: "Password mismatch",
        message: "Passwords do not match.",
        tone: "warning",
      });
    setLoading(true);
    try {
      await axios.post(`${API_URL}/auth/register`, {
        ...details,phone:phone.trim(),name: name.trim(),
        email: email.trim(),
        password,
      });
      const login = await axios.post(`${API_URL}/auth/login`, {
        email: email.trim(),
        password,
      });
      await authStorage.saveSession(login.data.access_token, login.data.user);
      navigation.replace("CustomerShell");
    } catch (error: any) {
      const message =
        error.response?.data?.message ?? "Could not create your account.";
      dialog.alert({
        title: "Registration failed",
        message: Array.isArray(message) ? message.join("\n") : message,
        tone: "danger",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.brand}>
          <Image
            source={require("../../assets/icon.png")}
            style={{ width: 26, height: 26, borderRadius: 7 }}
          />
          <Text style={styles.brandText}>ShopFlow</Text>
          <Text style={styles.code}>CUSTOMER PORTAL</Text>
        </View>
        <Text style={styles.title}>Let&apos;s get you started.</Text>
        <Text style={styles.subtitle}>
          Create your customer account in a few details.
        </Text>
        <ProfileFields data={details} set={setDetails}/>
        <Field
          label="Mobile number *"
          value={phone}
          onChangeText={setPhone}
          placeholder="0917 482 6103"
          keyboardType="phone-pad"
          caption="Philippine mobile · 11 digits"
        />
        <Field
          label="Email address"
          value={email}
          onChangeText={setEmail}
          placeholder="maria.santos@email.ph"
          keyboardType="email-address"
          autoCapitalize="none"
        />
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          placeholder="••••••••••••"
          secureTextEntry
          caption="✓ At least 8 characters, with a letter and a number"
        />
        <Field
          label="Confirm password"
          value={confirm}
          onChangeText={setConfirm}
          placeholder="••••••••••••"
          secureTextEntry
        />
        <Text style={styles.terms}>
          ☑ I agree to the Privacy Notice and Terms of Use.
        </Text>
        <View style={styles.info}>
          <Text style={styles.infoText}>
            We use your contact details for bookings, repair approvals and
            service updates. No unnecessary personal information is collected.
          </Text>
        </View>
        <TouchableOpacity
          style={styles.primary}
          onPress={submit}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.primaryText}>Create my account</Text>
          )}
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.signin}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.muted}>Already registered? </Text>
          <Text style={styles.link}>Sign in</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
function Field({ label, caption, ...props }: any) {
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={styles.input}
        placeholderTextColor="#94A3B8"
        {...props}
      />
      <Text style={styles.caption}>{caption ?? " "}</Text>
    </View>
  );
}
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: SF_COLORS.bg },
  content: { padding: 24, paddingTop: 48, paddingBottom: 40 },
  brand: { flexDirection: "row", alignItems: "center", marginBottom: 32 },
  brandText: {
    fontFamily: SF_FONTS.bold,
    fontSize: 22,
    lineHeight: 28,
    color: SF_COLORS.text,
    marginLeft: 8,
  },
  code: { marginLeft: "auto", color: SF_COLORS.muted, ...SF_TYPE.kicker },
  title: { ...SF_TYPE.heroTitle, color: SF_COLORS.text },
  subtitle: {
    ...SF_TYPE.body,
    color: SF_COLORS.muted,
    marginTop: 6,
    marginBottom: 16,
  },
  label: {
    ...SF_TYPE.label,
    color: SF_COLORS.muted,
    marginTop: 14,
    marginBottom: 7,
  },
  input: {
    backgroundColor: "#FFF",
    borderColor: SF_COLORS.border,
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    color: SF_COLORS.text,
    ...SF_TYPE.input,
  },
  caption: {
    color: SF_COLORS.muted,
    ...SF_TYPE.caption,
    marginTop: 5,
    minHeight: 19,
  },
  terms: { color: "#334155", ...SF_TYPE.secondary, marginTop: 10 },
  info: {
    backgroundColor: "#EAF0FF",
    padding: 12,
    borderRadius: 8,
    marginTop: 12,
  },
  infoText: { color: "#245FF2", ...SF_TYPE.secondaryMedium },
  primary: {
    backgroundColor: "#245FF2",
    height: 50,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 16,
  },
  primaryText: { color: "#fff", ...SF_TYPE.button },
  signin: { flexDirection: "row", justifyContent: "center", marginTop: 16 },
  muted: { color: SF_COLORS.muted, ...SF_TYPE.secondary },
  link: {
    color: "#245FF2",
    fontFamily: SF_FONTS.bold,
    fontSize: 14.5,
    lineHeight: 21,
  },
});
