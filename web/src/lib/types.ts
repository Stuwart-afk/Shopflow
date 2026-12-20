/**
 * Shared domain types for the ShopFlow web app.
 *
 * These mirror the backend Prisma models (backend/prisma/schema.prisma) as they
 * arrive over JSON: DateTime fields are ISO strings, Prisma Decimal fields may
 * be serialized as strings, and relations are only present when the backend
 * includes them, so most relation fields are optional.
 */

export type ISODateString = string;
/** Prisma Decimal values are serialized as strings; Int amounts as numbers. */
export type Money = number | string;

export type UserRole =
  | "admin"
  | "service_advisor"
  | "mechanic"
  | "vehicle_inspector"
  | "customer";

export type StaffRole = Exclude<UserRole, "customer">;

/** Lightweight user reference embedded in other records (author, actor, ...). */
export interface UserRef {
  id: string;
  name: string;
  email?: string;
  role?: UserRole | string;
}

export interface StaffUser extends UserRef {
  email: string;
  role: UserRole | string;
  is_active?: boolean;
  phone?: string | null;
  active_jobs?: number;
  created_at?: ISODateString;
  updated_at?: ISODateString;
  customer?: Customer | null;
}

/** Shape of the user object stored in localStorage after login. */
export interface SessionUser {
  id: string;
  name: string;
  email?: string;
  role: UserRole | string;
}

export interface Customer {
  id: string;
  user_id?: string;
  phone?: string | null;
  /** Some endpoints flatten user fields onto the customer. */
  name?: string;
  email?: string;
  created_at?: ISODateString;
  updated_at?: ISODateString;
  user?: (UserRef & { phone?: string | null }) | null;
  vehicles?: Vehicle[];
  appointments?: Appointment[];
}

export interface Vehicle {
  photo_version?:string|null;
  id: string;
  customer_id?: string;
  plate_number: string;
  make: string;
  model: string;
  year: number;
  created_at?: ISODateString;
  updated_at?: ISODateString;
  customer?: Customer | null;
}

export interface ServiceCategory {
  id: string;
  name: string;
  description?: string | null;
  is_active?: boolean;
  created_at?: ISODateString;
  updated_at?: ISODateString;
  _count?: {
    services?: number;
  };
}

export interface Service {
  id: string;
  name: string;
  category_id?: string;
  description?: string | null;
  labor_price?: Money;
  estimated_duration_minutes?: number;
  image_url?: string | null;
  is_active?: boolean;
  created_at?: ISODateString;
  updated_at?: ISODateString;
  category?: ServiceCategory | null;
}

export interface Part {
  id: string;
  name: string;
  description?: string | null;
  part_number?: string | null;
  unit_price?: Money;
  image_url?: string | null;
  is_active?: boolean;
  created_at?: ISODateString;
  updated_at?: ISODateString;
}

export interface PriceHistoryEntry {
  id: string;
  service_id?: string;
  part_id?: string;
  previous_price: Money;
  new_price: Money;
  changed_by?: string;
  reason: string;
  effective_at?: ISODateString;
  created_at?: ISODateString;
  actor?: UserRef | null;
}

export interface AppointmentService {
  id: string;
  appointment_id?: string;
  service_id: string;
  sort_order?: number;
  service?: Service | null;
}

export interface AppointmentHistoryEntry {
  id?: string;
  action?: string;
  status?: string;
  details?: string | null;
  note?: string | null;
  created_at?: ISODateString;
  actor?: UserRef | null;
  [key: string]: unknown;
}

export interface Appointment {
 booked_minutes?:number|null;
  id: string;
  customer_id: string;
  vehicle_id: string;
  service_id: string;
  start_at: ISODateString;
  end_at: ISODateString;
  status: string;
  is_overloaded?: boolean;
  slots_remaining?: number | null;
  no_show_after?: string;
  notes?: string | null;
  cancellation_reason?: string | null;
  created_at?: ISODateString;
  updated_at?: ISODateString;
  customer?: Customer | null;
  vehicle?: Vehicle | null;
  service?: Service | null;
  services?: AppointmentService[];
  repair_job?: RepairJob | null;
  history?: AppointmentHistoryEntry[];
}

export interface EstimateItem {
  id: string;
  estimate_id?: string;
  revision_id?: string;
  catalog_service_id?: string | null;
  catalog_part_id?: string | null;
  description: string;
  quantity: number;
  unit_price: number;
  item_type: "labor" | "part" | string;
  source_type?: string;
  source_id?: string | null;
  source_label?: string;
  /** Present on revision items. */
  decision?: "pending" | "approved" | "rejected" | "deferred" | string;
  decision_at?: ISODateString | null;
  catalog_service?: Service | null;
  catalog_part?: Part | null;
}

