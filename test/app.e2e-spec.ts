import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { existsSync, unlinkSync } from 'fs';
import { AppModule } from '../src/app.module';

const TEST_DB_PATH = 'db/e2e-test.sqlite';

describe('Booking Platform (e2e)', () => {
  let app: INestApplication;
  let accessToken: string;
  let serviceId: string;
  let bookingId: string;

  beforeAll(async () => {
    process.env.DB_TYPE = 'sqlite';
    process.env.DB_SQLITE_PATH = TEST_DB_PATH;
    process.env.JWT_SECRET = 'e2e-test-secret';
    if (existsSync(TEST_DB_PATH)) unlinkSync(TEST_DB_PATH);

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    // Synchronize schema for the isolated e2e sqlite db instead of running migrations
    const dataSource = app.get<DataSource>(getDataSourceToken());
    await dataSource.synchronize();
  });

  afterAll(async () => {
    await app.close();
    if (existsSync(TEST_DB_PATH)) unlinkSync(TEST_DB_PATH);
  });

  it('registers a new user', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'e2e@example.com', password: 'password123', name: 'E2E' })
      .expect(201);

    expect(res.body.accessToken).toBeDefined();
    accessToken = res.body.accessToken;
  });

  it('rejects duplicate registration', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'e2e@example.com', password: 'password123' })
      .expect(409);
  });

  it('creates a service when authenticated', async () => {
    const res = await request(app.getHttpServer())
      .post('/services')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ title: 'Massage', duration: 60, price: 40 })
      .expect(201);

    expect(res.body.id).toBeDefined();
    serviceId = res.body.id;
  });

  it('rejects service creation without a token', async () => {
    await request(app.getHttpServer())
      .post('/services')
      .send({ title: 'Massage', duration: 60, price: 40 })
      .expect(401);
  });

  it('creates a booking without authentication', async () => {
    const res = await request(app.getHttpServer())
      .post('/bookings')
      .send({
        customerName: 'Alice',
        customerEmail: 'alice@example.com',
        serviceId,
        bookingDate: '2099-01-01',
        bookingTime: '09:00',
      })
      .expect(201);

    expect(res.body.status).toBe('PENDING');
    bookingId = res.body.id;
  });

  it('rejects a duplicate booking for the same slot', async () => {
    await request(app.getHttpServer())
      .post('/bookings')
      .send({
        customerName: 'Bob',
        customerEmail: 'bob@example.com',
        serviceId,
        bookingDate: '2099-01-01',
        bookingTime: '09:00',
      })
      .expect(409);
  });

  it('rejects a booking in the past', async () => {
    await request(app.getHttpServer())
      .post('/bookings')
      .send({
        customerName: 'Bob',
        customerEmail: 'bob@example.com',
        serviceId,
        bookingDate: '2020-01-01',
        bookingTime: '09:00',
      })
      .expect(400);
  });

  it('lists bookings when authenticated', async () => {
    const res = await request(app.getHttpServer())
      .get('/bookings')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.meta.total).toBeGreaterThan(0);
  });

  it('cancels a booking then blocks completing it', async () => {
    await request(app.getHttpServer())
      .patch(`/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/bookings/${bookingId}/status`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ status: 'COMPLETED' })
      .expect(400);
  });
});
