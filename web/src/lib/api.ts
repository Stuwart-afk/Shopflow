import axios from "axios";
import type {
  Appointment,
  AuditLog,
  ClosedDay,
  Customer,
  InspectionFinding,
  InspectionReport,
  Notification,
  OperatingHour,
  Part,
  PartPayload,
  PriceHistoryEntry,
  QualityInspectionAttempt,
  RepairEstimate,
  RepairJob,
  ReportSummary,
  Service,
  ServiceCategory,
  ServiceCategoryPayload,
  ServicePayload,
  StaffUser,
  StaffWorkspace,
  WalkInCustomerResponse,
} from "@/lib/types";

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

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const url = String(error?.config?.url || "");
    const isAuthRequest =
      url.includes("/auth/login") ||
      url.includes("/auth/register") ||
      url.includes("/auth/reset-password");
    if (status === 401 && !isAuthRequest && typeof window !== "undefined") {
      localStorage.removeItem("access_token");
      localStorage.removeItem("user");
      if (!window.location.pathname.startsWith("/login")) {
        window.location.assign(
          new URL("/login?expired=1", window.location.origin).toString(),
        );
      }
    }
    return Promise.reject(error);
  },
);

export const staffApi = {
  async appointments(): Promise<Appointment[]> {
    return (await api.get<Appointment[]>("/appointments")).data;
  },
  async createStaffAppointment(payload: {
    customer_id: string;
    vehicle_id: string;
    service_id: string;
    service_ids?: string[];
    start_at: string;
    notes?: string;
  }): Promise<Appointment> {
    return (await api.post<Appointment>("/appointments/staff", payload)).data;
  },
  async appointmentAvailability(
    date: string,
    durationMinutes = 60,
  ): Promise<{
    date: string;
    isClosed: boolean;
    closedReason: string | null;
    openTime: string | null;
    closeTime: string | null;
    capacity: number;
    slots: Array<{
      time: string;
      startAt: string;
      endAt: string;
      remaining: number;
      isFull: boolean;
      isPast: boolean;
    }>;
  }> {
    return (
      await api.get("/appointments/availability", {
        params: { date, durationMinutes },
      })
    ).data;
  },
  async appointmentBookableDates(days = 14): Promise<
    Array<{
      date: string;
      dayOfWeek: number;
      isClosed: boolean;
      closedReason: string | null;
      openTime: string | null;
      closeTime: string | null;
      capacity: number;
    }>
  > {
    return (
      await api.get("/appointments/bookable-dates", { params: { days } })
    ).data;
  },
  async reviewFinding(job:string,id:string,action:string,note:string){
    await api.patch(`/repair-jobs/${job}/findings/${id}`,{action,note});
  },
  async vehiclePhoto(id:string):Promise<string>{return (await api.get("/vehicle/"+id+"/photo")).data.uri},
  async findingPhoto(job:string,id:string,index=0):Promise<string>{
    return (await api.get(`/repair-jobs/${job}/findings/${id}/photo?index=${index}`)).data.uri;
  },
  async repairJobs(reviewJob?:string): Promise<RepairJob[]> {
    return (await api.get<RepairJob[]>("/repair-jobs",{params:{reviewJob}})).data;
  },
  async vehicleHistory(params: { vehicleId?: string; q?: string }): Promise<{
    vehicles: Array<{
      id: string;
      make: string;
      model: string;
      year: number;
      plate_number: string;
      customer_name: string;
      jobs: RepairJob[];
    }>;
  }> {
    return (
      await api.get("/repair-jobs/vehicle-history", { params })
    ).data;
  },
  async mechanics(): Promise<StaffUser[]> {
    return (await api.get<StaffUser[]>("/repair-jobs/mechanics")).data;
  },
  async inspectors(): Promise<StaffUser[]> {
    return (await api.get<StaffUser[]>("/repair-jobs/inspectors")).data;
  },
  async customers(): Promise<Customer[]> {
    return (await api.get<{ data: Customer[] }>("/customers")).data.data;
  },
  async reportSummary(params?: { from?: string; to?: string }): Promise<ReportSummary> {
    return (await api.get<ReportSummary>("/reports/summary", { params })).data;
  },
  async staffWorkspace(): Promise<StaffWorkspace> {
    return (await api.get<StaffWorkspace>("/staff/workspace")).data;
  },
  async notifications(): Promise<Notification[]> {
    return (await api.get<Notification[]>("/notifications/me")).data;
  },
  async markNotificationRead(id: string): Promise<Notification> {
    return (await api.post<Notification>(`/notifications/${id}/read`)).data;
  },
  async markAllNotificationsRead(): Promise<{ count?: number }> {
    return (await api.post<{ count?: number }>("/notifications/read-all")).data;
  },
  async createWalkInCustomer(payload: {
    name: string;
    email: string;
    phone?: string;
    plate_number: string;
    make: string;
    model: string;
    year: number;
  }): Promise<WalkInCustomerResponse> {
    return (await api.post<WalkInCustomerResponse>("/customers/walk-in", payload)).data;
  },
  async users(): Promise<StaffUser[]> {
    return (await api.get<StaffUser[]>("/admin/users")).data;
  },
  async createStaff(payload: {
    name: string;
    email: string;
    password: string;
    role: "admin" | "service_advisor" | "mechanic" | "vehicle_inspector";
  }): Promise<StaffUser> {
    return (await api.post<StaffUser>("/admin/users", payload)).data;
  },
  async auditLogs(): Promise<AuditLog[]> {
    return (await api.get<AuditLog[]>("/audit-logs")).data;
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
  ): Promise<StaffUser> {
    return (await api.patch<StaffUser>(`/admin/users/${id}`, payload)).data;
  },
  async servicesAll(): Promise<Service[]> {
    return (await api.get<Service[]>("/services/all")).data;
  },
  async servicesActive(): Promise<Service[]> {
    return (await api.get<Service[]>("/services")).data;
  },
  async serviceCategoriesAll(): Promise<ServiceCategory[]> {
    return (await api.get<ServiceCategory[]>("/services/categories/all")).data;
  },
  async createServiceCategory(payload: ServiceCategoryPayload): Promise<ServiceCategory> {
    return (await api.post<ServiceCategory>("/services/categories", payload)).data;
  },
  async updateServiceCategory(
    id: string,
    payload: Partial<ServiceCategoryPayload>,
  ): Promise<ServiceCategory> {
    return (await api.patch<ServiceCategory>(`/services/categories/${id}`, payload)).data;
  },
  async partsAll(): Promise<Part[]> {
    return (await api.get<Part[]>("/services/parts/all")).data;
  },
  async partsActive(): Promise<Part[]> {
    return (await api.get<Part[]>("/services/parts")).data;
  },
  async createPart(payload: PartPayload): Promise<Part> {
    return (await api.post<Part>("/services/parts", payload)).data;
  },
  async updatePart(id: string, payload: Partial<PartPayload>): Promise<Part> {
    return (await api.patch<Part>(`/services/parts/${id}`, payload)).data;
  },
  async servicePriceHistory(id: string): Promise<PriceHistoryEntry[]> {
    return (await api.get<PriceHistoryEntry[]>(`/services/${id}/price-history`)).data;
  },
  async partPriceHistory(id: string): Promise<PriceHistoryEntry[]> {
    return (await api.get<PriceHistoryEntry[]>(`/services/parts/${id}/price-history`)).data;
  },
  async changeServicePrice(
    id: string,
    payload: { price: string; reason: string },
  ): Promise<Service> {
    return (await api.post<Service>(`/services/${id}/price`, payload)).data;
  },
  async changePartPrice(
    id: string,
    payload: { price: string; reason: string },
  ): Promise<Part> {
    return (await api.post<Part>(`/services/parts/${id}/price`, payload)).data;
  },
  async createService(payload: ServicePayload): Promise<Service> {
    return (await api.post<Service>("/services", payload)).data;
  },
  async updateService(id: string, payload: Partial<ServicePayload>): Promise<Service> {
    return (await api.patch<Service>(`/services/${id}`, payload)).data;
  },
  async deactivateService(id: string): Promise<Service> {
    return (await api.patch<Service>(`/services/${id}/deactivate`)).data;
  },
  async operatingHours(): Promise<OperatingHour[]> {
    return (await api.get<OperatingHour[]>("/admin/operating-hours")).data;
  },
  async bookingSettings(): Promise<{ operating_hours: OperatingHour[]; closed_days: ClosedDay[] }> {
    return (await api.get<{ operating_hours: OperatingHour[]; closed_days: ClosedDay[] }>("/booking-settings")).data;
  },
  async saveOperatingHour(payload: OperatingHour): Promise<OperatingHour> {
    return (await api.put<OperatingHour>("/admin/operating-hours", payload)).data;
  },
  async closedDays(): Promise<ClosedDay[]> {
    return (await api.get<ClosedDay[]>("/admin/closed-days")).data;
  },
  async addClosedDay(payload: { date: string; reason?: string }): Promise<ClosedDay> {
    return (await api.post<ClosedDay>("/admin/closed-days", payload)).data;
  },
  async removeClosedDay(id: string): Promise<void> {
    await api.delete(`/admin/closed-days/${id}`);
  },
  async reviewCompletion(
    id: string,
    proposalId: string,
    decision: "confirm" | "clarify",
    feedback?: string,
  ) {
    await api.patch(`/repair-jobs/${id}/completion-estimate`, {
      proposalId,
      decision,
      feedback,
    });
  },
  async confirmAppointment(id: string, expectedUpdatedAt?:string): Promise<Appointment> {
    return (await api.post<Appointment>(`/appointments/${id}/confirm`, {}, {params:{expectedUpdatedAt}})).data;
  },
  async cancelAppointment(id: string, reason = "Cancelled by staff", expectedUpdatedAt?:string): Promise<Appointment> {
    return (await api.post<Appointment>(`/appointments/${id}/staff-cancel`, { reason }, {params:{expectedUpdatedAt}}))
      .data;
  },
  async markAppointmentNoShow(id: string, reason?: string, expectedUpdatedAt?:string): Promise<Appointment> {
    return (
      await api.post<Appointment>(`/appointments/${id}/no-show`, {
        ...(reason ? { reason } : {}),
      }, {params:{expectedUpdatedAt}})
    ).data;
  },
  async rescheduleAppointment(id: string, start_at: string, expectedUpdatedAt?:string): Promise<Appointment> {
    return (await api.patch<Appointment>(`/appointments/${id}/reschedule`, { start_at }, {params:{expectedUpdatedAt}}))
      .data;
  },
  async createRepairJob(payload: {
    appointment_id: string;
    complaint: string;
    odometer_reading?: number; odometer_reason?:string;
    assigned_mechanic_id?: string;
  }): Promise<RepairJob> {
    return (await api.post<RepairJob>("/repair-jobs", payload)).data;
  },
  async assignRepairJob(id: string, mechanic_id: string): Promise<RepairJob> {
    return (await api.patch<RepairJob>(`/repair-jobs/${id}/assign`, { mechanic_id })).data;
  },
  async updateRepairJobStatus(
    id: string,
    status: string,
    reason?: string,
  ): Promise<RepairJob> {
    return (
      await api.patch<RepairJob>(`/repair-jobs/${id}/status`, {
        status,
        ...(reason ? { reason } : {}),
      })
    ).data;
  },
  async assignInspector(id: string, inspector_id: string): Promise<RepairJob> {
    return (
      await api.patch<RepairJob>(`/repair-jobs/${id}/assign-inspector`, { inspector_id })
    ).data;
  },
  async getInspectionReport(id: string): Promise<InspectionReport> {
    return (await api.get<InspectionReport>(`/repair-jobs/${id}/inspection-report`)).data;
  },
  async createInspectionReport(
    id: string,
    findings: InspectionFinding[],
  ): Promise<InspectionReport> {
    return (
      await api.post<InspectionReport>(`/repair-jobs/${id}/inspection-report`, {
        findings,
      })
    ).data;
  },
  async updateInspectionReport(
    id: string,
    findings: InspectionFinding[],
  ): Promise<InspectionReport> {
    return (
      await api.patch<InspectionReport>(`/repair-jobs/${id}/inspection-report`, {
        findings,
      })
    ).data;
  },
  async saveInitial(id:string,existing:boolean,payload:unknown){
    return (await api.request<InspectionReport>({method:existing?'PATCH':'POST',url:'/repair-jobs/'+id+'/inspection-report',data:payload,timeout:45000})).data;
  },
  async submitInspectionReport(id: string,updated_at?:string): Promise<InspectionReport> {
    return (
      await api.post<InspectionReport>(`/repair-jobs/${id}/inspection-report/submit`,{updated_at})
    ).data;
  },
  async qcPhotos(job:string,id:string):Promise<{uri:string}[]>{
    return (await api.get('/repair-jobs/'+job+'/quality-inspections/evidence/'+id)).data;
  },
  async getQualityInspectionContext(id: string): Promise<RepairJob> {
    return (await api.get<RepairJob>(`/repair-jobs/${id}/quality-inspections`)).data;
  },
  async startQualityInspection(id: string): Promise<QualityInspectionAttempt> {
    return (
      await api.post<QualityInspectionAttempt>(
        `/repair-jobs/${id}/quality-inspections/start`,
      )
    ).data;
  },
  async updateQualityInspection(
    id: string,
    attemptId: string,
    payload: {
      updated_at?:string;
      notes?: string;
      checklist_items?: {
        id: string;
        result?: "pass" | "fail";
        notes?: string;
        failure_reason?: string | null;
        photos?:string[];
      }[];
    },
  ): Promise<QualityInspectionAttempt> {
    return (
      await api.patch<QualityInspectionAttempt>(
        `/repair-jobs/${id}/quality-inspections/${attemptId}`,
        payload,{timeout:45000},
      )
    ).data;
  },
  async addQualityInspectionCheck(
    id: string,
    attemptId: string,
    label: string,
  ): Promise<QualityInspectionAttempt> {
    return (
      await api.post<QualityInspectionAttempt>(
        `/repair-jobs/${id}/quality-inspections/${attemptId}/checks`,
        {
          label,
          is_required: true,
        },
      )
    ).data;
  },
  async submitQualityInspection(
    id: string,
    attemptId: string,updated_at?:string,
  ): Promise<QualityInspectionAttempt> {
    return (
      await api.post<QualityInspectionAttempt>(
        `/repair-jobs/${id}/quality-inspections/${attemptId}/submit`,{updated_at},
      )
    ).data;
  },
  async checkInRepairJob(id: string): Promise<RepairJob> {
    return (await api.post<RepairJob>(`/repair-jobs/${id}/check-in`)).data;
  },
  async completeDelivery(
    id: string,
    payload: {
      recipient_type: "registered_customer" | "authorized_representative";
      recipient_name: string;
      recipient_relationship?: string;
      identity_verification_method:
        | "government_id_sighted"
        | "customer_account_match"
        | "pickup_authorization"
        | "other";
      advisor_confirmed_identity: boolean;
    },
  ): Promise<RepairJob> {
    return (
      await api.post<RepairJob>(`/repair-jobs/${id}/complete-delivery`, payload)
    ).data;
  },
  async createEstimate(
    id: string,
    payload: {
      finding_ids?:string[];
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
  ): Promise<RepairEstimate> {
    return (await api.post<RepairEstimate>(`/repair-jobs/${id}/estimate`, payload)).data;
  },
};

export default api;