export interface EstimateRevision {
  id: string;
  estimate_id?: string;
  revision_number: number;
  description: string;
  labor_amount: number;
  parts_amount: number;
  total_amount: number;
  status: string;
  customer_decision_at?: ISODateString | null;
  created_by?: string;
  created_at?: ISODateString;
  items?: EstimateItem[];
}

export interface RepairEstimate {
  id: string;
  repair_job_id?: string;
  description: string;
  labor_amount: number;
  parts_amount: number;
  total_amount: number;
  status: string;
  customer_decision_at?: ISODateString | null;
  created_at?: ISODateString;
  updated_at?: ISODateString;
  items?: EstimateItem[];
  revisions?: EstimateRevision[];
}

export interface JobNote {
  id: string;
  repair_job_id?: string;
  author_id?: string;
  note: string;
  visibility: "customer" | "internal" | string;
  created_at: ISODateString;
  author?: { id: string; name: string; role: UserRole | string } | null;
}

export interface JobStatusHistory {
  id: string;
  repair_job_id?: string;
  old_status?: string | null;
  new_status: string;
  changed_by?: string;
  changed_at: ISODateString;
}

export interface InspectionFinding {
  photos?:{uri:string}[];
  id?: string;
  inspection_report_id?: string;
  component: string;
  description: string;
  result: string;
  severity: string;
  recommendation: string;
  source: string;
  created_at?: ISODateString;
  updated_at?: ISODateString;
}

export interface InspectionReport {
  no_issue_note?:string|null;
  job_number?: string;
  vehicle?: Pick<Vehicle, "year" | "make" | "model" | "plate_number">;
  odometer_reading?: number | null;
  id: string;
  repair_job_id?: string;
  status: string;
  submitted_at?: ISODateString | null;
  submitted_by?: string | null;
  created_at?: ISODateString;
  updated_at?: ISODateString;
  submitter?: UserRef | null;
  findings?: InspectionFinding[];
}

export interface ChecklistItem {
  photos?:{uri:string}[]; _count?:{photos:number};
  id: string;
  attempt_id?: string;
  estimate_revision_item_id?: string | null;
  label: string;
  is_required?: boolean;
  result?: "pass" | "fail" | string | null;
  notes?: string | null;
  failure_reason?: string | null;
  created_at?: ISODateString;
  updated_at?: ISODateString;
  estimate_revision_item?: EstimateItem | null;
}

export interface QualityInspectionAttempt {
  id: string;
  repair_job_id?: string;
  estimate_revision_id?: string;
  inspector_id?: string;
  submitted_by?: string | null;
  attempt_number: number;
  status: string;
  outcome?: "passed" | "failed" | string | null;
  notes?: string | null;
  started_at?: ISODateString;
  submitted_at?: ISODateString | null;
  created_at?: ISODateString;
  updated_at?: ISODateString;
  inspector?: UserRef | null;
  submitter?: UserRef | null;
  checklist_items?: ChecklistItem[];
  estimate_revision?: EstimateRevision | null;
}

export interface RepairPartUsed {
  id: string;
  repair_job_id?: string;
  part_name: string;
  part_number?: string | null;
  quantity: number;
  notes?: string | null;
  estimate_revision_item_id?: string | null;
  created_by?: string;
  created_at?: ISODateString;
}

export interface RepairLaborEntry {
  id: string;
  repair_job_id?: string;
  description: string;
  minutes_worked: number;
  notes?: string | null;
  estimate_revision_item_id?: string | null;
  created_by?: string;
  created_at?: ISODateString;
}

export interface VehicleDelivery {
  id: string;
  repair_job_id?: string;
  recipient_type: string;
  recipient_name: string;
  recipient_relationship?: string | null;
  identity_verification_method: string;
  identity_verified: boolean;
  delivered_by_id?: string;
  delivered_at: ISODateString;
  created_at?: ISODateString;
  advisor?: UserRef | null;
}

