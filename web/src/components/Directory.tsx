"use client";
import {
  useState,
  useEffect,
  useCallback,
  useRef,
  type FormEvent,
} from "react";
import Link from "next/link";
import StaffFrame from "./StaffFrame";
import VehiclePhoto from "./VehiclePhoto";
import NewAppointmentModal from "./NewAppointmentModal";
import api, { staffApi } from "@/lib/api";
import {
  type Customer,
  type Vehicle,
  type RepairJob,
  type Service,
  getErrorMessage,
} from "@/lib/types";
import { printReleaseSlip } from "@/lib/printReleaseSlip";
import { formatPeso, statusLabel } from "@/lib/workflow";
import { formatPhPlateInput } from "@/lib/plateNumber";
import { useRealtimeSync } from "@/lib/useRealtimeSync";
import "./directory.css";

import { ProfileFields } from "./ProfileFields";
import { full, basics, extra, type Fields } from "./catalog";
type Archive = Fields & {
  archived_at?: string | null;
  archive_request?: string | null;
};
type Car = Vehicle &
  Archive & {
    odometer?: number | null;
    repair_jobs: Pick<RepairJob, "id" | "status" | "job_number">[];
  };
type Person = Omit<Customer, "vehicles"> &
  Archive & { vehicles: Car[]; walk_in: boolean; activation_pending: boolean };
type Visit = {
  id: string;
  vehicle_id: string;
  start_at: string;
  status: string;
  service?: { name: string };
  repair_job?: { id: string; job_number: string };
};
type Mode =
  | "contact"
  | "register"
  | "edit"
  | "add"
  | "archive"
  | "restore"
  | "request"
  | "decline"
  | "invite";
