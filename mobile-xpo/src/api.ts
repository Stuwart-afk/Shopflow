import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL } from './config';

const client = axios.create({ baseURL: API_URL, timeout: 10000 });

export async function authHeaders() {
  const token = await AsyncStorage.getItem('access_token');
  return { Authorization: `Bearer ${token ?? ''}` };
}

export const api = {
  async getVehicles() { const response = await client.get('/vehicle', { headers: await authHeaders() }); return response.data?.data ?? []; },
  async getServices() { const response = await client.get('/services', { headers: await authHeaders() }); return response.data ?? []; },
  async getAppointments() { const response = await client.get('/appointments/me', { headers: await authHeaders() }); return response.data ?? []; },
  async createAppointment(payload: { vehicle_id: string; service_id: string; start_at: string; notes?: string }) { const response = await client.post('/appointments', payload, { headers: await authHeaders() }); return response.data; },
  async cancelAppointment(id: string) { const response = await client.post(`/appointments/${id}/cancel`, {}, { headers: await authHeaders() }); return response.data; },
  async getRepairJobs() { const response = await client.get('/repair-jobs/me', { headers: await authHeaders() }); return response.data ?? []; },
  async decideEstimate(id: string, decision: 'approved' | 'rejected') { const response = await client.post(`/repair-jobs/${id}/estimate/decision`, { decision }, { headers: await authHeaders() }); return response.data; },
  async getAssignedRepairJobs() { const response = await client.get('/repair-jobs/assigned', { headers: await authHeaders() }); return response.data ?? []; },
  async updateRepairStatus(id: string, status: string, fields?: { inspection_findings?: string; work_performed?: string; quality_check_notes?: string }) { const response = await client.patch(`/repair-jobs/${id}/status`, { status, ...fields }, { headers: await authHeaders() }); return response.data; },
  async addRepairNote(id: string, note: string, visibility: 'customer' | 'internal' = 'customer') { const response = await client.post(`/repair-jobs/${id}/notes`, { note, visibility }, { headers: await authHeaders() }); return response.data; },
  async getNotifications() { const response = await client.get('/notifications/me', { headers: await authHeaders() }); return response.data ?? []; },
  async markNotificationRead(id: string) { const response = await client.post(`/notifications/${id}/read`, {}, { headers: await authHeaders() }); return response.data; },
  async getServiceHistory() { const response = await client.get('/service-history/me', { headers: await authHeaders() }); return response.data ?? []; },
};
