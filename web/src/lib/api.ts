import axios from "axios";

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001",
  timeout: 10000,
});
api.interceptors.request.use((config) => {
  const token =
    typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export const staffApi = {
  async appointments() {
    return (await api.get("/appointments")).data;
  },
  async createStaffAppointment(payload: {
    customer_id: string;
    vehicle_id: string;
    service_id: string;
    start_at: string;
    notes?: string;
  }) {
    return (await api.post("/appointments/staff", payload)).data;
  },
  async repairJobs() {
    return (await api.get("/repair-jobs")).data;
  },
  async mechanics() {
    return (await api.get("/repair-jobs/mechanics")).data;
  },
  async inspectors() {
    return (await api.get("/repair-jobs/inspectors")).data;
  },
  async customers() {
    return (await api.get("/customers")).data.data;
  },
  async reportSummary() {
    return (await api.get("/reports/summary")).data;
  },
  async staffWorkspace() {
    return (await api.get("/staff/workspace")).data;
  },
  async notifications() {
    return (await api.get("/notifications/me")).data;
  },
  async users() {
    return (await api.get("/admin/users")).data;
  },
  async createStaff(payload: {
    name: string;
    email: string;
    password: string;
    role: "admin" | "service_advisor" | "mechanic" | "vehicle_inspector";
  }) {
    return (await api.post("/admin/users", payload)).data;
  },
  async auditLogs() {
    return (await api.get("/audit-logs")).data;
  },
  async updateUser(
    id: string,
    payload: {
      role?:
        | "admin"
        | "service_advisor"
        | "mechanic"
        | "vehicle_inspector"
        | "customer";
      is_active?: boolean;
    },
  ) {
    return (await api.patch(`/admin/users/${id}`, payload)).data;
  },
  async servicesAll() {
    return (await api.get("/services/all")).data;
  },
  async servicesActive() {
    return (await api.get("/services")).data;
  },
  async serviceCategoriesAll() {
    return (await api.get("/services/categories/all")).data;
  },
  async createServiceCategory(payload: any) {
    return (await api.post("/services/categories", payload)).data;
  },
  async updateServiceCategory(id: string, payload: any) {
    return (await api.patch(`/services/categories/${id}`, payload)).data;
  },
  async partsAll() {
    return (await api.get("/services/parts/all")).data;
  },
  async partsActive() {
    return (await api.get("/services/parts")).data;
  },
  async createPart(payload: any) {
    return (await api.post("/services/parts", payload)).data;
  },
  async updatePart(id: string, payload: any) {
    return (await api.patch(`/services/parts/${id}`, payload)).data;
  },
  async servicePriceHistory(id: string) {
    return (await api.get(`/services/${id}/price-history`)).data;
  },
  async partPriceHistory(id: string) {
    return (await api.get(`/services/parts/${id}/price-history`)).data;
  },
  async changeServicePrice(id: string, payload: { price: string; reason: string }) {
    return (await api.post(`/services/${id}/price`, payload)).data;
  },
  async changePartPrice(id: string, payload: { price: string; reason: string }) {
    return (await api.post(`/services/parts/${id}/price`, payload)).data;
  },
  async createService(payload: any) {
    return (await api.post("/services", payload)).data;
  },
  async updateService(id: string, payload: any) {
    return (await api.patch(`/services/${id}`, payload)).data;
  },
  async deactivateService(id: string) {
    return (await api.patch(`/services/${id}/deactivate`)).data;
  },
  async operatingHours() {
    return (await api.get("/admin/operating-hours")).data;
  },
  async saveOperatingHour(payload: any) {
    return (await api.put("/admin/operating-hours", payload)).data;
  },
  async closedDays() {
    return (await api.get("/admin/closed-days")).data;
  },
  async addClosedDay(payload: any) {
    return (await api.post("/admin/closed-days", payload)).data;
  },
  async removeClosedDay(id: string) {
    return (await api.delete(`/admin/closed-days/${id}`)).data;
  },
  async confirmAppointment(id: string) {
    return (await api.post(`/appointments/${id}/confirm`)).data;
  },
  async cancelAppointment(id: string, reason = "Cancelled by staff") {
    return (await api.post(`/appointments/${id}/staff-cancel`, { reason }))
      .data;
  },
  async rescheduleAppointment(id: string, start_at: string) {
    return (await api.patch(`/appointments/${id}/reschedule`, { start_at }))
      .data;
  },
  async createRepairJob(payload: {
    appointment_id: string;
    complaint: string;
    odometer_reading?: number;
    assigned_mechanic_id?: string;
  }) {
    return (await api.post("/repair-jobs", payload)).data;
  },
  async assignRepairJob(id: string, mechanic_id: string) {
    return (await api.patch(`/repair-jobs/${id}/assign`, { mechanic_id })).data;
  },
  async updateRepairJobStatus(id: string, status: string) {
    return (await api.patch(`/repair-jobs/${id}/status`, { status })).data;
  },
  async assignInspector(id: string, inspector_id: string) {
    return (
      await api.patch(`/repair-jobs/${id}/assign-inspector`, { inspector_id })
    ).data;
  },
  async getInspectionReport(id: string) {
    return (await api.get(`/repair-jobs/${id}/inspection-report`)).data;
  },
  async createInspectionReport(id: string, findings: any[]) {
    return (
      await api.post(`/repair-jobs/${id}/inspection-report`, { findings })
    ).data;
  },
  async updateInspectionReport(id: string, findings: any[]) {
    return (
      await api.patch(`/repair-jobs/${id}/inspection-report`, { findings })
    ).data;
  },
  async submitInspectionReport(id: string) {
    return (await api.post(`/repair-jobs/${id}/inspection-report/submit`)).data;
  },
  async getQualityInspectionContext(id: string) {
    return (await api.get(`/repair-jobs/${id}/quality-inspections`)).data;
  },
  async startQualityInspection(id: string) {
    return (await api.post(`/repair-jobs/${id}/quality-inspections/start`)).data;
  },
  async updateQualityInspection(id: string, attemptId: string, payload: {
    notes?: string;
    checklist_items?: {
      id: string;
      result?: "pass" | "fail";
      notes?: string;
      failure_reason?: string | null;
    }[];
  }) {
    return (await api.patch(`/repair-jobs/${id}/quality-inspections/${attemptId}`, payload)).data;
  },
  async addQualityInspectionCheck(id: string, attemptId: string, label: string) {
    return (await api.post(`/repair-jobs/${id}/quality-inspections/${attemptId}/checks`, {
      label,
      is_required: true,
    })).data;
  },
  async submitQualityInspection(id: string, attemptId: string) {
    return (await api.post(`/repair-jobs/${id}/quality-inspections/${attemptId}/submit`)).data;
  },
  async checkInRepairJob(id: string) {
    return (await api.post(`/repair-jobs/${id}/check-in`)).data;
  },
  async completeDelivery(id: string, payload: {
    recipient_type: "registered_customer" | "authorized_representative";
    recipient_name: string;
    recipient_relationship?: string;
    identity_verification_method: "government_id_sighted" | "customer_account_match" | "pickup_authorization" | "other";
    advisor_confirmed_identity: boolean;
  }) {
    return (await api.post(`/repair-jobs/${id}/complete-delivery`, payload)).data;
  },
  async createEstimate(
    id: string,
    payload: {
      description: string;
      labor_amount: number;
      parts_amount: number;
      items?: {
        description: string;
        quantity: number;
        unit_price: number;
        catalog_service_id?: string;
        catalog_part_id?: string;
        item_type: "labor" | "part";
        source_type:
          | "requested_service"
          | "inspection_finding"
          | "documented_requirement";
        source_id?: string;
        source_label: string;
      }[];
    },
  ) {
    return (await api.post(`/repair-jobs/${id}/estimate`, payload)).data;
  },
};

export default api;