type Props = {
  kind: "vehicles" | "customers";
  role: "admin" | "advisor";
  id?: string;
};
const name = (c?: Person) => c?.user?.name || "Unnamed customer";
const label = (v: Car) => [v.year, v.make, v.model].join(" ");
const date = (d?: string | null) =>
  d
    ? new Date(d).toLocaleDateString("en-PH", {
        timeZone: "Asia/Manila",
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "Not recorded";
const normalize = (s: string) => s.toLowerCase().replace(/[\s+-]/g, "");
const titles: Record<Mode, string> = {
  contact: "Edit customer",
  register: "Register customer",
  add: "Register vehicle",
  edit: "Edit vehicle",
  archive: "Archive record",
  restore: "Restore record",
  request: "Request archiving",
  decline: "Decline request",
  invite: "Resend activation email",
};
const activeCars = (p: Person) => p.vehicles.filter((v) => !v.archived_at);

export default function Directory({ role, kind, id }: Props) {
  const vehicle = kind === "vehicles",
    title = vehicle ? "Vehicles" : "Customers",
    base = "/" + role + "/",
    admin = role === "admin";
  const [people, setPeople] = useState<Person[]>([]),
    [jobs, setJobs] = useState<RepairJob[]>([]),
    [visits, setVisits] = useState<Visit[]>([]);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [query, search] = useState(""),
    [filter, setFilter] = useState("Active"),
    [page, paginate] = useState(0),
    [tab, setTab] = useState("Overview");
  const [viewing, view] = useState(false);
  const [mode, show] = useState<Mode | null>(null),
    [booking, book] = useState(false),
    [services, setServices] = useState<Service[]>([]);
  const seq = useRef(0);
  const load = useCallback(async () => {
    const serial = ++seq.current;
    try {
      const rows: Person[] = (await api.get("/directory")).data;
      const owner =
        id &&
        rows.find((c) =>
          vehicle ? c.vehicles.some((v) => v.id === id) : c.id === id,
        );
      if (id && !owner) throw new Error("Record not found");
      const [repairs, appointments] = owner
        ? await Promise.all([
            api.get("/repair-jobs", { params: { customer: owner.id } }),
            api.get("/directory/customers/" + owner.id + "/visits"),
          ])
        : [];
      if (serial !== seq.current) return;
      setPeople(rows);
      setJobs(
        (repairs?.data ?? []).filter(
          (j: RepairJob) => !vehicle || j.vehicle_id === id,
        ),
      );
      setVisits(
        (appointments?.data ?? [])
          .filter((a: Visit) => !vehicle || a.vehicle_id === id)
          .map((a: Visit) =>
            a.status === "requested" && Date.parse(a.start_at) < Date.now()
              ? { ...a, status: "expired" }
              : a,
          ),
      );
      setError("");
    } catch (e) {
      if (serial === seq.current)
        setError(
          getErrorMessage(e, "Unable to load this directory or record."),
        );
    } finally {
      if (serial === seq.current) setLoading(false);
    }
  }, [id, vehicle]);
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if(active&&new URLSearchParams(location.search).has("requests"))setFilter("Requests");if (active) void load();
    });
    return () => {
      active = false;
    };
  }, [load]);
  useRealtimeSync(load, ["repair_jobs", "appointments", "estimates", "users"]);
  const customer = people.find((c) =>
    vehicle ? c.vehicles.some((v) => v.id === id) : c.id === id,
  );
  const car = vehicle ? customer?.vehicles.find((v) => v.id === id) : undefined;
  const record = car ?? customer;
  const frozen = !!(customer?.archived_at || car?.archived_at);
  const rows = people.flatMap((c) =>
    (vehicle ? c.vehicles : [undefined]).map((v) => {
      const active = (v ? [v] : c.vehicles).flatMap((a) => a.repair_jobs);
      const archived = !!(c.archived_at || v?.archived_at);
      const req = (v ?? c).archive_request;
      return { c, v, active, archived, req, key: (v ?? c).id };
    }),
  );
  const filters = [
    "Active",
    "In workshop",
    ...(!vehicle ? ["Walk-ins"] : []),
    "Requests",
    "Archived",
  ];
  const match = (r: (typeof rows)[number], f: string) =>
    f === "Archived"
      ? r.archived
      : f === "Requests"
        ? !!r.req
        : !r.archived &&
          (f === "Active" ||
            (f === "Walk-ins" ? r.c.walk_in : r.active.length > 0));
  const filtered = rows.filter(
    (r) =>
      match(r, filter) &&
      normalize(
        [
          name(r.c),
          r.c.phone,
          r.c.user?.email,
          ...(r.v ? [r.v] : r.c.vehicles).map(
            (v) => label(v) + " " + v.plate_number,
          ),
        ].join(" "),
      ).includes(normalize(query)),
  );
  const current = Math.min(
    page,
    Math.max(0, Math.ceil(filtered.length / 12) - 1),
  );
  const openJobs = jobs.filter(
    (j) => !["delivered", "cancelled"].includes(j.status),
  );
  const deferred = jobs.flatMap((j) =>
    (j.estimate?.revisions ?? []).flatMap((r) =>
      (r.items ?? [])
        .filter((i) => i.decision === "deferred")
        .map((i) => ({ j, i })),
    ),
  );
  const tabs = [
    "Overview",
    ...(vehicle ? ["Mileage", "Findings"] : ["Vehicles"]),
    "Visits",
    "Repairs",
    "Estimates",
    "Deferred",
    "Receipts",
  ];
  const link = (j: RepairJob) => base + "repair-jobs/" + j.id;
  const schedule = async () => {
    try {
      const all = await staffApi.servicesActive();
      setServices(all);
      book(true);
    } catch (e) {
      setError(getErrorMessage(e, "Could not load services."));
    }
  };
  function jobList(list: RepairJob[]) {
    return list.length ? (
      list.map((j) => (
        <div className="dr-line" key={j.id}>
          <div>
            <Link href={link(j)}>
              {j.job_number} / {j.vehicle?.plate_number}
            </Link>
            <small>
              {date(j.created_at)} ·{" "}
              {j.appointment?.service?.name || j.complaint}
            </small>
            {j.work_performed && <p>{j.work_performed}</p>}
          </div>
          <span className="dr-pill">{statusLabel(j.status)}</span>
          {j.status === "delivered" && (
            <button onClick={() => printReleaseSlip(j)}>Print receipt</button>
          )}
        </div>
      ))
    ) : (
      <p className="dr-empty">No matching repair records.</p>
    );
  }
  const vehicles = customer?.vehicles.map((v) => (
    <Link className="dr-line" key={v.id} href={base + "vehicles/" + v.id}>
      <VehiclePhoto vehicle={v} />
      <div>
        <strong>{label(v)}</strong>
        <small>
          {v.plate_number} ·{" "}
          {v.archived_at
            ? "Archived"
            : v.repair_jobs.length
              ? "In workshop"
              : "Registered"}
        </small>
      </div>
      <span aria-hidden>→</span>
    </Link>
  ));
  const reminders = deferred.length ? (
    <>
      <p className="dr-note">
        These past decisions do not authorize work. Check later repairs and
        reinspect before quoting again.
      </p>
      {deferred.map(({ i, j }) => (
        <div className="dr-line" key={i.id}>
          <div>
            <b>{i.description}</b>
            <small>
              {j.vehicle?.plate_number} · Deferred{" "}
              {date(i.decision_at || j.created_at)}
            </small>
          </div>
          <Link href={link(j)}>Review {j.job_number}</Link>
        </div>
      ))}
    </>
  ) : (
    <p className="dr-empty">No deferred items recorded.</p>
  );
  return (
    <StaffFrame role={role} active={title}>
      <main className="sf-page dr">
        <div className="dr-wrap">
          <div className="dr-head">
            <div>
              {id ? (
                <Link href={base + kind}>← All {kind}</Link>
              ) : (
                <div className="sf-kicker">Service desk / Records</div>
              )}
              <h1>
                {!id
                  ? title
                  : car
                    ? label(car)
                    : customer
                      ? name(customer)
                      : "Profile"}
              </h1>
              {!id && (
                <p>
                  {vehicle
                    ? "Find a vehicle, check mileage and review its service history."
                    : "Look up a customer, manage their vehicles and book visits."}
                </p>
              )}
            </div>
            {!id && (
              <div className="dr-actions">
                <Link href={base + (vehicle ? "customers" : "vehicles")}>
                  {vehicle ? "Customers" : "Vehicles"} →
                </Link>
                <button
                  className="dr-primary"
                  onClick={() => show(vehicle ? "add" : "register")}
                >
                  ＋ {vehicle ? "Add vehicle" : "Add customer"}
                </button>
              </div>
            )}
            {customer && (
              <div className="dr-actions">
                <button onClick={() => view(true)}>
                  View {car ? "vehicle" : "customer"} information
                </button>
                {!frozen && !car && (
                  <button onClick={() => show("add")}>＋ Add vehicle</button>
                )}
                {!frozen && activeCars(customer).length > 0 && (
                  <button className="dr-primary" onClick={schedule}>
                    Book appointment
                  </button>
                )}
              </div>
            )}
          </div>
          {message && (
            <div className="dr-success" role="status">
              {message}
              <button aria-label="Dismiss" onClick={() => setMessage("")}>
                ×
              </button>
            </div>
          )}
          {error && (
            <div role="alert" className="dr-alert">
              {error} <button onClick={load}>Retry</button>
            </div>
          )}
          {loading ? (
            <p className="dr-empty">Loading records…</p>
          ) : !id ? (
            <section className="dr-panel">
              <div className="dr-tools">
                <input
                  type="search"
                  aria-label="Search directory"
                  placeholder={
                    vehicle
                      ? "Search plate, make, model or owner"
                      : "Search name, email, phone or plate"
                  }
                  value={query}
                  onChange={(e) => {
                    search(e.target.value);
                    paginate(0);
                  }}
                />
                <div className="dr-tabs">
                  {filters.map((f) => (
                    <button
                      key={f}
                      aria-pressed={filter === f}
                      onClick={() => {
                        setFilter(f);
                        paginate(0);
                      }}
                    >
                      {f} <span>{rows.filter((r) => match(r, f)).length}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="dr-row dr-label">
                <span>{vehicle ? "Vehicle" : "Customer"}</span>
                <span>{vehicle ? "Owner" : "Phone"}</span>
                <span>{vehicle ? "Plate" : "Vehicles"}</span>
                <span>Status</span>
              </div>
              {filtered
                .slice(current * 12, current * 12 + 12)
                .map(({ key, c, v, archived, req, active }) => (
                  <Link
                    href={base + kind + "/" + key}
                    className="dr-row"
                    key={key}
                  >
                    <div className="dr-person">
                      {v ? (
                        <VehiclePhoto vehicle={v} />
                      ) : (
                        <span className="dr-avatar">
                          {name(c)
                            .split(" ")
                            .map((n) => n[0])
                            .join("")
                            .slice(0, 2)
                            .toUpperCase()}
                        </span>
                      )}
                      <div>
                        <b>{v ? label(v) : name(c)}</b>
                        <small>{v ? date(v.created_at) : c.user?.email}</small>
                      </div>
                    </div>
                    <span>{v ? name(c) : c.phone || "No phone"}</span>
                    <span>
                      {v ? (
                        <code>{v.plate_number}</code>
                      ) : (
                        c.vehicles.length + " registered"
                      )}
                    </span>
                    <div>
                      <span
                        className={
                          "dr-pill " +
                          (req
                            ? "amber"
                            : archived
                              ? "gray"
                              : active.length
                                ? "blue"
                                : "")
                        }
                      >
                        {req
                          ? "Archive requested"
                          : archived
                            ? "Archived"
                            : active.length
                              ? "In workshop"
                              : c.activation_pending
                                ? "Invite pending"
                                : "Active"}
                      </span>
                    </div>
                    <span aria-hidden>›</span>
                  </Link>
                ))}
              {!filtered.length && (
                <p className="dr-empty">
                  No records match this search and filter.
                </p>
              )}
              <div className="dr-foot">
                <small>
                  {filtered.length} records · Page {current + 1} of{" "}
                  {Math.max(1, Math.ceil(filtered.length / 12))}
                </small>
                <button
                  disabled={!current}
                  onClick={() => paginate(current - 1)}
                >
                  Previous
                </button>
                <button
                  disabled={(current + 1) * 12 >= filtered.length}
                  onClick={() => paginate(current + 1)}
                >
                  Next
                </button>
              </div>
            </section>
          ) : (
            customer &&
            record && (
              <>
                <div className="dr-banner">
                  <div className="dr-person">
                    {car ? (
                      <VehiclePhoto vehicle={car} size={82} />
                    ) : (
                      <span className="dr-avatar">
                        {name(customer).slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <div>
                      {car ? (
                        <>
                          <code>{car.plate_number}</code>
 {openJobs.filter(j=>j.vehicle_id===car.id).map(j=><Link key={j.id} href={link(j)} className="font-bold text-blue-700">Active repair · {j.job_number} →</Link>)}
                          <small>
                            {[
                              car.color,
                              car.vehicle_type,
                              car.fuel_type,
                              car.transmission,
                              car.variant,
                              car.displacement,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                          <small>
                            Owner ·{" "}
                            <Link href={base + "customers/" + customer.id}>
                              {name(customer)}
                            </Link>
                          </small>
                        </>
                      ) : (
                        <>
                          <b>{customer.user?.email}</b>
                          <small>{customer.address}</small>
                          <small>
                            {customer.phone || "No phone"} ·{" "}
                            {customer.walk_in
                              ? "Walk-in"
                              : "Registered customer"}
                          </small>
                        </>
                      )}
                    </div>
                  </div>
                  <div>
                    <small>Active repairs</small>
                    <strong>{openJobs.length}</strong>
                  </div>
                  <div>
                    <small>Completed</small>
                    <strong>
                      {jobs.filter((j) => j.status === "delivered").length}
                    </strong>
                  </div>
                  <div>
                    <small>Deferred items</small>
                    <strong>{deferred.length}</strong>
                  </div>
                </div>
                {frozen && (
                  <p className="dr-note">
                    {record.archived_at
                      ? "Archived record. History is preserved."
                      : "The owner is archived. Restore the customer before booking."}
                  </p>
                )}
                {role==="admin"&&<a className="block mb-3 text-sm text-blue-700 font-bold" href={"/admin/audit?search="+record.id}>View request and decision history →</a>}
                {record.archive_request && (
                  <p className="dr-note">
                    Archive requested · {record.archive_request}
                  </p>
                )}
                {customer.activation_pending && !frozen && !vehicle && (
                  <div className="dr-line dr-note">
                    <div>
                      Awaiting email activation. Existing visits will be linked
                      when the customer sets a password.
                    </div>
                    <button onClick={() => show("invite")}>
                      Resend activation
                    </button>
                  </div>
                )}
                <div className="dr-tabs dr-nav">
                  {tabs.map((t) => (
                    <button
                      key={t}
                      aria-pressed={t === tab}
                      onClick={() => setTab(t)}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <section className="dr-panel dr-body">
                  {tab === "Overview" && (
                    <div className="dr-columns">
                      <div>
                        <h2>Current work</h2>
                        {jobList(openJobs)}
                        <h2>Deferred recommendations</h2>
                        {reminders}
                      </div>
                      <div>
                        <h2>
                          {car
                            ? "Last completed service"
                            : "Registered vehicles"}
                        </h2>
                        {car ? (
                          jobList(
                            jobs
                              .filter((j) => j.status === "delivered")
                              .slice(0, 1),
                          )
                        ) : vehicles?.length ? (
                          vehicles
                        ) : (
                          <p className="dr-empty">
                            No registered vehicles yet.
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                  {tab === "Vehicles" &&
                    (vehicles?.length ? (
                      vehicles
                    ) : (
                      <p className="dr-empty">No vehicles yet.</p>
                    ))}
                  {tab === "Deferred" && reminders}
                  {tab === "Repairs" && jobList(jobs)}
                  {tab === "Receipts" &&
                    jobList(jobs.filter((j) => j.status === "delivered"))}
                  {tab === "Visits" &&
                    (visits.length ? (
                      visits.map((a) => (
                        <div className="dr-line" key={a.id}>
                          <div>
                            <b>{a.service?.name || "Service appointment"}</b>
                            <small>
                              {new Date(a.start_at).toLocaleString("en-PH", {
                                timeZone: "Asia/Manila",
                              })}{" "}
                              ·{" "}
                              {
                                customer.vehicles.find(
                                  (v) => v.id === a.vehicle_id,
                                )?.plate_number
                              }
                            </small>
                          </div>
                          <span className="dr-pill">
                            {statusLabel(a.status)}
                          </span>
                          {a.repair_job && (
                            <Link
                              href={base + "repair-jobs/" + a.repair_job.id}
                            >
                              {a.repair_job.job_number}
                            </Link>
                          )}
                        </div>
                      ))
                    ) : (
                      <p className="dr-empty">No visits yet.</p>
                    ))}
                  {tab === "Mileage" && car && (
                    <Mileage jobs={jobs} car={car} />
                  )}
                  {tab === "Findings" &&
                    (jobs.length ? (
                      jobs.map((j) => (
                        <article key={j.id}>
                          <Link href={link(j)}>
                            {j.job_number} · {date(j.created_at)}
                          </Link>
                          {j.inspection_report?.status==="submitted"&&j.inspection_report.no_issue_note&&<p>No issue found · {j.inspection_report.no_issue_note}</p>}
                          {j.inspection_report?.status==="submitted"&&j.inspection_report?.findings?.map((f) => (
                            <p key={f.id}>
                              {f.component} · {f.description} ·{" "}
                              {f.recommendation}
                            </p>
                          ))}
                          {j.additional_findings?.map((f) => (
                            <p key={f.id}>
                              #{f.number} {f.title} · {f.recommendation} ·{" "}
                              {f.status.replaceAll("_", " ")}
                            </p>
                          ))}
                          {!j.inspection_report?.no_issue_note&&!j.inspection_report?.findings?.length &&
                            !j.additional_findings?.length && (
                              <p>No findings recorded.</p>
                            )}
                        </article>
                      ))
                    ) : (
                      <p className="dr-empty">No inspections yet.</p>
                    ))}
                  {tab === "Estimates" &&
                    (!jobs.some((j) => j.estimate) ? (
                      <p className="dr-empty">No estimates yet.</p>
                    ) : (
                      jobs.map((j) =>
                        j.estimate?.revisions?.map((r) => (
                          <article key={r.id}>
                            <Link href={link(j)}>
                              {j.job_number} / Statement #{r.revision_number}
                            </Link>
                            <small>
                              {date(r.created_at)} ·{" "}
                              {formatPeso(r.total_amount)} proposed
                            </small>
                            {r.items?.map((i) => (
                              <div className="dr-line" key={i.id}>
                                <div>
                                  {i.description}
                                  <small>
                                    {formatPeso(
                                      Number(i.unit_price) * Number(i.quantity),
                                    )}
                                  </small>
                                </div>
                                <span>{i.decision || "Pending"}</span>
                              </div>
                            ))}
                          </article>
                        )),
                      )
                    ))}
                </section>
                <div className="dr-foot">
                  {record.archived_at ? (
                    admin && (
                      <button onClick={() => show("restore")}>
                        Restore record
                      </button>
                    )
                  ) : admin ? (
                    <>
                      {record.archive_request && (
                        <button onClick={() => show("decline")}>
                          Decline request
                        </button>
                      )}
                      <button onClick={() => show("archive")}>
                        {record.archive_request
                          ? "Approve archive"
                          : "Archive record"}
                      </button>
                    </>
                  ) : (
                    !record.archive_request && (
                      <button onClick={() => show("request")}>
                        Request archiving
                      </button>
                    )
                  )}
                </div>
              </>
            )
          )}
          {viewing && customer && (
            <Information
              customer={customer}
              car={car}
              close={() => view(false)}
              edit={
                frozen
                  ? undefined
                  : () => {
                      view(false);
                      show(car ? "edit" : "contact");
                    }
              }
            />
          )}
          {mode && (
            <Editor
              {...{ mode, car, customer, people, kind, id }}
              close={() => show(null)}
              done={async (text) => {
                show(null);
                setMessage(text);
                await load();
              }}
            />
          )}
          {customer && booking && (
            <NewAppointmentModal
              open
              customers={[{ ...customer, vehicles: activeCars(customer) }]}
              initialVehicle={car?.id}
              services={services}
              onClose={() => book(false)}
              onSuccess={async (text) => {
                setMessage(text);
                await load();
              }}
            />
          )}
        </div>
      </main>
    </StaffFrame>
  );
}

function Mileage({ jobs, car }: { jobs: RepairJob[]; car: Car }) {
  const readings = jobs
    .filter((j) => j.odometer_reading != null && j.status !== "cancelled")
    .map((j) => ({
      km: j.odometer_reading!,
      key: j.id,
      label: j.job_number,
      at: j.created_at,
    }));
  if (car.odometer != null)
    readings.push({
      km: car.odometer,
      key: "initial",
      label: "Registration",
      at: car.created_at,
    });
  return readings.length ? (
    <>
      {readings.map((r, i) => (
        <div className="dr-line" key={r.key}>
          <div>
            <b>{r.label}</b>
            <small>{date(r.at)}</small>
          </div>
          <strong>{r.km.toLocaleString()} km</strong>
          {r.km < readings[i + 1]?.km && (
            <span className="dr-pill amber">Lower reading</span>
          )}
        </div>
      ))}
    </>
  ) : (
    <p className="dr-empty">No odometer readings recorded.</p>
  );
}

function Information({
  customer,
  car,
  close,
  edit,
}: {
  customer: Person;
  car?: Car;
  close: () => void;
  edit?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  const kind = car ? "vehicle" : "customer";
  const sections = car
    ? ([
        [
          "Vehicle details",
          {
            "Plate number": car.plate_number,
            Owner: name(customer),
            Make: car.make,
            Model: car.model,
            Year: car.year,
            Color: car.color,
            "Vehicle type": car.vehicle_type,
            "Fuel type": car.fuel_type,
            Transmission: car.transmission,
            "Initial odometer":
              car.odometer == null
                ? null
                : car.odometer.toLocaleString() + " km",
          },
        ],
        [
          "Specifications",
          {
            Variant: car.variant,
            "Engine displacement": car.displacement,
            "VIN / chassis number": car.chassis_number,
            "Engine number": car.engine_number,
          },
        ],
      ] as const)
    : ([
        [
          "Personal details",
          {
            "First name": customer.first_name,
            "Middle name": customer.middle_name,
            "Last name": customer.last_name,
            Suffix: customer.suffix,
          },
        ],
        [
          "Contact details",
          {
            Email: customer.user?.email,
            Phone: customer.phone,
            Address: customer.address,
          },
        ],
        [
          "Account",
          {
            Registration: customer.walk_in ? "Walk-in" : "Online",
            Status: customer.archived_at
              ? "Archived"
              : customer.activation_pending
                ? "Pending activation"
                : "Active",
            Vehicles: customer.vehicles.length,
          },
        ],
      ] as const);
  return (
    <dialog
      ref={ref}
      className="dr-editor dr-information"
      onCancel={close}
      aria-labelledby="information-title"
    >
      <div className="dr-head">
        <h2 id="information-title">
          {car ? "Vehicle" : "Customer"} information
        </h2>
        <button aria-label="Close" onClick={close}>
          ×
        </button>
      </div>
      <div className="dr-identity">
        {car && <VehiclePhoto vehicle={car} size={64} />}
        <strong>{car ? label(car) : name(customer)}</strong>
      </div>
      {sections.map(([title, fields]) => (
        <section key={title}>
          <h3>{title}</h3>
          <dl>
            {Object.entries(fields).map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{value === 0 ? 0 : value || "Not provided"}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <div className="dr-actions">
        <button onClick={close}>Done</button>
        {edit && (
          <button className="dr-primary" onClick={edit}>
            Edit {kind}
          </button>
        )}
      </div>
    </dialog>
  );
}

function Editor({
  mode,
  car,
  customer,
  people,
  kind,
  id,
  close,
  done,
}: {
  mode: Mode;
  car?: Car;
  customer?: Person;
  people: Person[];
  kind: Props["kind"];
  id?: string;
  close: () => void;
  done: (msg: string) => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  const [plate, setPlate] = useState(car?.plate_number ?? "");
  const [withVehicle, toggle] = useState(false);
  const [owner, setOwner] = useState(customer?.id ?? "");
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  const vehicle = mode === "add" || mode === "edit" || withVehicle;
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (saving) return;
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<
      string,
      string
    >;
    const contact = {
      first_name: data.first_name,
      middle_name: data.middle_name,
      last_name: data.last_name,
      suffix: data.suffix,
      address: data.address,
      name: full(data),
      phone: data.phone?.trim(),
    };
    const details = {
      ...Object.fromEntries(
        Object.keys({ ...basics, ...extra }).map((k) => [k, data[k]]),
      ),
      make: data.make?.trim(),
      model: data.model?.trim(),
      year: Number(data.year),
      plate_number: formatPhPlateInput(plate),
    };
    setSaving(true);
    setError("");
    try {
      let msg = "Changes saved.";
      if (mode === "register" || mode === "invite") {
        const result =
          mode === "invite"
            ? await api.post("/directory/customers/" + id + "/invite")
            : await api.post(
                withVehicle ? "/customers/walk-in" : "/directory/customers",
                {
                  ...contact,
                  email: data.email.trim(),
                  ...(withVehicle ? details : {}),
                },
              );
        msg =
          (mode === "register" ? "Customer registered. " : "") +
          (result.data.activationSent
            ? "Activation code emailed. It expires in 30 minutes."
            : "Activation email was not sent. Check email settings and resend from the profile.");
      } else if (mode === "contact")
        await api.patch("/directory/customers/" + id, contact);
      else if (mode === "add")
        await api.post("/directory/customers/" + owner + "/vehicles", {
          ...details,
          ...(data.odometer ? { odometer: Number(data.odometer) } : {}),
        });
      else if (mode === "edit")
        await api.patch("/directory/vehicles/" + id, details);
      else {
        await api.post("/directory/" + kind + "/" + id + "/archive", {
          action: mode,
          reason: data.reason.trim(),
        });
        msg = {
          request: "Archive request sent.",
          archive: "Record archived.",
          decline: "Request declined.",
          restore: "Record restored.",
        }[mode];
      }
      await done(msg);
    } catch (e) {
      setError(
        getErrorMessage(e, "Unable to save. Check your entries and try again."),
      );
      setSaving(false);
    }
  };
  return (
    <dialog
      className="dr-editor"
      ref={ref}
      aria-labelledby="record-editor-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) close();
      }}
    >
      <form onSubmit={submit}>
        <div className="dr-head">
          <h2 id="record-editor-title">{titles[mode]}</h2>
          <button
            type="button"
            aria-label="Close"
            disabled={saving}
            onClick={close}
          >
            ×
          </button>
        </div>
        {customer && (
          <p>
            {name(customer)} · {car?.plate_number || customer.user?.email}
          </p>
        )}
        {mode === "register" || mode === "contact" ? (
          <>
            <ProfileFields initial={customer} legacy={customer?.user?.name} />
            {mode === "register" && (
              <label>
                Email address
                <input
                  name="email"
                  required
                  type="email"
                  placeholder="customer@example.com"
                />
              </label>
            )}
            <label>
              Phone number
              <input
                name="phone"
                required
                maxLength={40}
                type="tel"
                defaultValue={customer?.phone ?? ""}
              />
            </label>
            {mode === "register" && (
              <>
                <p>
                  An activation code will be emailed to the customer. For an
                  existing account, open its profile instead.
                </p>
                <label className="dr-check">
                  <input
                    type="checkbox"
                    checked={withVehicle}
                    onChange={(e) => toggle(e.target.checked)}
                  />
                  Register a vehicle now
                </label>
              </>
            )}
          </>
        ) : null}
        {vehicle && (
          <>
            {mode === "add" && !customer && (
              <label>
                Registered owner
                <select
                  required
                  value={owner}
                  onChange={(e) => setOwner(e.target.value)}
                >
                  <option value="">Select a customer</option>
                  {people
                    .filter((p) => !p.archived_at)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {name(p)} · {p.user?.email}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <label>
              Plate number
              <input
                required
                value={plate}
                onChange={(e) => setPlate(formatPhPlateInput(e.target.value))}
                placeholder="ABC-1234"
              />
            </label>
            <ProfileFields car initial={car} />
            <label>
              Year
              <input
                name="year"
                required
                type="number"
                min={1900}
                max={2030}
                defaultValue={car?.year}
              />
            </label>
            {mode === "add" && (
              <label>
                Initial mileage in km (optional)
                <input name="odometer" type="number" min={0} />
              </label>
            )}
          </>
        )}
        {["archive", "request", "restore", "decline"].includes(mode) && (
          <>
            <p>
              History is preserved. Archived records cannot be used for new
              appointments.
            </p>
            <label>
              Reason
              <textarea name="reason" required maxLength={300} />
            </label>
          </>
        )}
        {mode === "invite" && (
          <p>
            This replaces the previous activation code. The customer can enter
            it under Activate walk-in account on the sign-in screen.
          </p>
        )}
        {!!error && (
          <p className="dr-alert" role="alert">
            {error}
          </p>
        )}
        <div className="dr-actions">
          <button type="button" disabled={saving} onClick={close}>
            Cancel
          </button>
          <button className="dr-primary" disabled={saving}>
            {saving
              ? "Saving…"
              : mode === "edit" || mode === "contact"
                ? "Save changes"
                : titles[mode]}
          </button>
        </div>
      </form>
    </dialog>
  );
}
