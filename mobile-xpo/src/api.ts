import { create } from "axios";
import { API_URL } from "./config";
import { authStorage } from "./lib/authStorage";

const client = create({ baseURL: API_URL, timeout: 10000 });

let sessionExpiredHandler: (() => void) | null = null;
let handlingSessionExpiry = false;

export function setSessionExpiredHandler(handler: (() => void) | null) {
  sessionExpiredHandler = handler;
}

client.interceptors.request.use(async (config) => {
  const token = await authStorage.getToken();
  if (token) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

client.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error?.response?.status;
    const url = String(error?.config?.url || "");
    const isAuthRequest =
      url.includes("/auth/login") ||
      url.includes("/auth/register") ||
      url.includes("/auth/reset-password");
    if (status === 401 && !isAuthRequest && !handlingSessionExpiry) {
      handlingSessionExpiry = true;
      try {
        await authStorage.clearSession();
        sessionExpiredHandler?.();
      } finally {
        setTimeout(() => {
          handlingSessionExpiry = false;
        }, 1000);
      }
    }
    return Promise.reject(error);
  },
);

export async function authHeaders() {
  const token = await authStorage.getToken();
  return { Authorization: `Bearer ${token ?? ""}` };
}

function vehiclePayload(fields:Record<string,unknown>,photo?:string|null){
 if(photo===undefined)return fields;
 if(photo===null)return {...fields,remove_photo:"true"};
 const data=new FormData();
 for(const [key,value] of Object.entries(fields))if(value!==undefined)data.append(key,String(value));
 data.append("photo",{uri:photo,name:"vehicle.jpg",type:"image/jpeg"} as unknown as Blob);
 return data;
}
export const api = {
  async vehiclePhoto(id:string):Promise<string>{return (await client.get("/vehicle/"+id+"/photo")).data.uri},
  async getVehicles() {
    const response = await client.get("/vehicle", {
      headers: await authHeaders(),
    });
    return response.data?.data ?? [];
  },
  async createVehicle(payload: {
    plate_number: string;
    make: string;
    model: string;
    year: number;
    odometer?: number;
  },photo?:string|null) {
    const response = await client.post("/vehicle",vehiclePayload(payload,photo), {
      headers:photo?{"Content-Type":"multipart/form-data"}:await authHeaders(),timeout:30000,
    });
    return response.data?.data ?? response.data;
  },
  async updateVehicle(
    id: string,
    payload: {
      plate_number: string;
      make: string;
      model: string;
      year: number;
    },photo?:string|null
  ) {
    const response = await client.put(`/vehicle/${id}`, vehiclePayload(payload,photo), {
      headers:photo?{"Content-Type":"multipart/form-data"}:await authHeaders(),timeout:30000,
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
    return { ...profile.user,first_name:profile.first_name,middle_name:profile.middle_name,last_name:profile.last_name,suffix:profile.suffix,address:profile.address, phone: profile.phone, customer_id: profile.id };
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
  async getBookableDates(days = 21) {
    const response = await client.get("/appointments/bookable-dates", {
      params: { days },
      headers: await authHeaders(),
    });
    return Array.isArray(response.data) ? response.data : [];
  },
  async getAppointmentAvailability(params: {
    date: string;
    durationMinutes: number;
    excludeAppointmentId?: string;
  }) {
    const response = await client.get("/appointments/availability", {
      params,
      headers: await authHeaders(),
    });
    return response.data;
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
  async cancelAppointment(id: string, expectedUpdatedAt?:string) {
    const response = await client.post(
      `/appointments/${id}/cancel`,
      {},
      { headers: await authHeaders(),params:{expectedUpdatedAt} },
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
  async decideEstimateItem(
    id: string,
    revision_item_id: string,
    decision: "approved" | "rejected" | "deferred",
  ) {
    const response = await client.post(
      `/repair-jobs/${id}/estimate/item-decision`,
      { revision_item_id, decision },
      { headers: await authHeaders() },
    );
    return response.data;
  },
  async submitEstimateDecisions(
    id: string,
    decisions: {
      revision_item_id: string;
      decision: "approved" | "rejected" | "deferred";
    }[],
  ) {
    const response = await client.post(
      `/repair-jobs/${id}/estimate/decisions`,
      { decisions },
      { headers: await authHeaders() },
    );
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
  async getVehicleHistory(params: { vehicleId?: string; q?: string }) {
    const response = await client.get("/repair-jobs/vehicle-history", {
      params,
      headers: await authHeaders(),
    });
    return response.data ?? { vehicles: [] };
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
  async saveInitial(id:string,existing:boolean,payload:unknown){
    return (await client.request({method:existing?'PATCH':'POST',url:'/repair-jobs/'+id+'/inspection-report',data:payload,headers:await authHeaders(),timeout:45000})).data;
  },
  async submitInspectionReport(id: string,updated_at?:string) {
    const response = await client.post(
      `/repair-jobs/${id}/inspection-report/submit`,
      {updated_at},
      { headers: await authHeaders() },
    );
    return response.data;
  },
  async qcPhotos(job:string,id:string):Promise<{uri:string}[]>{
    return (await client.get('/repair-jobs/'+job+'/quality-inspections/evidence/'+id)).data;
  },
  async getQualityInspectionContext(id: string) {
    const response = await client.get(
      `/repair-jobs/${id}/quality-inspections`,
      {
        headers: await authHeaders(),
      },
    );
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
  ) {
    const response = await client.patch(
      `/repair-jobs/${id}/quality-inspections/${attemptId}`,
      payload,
      {timeout:45000, headers: await authHeaders() },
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
  async submitQualityInspection(id: string, attemptId: string,updated_at?:string) {
    const response = await client.post(
      `/repair-jobs/${id}/quality-inspections/${attemptId}/submit`,
      {updated_at},
      { headers: await authHeaders() },
    );
    return response.data;
  },
  async proposeCompletion(id: string, at: string, note: string) {
    return (
      await client.post(
        `/repair-jobs/${id}/completion-proposals`,
        { at, note },
        { headers: await authHeaders() },
      )
    ).data;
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
  async verifyFinding(job:string,id:string,action:string,note:string){
    await client.patch(`/repair-jobs/${job}/findings/${id}`,{action,note});
  },
  async reportFinding(id:string, data:FormData){
    return (await client.post(`/repair-jobs/${id}/findings`,data,{headers:{"Content-Type":"multipart/form-data"},timeout:30000})).data;
  },
  async findingPhoto(job:string,id:string,index=0):Promise<string>{
    return (await client.get(`/repair-jobs/${job}/findings/${id}/photo?index=${index}`)).data.uri;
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
  async markAllNotificationsRead() {
    const response = await client.post(
      "/notifications/read-all",
      {},
      { headers: await authHeaders() },
    );
    return response.data;
  },
  async registerPushToken(token: string) {
    const response = await client.post(
      "/notifications/push-token",
      { token },
      { headers: await authHeaders() },
    );
    return response.data;
  },
  async rescheduleMyAppointment(
    id: string,
    payload: { start_at: string; notes?: string }, expectedUpdatedAt?:string,
  ) {
    const response = await client.patch(
      `/appointments/me/${id}/reschedule`,
      payload,
      { headers: await authHeaders(),params:{expectedUpdatedAt} },
    );
    return response.data;
  },
  async cancelMyAppointment(id: string, reason?: string) {
    const response = await client.post(
      `/appointments/${id}/cancel`,
      { reason },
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
  async changePassword(payload: {
    current_password: string;
    new_password: string;
  }) {
    const response = await client.post("/auth/change-password", payload, {
      headers: await authHeaders(),
    });
    return response.data;
  },
};

export { client };