export interface AdditionalFinding {
  created_at?:string;
 number:number; photo_count:number; reviewer_id?:string; mine?:boolean; verification_note?:string;
  id: string; title: string; description: string; recommendation: string;
  minutes: number; severity: string; status: string; blocking: boolean;
  has_photo: boolean; review_note?: string; revision_id?: string;
}
export interface RepairJob {
  review_history?: Array<{id:string;action:string;created_at:string;actor:{name:string};at?:string;finding_id?:string;status?:string;note?:string}>;
  additional_findings?: AdditionalFinding[];
  estimated_completion_at?: string | null;
  suggested_completion_at?: string | null;
  completion_proposal?: {
    created_at?:string;
    id: string;
    at: string;
    state: "pending" | "confirmed" | "clarification";
    note: string;
    feedback?: string;
  } | null;
  eta_review?:string; eta_minutes?:number;
  completion_source?:
    | "review"
    | "pending"
    | "advisor"
    | "appointment"
    | "work_start"
    | "closed"
    | "paused"
    | "unavailable";
  id: string;
  job_number: string;
  appointment_id: string;
  vehicle_id: string;
  assigned_mechanic_id?: string | null;
  assigned_inspector_id?: string | null;
  status: string;
  complaint: string;
  odometer_reading?: number | null;
  inspection_findings?: string | null;
  work_performed?: string | null;
  quality_check_notes?: string | null;
  checked_in_at?: ISODateString | null;
  checked_in_by?: string | null;
  work_started_at?: ISODateString | null;
  completed_at?: ISODateString | null;
  delivered_at?: ISODateString | null;
  created_at?: ISODateString;
  updated_at?: ISODateString;
  appointment?: Appointment | null;
  vehicle?: Vehicle | null;
  assigned_mechanic?: UserRef | null;
  assigned_inspector?: UserRef | null;
  notes?: JobNote[];
  status_history?: JobStatusHistory[];
  estimate?: RepairEstimate | null;
  parts_used?: RepairPartUsed[];
  labor_entries?: RepairLaborEntry[];
  inspection_report?: InspectionReport | null;
  quality_inspections?: QualityInspectionAttempt[];
  delivery?: VehicleDelivery | null;
}

export interface Notification {
  chat_job_id?:string;chat_thread?:string;
  id: string;
  user_id?: string;
  type: string;
  message: string;
  read_at?: ISODateString | null;
  created_at: ISODateString;
}

export interface AuditLog {
  id: string;
  actor_id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details?: string | null;
  created_at: ISODateString;
  actor?: UserRef | null;
}

export interface OperatingHour {
  id?: string;
  day_of_week: number;
  open_time: string;
  close_time: string;
  is_closed: boolean;
  capacity: number;
}

export interface ClosedDay {
  id: string;
  date: ISODateString;
  reason?: string | null;
  created_at?: ISODateString;
}

/** Response of GET /staff/workspace. */
export interface StaffWorkspace {
  appointments: Appointment[];
  jobs: RepairJob[];
  mechanics: StaffUser[];
  customers: Customer[];
  inspectors?: StaffUser[];
}

/** Response of GET /reports/summary. Keys vary by report; values are numeric or nested. */
export interface ReportSummary {
  appointments?: number;
  openJobs?: number;
  awaitingApproval?: number;
  inProgress?: number;
  readyForPickup?: number;
  completedJobs?: number;
  onHold?: number;
  qcFirstPassRate?: number;
  hasOperatingHours?: boolean;
  activeServiceCount?: number;
  [key: string]: unknown;
}

export interface ServiceCategoryPayload {
  name: string;
  description?: string;
  is_active?: boolean;
}

export interface PartPayload {
  name: string;
  description?: string;
  part_number?: string;
  unit_price: string;
  image_url?: string;
  is_active?: boolean;
}

export interface ServicePayload {
  name: string;
  category_id: string;
  description?: string;
  labor_price: string;
  estimated_duration_minutes: number;
  image_url?: string;
  is_active?: boolean;
}

export interface WalkInCustomerResponse {
  activationSent?:boolean;
  customer?: Customer;
  vehicle?: Vehicle;
}

/** Extracts a user-facing error message from an axios-style error. */
export function getErrorMessage(err: unknown, fallback = ""): string {
  if (err && typeof err === "object") {
    const response = (err as { response?: { data?: { message?: unknown } } })
      .response;
    const message = response?.data?.message;
    if (Array.isArray(message)) {
      const parts = message.filter((m): m is string => typeof m === "string");
      if (parts.length) return parts.join(" • ");
    } else if (typeof message === "string" && message) {
      return message;
    }
  }
  return fallback;
}

/** Raw axios `response.data.message` (string | string[] | undefined), for code that formats it itself. */
export function getErrorPayloadMessage(err: unknown): string | string[] | undefined {
  if (err && typeof err === "object") {
    const message = (err as { response?: { data?: { message?: unknown } } })
      .response?.data?.message;
    if (typeof message === "string") return message;
    if (Array.isArray(message)) {
      return message.filter((m): m is string => typeof m === "string");
    }
  }
  return undefined;
}
