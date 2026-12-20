import {inspectionBody} from '../src/repair-job/inspection-body.js';
import {AuthService} from '../src/auth/auth.service.js';
import {MailService} from '../src/notification/mail.service.js';
import sharp from "sharp";
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

function nextWeekdayAt(daysAhead: number, hour: number, minute = 0) {
  const date = new Date(Date.now() + daysAhead * 86_400_000);
  // Move off Sunday if Sunday is closed
  if (date.getDay() === 0) date.setDate(date.getDate() + 1);
  date.setHours(hour, minute, 0, 0);
  return date;
}

describe('ShopFlow Full End-to-End Workflow (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const runId = Date.now();
  const password = 'Password123!';
  const tokens: Record<string, string> = {};
  const userIds: string[] = [];
  const createdJobIds: string[] = [];
  const createdAppointmentIds: string[] = [];
  let customerId = '';
  let vehicleId = '';
  let vehicle2Id = '';
  let serviceId = '';
  let inspectorId = '';
  let replacementId = '';
  let mechanicId = '';

  async function loginAs(email: string) {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .expect(200);
    return res.body.access_token as string;
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use('/repair-jobs/:id/inspection-report',inspectionBody);
    app.use('/repair-jobs/:id/quality-inspections/:attemptId',inspectionBody);
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
    prisma = app.get(PrismaService);

    const passwordHash = await bcrypt.hash(password, 10);
    const makeUser = async (
      key: string,
      role:
        | 'customer'
        | 'service_advisor'
        | 'vehicle_inspector'
        | 'mechanic'
        | 'admin',
      name: string,
    ) => {
      const email = `e2e-${key}-${runId}@shopflow.test`;
      const user = await prisma.user.create({
        data: {
          email,
          name,
          password_hash: passwordHash,
          role,
          is_active: true,
        },
      });
      userIds.push(user.id);
      tokens[key] = await loginAs(email);
      return user;
    };

    const custUser = await makeUser('customer', 'customer', 'E2E Customer');
    await makeUser('advisor', 'service_advisor', 'E2E Advisor');
    const inspUser = await makeUser(
      'inspector',
      'vehicle_inspector',
      'E2E Inspector',
    );
    const mechUser = await makeUser('mechanic', 'mechanic', 'E2E Mechanic');
    await makeUser('admin', 'admin', 'E2E Admin');
    await makeUser('other','customer','Other Customer');
    await makeUser('second','service_advisor','Second Advisor');
    const replacement=await makeUser('replacement','mechanic','Replacement');
    replacementId=replacement.id;
    inspectorId = inspUser.id;
    mechanicId = mechUser.id;

    const customer = await prisma.customer.upsert({
      where: { user_id: custUser.id },
      create: { user_id: custUser.id, phone: '09170000001' },
      update: {},
    });
    customerId = customer.id;

    const [v1, v2] = await Promise.all([
      prisma.vehicle.create({
        data: {
          customer_id: customerId,
          make: 'Toyota',
          model: 'Vios',
          year: 2023,
          plate_number: `E2E-${String(runId).slice(-4)}A`,
        },
      }),
      prisma.vehicle.create({
        data: {
          customer_id: customerId,
          make: 'Honda',
          model: 'City',
          year: 2022,
          plate_number: `E2E-${String(runId).slice(-4)}B`,
        },
      }),
    ]);
    vehicleId = v1.id;
    vehicle2Id = v2.id;

    const svc = await prisma.service.create({
      data: {
        name: `Workflow service ${runId}`,
        category: { create: { name: `Workflow category ${runId}` } },
        labor_price: 500,
        estimated_duration_minutes: 60,
      },
    });
    serviceId = svc.id;
  }, 30_000);

  afterAll(async () => {
    if (createdJobIds.length) {
      await prisma.vehicleDelivery.deleteMany({
        where: { repair_job_id: { in: createdJobIds } },
      });
      await prisma.qualityInspectionCheck.deleteMany({
        where: { attempt: { repair_job_id: { in: createdJobIds } } },
      });
      await prisma.qualityInspectionAttempt.deleteMany({
        where: { repair_job_id: { in: createdJobIds } },
      });
      await prisma.repairPartUsed.deleteMany({
        where: { repair_job_id: { in: createdJobIds } },
      });
      await prisma.repairLaborEntry.deleteMany({
        where: { repair_job_id: { in: createdJobIds } },
      });
      await prisma.jobNote.deleteMany({
        where: { repair_job_id: { in: createdJobIds } },
      });
      await prisma.jobStatusHistory.deleteMany({
        where: { repair_job_id: { in: createdJobIds } },
      });
      await prisma.estimateItemDecision.deleteMany({
        where: {
          revision_item: {
            revision: { estimate: { repair_job_id: { in: createdJobIds } } },
          },
        },
      });
      await prisma.estimateRevisionItem.deleteMany({
        where: {
          revision: { estimate: { repair_job_id: { in: createdJobIds } } },
        },
      });
      await prisma.estimateRevision.deleteMany({
        where: { estimate: { repair_job_id: { in: createdJobIds } } },
      });
      await prisma.estimateItem.deleteMany({
        where: { estimate: { repair_job_id: { in: createdJobIds } } },
      });
      await prisma.repairEstimate.deleteMany({
        where: { repair_job_id: { in: createdJobIds } },
      });
      await prisma.inspectionFinding.deleteMany({
        where: { inspection_report: { repair_job_id: { in: createdJobIds } } },
      });
      await prisma.inspectionReport.deleteMany({
        where: { repair_job_id: { in: createdJobIds } },
      });
      await prisma.repairJob.deleteMany({
        where: { id: { in: createdJobIds } },
      });
    }
    if (createdAppointmentIds.length) {
      await prisma.appointmentService.deleteMany({
        where: { appointment_id: { in: createdAppointmentIds } },
      });
      await prisma.appointment.deleteMany({
        where: { id: { in: createdAppointmentIds } },
      });
    }
    if (vehicleId || vehicle2Id) {
      await prisma.vehicle.deleteMany({
        where: { id: { in: [vehicleId, vehicle2Id].filter(Boolean) } },
      });
    }
    if (customerId) {
      await prisma.customer.deleteMany({ where: { id: customerId } });
    }
    if (userIds.length) {
      await prisma.customer.deleteMany({ where: { user_id: { in: userIds } } });
      await prisma.notification.deleteMany({
        where: { user_id: { in: userIds } },
      });
      await prisma.auditLog.deleteMany({
        where: { actor_id: { in: userIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    if (serviceId) {
      const svc = await prisma.service.delete({ where: { id: serviceId } });
      await prisma.serviceCategory.delete({ where: { id: svc.category_id } });
    }
    await app?.close();
  });

  it('separates staff access, pages audit history and restricts analytics',async()=>{
    const http=request(app.getHttpServer()),admin='Bearer '+tokens.admin;
    await http.patch('/admin/users/'+userIds[0]).set('Authorization',admin).send({role:'admin'}).expect(400);
    await http.patch('/admin/users/'+mechanicId).set('Authorization',admin).send({role:'customer'}).expect(400);
    await http.get('/admin/analytics').set('Authorization','Bearer '+tokens.advisor).expect(403);
    await http.get('/admin/analytics?from=2026-02-28&to=2026-02-01').set('Authorization',admin).expect(400);
    const key='audit_test_'+runId;
    await prisma.auditLog.createMany({data:Array.from({length:207},(_,i)=>({actor_id:userIds[4],action:key,entity_type:'test',entity_id:String(i)}))});
    const list=(params:object)=>http.get('/audit-logs').query({action:key,...params}).set('Authorization',admin);
    expect((await list({page:9}).expect(200)).body.rows).toHaveLength(7);
    expect((await list({export:'csv'}).expect(200)).body.rows).toHaveLength(207);
    await http.get('/audit-logs').set('Authorization','Bearer '+tokens.advisor).expect(403);
  });
  it('invites staff, replaces codes, guards access and requires admin approval',async()=>{
    const http=request(app.getHttpServer()),admin='Bearer '+tokens.admin;
    const send=vi.spyOn(app.get(MailService),'sendMail').mockResolvedValue(true);
    const email='staff-'+runId+'@shopflow.test';
    const profile={first_name:' Ana ',last_name:'Reyes',middle_name:'C',phone:'09171234567',email:' '+email.toUpperCase()+' '};
    const create=(data:object,who=admin)=>http.post('/admin/users').set('Authorization',who).send(data);
    const code=()=>send.mock.calls.at(-1)![0].text.match(/[A-F0-9]{16}/)![0];
    const activate=(key:string)=>http.post('/auth/activate-staff').send({email,code:key,password});
    try{
      await create({profile,role:'admin'}).expect(403);
      await create({profile,role:'admin',confirm_admin:true,admin_password:'incorrect'}).expect(403);
      await create({profile,role:'mechanic'},'Bearer '+tokens.advisor).expect(403);
      await create({role:'mechanic',profile:{...profile,first_name:' '}}).expect(400);
      await create({role:'mechanic',profile:{...profile,photo:'bad'}}).expect(400);
      send.mockResolvedValueOnce(false);
      const invited=await create({role:'mechanic',profile}).expect(201);
      const id=invited.body.id;
      userIds.push(id);
      expect(invited.body.delivery).toBe('failed');
      await create({role:'mechanic',profile:{...profile,email}}).expect(409);
      const patch=(data:object)=>http.patch('/admin/users/'+id).set('Authorization',admin).send(data);
      const action=(action:string)=>http.post('/admin/users/'+id+'/invitation').set('Authorization',admin).send({action});
      await patch({is_active:true}).expect(409);
      expect(await prisma.user.findUnique({where:{id}})).toMatchObject({email,is_active:false,name:'Ana C Reyes'});
      await action('resend').expect(201);
      const first=code();await action('resend').expect(201);await activate(first).expect(400);
      const second=code();await action('cancel').expect(201);await activate(second).expect(400);
      await action('resend').expect(201);
      await prisma.staffProfile.update({where:{user_id:id},data:{expires_at:new Date(0)}});
      await activate(code()).expect(400);await action('resend').expect(201);
      const current=code();
      const results=await Promise.all([activate(current),activate(current)]);
      expect(results.map(x=>x.status).sort()).toEqual([201,400]);
      await action('resend').expect(409);
      await app.get(AuthService).login({email,password});
      const list=await http.get('/admin/users').set('Authorization',admin).expect(200);
      const row=list.body.find((r:{id:string})=>r.id===id);
      expect(row.staff_profile).toMatchObject({number:expect.any(Number),invitation:'accepted',last_login_at:expect.any(String)});
      expect(row.staff_profile).not.toHaveProperty('code_hash');
      await patch({role:'admin'}).expect(403);
      await patch({role:'admin',confirm_admin:true,admin_password:password}).expect(200);
      const events=await prisma.auditLog.findMany({where:{entity_id:id}});
      expect(JSON.stringify(events)).not.toContain(password);
      expect(JSON.stringify(events)).not.toContain(current);
    }finally{send.mockRestore()}
  },20000);
  it('registers and activates a walk-in, isolates roles, guards history and restores records',async()=>{
    const http=request(app.getHttpServer());
    const auth=(role:string)=>'Bearer '+tokens[role];
    const contact={name:'Walk In',email:'walkin-'+runId+'@shopflow.test',phone:'09171234567'};
    const details={make:'Toyota',model:'Corolla',year:2024,plate_number:'SFT-1111'};
    const mail=app.get(MailService);
    const configured=vi.spyOn(mail,'isConfigured').mockReturnValue(true);
    const send=vi.spyOn(mail,'sendMail').mockResolvedValue(true);
    const uid:string[]=[];
    try{
      await http.get('/directory').set('Authorization',auth('mechanic')).expect(403);
      await http.get('/directory').set('Authorization',auth('customer')).expect(403);
      await http.post('/customers/walk-in').set('Authorization',auth('advisor')).send({...contact,...details,phone:''}).expect(400);
      const result=await http.post('/customers/walk-in').set('Authorization',auth('advisor')).send({...contact,...details,first_name:'Ana',middle_name:'Mae',last_name:'De Leon',suffix:'III',address:'Cebu City',color:'White',fuel_type:'Gasoline',transmission:'CVT',vehicle_type:'Sedan',variant:'G'}).expect(201);
      const {customer,vehicle}=result.body;
      uid.push(customer.user_id);userIds.push(customer.user_id);
      expect(customer).toMatchObject({first_name:'Ana',last_name:'De Leon',address:'Cebu City',user:{name:'Ana Mae De Leon III'}});
      expect(vehicle).toMatchObject({color:'White',transmission:'CVT',variant:'G'});
      expect(result.body.activationSent).toBe(true);
      expect(customer.activation_pending).toBe(true);
      const token=send.mock.calls[0][0].text.match(/[a-f0-9]{64}/)?.[0];
      expect(token).toBeTruthy();
      expect(JSON.stringify(result.body)).not.toContain(token!);
      await http.post('/auth/reset-password').send({token,password}).expect(200);
      await http.post('/auth/reset-password').send({token,password}).expect(401);
      const walkIn=(await app.get(AuthService).login({email:contact.email,password})).access_token;
      await http.post('/directory/customers').set('Authorization',auth('admin')).send(contact).expect(409);
      const self=()=>http.get('/customers/me').set('Authorization','Bearer '+walkIn).expect(200);
      expect((await self()).body.data).toMatchObject({last_name:'De Leon',address:'Cebu City',vehicles:[{variant:'G'}]});
      await http.put('/customers/me').set('Authorization','Bearer '+walkIn).send({first_name:'Ana',last_name:'',name:'Ana'}).expect(400);
      await http.put('/customers/me').set('Authorization','Bearer '+walkIn).send({first_name:'Ana',last_name:'De Leon',name:'Ana De Leon',address:'Manila'}).expect(200);
      expect((await self()).body.data).toMatchObject({address:'Manila',user:{name:'Ana De Leon'}});
      const profile='/directory/customers/'+customer.id;
      await http.post(profile+'/invite').set('Authorization',auth('advisor')).expect(400);
      await http.patch(profile).set('Authorization',auth('advisor')).send({name:'Updated Walk In',phone:'09175555555'}).expect(200);
      await http.post(profile+'/vehicles').set('Authorization',auth('advisor')).send(details).expect(409);
      const second=await http.post(profile+'/vehicles').set('Authorization',auth('admin')).send({...details,plate_number:'SFT-2222'}).expect(201);
      await http.patch('/directory/vehicles/'+second.body.id).set('Authorization',auth('advisor')).send({...details,model:'Vios',plate_number:'SFT-2222'}).expect(200);
      const directory=await http.get('/directory').set('Authorization',auth('admin')).expect(200);
      const owner=directory.body.find((c:any)=>c.id===customer.id);
      expect(owner.activation_pending).toBe(false);
      expect(owner.vehicles).toHaveLength(2);
      expect(owner.user.password_hash).toBeUndefined();
      const car='/directory/vehicles/'+vehicle.id;
      const action=(path:string,action:string,role='admin')=>http.post(path+'/archive').set('Authorization',auth(role)).send({action,reason:'Documented test reason'});
      await action(car,'archive','advisor').expect(403);
      await action(car,'request','advisor').expect(201);
      await action(car,'decline').expect(201);
      await action(car,'request','advisor').expect(201);
      await action(car,'archive').expect(201);
      const booking={customer_id:customer.id,vehicle_id:vehicle.id,service_id:serviceId,start_at:nextWeekdayAt(10,10).toISOString()};
      const book=()=>http.post('/appointments/staff').set('Authorization',auth('advisor')).send(booking);
      await book().expect(400);
      await http.post('/appointments').set('Authorization','Bearer '+walkIn).send({service_id:serviceId,vehicle_id:vehicle.id,start_at:booking.start_at}).expect(400);
      await action(car,'restore','advisor').expect(403);
      await action(car,'restore').expect(201);
      await action(profile,'archive').expect(201);
      await book().expect(400);
      await action(profile,'restore').expect(201);
      const appointment=await book().expect(201);
      await action(car,'archive').expect(409);
      await action(profile,'archive').expect(409);
      await prisma.vehicle.update({where:{id:vehicle.id},data:{odometer:15000}});
      const createJob=(reason?:string)=>http.post('/repair-jobs').set('Authorization',auth('advisor')).send({appointment_id:appointment.body.id,complaint:'Rattle',odometer_reading:12400,odometer_reason:reason});
      const low=await createJob().expect(400);
      expect(low.body.message).toContain('below the previous 15000');
      const job=(await createJob('Instrument cluster replaced').expect(201)).body;
      expect(job.odometer_reading).toBe(12400);
      await prisma.appointment.update({where:{id:appointment.body.id},data:{status:'completed'}});
      await prisma.repairJob.update({where:{id:job.id},data:{status:'in_progress'}});
      await action(profile,'archive').expect(409);
      await prisma.repairJob.update({where:{id:job.id},data:{status:'delivered'}});
      await action(profile,'archive').expect(201);
      await action(profile,'restore').expect(201);
      const history=await http.get('/repair-jobs?customer='+customer.id).set('Authorization',auth('advisor')).expect(200);
      expect(history.body.map((j:any)=>j.id)).toEqual([job.id]);
      const visits=await http.get(profile+'/visits').set('Authorization',auth('admin')).expect(200);
      expect(visits.body[0].repair_job.id).toBe(job.id);
      expect(await prisma.auditLog.count({where:{entity_id:customer.id,action:'customers_restore'}})).toBe(2);
    }finally{
      send.mockRestore();configured.mockRestore();
      const filter={customer:{user_id:{in:uid}}};
      const jobs=await prisma.repairJob.findMany({where:{vehicle:filter},select:{id:true}});
      await prisma.jobStatusHistory.deleteMany({where:{repair_job_id:{in:jobs.map(j=>j.id)}}});
      await prisma.repairJob.deleteMany({where:{vehicle:filter}});
      await prisma.appointmentService.deleteMany({where:{appointment:filter}});
      await prisma.appointment.deleteMany({where:filter});
      await prisma.vehicle.deleteMany({where:filter});
    }
  },30000);

  it('Scenario 1 & 4: Happy path + blocks active-job vehicle rebooking + inspection gate', async () => {
    const startAt = nextWeekdayAt(4, 9, 0);
    // Customer books
    const apptRes = await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${tokens.customer}`)
      .send({
        vehicle_id: vehicleId,
        service_id: serviceId,
        start_at: startAt.toISOString(),
        notes: 'Brake squeak when stopping',
      })
      .expect(201);
    const apptId = apptRes.body.id as string;
    createdAppointmentIds.push(apptId);

    const page = await request(app.getHttpServer()).get('/appointments')
      .query({page:1,queue:'requested',search:apptId})
      .set('Authorization', 'Bearer '+tokens.advisor).expect(200);
    expect(page.body).toMatchObject({page:1,total:1,rows:[{id:apptId}]});
    // Advisor confirms
    await request(app.getHttpServer())
      .post(`/appointments/${apptId}/confirm`)
      .set('Authorization', `Bearer ${tokens.advisor}`)
      .expect(201);

    const adminAuth='Bearer '+tokens.admin;
    const serverAdmin=request(app.getHttpServer());
    const calendar=(await serverAdmin.get('/admin/calendar').set('Authorization',adminAuth).expect(200)).body;
    const hours=Array.from({length:7},(_,day_of_week)=>({day_of_week,open_time:'08:00',close_time:'17:00',capacity:4,is_closed:false}));
    const closure=new Date(+startAt+28800000).toISOString().slice(0,10);
    const calendarDraft={hours,version:calendar.version,closed:[{date:closure,reason:'Conflict test'}]};
    const publish=(preview:boolean)=>serverAdmin.put('/admin/calendar').set('Authorization',adminAuth).send({...calendarDraft,preview});
    const preview=await publish(true).expect(200);
    expect(preview.body.conflicts.some((x:{id:string})=>x.id===apptId)).toBe(true);
    await publish(false).expect(409);
    await serverAdmin.post('/admin/closed-days').set('Authorization',adminAuth).send(calendarDraft.closed[0]).expect(409);
    expect((await serverAdmin.get('/admin/calendar').set('Authorization',adminAuth)).body.version).toBe(calendar.version);
    expect((await prisma.appointment.findUniqueOrThrow({where:{id:apptId}})).booked_minutes).toBe(60);
    // Advisor creates RepairJob & checks in
    const jobRes = await request(app.getHttpServer())
      .post('/repair-jobs')
      .set('Authorization', `Bearer ${tokens.advisor}`)
      .send({
        appointment_id: apptId,
        complaint: 'Brake squeak when stopping',
        odometer_reading: 25000,
      })
      .expect(201);
    const jobId = jobRes.body.id as string;
    createdJobIds.push(jobId);

    await request(app.getHttpServer())
      .post(`/repair-jobs/${jobId}/check-in`)
      .set('Authorization', `Bearer ${tokens.advisor}`)
      .expect(201);

    const customerJob = async () =>
      (
        await request(app.getHttpServer())
          .get('/repair-jobs/me/' + jobId)
          .set('Authorization', 'Bearer ' + tokens.customer)
          .expect(200)
      ).body;
    expect((await customerJob()).estimated_completion_at).toBeNull();
    const propose = (at: string, code = 201) =>
      request(app.getHttpServer())
        .post('/repair-jobs/' + jobId + '/completion-proposals')
        .set('Authorization', 'Bearer ' + tokens.mechanic)
        .send({ at, note: 'Private technician timing' })
        .expect(code);
    const review = (proposalId: string, decision: string, code = 200) =>
      request(app.getHttpServer())
        .patch('/repair-jobs/' + jobId + '/completion-estimate')
        .set('Authorization', 'Bearer ' + tokens.advisor)
        .send({ proposalId, decision, feedback: 'Allow time for checks' })
        .expect(code);
    const revised = nextWeekdayAt(12, 14).toISOString();

    // Scenario 4: Same vehicle with active RepairJob CANNOT book another appointment
    await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${tokens.customer}`)
      .send({
        vehicle_id: vehicleId,
        service_id: serviceId,
        start_at: nextWeekdayAt(6, 10, 0).toISOString(),
      })
      .expect(409);

    // Inspection Gate: Advisor CANNOT send estimate before inspection report is submitted
    await request(app.getHttpServer())
      .post(`/repair-jobs/${jobId}/estimate`)
      .set('Authorization', `Bearer ${tokens.advisor}`)
      .send({
        description: 'Premature estimate',
        labor_amount: 500,
        parts_amount: 0,
        items: [
          {
            description: 'Brake check',
            quantity: 1,
            unit_price: 500,
            item_type: 'labor',
            source_type: 'requested_service',
            source_id: serviceId,
            source_label: 'Customer requested service',
          },
        ],
      })
      .expect(400);

    // Assign inspector & submit findings
    await request(app.getHttpServer())
      .patch(`/repair-jobs/${jobId}/assign-inspector`)
      .set('Authorization', `Bearer ${tokens.advisor}`)
      .send({ inspector_id: inspectorId })
      .expect(200);

    const endpoint = '/repair-jobs/' + jobId + '/inspection-report';
    const http = request(app.getHttpServer());
    const inspector = 'Bearer ' + tokens.inspector;
    const advisor = 'Bearer ' + tokens.advisor;
    const image =
      'data:image/jpeg;base64,' +
      (
        await sharp({
          create: {
            width: 640,
            height: 640,
            channels: 3,
            background:'white',
            noise: { type: 'gaussian', mean: 120, sigma: 40 },
          },
        })
          .jpeg()
          .toBuffer()
      ).toString('base64');
    expect(image.length).toBeGreaterThan(102400);
    const finding = {
      component: 'Brake pads',
      description: 'Front pads worn to 2mm',
      severity: 'high',
      recommendation: 'Replace front brake pads',
      source: 'requested_service',
      photos: [image],
    };
    const draft = await http
      .post(endpoint)
      .set('Authorization', inspector)
      .send({ findings: [finding] })
      .expect(201);
    await http.get(endpoint).set('Authorization', advisor).expect(403);
    const staffList = await http
      .get('/repair-jobs')
      .set('Authorization', advisor)
      .expect(200);
    expect(
      staffList.body.find((j: any) => j.id === jobId).inspection_report
        .findings,
    ).toEqual([]);
    await http
      .patch(endpoint)
      .set('Authorization', inspector)
      .send({
        findings: [{ ...finding, photos: [image, image, image, image] }],
      })
      .expect(400);
    await http
      .patch(endpoint)
      .set('Authorization', inspector)
      .send({ findings: [{ ...finding, photos: ['bad'] }] })
      .expect(400);
    await http
      .patch(endpoint)
      .set('Authorization', inspector)
      .send({ findings: [finding], no_issue_note: 'None' })
      .expect(400);
    await http
      .patch(endpoint)
      .set('Authorization', inspector)
      .send({
        findings: [
          { ...finding, id: draft.body.findings[0].id, photos: [image, image] },
        ],
        updated_at: draft.body.updated_at,
      })
      .expect(200);
    const textOnly = { ...finding, photos: undefined };
    await http
      .patch(endpoint)
      .set('Authorization', inspector)
      .send({ findings: [{ ...textOnly, id: draft.body.findings[0].id }] })
      .expect(200);
    await http
      .post(endpoint + '/submit')
      .set('Authorization', inspector)
      .send({ updated_at: 'stale' })
      .expect(409);
    await http
      .post(endpoint + '/submit')
      .set('Authorization', inspector)
      .expect(201);
    const reviewed = await http
      .get(endpoint)
      .set('Authorization', advisor)
      .expect(200);
    expect(reviewed.body.findings[0].photos).toHaveLength(2);
    await http
      .patch(endpoint)
      .set('Authorization', inspector)
      .send({ findings: [] })
      .expect(400);

    // Advisor sends Estimate Rev 1
    await request(app.getHttpServer())
      .post(`/repair-jobs/${jobId}/estimate`)
      .set('Authorization', `Bearer ${tokens.advisor}`)
      .send({
        description: 'Brake pad service',
        labor_amount: 800,
        parts_amount: 0,
        items: [
          {
            description: 'Brake Pad Replacement Labor',
            quantity: 1,
            unit_price: 800,
            item_type: 'labor',
            source_type: 'requested_service',
            source_id: serviceId,
            source_label: 'Customer requested service',
          },
        ],
      })
      .expect(201);

    // Customer approves
    await request(app.getHttpServer())
      .post(`/repair-jobs/${jobId}/estimate/decision`)
      .set('Authorization', `Bearer ${tokens.customer}`)
      .send({ decision: 'approved' })
      .expect(201);

    // Manual scheduling is blocked. Assignment advances the repair.
    await request(app.getHttpServer())
      .patch(`/repair-jobs/${jobId}/status`)
      .set('Authorization', `Bearer ${tokens.advisor}`)
      .send({ status: 'scheduled' })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/repair-jobs/${jobId}/assign`)
      .set('Authorization', `Bearer ${tokens.advisor}`)
      .send({ mechanic_id: mechanicId })
      .expect(200);

    for(const id of [mechanicId,inspectorId]){
      await request(app.getHttpServer()).patch('/admin/users/'+id).set('Authorization',adminAuth).send({role:'service_advisor'}).expect(400);
    }
    expect((await customerJob()).status).toBe('scheduled');
    const startAs = (token: string) =>
      request(app.getHttpServer())
        .patch('/repair-jobs/' + jobId + '/status')
        .set('Authorization', 'Bearer ' + token)
        .send({ status: 'in_progress' });
    await startAs(tokens.mechanic).expect(400);
    await propose(nextWeekdayAt(12, 23).toISOString(), 400);
    const assigned = async () =>
      (
        await request(app.getHttpServer())
          .get('/repair-jobs/assigned')
          .set('Authorization', 'Bearer ' + tokens.mechanic)
          .expect(200)
      ).body.find((j: { id: string }) => j.id === jobId);
    expect((await assigned()).suggested_completion_at).toBe(
      apptRes.body.end_at,
    );
    const first = (await propose(revised)).body;
    expect((await assigned()).completion_proposal.state).toBe('pending');
    const workspace = (view:string) => request(app.getHttpServer()).get('/staff/workspace').query({view}).set('Authorization','Bearer '+tokens.advisor).expect(200);
    const dashboard=(await workspace('dashboard')).body;
    const number=dashboard.jobs.find((j:any)=>j.id===jobId).job_number;
    const lookup=await request(app.getHttpServer()).get('/staff/workspace').query({view:'lookup',number}).set('Authorization','Bearer '+tokens.advisor).expect(200);
    expect(lookup.body.jobs).toEqual([expect.objectContaining({id:jobId})]);
    expect(dashboard.jobs.find((j:any)=>j.id===jobId).completion_proposal).toMatchObject({state:'pending',created_at:expect.any(String)});
    expect(dashboard.customers).toEqual([]);
    const roster=(await workspace('roster')).body;
    expect(roster.jobs.find((j:any)=>j.id===jobId)).not.toHaveProperty('notes');
    for(const view of ['jobs','quality','estimates','mechanics','inspectors']){
      const scoped=(await workspace(view)).body;
      expect(scoped.appointments).toEqual([]);
      expect(scoped.customers).toEqual([]);
    }
    await review(first.id, 'clarify');
    expect((await assigned()).completion_proposal.feedback).toBe(
      'Allow time for checks',
    );
    await startAs(tokens.mechanic).expect(400);
    const next = (await propose(revised)).body;
    await review(first.id, 'confirm', 409);
    await startAs(tokens.advisor).expect(403);
    const visible = await customerJob();
    expect(visible.estimated_completion_at).toBeNull();
    expect(visible).not.toHaveProperty('completion_proposal');
    expect(JSON.stringify(visible)).not.toContain('Private technician timing');
    // Mechanic starts while review is pending
    await request(app.getHttpServer())
      .patch(`/repair-jobs/${jobId}/status`)
      .set('Authorization', `Bearer ${tokens.mechanic}`)
      .send({ status: 'in_progress' })
      .expect(200);

    expect((await customerJob()).estimated_completion_at).toBeNull();
    await review(next.id, 'confirm');
    await review(next.id, 'confirm', 409);
    expect((await customerJob()).estimated_completion_at).toBe(revised);
    const replacement = (await propose(nextWeekdayAt(12, 15).toISOString()))
      .body;
    expect((await customerJob()).estimated_completion_at).toBe(revised);
    await review(replacement.id, 'confirm');
    expect((await customerJob()).estimated_completion_at).toBe(replacement.at);
    await request(app.getHttpServer())
      .patch(`/repair-jobs/${jobId}/status`)
      .set('Authorization', `Bearer ${tokens.mechanic}`)
      .send({
        status: 'completed_for_quality_check',
        work_performed:
          'Replaced front brake pads and road-tested vehicle cleanly.',
      })
      .expect(200);

    // Scenario 3: Service Advisor CANNOT return QC job; Admin override CAN
    await request(app.getHttpServer())
      .patch(`/repair-jobs/${jobId}/status`)
      .set('Authorization', `Bearer ${tokens.advisor}`)
      .send({ status: 'in_progress', reason: 'Advisor should be blocked' })
      .expect(403);

    // A failed attempt stays locked and a new attempt checks the entire approved scope.
    const qc='/repair-jobs/'+jobId+'/quality-inspections';
    const firstQc=(await http.post(qc+'/start').set('Authorization',inspector).expect(201)).body;
    const draftUrl=qc+'/'+firstQc.id;
    const failedId=firstQc.checklist_items[0].id;
    const photoUrl=qc+'/evidence/'+failedId;
    const qcSave=(entry:object)=>http.patch(draftUrl).set('Authorization',inspector).send({checklist_items:[{id:failedId,...entry}]});
    await http.post(draftUrl+'/submit').set('Authorization',inspector).expect(400);
    await qcSave({result:'fail',photos:[image,image,image,image]}).expect(400);
    await qcSave({result:'pass',photos:[image]}).expect(400);
    await qcSave({result:'fail',photos:['invalid']}).expect(400);
    await qcSave({result:'fail',failure_reason:'bad',photos:[image]}).expect(200);
    await http.get(photoUrl).set('Authorization',advisor).expect(404);
    await http.post(draftUrl+'/submit').set('Authorization',inspector).expect(400);
    const cleared=await qcSave({result:'pass'}).expect(200);
    expect(cleared.body.checklist_items.find((c:any)=>c.id===failedId).photos).toEqual([]);
    const failing=firstQc.checklist_items.map((c:any,i:number)=>i?{id:c.id,result:'pass'}:{id:c.id,result:'fail',failure_reason:'Brake squeak persists at low speed.',photos:[image,image,image]});
    await http.patch(draftUrl).set('Authorization',inspector).send({checklist_items:failing}).expect(200);
    await http.post(draftUrl+'/submit').set('Authorization',inspector).send({updated_at:firstQc.updated_at}).expect(409);
    const returned=await http.post(draftUrl+'/submit').set('Authorization',inspector).expect(201);
    expect(returned.body.outcome).toBe('failed');
    await http.get(photoUrl).set('Authorization','Bearer '+tokens.customer).expect(403);
    expect((await http.get(photoUrl).set('Authorization','Bearer '+tokens.mechanic).expect(200)).body).toHaveLength(3);
    await qcSave({result:'pass'}).expect(400);
    await http.patch('/repair-jobs/'+jobId+'/status').set('Authorization','Bearer '+tokens.mechanic).send({status:'completed_for_quality_check',work_performed:'Corrected the brake squeak and repeated the road test.'}).expect(200);
    // Inspector starts & passes Final QC
    const qcStart = await request(app.getHttpServer())
      .post(`/repair-jobs/${jobId}/quality-inspections/start`)
      .set('Authorization', `Bearer ${tokens.inspector}`)
      .expect(201);
    expect(qcStart.body.attempt_number).toBe(2);
    expect(qcStart.body.checklist_items.map((c:any)=>c.estimate_revision_item_id).sort()).toEqual(firstQc.checklist_items.map((c:any)=>c.estimate_revision_item_id).sort());
    expect(qcStart.body.checklist_items.every((c:any)=>!c.result&&!c.photos.length)).toBe(true);
    const attemptId = qcStart.body.id as string;
    const checkItems = (qcStart.body.checklist_items || []).map((c: any) => ({
      id: c.id,
      result: 'pass',
      notes: 'Verified OK',
    }));
    await request(app.getHttpServer())
      .patch(`/repair-jobs/${jobId}/quality-inspections/${attemptId}`)
      .set('Authorization', `Bearer ${tokens.inspector}`)
      .send({ notes: 'Road test passed', checklist_items: checkItems })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/repair-jobs/${jobId}/quality-inspections/${attemptId}/submit`)
      .set('Authorization', `Bearer ${tokens.inspector}`)
      .expect(201);

    // Advisor records vehicle delivery
    const deliveryRes = await request(app.getHttpServer())
      .post(`/repair-jobs/${jobId}/complete-delivery`)
      .set('Authorization', `Bearer ${tokens.advisor}`)
      .send({
        recipient_type: 'registered_customer',
        recipient_name: 'E2E Customer',
        identity_verification_method: 'government_id_sighted',
        advisor_confirmed_identity: true,
      })
      .expect(201);
    expect(deliveryRes.body.status).toBe('delivered');
    await prisma.repairJob.update({where:{id:jobId},data:{created_at:new Date('2020-01-01T00:00:00Z')}});
    const report=await serverAdmin.get('/admin/analytics').query({service:serviceId,status:'delivered'}).set('Authorization',adminAuth).expect(200);
    expect(report.body.totals).toMatchObject({delivered:1,created:0,finished:1});
    expect(report.body.times.workshop.n).toBe(1);
    expect(report.body.totals.deliveredValue).toBeGreaterThan(0);
    const released=await request(app.getHttpServer()).get('/repair-jobs').query({reviewJob:jobId}).set('Authorization','Bearer '+tokens.advisor).expect(200);
    expect(released.body[0].delivery).toMatchObject({recipient_type:'registered_customer',advisor:{id:expect.any(String)}});
    expect((await customerJob()).estimated_completion_at).toBeNull();
    expect(
      (await prisma.appointment.findUniqueOrThrow({ where: { id: apptId } }))
        .status,
    ).toBe('completed');
    await propose(revised, 400);
  }, 30_000);

  it('Scenario 2 & 5: Mechanic proposal -> on_hold -> Rev #2 locks Rev #1 items -> Reject cancels appointment', async () => {
    const startAt = nextWeekdayAt(5, 11, 0);
    const apptRes = await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${tokens.customer}`)
      .send({
        vehicle_id: vehicle2Id,
        service_id: serviceId,
        start_at: startAt.toISOString(),
        notes: 'Suspension rattle',
      })
      .expect(201);
    const apptId = apptRes.body.id as string;
    createdAppointmentIds.push(apptId);

    await request(app.getHttpServer())
      .post(`/appointments/${apptId}/confirm`)
      .set('Authorization', `Bearer ${tokens.advisor}`)
      .expect(201);

    const jobRes = await request(app.getHttpServer())
      .post('/repair-jobs')
      .set('Authorization', `Bearer ${tokens.advisor}`)
      .send({
        appointment_id: apptId,
        complaint: 'Suspension rattle',
        odometer_reading: 42000,
      })
      .expect(201);
    const jobId = jobRes.body.id as string;
    createdJobIds.push(jobId);

    await request(app.getHttpServer())
      .post(`/repair-jobs/${jobId}/check-in`)
      .set('Authorization', `Bearer ${tokens.advisor}`)
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/repair-jobs/${jobId}/assign-inspector`)
      .set('Authorization', `Bearer ${tokens.advisor}`)
      .send({ inspector_id: inspectorId })
      .expect(200);

    const endpoint='/repair-jobs/'+jobId+'/inspection-report';
    await request(app.getHttpServer()).post(endpoint).set('Authorization','Bearer '+tokens.inspector).send({findings:[]}).expect(201);
    await request(app.getHttpServer()).post(endpoint+'/submit').set('Authorization','Bearer '+tokens.inspector).expect(400);
    await request(app.getHttpServer()).patch(endpoint).set('Authorization','Bearer '+tokens.inspector).send({findings:[],no_issue_note:'Checked suspension. No problem reproduced.'}).expect(200);
    await request(app.getHttpServer()).post(endpoint+'/submit').set('Authorization','Bearer '+tokens.inspector).expect(201);
    const reviewed=await request(app.getHttpServer()).get(endpoint).set('Authorization','Bearer '+tokens.advisor).expect(200);
    expect(reviewed.body.no_issue_note).toContain('Checked suspension');

    // Send Statement #1 (Initial Estimate: 1 item approved, 1 item deferred)
    const stmt1Res = await request(app.getHttpServer())
      .post(`/repair-jobs/${jobId}/estimate`)
      .set('Authorization', `Bearer ${tokens.advisor}`)
      .send({
        description: 'Statement 1',
        labor_amount: 900,
        parts_amount: 0,
        items: [
          {
            description: 'Stabilizer Link Labor',
            quantity: 1,
            unit_price: 600,
            item_type: 'labor',
            source_type: 'requested_service',
            source_id: serviceId,
            source_label: 'Customer requested service',
          },
          {
            description: 'Deferred Alignment Check',
            quantity: 1,
            unit_price: 300,
            item_type: 'labor',
            source_type: 'documented_requirement',
            source_label: 'Optional check',
          },
        ],
      })
      .expect(201);

    const stmt1Items = stmt1Res.body.revisions?.[0]?.items || [];
    const approveTarget = stmt1Items.find(
      (i: any) => i.description === 'Stabilizer Link Labor',
    );
    const deferTarget = stmt1Items.find(
      (i: any) => i.description === 'Deferred Alignment Check',
    );
    const decideStmt1Res = await request(app.getHttpServer())
      .post(`/repair-jobs/${jobId}/estimate/decisions`)
      .set('Authorization', `Bearer ${tokens.customer}`)
      .send({
        decisions: [
          { revision_item_id: approveTarget.id, decision: 'approved' },
          { revision_item_id: deferTarget.id, decision: 'deferred' },
        ],
      })
      .expect(201);
    expect(decideStmt1Res.body.status).toBe('approved');
    expect(Number(decideStmt1Res.body.total_amount)).toBe(600);

    await request(app.getHttpServer())
      .patch(`/repair-jobs/${jobId}/status`)
      .set('Authorization', `Bearer ${tokens.advisor}`)
      .send({ status: 'scheduled' })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/repair-jobs/${jobId}/assign`)
      .set('Authorization', `Bearer ${tokens.advisor}`)
      .send({ mechanic_id: mechanicId })
      .expect(200);

    await request(app.getHttpServer())
      .post('/repair-jobs/' + jobId + '/completion-proposals')
      .set('Authorization', 'Bearer ' + tokens.mechanic)
      .send({ at: nextWeekdayAt(16, 14).toISOString() })
      .expect(201);
    await request(app.getHttpServer())
      .patch(`/repair-jobs/${jobId}/status`)
      .set('Authorization', `Bearer ${tokens.mechanic}`)
      .send({ status: 'in_progress' })
      .expect(200);

    // A report is private until quoted. Only approved items may be worked on.
    const server=app.getHttpServer();
    const url="/repair-jobs/"+jobId;
    const auth=(key:string)=>"Bearer "+tokens[key];
    const status=(value:string)=>request(server).patch(url+"/status").set("Authorization",auth("mechanic")).send({status:value});
    const photo=await sharp({create:{width:12,height:12,channels:3,background:"blue"}}).jpeg().toBuffer();
    const data={make:"Toyota",model:"Vios",plate_number:"ABC-1234",year:2023};
    const created=await request(server).post("/vehicle").set("Authorization",auth("customer"))
      .field({...data,odometer:2030}).attach("photo",photo,"car.jpg").expect(201);
    const car="/vehicle/"+created.body.data.id;
    expect(created.body.data.photo_version).toBeTruthy();
    await request(server).get(car+"/photo").set("Authorization",auth("customer")).expect(200);
    await request(server).get(car+"/photo").set("Authorization",auth("other")).expect(404);
    await request(server).get(car+"/photo").set("Authorization",auth("mechanic")).expect(404);
    await request(server).get(car+"/photo").set("Authorization",auth("advisor")).expect(200);
    const replaced=await request(server).put(car).set("Authorization",auth("customer")).field(data).attach("photo",photo,"new.jpg").expect(200);
    expect(replaced.body.data.photo_version).not.toBe(created.body.data.photo_version);
    await request(server).put(car).set("Authorization",auth("customer")).send({...data,remove_photo:"true"}).expect(200);
    await request(server).get(car+"/photo").set("Authorization",auth("customer")).expect(404);
    await request(server).delete(car).set("Authorization",auth("customer")).expect(200);
    const assignedCar="/vehicle/"+(await prisma.repairJob.findUniqueOrThrow({where:{id:jobId}})).vehicle_id;
    await request(server).put(assignedCar).set("Authorization",auth("customer")).field(data).attach("photo",photo,"a.jpg").expect(200);
    for(const role of ["inspector","mechanic","advisor"])await request(server).get(assignedCar+"/photo").set("Authorization",auth(role)).expect(200);
    const finding=(severity:string,who="mechanic")=>request(server).post(url+"/findings").set("Authorization",auth(who))
      .field({title:"Worn bracket",description:"Visible wear",recommendation:"Replace bracket",severity,minutes:"45",blocking:"false"});
    await request(server).post(url+"/findings").set("Authorization",auth("mechanic"))
      .field({title:"Bracket",description:"Wear",recommendation:"Inspect",severity:"minor",blocking:"false"}).expect(400);
    await finding("major").expect(400);
    await finding("major").attach("photo",Buffer.from("invalid"),"bad.jpg").expect(400);
    await finding("minor","replacement").expect(403);
    const jobView=()=>request(server).get("/repair-jobs/me/"+jobId).set("Authorization",auth("customer")).expect(200);
    const retry=()=>finding("minor").field("request_key","retry-test-1000").attach("photo",photo,"a.jpg").attach("photo",photo,"b.jpg").attach("photo",photo,"c.jpg");
    const noQuote=await retry().expect(201);
    expect((await retry().expect(201)).body.id).toBe(noQuote.body.id);
    expect(noQuote.body.photo_count).toBe(3);
    await finding("minor").field("edit_id",noQuote.body.id).expect(201);
    await request(server).get(url+"/findings/"+noQuote.body.id+"/photo?index=2").set("Authorization",auth("advisor")).expect(200);
    await request(server).patch(url+"/findings/"+noQuote.body.id).set("Authorization",auth("advisor"))
      .send({action:"dismiss",note:"Duplicate observation. Original repair can proceed."}).expect(200);
    for(const decision of ["deferred","rejected","approved"]){
      const severity=decision==="deferred"?"minor":"critical";
      const critical=severity==="critical";
      const submitted=await finding(severity).attach("photo",photo,"bracket.jpg").expect(201);
      const fid=submitted.body.id;
      const path=url+"/findings/"+fid;
      const view=await jobView();
      expect(view.body.status).toBe(critical?"on_hold":"in_progress");
      expect(view.body.additional_findings.some((f:any)=>f.id===fid)).toBe(false);
      await request(server).get(path+"/photo").set("Authorization",auth("customer")).expect(404);
      await request(server).get(path+"/photo").set("Authorization",auth("advisor")).expect(200);
      if(critical)await status("in_progress").expect(400);
      else await status("completed_for_quality_check").expect(400);
      const review=(action:string,note="")=>request(server).patch(path).set("Authorization",auth("advisor")).send({action,note});
      await review("review").expect(200);
      const quote=()=>request(server).post(url+"/estimate").set("Authorization",auth("advisor")).send({
        finding_id:fid,description:"Bracket replacement",labor_amount:800,parts_amount:0,
        items:[{description:"Bracket labor",quantity:1,unit_price:800,item_type:"labor",source_type:"documented_requirement",source_label:"Bracket"}]
      });
      const sent=await quote().expect(201);
      await quote().expect(400);
      expect((await jobView()).body.status).toBe(critical?"on_hold":"in_progress");
      await request(server).get(path+"/photo").set("Authorization",auth("customer")).expect(200);
      await request(server).get(path+"/photo").set("Authorization",auth("other")).expect(404);
      const decided=await request(server).post(url+"/estimate/decisions").set("Authorization",auth("customer")).send({
        decisions:[{revision_item_id:sent.body.revisions[0].items[0].id,decision}]
      }).expect(201);
      expect(Number(decided.body.total_amount)).toBe(decision==="approved"?1400:600);
      if(decision==="rejected"){
        await status("in_progress").expect(400);
        await review("clear").expect(400);
        await review("clear","Verified original work can proceed independently; bracket work excluded.").expect(200);
        await status("in_progress").expect(400);
        await review("verify","Advisor cannot sign off").expect(403);
        await request(server).patch(path).set("Authorization",auth("inspector")).send({action:"verify",note:"Inspected original scope and documented safe continuation."}).expect(200);
        await status("in_progress").expect(200);
      }
      if(decision==="approved"){
        await status("in_progress").expect(400);
        const revised=await request(server).post(url+"/completion-proposals").set("Authorization",auth("mechanic")).send({at:nextWeekdayAt(17,15).toISOString()}).expect(201);
        await status("in_progress").expect(200);
        expect((await jobView()).body.completion_source).toBe("review");
        await request(server).patch(url+"/completion-estimate").set("Authorization",auth("advisor")).send({proposalId:revised.body.id,decision:"confirm"}).expect(200);
        const reviewedId=url.split('/').pop();
        const records=await request(server).get('/repair-jobs').query({reviewJob:reviewedId}).set('Authorization',auth('advisor')).expect(200);
        expect(records.body).toHaveLength(1);
        expect(records.body.find((r:any)=>r.id===reviewedId).review_history).toEqual(expect.arrayContaining([expect.objectContaining({action:'completion_confirmed'})]));
        expect((await jobView()).body.estimated_completion_at).toBe(revised.body.at);
        await request(server).patch(url+"/status").set("Authorization",auth("mechanic"))
        .send({status:"completed_for_quality_check",work_performed:"All original repairs completed and verified."}).expect(400);
      }
      expect((await jobView()).body.assigned_mechanic_id).toBe(mechanicId);
    }

    const group:string[]=[];
    for(const title of ["Bracket","Seal"]){
      const f=await finding("minor").expect(201);
      const path=url+"/findings/"+f.body.id;
      group.push(f.body.id);
      await request(server).patch(path).set("Authorization",auth("second")).send({action:"review",note:title}).expect(200);
      await finding("minor").field("edit_id",f.body.id).expect(400);
      await request(server).patch(path).set("Authorization",auth("advisor")).send({action:"dismiss",note:"Not mine"}).expect(403);
      await request(server).patch(path).set("Authorization",auth("advisor")).send({action:"takeover",note:"Shift handoff"}).expect(200);
    }
    const grouped=await request(server).post(url+"/estimate").set("Authorization",auth("advisor")).send({
      finding_ids:group,description:"Two related findings",labor_amount:200,parts_amount:0,
      items:group.map((source_id,i)=>({description:"Work "+i,quantity:1,unit_price:100,item_type:"labor",source_type:"documented_requirement",source_label:"Additional work",source_id}))
    }).expect(201);
    const lines=grouped.body.revisions[0].items;
    await request(server).post(url+"/estimate/decisions").set("Authorization",auth("customer")).send({decisions:lines.map((line:any)=>({revision_item_id:line.id,decision:line.source_id===group[0]?"approved":"rejected"}))}).expect(201);
    const current=await prisma.repairJob.findUniqueOrThrow({where:{id:jobId},include:{additional_findings:true}});
    expect(current.eta_minutes).toBe(45);
    expect(group.map(id=>current.additional_findings.find(f=>f.id===id)?.status)).toEqual(["approved","rejected"]);
    expect((await jobView()).body.previous_eta).toBeTruthy();

    // Mechanic pauses to on_hold WITHOUT proposal -> Advisor CANNOT revise estimate
    await request(app.getHttpServer())
      .patch(`/repair-jobs/${jobId}/status`)
      .set('Authorization', `Bearer ${tokens.mechanic}`)
      .send({ status: 'on_hold' })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/repair-jobs/${jobId}/estimate`)
      .set('Authorization', `Bearer ${tokens.advisor}`)
      .send({
        description: 'Unauthorized revision',
        labor_amount: 600,
        parts_amount: 0,
        items: [
          {
            description: 'Stabilizer Link Labor',
            quantity: 1,
            unit_price: 600,
            item_type: 'labor',
            source_type: 'requested_service',
            source_id: serviceId,
            source_label: 'Customer requested service',
          },
        ],
      })
      .expect(400);

    // Mechanic submits proposal note -> Advisor CAN send Rev 2, and Rev 1 item stays approved!
    await request(app.getHttpServer())
      .post(`/repair-jobs/${jobId}/notes`)
      .set('Authorization', `Bearer ${tokens.mechanic}`)
      .send({
        note: '[MECHANIC_PROPOSAL] Finding/Delay: Cracked lower bushing found',
        visibility: 'internal',
      })
      .expect(201);

    const stmt2Res = await request(app.getHttpServer())
      .post(`/repair-jobs/${jobId}/estimate`)
      .set('Authorization', `Bearer ${tokens.advisor}`)
      .send({
        description: 'New Proposed Findings: Lower Control Arm Bushing',
        labor_amount: 800,
        parts_amount: 0,
        items: [
          {
            description: 'Lower Control Arm Bushing Labor',
            quantity: 1,
            unit_price: 800,
            item_type: 'labor',
            source_type: 'documented_requirement',
            source_label: 'Mechanic proposal',
          },
        ],
      })
      .expect(201);

    // The legacy supplemental statement contains ONLY the new proposed finding; Statement #1 keeps approved + deferred untouched
    const stmt2Items = stmt2Res.body.revisions?.[0]?.items || [];
    expect(stmt2Items).toHaveLength(1);
    expect(stmt2Items[0].description).toBe('Lower Control Arm Bushing Labor');
    expect(stmt2Items[0].decision).toBe('pending');

    const stmt1FromDb = await prisma.estimateRevision.findFirst({
      where: { estimate_id: stmt1Res.body.id, revision_number: 1 },
      include: { items: true },
    });
    expect(
      stmt1FromDb?.items.find((i) => i.description === 'Stabilizer Link Labor')
        ?.decision,
    ).toBe('approved');
    expect(
      stmt1FromDb?.items.find(
        (i) => i.description === 'Deferred Alignment Check',
      )?.decision,
    ).toBe('deferred');

    // Customer approves a legacy supplemental statement (600 + 800 + 800)
    const decideStmt2Res = await request(app.getHttpServer())
      .post(`/repair-jobs/${jobId}/estimate/decisions`)
      .set('Authorization', `Bearer ${tokens.customer}`)
      .send({
        decisions: [
          { revision_item_id: stmt2Items[0].id, decision: 'approved' },
        ],
      })
      .expect(201);
    expect(Number(decideStmt2Res.body.total_amount)).toBe(2300);

    // Scenario 5: Cancelling from awaiting_approval updates linked Appointment to cancelled
    await request(app.getHttpServer())
      .patch(`/repair-jobs/${jobId}/status`)
      .set('Authorization', `Bearer ${tokens.advisor}`)
      .send({ status: 'cancelled' })
      .expect(200);

    const apptAfter = await prisma.appointment.findUnique({
      where: { id: apptId },
    });
    expect(apptAfter?.status).toBe('cancelled');

    // Scenario 6: Slot availability endpoint returns daily slot structure
    const availRes = await request(app.getHttpServer())
      .get('/appointments/availability?date=2026-12-20&durationMinutes=60')
      .set('Authorization', `Bearer ${tokens.customer}`)
      .expect(200);
    expect(availRes.body.date).toBe('2026-12-20');
    expect(Array.isArray(availRes.body.slots)).toBe(true);
  }, 30_000);

  it('rejects expired confirmation and enforces grace and the customer lead time', async () => {
    const expired = await prisma.appointment.create({
      data: {
        vehicle_id: vehicleId,
        customer_id: customerId,
        service_id: serviceId,
        start_at: new Date(Date.now() - 60000),
        end_at: new Date(Date.now() + 3600000),
        status: 'requested',
      },
    });
    createdAppointmentIds.push(expired.id);
    const staff = (action: string) =>
      request(app.getHttpServer())
        .post('/appointments/' + expired.id + '/' + action)
        .set('Authorization', 'Bearer ' + tokens.advisor);
    await staff('confirm').expect(400);
    const mine = await request(app.getHttpServer())
      .get('/appointments/me')
      .set('Authorization', 'Bearer ' + tokens.customer)
      .expect(200);
    expect(mine.body.find((a: any) => a.id === expired.id).status).toBe(
      'expired',
    );
    await prisma.appointment.update({
      where: { id: expired.id },
      data: { status: 'confirmed' },
    });
    await staff('no-show').expect(400);
    await prisma.appointment.update({
      where: { id: expired.id },
      data: { start_at: new Date(Date.now() - 3600000) },
    });
    await staff('no-show').expect(201);
    const early = await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', 'Bearer ' + tokens.customer)
      .send({
        vehicle_id: vehicleId,
        service_id: serviceId,
        start_at: new Date(Date.now() + 60000).toISOString(),
      })
      .expect(400);
    expect(early.body.message).toContain('notice');
  });

  it('accepts only one concurrent reservation for the same vehicle and one confirmation', async () => {
    const start = nextWeekdayAt(12, 9).toISOString();
    const book = () =>
      request(app.getHttpServer())
        .post('/appointments')
        .set('Authorization', 'Bearer ' + tokens.customer)
        .send({
          vehicle_id: vehicleId,
          service_id: serviceId,
          start_at: start,
        });
    const results = await Promise.all([book(), book()]);
    const saved = results.filter((r) => r.status === 201);
    createdAppointmentIds.push(...saved.map((r) => r.body.id));
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      201, 409,
    ]);
    const id = saved[0].body.id;
    const confirm = () =>
      request(app.getHttpServer())
        .post('/appointments/' + id + '/confirm')
        .set('Authorization', 'Bearer ' + tokens.advisor);
    expect(
      (await Promise.all([confirm(), confirm()]))
        .map((r) => r.status)
        .sort((a, b) => a - b),
    ).toEqual([201, 409]);
  });

  it('rechecks the final service opening under concurrent writes on different dates', async () => {
    // The first candidate continues into the following morning. Both need the final opening.
    const monday = nextWeekdayAt(21, 16);
    while (monday.getDay() !== 1) monday.setDate(monday.getDate() + 1);
    const tuesday = new Date(+monday + 16 * 3600000);
    const category = await prisma.service.findUniqueOrThrow({
      where: { id: serviceId },
    });
    const long = await prisma.service.create({
      data: {
        category_id: category.category_id,
        name: 'Extended ' + runId,
        labor_price: 800,
        estimated_duration_minutes: 120,
      },
    });
    const others: string[] = [];
    const ids: string[] = [];
    try {
      for (let index = 0; index < 3; index++) {
        const vehicle = await prisma.vehicle.create({
          data: {
            customer_id: customerId,
            make: 'Test',
            model: 'Capacity',
            year: 2024,
            plate_number: 'T' + String(runId).slice(-5) + index,
          },
        });
        others.push(vehicle.id);
        const appointment = await prisma.appointment.create({
          data: {
            customer_id: customerId,
            vehicle_id: vehicle.id,
            service_id: serviceId,
            status: 'confirmed',
            start_at: tuesday,
            end_at: new Date(+tuesday + 3600000),
          },
        });
        ids.push(appointment.id);
      }
      const preview = async () =>
        request(app.getHttpServer())
          .get(
            '/appointments/availability?date=' +
              tuesday.toISOString().slice(0, 10) +
              '&durationMinutes=60',
          )
          .set('Authorization', 'Bearer ' + tokens.customer)
          .expect(200);
      expect((await preview()).body.slots[0].remaining).toBe(1);
      const book = (vehicle_id: string, service_id: string, start: Date) =>
        request(app.getHttpServer())
          .post('/appointments')
          .set('Authorization', 'Bearer ' + tokens.customer)
          .send({ vehicle_id, service_id, start_at: start.toISOString() });
      const pair = await Promise.all([
        book(vehicleId, long.id, monday),
        book(vehicle2Id, serviceId, tuesday),
      ]);
      ids.push(...pair.filter((r) => r.status === 201).map((r) => r.body.id));
      expect(pair.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        201, 409,
      ]);
      expect((await preview()).body.slots[0].remaining).toBe(0);
      const winner = pair.find((r) => r.status === 201)!.body;
      expect(new Date(winner.end_at)).toEqual(new Date(+tuesday + 3600000));
      await request(app.getHttpServer())
        .patch('/appointments/me/' + winner.id + '/reschedule')
        .set('Authorization', 'Bearer ' + tokens.customer)
        .send({ start_at: new Date(+tuesday + 7200000).toISOString() })
        .expect(200);
      expect((await preview()).body.slots[0].remaining).toBe(1);
      await request(app.getHttpServer())
        .post('/appointments/' + winner.id + '/confirm')
        .query({ expectedUpdatedAt: winner.updated_at })
        .set('Authorization', 'Bearer ' + tokens.advisor)
        .expect(409);
      await request(app.getHttpServer())
        .post('/appointments/' + winner.id + '/cancel')
        .set('Authorization', 'Bearer ' + tokens.customer)
        .send({ reason: 'Test cancellation' })
        .expect(201);
      await request(app.getHttpServer())
        .post('/appointments/' + winner.id + '/confirm')
        .set('Authorization', 'Bearer ' + tokens.advisor)
        .expect(409);
    } finally {
      await prisma.appointment.deleteMany({ where: { id: { in: ids } } });
      await prisma.vehicle.deleteMany({ where: { id: { in: others } } });
      await prisma.service.delete({ where: { id: long.id } });
    }
  }, 30000);

  it('isolates job chats by participant, check-in, start, assignment and closure', async()=>{
    const ap=await prisma.appointment.create({data:{vehicle_id:vehicleId,customer_id:customerId,service_id:serviceId,start_at:nextWeekdayAt(60,10),end_at:nextWeekdayAt(60,11)}})
    createdAppointmentIds.push(ap.id)
    const {id}=await prisma.repairJob.create({data:{appointment_id:ap.id,vehicle_id:vehicleId,job_number:'CHAT-'+runId,complaint:'Test'}})
    createdJobIds.push(id)
    const url='/chat/'+id+'/'
    const http=request(app.getHttpServer())
    const get=(who:string,t?:string)=>http.get(t?url+t:'/chat').auth(tokens[who],{type:'bearer'})
    const send=(who:string,t:string,body='Hello from '+who)=>http.post(url+t).auth(tokens[who],{type:'bearer'}).send({body,clientId:id+who+t})
    const update=(data:Parameters<typeof prisma.repairJob.update>[0]['data'])=>prisma.repairJob.update({where:{id},data})
    await send('customer','ca').expect(403)
    await update({checked_in_at:new Date()})
    for(const who of ['other','mechanic','admin','inspector'])await get(who,'ca').expect(403)
    await send('customer','ca','   ').expect(400)
    const first=await send('customer','ca').expect(201)
    expect((await send('customer','ca').expect(201)).body.id).toBe(first.body.id)
    await send('customer','ca','Changed').expect(409)
    await http.post(url+'ca/read').auth(tokens.advisor,{type:'bearer'}).send({ids:[first.body.id]}).expect(201)
    const count=async(who:string)=>(await get(who)).body.find((x:{jobId:string;thread:string})=>x.jobId===id&&x.thread==='ca').unread
    expect(await count('advisor')).toBe(0)
    expect(await count('second')).toBe(1)
    expect((await get('customer','ca')).body[0].read).toBe(true)
    const claim=(who:string,take:boolean)=>http.post(url+'ca/claim').auth(tokens[who],{type:'bearer'}).send({take})
    await claim('customer',true).expect(403)
    const race=await Promise.all([claim('advisor',true),claim('second',true)])
    expect(race.map(r=>r.status).sort((a,b)=>a-b)).toEqual([201,409])
    const winner=race[0].status===201?'advisor':'second'
    const loser=winner==='advisor'?'second':'advisor'
    await send(loser,'ca').expect(409)
    await claim(loser,false).expect(409)
    await claim(winner,false).expect(201)
    await send('second','ca').expect(201)
    await send('advisor','ca').expect(409)
    await prisma.chatClaim.updateMany({where:{job_id:id},data:{expires_at:new Date(0)}})
    await claim('advisor',true).expect(201)
    const extra=async(clientId:string)=>http.post(url+'ca').auth(tokens.customer,{type:'bearer'}).send({clientId,body:'one more'}).expect(201)
    const older=await extra(id+'older')
    const newer=await extra(id+'newer')
    await http.post(url+'ca/read').auth(tokens.advisor,{type:'bearer'}).send({ids:[newer.body.id]}).expect(201)
    expect(await count('advisor')).toBe(1)
    expect((await get('customer','ca')).body.find((m:{id:number})=>m.id===older.body.id).read).toBe(false)
    await send('advisor','am-initial').expect(403)
    await update({assigned_mechanic_id:mechanicId,status:'scheduled'})
    await send('advisor','am-initial').expect(201)
    await get('customer','am-initial').expect(403)
    await send('customer','cm-initial').expect(403)
    await update({work_started_at:new Date(),status:'in_progress'})
    await send('mechanic','cm-initial').expect(201)
    await get('advisor','cm-initial').expect(403)
    await get('replacement','cm-initial').expect(403)
    await update({assigned_mechanic_id:replacementId,chat_epoch:'next'})
    await get('mechanic','cm-initial').expect(403)
    await get('replacement','cm-initial').expect(403)
    await get('customer','cm-initial').expect(200)
    await send('customer','cm-initial').expect(403)
    await update({assigned_mechanic_id:mechanicId,chat_epoch:'back',status:'on_hold'})
    await get('mechanic','cm-initial').expect(403)
    const alerts=()=>prisma.notification.findMany({where:{message:'New message for CHAT-'+runId},select:{user_id:true}})
    const previous=await alerts()
    await send('customer','cm-back').expect(201)
    const after=await alerts()
    expect(await prisma.notification.count({where:{chat_job_id:id,chat_thread:'cm-back',user_id:mechanicId}})).toBe(1)
    expect(after.length).toBe(previous.length+1)
    expect(after.filter(n=>n.user_id===mechanicId).length).toBe(previous.filter(n=>n.user_id===mechanicId).length+1)
    expect(await prisma.notification.count({where:{message:{contains:'Hello from customer'},user_id:{in:userIds}}})).toBe(0)
    await http.post('/repair-jobs/'+id+'/messages').auth(tokens.customer,{type:'bearer'}).send({message:'old'}).expect(404)
    for(const status of ['delivered','cancelled']){
      await update({status})
      await send('mechanic','cm-back').expect(403)
      await send('advisor','ca').expect(403)
      await get('customer','cm-back').expect(200)
    }
  })
});
