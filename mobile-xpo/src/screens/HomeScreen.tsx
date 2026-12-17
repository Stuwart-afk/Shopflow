import VehiclePhoto from "../components/VehiclePhoto";
import React, { useCallback, useState } from 'react';
import {
  AppState,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../api';
import { authStorage } from '../lib/authStorage';
import { formatPeso, SF_COLORS, SF_FONTS, SF_TYPE, statusMeta } from '../theme';


export default function HomeScreen({ navigation }: any) {
  const [userName, setUserName] = useState('Customer');
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [activeJob, setActiveJob] = useState<any>(null);
  const [upcomingAppointment, setUpcomingAppointment] = useState<any>(null);
  const [bookingSettings, setBookingSettings] = useState<{
    operating_hours?: { day_of_week: number; open_time: string; close_time: string; is_closed: boolean }[];
    closed_days?: { date: string; reason?: string | null }[];
  } | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const handleLogout = useCallback(async () => {
    await api.registerPushToken("").catch(()=>undefined);
    await authStorage.clearSession();
    navigation.replace('Login');
  }, [navigation]);

  const loadData = useCallback(async (silent = false) => {
    try {
      if (!silent) setErrorMessage('');
      const token = await authStorage.getToken();
      const name = await AsyncStorage.getItem('user_name');

      if (name) setUserName(name);

      if (!token) {
        handleLogout();
        return;
      }

      const [vehicleResponse, jobs, appointments, notifications, settings] = await Promise.all([
        api.getVehicles(),
        api.getRepairJobs(),
        api.getAppointments(),
        api.getNotifications(),
        api.getBookingSettings().catch(() => null),
      ]);
      setVehicles(vehicleResponse);
      setBookingSettings(settings);
      setActiveJob(jobs.find((job: any) => !['delivered', 'cancelled'].includes(job.status)) ?? null);
      const nowMs = Date.now();
      const nextAppointment =
        appointments
          .filter(
            (item: any) =>
              !['cancelled', 'completed'].includes(item.status) &&
              !item.repair_job &&
              new Date(item.start_at).getTime() >= nowMs,
          )
          .sort((a: any, b: any) => {
            const diff =
              new Date(a.start_at).getTime() - new Date(b.start_at).getTime();
            if (diff !== 0) return diff;
            return (
              new Date(a.created_at || 0).getTime() -
              new Date(b.created_at || 0).getTime()
            );
          })[0] ?? null;
      setUpcomingAppointment(nextAppointment);
      setUnreadCount(notifications.filter((item: any) => !item.read_at).length);
      setIsLoading(false);
    } catch (error: any) {
      if (error.response?.status === 401) {
        handleLogout();
        return;
      }
      if (!silent) {
        const msg = error?.response?.data?.message;
        setErrorMessage(
          Array.isArray(msg)
            ? msg.join(', ')
            : msg || 'Connection error. Is the backend running?',
        );
        setIsLoading(false);
      }
    }
  }, [handleLogout]);

  useFocusEffect(
    useCallback(() => {
      void loadData(false);
      const poll = setInterval(() => {
        if (AppState.currentState === 'active') {
          void loadData(true);
        }
      }, 5000);
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') void loadData(true);
      });
      return () => {
        clearInterval(poll);
        sub.remove();
      };
    }, [loadData]),
  );

  // ── Logout ───────────────────────────────────────────────────


  // ── Helpers ──────────────────────────────────────────────────
  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  };

  const getFirstName = () => {
    const parts = userName.trim().split(' ');
    return parts.length > 0 ? parts[0] : 'Customer';
  };

  const getTodayFormatted = () => {
    const now = new Date();
    const months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];
    return `${now.getDate()} ${months[now.getMonth()]} ${now.getFullYear()}`;
  };

  // ── Loading state ────────────────────────────────────────────
  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#245FF2" />
      </View>
    );
  }

  // ── Error state ──────────────────────────────────────────────
  if (errorMessage) {
    return (
      <View style={styles.center}>
        <Ionicons name="alert-circle-outline" size={48} color="red" />
        <Text style={styles.errorText}>{errorMessage}</Text>
        <TouchableOpacity style={styles.retryButton} onPress={() => void loadData(false)}>
          <Text style={styles.retryText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ── Main content ─────────────────────────────────────────────
  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      {/* ── App Bar ──────────────────────────────────────── */}
      <View style={styles.appBar}>
        <View style={styles.appBarLeft}>
          <Image
            source={require('../../assets/icon.png')}
            style={{ width: 26, height: 26, borderRadius: 7 }}
          />
          <Text style={styles.appBarTitle}>ShopFlow</Text>
        </View>
        <View style={styles.appBarRight}>
          <View style={styles.roleBadge}>
            <Text style={styles.roleBadgeText}>CUSTOMER</Text>
          </View>
          <TouchableOpacity onPress={handleLogout} style={styles.logoutBtn}>
            <Ionicons name="log-out-outline" size={20} color="#64748B" />
          </TouchableOpacity>
        </View>
      </View>

      {/* ── Scrollable Content ───────────────────────────── */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Greeting */}
        <Text style={styles.greetingTitle}>
          {getGreeting()}, {getFirstName()}.
        </Text>
        <Text style={styles.greetingSubtitle}>
          Your workshop, a little closer. · {getTodayFormatted()}
        </Text>

        {/* 2. Notification banner */}
        <TouchableOpacity
          style={styles.notifBanner}
          onPress={() => navigation.navigate('CustomerShell', { screen: 'Updates' })}
        >
          <Ionicons
            name="notifications"
            size={20}
            color="#245FF2"
            style={styles.notifIcon}
          />
          <Text style={styles.notifText}>{unreadCount ? `You have ${unreadCount} unread update${unreadCount === 1 ? '' : 's'}` : 'You are all caught up'}</Text>
          {unreadCount > 0 && <View style={styles.notifBadge}>
            <Text style={styles.notifBadgeText}>{unreadCount}</Text>
          </View>}
        </TouchableOpacity>

        {/* 3. Vehicle card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Your vehicle</Text>
          <View style={styles.vehicleRow}>
            <VehiclePhoto vehicle={vehicles[0]}/>
            <View style={styles.vehicleInfo}>
              <Text style={styles.vehicleName}>
                {vehicles.length > 0
                  ? `${vehicles[0].make} ${vehicles[0].model}`
                  : 'No vehicles yet'}
              </Text>
              <Text style={styles.vehicleDetails}>
                {vehicles.length > 0
                  ? `${vehicles[0].year} · ${vehicles[0].plate_number}`
                  : 'Add your first vehicle to get started'}
              </Text>
            </View>
          </View>
          <TouchableOpacity onPress={() => navigation.navigate('CustomerShell', { screen: 'Vehicles' })}>
            <Text style={styles.linkText}>
              Manage vehicles & service history →
            </Text>
          </TouchableOpacity>
        </View>

        {/* 4. Active job card (dark) */}
        {activeJob ? <View style={styles.darkCard}>
          <View style={styles.darkCardTop}>
            <Text style={styles.jobNumber}>{activeJob.job_number}</Text>
            <View style={styles.yellowBadge}>
              <Text style={styles.yellowBadgeText}>{activeJob.status === 'awaiting_approval' && activeJob.estimate?.status === 'approved' ? 'Awaiting assignment' : statusMeta(activeJob.status).label}</Text>
            </View>
          </View>
          <Text style={styles.darkCardTitle}>
            {activeJob.estimate && ["awaiting_approval","on_hold","in_progress"].includes(activeJob.status) && activeJob.estimate.status === 'sent'
              ? 'Your estimate is ready.'
              : 'Follow your active repair.'}
          </Text>
          <Text style={styles.darkCardDesc}>
            {activeJob.estimate
              ? `${activeJob.estimate.description} · ${formatPeso(activeJob.estimate.total_amount)}. ${["awaiting_approval","on_hold","in_progress"].includes(activeJob.status) && activeJob.estimate.status === 'sent' ? 'Review the proposed work and costs.' : 'Follow live progress and messages from the workshop.'}`
              : 'Follow the latest inspection, work performed, and customer updates from your repair record.'}
          </Text>
          {activeJob.completion_source==="review" && <Text style={styles.darkCardDesc}>Completion time under review</Text>}
          {activeJob.estimated_completion_at && (
            <Text style={styles.darkCardDesc}>Estimated completion (subject to change): {new Date(activeJob.estimated_completion_at).toLocaleString("en-PH",{timeZone:"Asia/Manila",dateStyle:"medium",timeStyle:"short"})} Manila time</Text>
          )}
          <TouchableOpacity
            style={styles.blueButton}
            onPress={() =>
              activeJob.estimate && ["awaiting_approval","on_hold","in_progress"].includes(activeJob.status) && activeJob.estimate.status === 'sent'
                ? navigation.navigate('EstimateReview', { jobId: activeJob.id })
                : navigation.navigate('RepairTracking')
            }
          >
            <Text style={styles.blueButtonText}>
              {activeJob.estimate && ["awaiting_approval","on_hold","in_progress"].includes(activeJob.status) && activeJob.estimate.status === 'sent'
                ? 'Review & approve estimate →'
                : 'Track repair →'}
            </Text>
          </TouchableOpacity>
          <Text style={styles.darkCardFooter}>
            {activeJob.status === 'awaiting_approval' && activeJob.estimate?.status === 'approved' ? 'Awaiting assignment' : statusMeta(activeJob.status).label} · Updated {new Date(activeJob.updated_at || activeJob.created_at).toLocaleString()}
          </Text>
        </View> : <View style={styles.darkCard}><Text style={styles.darkCardTitle}>No active repair</Text><Text style={styles.darkCardDesc}>When the workshop creates a repair job, its live status and estimate will appear here.</Text><TouchableOpacity style={styles.blueButton} onPress={() => navigation.navigate('BookService')}><Text style={styles.blueButtonText}>Book a service →</Text></TouchableOpacity></View>}

        {(!activeJob || (["awaiting_approval","on_hold","in_progress"].includes(activeJob.status) && activeJob.estimate?.status==='sent')) && (
          <TouchableOpacity style={{minHeight:48,justifyContent:'center'}} onPress={()=>navigation.navigate('RepairTracking')}>
            <Text style={styles.linkText}>Track repairs and view history</Text>
          </TouchableOpacity>
        )}

        {/* 5. Appointment card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Upcoming appointment</Text>
          {upcomingAppointment ? <><View style={styles.apptTop}>
            <Text style={styles.apptDate}>{new Date(upcomingAppointment.start_at).toLocaleDateString('en-US', { day: 'numeric', month: 'short' })} · {new Date(upcomingAppointment.start_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</Text>
            <View style={styles.yellowBadge}>
              <Text style={styles.yellowBadgeText}>{upcomingAppointment.status}</Text>
            </View>
          </View>
          <Text style={styles.apptService}>
            {upcomingAppointment.service?.name || 'Service appointment'} · {upcomingAppointment.vehicle?.make} {upcomingAppointment.vehicle?.model}
          </Text>
          <Text style={styles.apptRef}>
            <Text style={styles.apptRefGray}>AP-{upcomingAppointment.id.slice(0, 8).toUpperCase()} / </Text>
            <Text style={styles.apptRefBold}>
              {upcomingAppointment.status}
            </Text>
          </Text></> : <Text style={styles.vehicleDetails}>No upcoming appointments. Book a service when your vehicle needs attention.</Text>}
          <TouchableOpacity onPress={() => navigation.navigate('CustomerShell', { screen: 'Bookings' })}>
            <Text style={styles.linkText}>Manage appointment →</Text>
          </TouchableOpacity>
        </View>

        {/* 5b. Shop hours & holidays */}
        {bookingSettings?.operating_hours?.length ? (() => {
          const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
          const today = new Date();
          const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
          const todayHour = bookingSettings.operating_hours.find((h) => h.day_of_week === today.getDay());
          const todayHoliday = bookingSettings.closed_days?.find((d) => String(d.date).slice(0, 10) === todayIso);
          const nextHoliday = bookingSettings.closed_days?.find((d) => String(d.date).slice(0, 10) >= todayIso);
          const ordered = [...bookingSettings.operating_hours].sort((a, b) => ((a.day_of_week + 6) % 7) - ((b.day_of_week + 6) % 7));
          return (
            <View style={styles.card}>
              <View style={styles.hoursHeader}>
                <Text style={styles.cardTitle}>Shop hours</Text>
                <View style={[styles.hoursStatusPill, (todayHoliday || todayHour?.is_closed) ? styles.hoursClosedPill : styles.hoursOpenPill]}>
                  <Text style={[styles.hoursStatusText, (todayHoliday || todayHour?.is_closed) ? styles.hoursClosedText : styles.hoursOpenText]}>
                    {todayHoliday ? 'Holiday' : todayHour?.is_closed ? 'Closed today' : `Open ${todayHour?.open_time}–${todayHour?.close_time}`}
                  </Text>
                </View>
              </View>
              <View style={styles.hoursGrid}>
                {ordered.map((h) => (
                  <View key={h.day_of_week} style={styles.hoursRow}>
                    <Text style={styles.hoursDay}>{dayNames[h.day_of_week] ?? `Day ${h.day_of_week}`}</Text>
                    <Text style={styles.hoursVal}>{h.is_closed ? 'Closed' : `${h.open_time} – ${h.close_time}`}</Text>
                  </View>
                ))}
              </View>
              {nextHoliday ? (
                <Text style={styles.hoursNote}>
                  Upcoming closure: {new Date(nextHoliday.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  {nextHoliday.reason ? ` (${nextHoliday.reason})` : ''}
                </Text>
              ) : null}
            </View>
          );
        })() : null}

        {/* 6. Book a service button */}
        <TouchableOpacity style={styles.blueButton} onPress={() => navigation.navigate('BookService')}>
          <Text style={styles.blueButtonText}>＋ Book a service</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

// ── Styles ─────────────────────────────────────────────────────
const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F3F6FA',
  },
  center: {
    flex: 1,
    backgroundColor: '#F3F6FA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    ...SF_TYPE.body,
    color: SF_COLORS.muted,
    marginTop: 12,
    textAlign: 'center',
  },
  retryButton: {
    backgroundColor: '#245FF2',
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 8,
    marginTop: 16,
  },
  retryText: {
    color: '#fff',
    ...SF_TYPE.buttonSmall,
  },

  // App bar
  appBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#fff',
    height: 58,
    paddingHorizontal: 24,
  },
  appBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  appBarTitle: {
    fontFamily: SF_FONTS.bold,
    fontSize: 21,
    lineHeight: 28,
    color: SF_COLORS.navy,
    marginLeft: 8,
  },
  appBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  roleBadge: {
    backgroundColor: SF_COLORS.bg,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  roleBadgeText: {
    color: SF_COLORS.muted,
    ...SF_TYPE.kicker,
  },
  logoutBtn: {
    marginLeft: 8,
  },

  // Scroll
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: 20,
    paddingHorizontal: 24,
    paddingBottom: 24,
  },

  // Greeting
  greetingTitle: {
    ...SF_TYPE.screenTitle,
    color: SF_COLORS.text,
  },
  greetingSubtitle: {
    ...SF_TYPE.secondary,
    color: SF_COLORS.muted,
    marginTop: 4,
  },

  // Notification banner
  notifBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF0FF',
    borderRadius: 10,
    padding: 13,
    marginTop: 12,
  },
  notifIcon: {
    marginRight: 12,
  },
  notifText: {
    flex: 1,
    color: '#245FF2',
    ...SF_TYPE.label,
  },
  notifBadge: {
    backgroundColor: '#245FF2',
    borderRadius: 100,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  notifBadgeText: {
    color: '#fff',
    ...SF_TYPE.badge,
  },

  // Cards
  card: {
    backgroundColor: '#fff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SF_COLORS.border,
    padding: 16,
    marginTop: 12,
  },
  cardTitle: {
    ...SF_TYPE.cardTitle,
    color: SF_COLORS.text,
    marginBottom: 10,
  },

  // Vehicle
  vehicleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  vehicleIconBox: {
    width: 52,
    height: 52,
    backgroundColor: '#EAF0FF',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vehicleInfo: {
    flex: 1,
    marginLeft: 12,
  },
  vehicleName: {
    ...SF_TYPE.cardTitle,
    color: SF_COLORS.text,
  },
  vehicleDetails: {
    ...SF_TYPE.secondary,
    color: SF_COLORS.muted,
    marginTop: 3,
  },
  linkText: {
    color: '#245FF2',
    ...SF_TYPE.label,
    marginTop: 10,
  },

  // Dark card
  darkCard: {
    backgroundColor: '#101D32',
    borderRadius: 14,
    padding: 18,
    marginTop: 12,
  },
  darkCardTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    columnGap: 8,
    rowGap: 6,
  },
  jobNumber: {
    color: '#B8C7DE',
    ...SF_TYPE.monoBold,
    flexShrink: 1,
    minWidth: 0,
  },
  yellowBadge: {
    backgroundColor: '#FFF4DC',
    borderRadius: 100,
    paddingHorizontal: 11,
    paddingVertical: 5,
    flexShrink: 0,
  },
  yellowBadgeText: {
    color: '#9A640D',
    ...SF_TYPE.badge,
  },
  darkCardTitle: {
    color: '#fff',
    ...SF_TYPE.screenTitle,
    marginTop: 10,
  },
  darkCardDesc: {
    color: '#C2D0E3',
    ...SF_TYPE.secondary,
    marginTop: 8,
  },
  darkCardFooter: {
    color: '#B8C7DE',
    ...SF_TYPE.caption,
    marginTop: 10,
  },

  // Buttons
  blueButton: {
    backgroundColor: '#245FF2',
    borderRadius: 10,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  blueButtonText: {
    color: '#fff',
    ...SF_TYPE.button,
  },

  // Appointment
  apptTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    columnGap: 8,
    rowGap: 6,
  },
  apptDate: {
    ...SF_TYPE.cardTitle,
    color: SF_COLORS.text,
    flexShrink: 1,
    minWidth: 0,
  },
  apptService: {
    ...SF_TYPE.secondaryMedium,
    color: SF_COLORS.text,
    marginTop: 9,
  },
  apptRef: {
    marginTop: 9,
  },
  apptRefGray: {
    color: SF_COLORS.muted,
    ...SF_TYPE.secondary,
  },
  apptRefBold: {
    color: SF_COLORS.text,
    ...SF_TYPE.monoBold,
  },

  // Footer
  footer: {
    textAlign: 'center',
    color: SF_COLORS.muted,
    ...SF_TYPE.caption,
    marginTop: 14,
  },
  hoursHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    columnGap: 8,
    rowGap: 6,
    marginBottom: 8,
  },
  hoursStatusPill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  hoursOpenPill: {
    backgroundColor: '#DCFCE7',
  },
  hoursClosedPill: {
    backgroundColor: '#FEE2E2',
  },
  hoursStatusText: {
    ...SF_TYPE.badge,
  },
  hoursOpenText: {
    color: '#15803D',
  },
  hoursClosedText: {
    color: '#B91C1C',
  },
  hoursGrid: {
    gap: 5,
    marginTop: 4,
  },
  hoursRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    columnGap: 8,
    rowGap: 2,
    paddingVertical: 2,
  },
  hoursDay: {
    ...SF_TYPE.secondaryMedium,
    color: SF_COLORS.muted,
    flexShrink: 1,
    minWidth: 0,
  },
  hoursVal: {
    ...SF_TYPE.secondaryMedium,
    color: SF_COLORS.text,
    flexShrink: 0,
  },
  hoursNote: {
    ...SF_TYPE.caption,
    color: '#B45309',
    marginTop: 10,
  },
});
