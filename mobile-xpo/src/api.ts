import axios from "axios";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_URL } from "./config";

const client = axios.create({ baseURL: API_URL, timeout: 10000 });

export async function authHeaders() {
  const token = await AsyncStorage.getItem("access_token");
  return { Authorization: `Bearer ${token ?? ""}` };
}

export const api = {
  async getVehicles() {
    const response = await client.get("/vehicle", {
      headers: await authHeaders(),
    });
    return response.data?.data ?? [];
  },
  async updateVehicle(
    id: string,
    payload: {
      plate_number: string;
      make: string;
      model: string;
      year: number;
    },
  ) {
    const response = await client.put(`/vehicle/${id}`, payload, {
      headers: await authHeaders(),
    });
    return response.data?.data ?? response.data;
  },
  async deleteVehicle(id: string) {
    const response = await client.delete(`/vehicle/${id}`, {
      headers: await authHeaders(),
    });
    return response.data;
  },
  async getProfile() {
    const response = await client.get("/customers/me", {
      headers: await authHeaders(),
    });
    const profile = response.data?.data ?? response.data;
    return { ...profile.user, phone: profile.phone, customer_id: profile.id };
  },
  async updateProfile(payload: {
    name: string;
    email: string;
    phone?: string;
  }) {
    const response = await client.put("/customers/me", payload, {
      headers: await authHeaders(),
    });
    return response.data?.data ?? response.data;
  },
  async getServices() {
    const response = await client.get("/services", {
      headers: await authHeaders(),
    });
    return response.data ?? [];
  },
  async getServiceCategories() {
    const response = await client.get("/services/categories", {
      headers: await authHeaders(),
    });
    return response.data ?? [];
  },
  async getBookingSettings() {
    const response = await client.get("/booking-settings", {
      headers: await authHeaders(),
    });
    return response.data ?? { operating_hours: [], closed_days: [] };
  },
  async requestPasswordReset(email: string) {
    const response = await client.post("/auth/request-password-reset", {
      email,
    });
    return response.data;
  },
  async resetPassword(token: string, password: string) {
    const response = await client.post("/auth/reset-password", {
      token,
      password,
    });
    return response.data;
  },
  async getAppointments() {
    const response = await client.get("/appointments/me", {
      headers: await authHeaders(),
    });
    return response.data ?? [];
  },
  async createAppointment(payload: {
    vehicle_id: string;
    service_id: string;
    service_ids?: string[];
    start_at: string;
    notes?: string;
  }) {
    const response = await client.post("/appointments", payload, {
      headers: await authHeaders(),
    });
    return response.data;
  },
  async cancelAppointment(id: string) {
    const response = await client.post(
      `/appointments/${id}/cancel`,
      {},
      { headers: await authHeaders() },
    );
    return response.data;
  },
  async getRepairJobs() {
    const response = await client.get("/repair-jobs/me", {
      headers: await authHeaders(),
    });
    return response.data ?? [];
  },
  async decideEstimate(id: string, decision: "approved" | "rejected") {
    const response = await client.post(
      `/repair-jobs/${id}/estimate/decision`,
      { decision },
      { headers: await authHeaders() },
    );
    return response.data;
  },
  async decideEstimateItem(id: string, revision_item_id: string, decision: "approved" | "rejected" | "deferred") {
    const response = await client.post(`/repair-jobs/${id}/estimate/item-decision`, { revision_item_id, decision }, { headers: await authHeaders() });
    return response.data;
  },
  async getAssignedRepairJobs() {
    const response = await client.get("/repair-jobs/assigned", {
      headers: await authHeaders(),
    });
    return response.data ?? [];
  },
  async getAssignedInspectionJobs() {
    const response = await client.get("/repair-jobs/inspector-assigned", {
      headers: await authHeaders(),
    });
    return response.data ?? [];
  },
  async getInspectionReport(id: string) {
    const response = await client.get(`/repair-jobs/${id}/inspection-report`, {
      headers: await authHeaders(),
    });
    return response.data;
  },
  async createInspectionReport(id: string, findings: any[]) {
    const response = await client.post(
      `/repair-jobs/${id}/inspection-report`,
      { findings },
      { headers: await authHeaders() },
    );
    return response.data;
  },
  async updateInspectionReport(id: string, findings: any[]) {
    const response = await client.patch(
      `/repair-jobs/${id}/inspection-report`,
      { findings },
      { headers: await authHeaders() },
    );
    return response.data;
  },
  async submitInspectionReport(id: string) {
    const response = await client.post(
      `/repair-jobs/${id}/inspection-report/submit`,
      {},
      { headers: await authHeaders() },
    );
    return response.data;
  },
  async getQualityInspectionContext(id: string) {
    const response = await client.get(`/repair-jobs/${id}/quality-inspections`, {
      headers: await authHeaders(),
    });
    return response.data;
  },
  async startQualityInspection(id: string) {
    const response = await client.post(
      `/repair-jobs/${id}/quality-inspections/start`,
      {},
      { headers: await authHeaders() },
    );
    return response.data;
  },
  async updateQualityInspection(
    id: string,
    attemptId: string,
    payload: {
      notes?: string;
      checklist_items?: {
        id: string;
        result?: "pass" | "fail";
        notes?: string;
        failure_reason?: string | null;
      }[];
    },
  ) {
    const response = await client.patch(
      `/repair-jobs/${id}/quality-inspections/${attemptId}`,
      payload,
      { headers: await authHeaders() },
    );
    return response.data;
  },
  async addQualityInspectionCheck(
    id: string,
    attemptId: string,
    label: string,
    is_required = true,
  ) {
    const response = await client.post(
      `/repair-jobs/${id}/quality-inspections/${attemptId}/checks`,
      { label, is_required },
      { headers: await authHeaders() },
    );
    return response.data;
  },
  async submitQualityInspection(id: string, attemptId: string) {
    const response = await client.post(
      `/repair-jobs/${id}/quality-inspections/${attemptId}/submit`,
      {},
      { headers: await authHeaders() },
    );
    return response.data;
  },
  async updateRepairStatus(
    id: string,
    status: string,
    fields?: {
      inspection_findings?: string;
      work_performed?: string;
      quality_check_notes?: string;
    },
  ) {
    const response = await client.patch(
      `/repair-jobs/${id}/status`,
      { status, ...fields },
      { headers: await authHeaders() },
    );
    return response.data;
  },
  async updateRepairDocumentation(
    id: string,
    payload: {
      inspection_findings?: string;
      work_performed?: string;
      quality_check_notes?: string;
      parts_used?: {
        estimate_revision_item_id: string;
        part_name: string;
        part_number?: string;
        quantity: number;
        notes?: string;
      }[];
      labor_entries?: {
        estimate_revision_item_id: string;
        description: string;
        minutes_worked: number;
        notes?: string;
      }[];
    },
  ) {
    const response = await client.patch(
      `/repair-jobs/${id}/documentation`,
      payload,
      { headers: await authHeaders() },
    );
    return response.data;
  },
  async addRepairNote(
    id: string,
    note: string,
    visibility: "customer" | "internal" = "customer",
  ) {
    const response = await client.post(
      `/repair-jobs/${id}/notes`,
      { note, visibility },
      { headers: await authHeaders() },
    );
    return response.data;
  },
  async getNotifications() {
    const response = await client.get("/notifications/me", {
      headers: await authHeaders(),
    });
    return response.data ?? [];
  },
  async markNotificationRead(id: string) {
    const response = await client.post(
      `/notifications/${id}/read`,
      {},
      { headers: await authHeaders() },
    );
    return response.data;
  },
  async getServiceHistory() {
    const response = await client.get("/service-history/me", {
      headers: await authHeaders(),
    });
    return response.data ?? [];
  },
};
