import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { ObjectLiteral, Repository } from 'typeorm';
import { BookingsService } from './bookings.service';
import { Booking, BookingStatus } from './entities/booking.entity';
import { Service } from '../services/entities/service.entity';

type MockRepo<T extends ObjectLiteral = any> = Partial<
  Record<keyof Repository<T>, jest.Mock>
>;

const createMockRepo = (): MockRepo => ({
  findOne: jest.fn(),
  create: jest.fn(),
  save: jest.fn(),
  createQueryBuilder: jest.fn(),
});

describe('BookingsService', () => {
  let service: BookingsService;
  let bookingRepo: MockRepo<Booking>;
  let serviceRepo: MockRepo<Service>;

  const mockService: Service = {
    id: 'service-1',
    title: 'Haircut',
    description: 'A haircut',
    duration: 30,
    price: 20,
    isActive: true,
    bookings: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BookingsService,
        { provide: getRepositoryToken(Booking), useValue: createMockRepo() },
        { provide: getRepositoryToken(Service), useValue: createMockRepo() },
      ],
    }).compile();

    service = module.get<BookingsService>(BookingsService);
    bookingRepo = module.get(getRepositoryToken(Booking));
    serviceRepo = module.get(getRepositoryToken(Service));
  });

  afterEach(() => jest.clearAllMocks());

  describe('create', () => {
    const futureDate = '2099-01-01';

    it('throws NotFoundException when the service does not exist', async () => {
      serviceRepo.findOne!.mockResolvedValue(null);

      await expect(
        service.create({
          customerName: 'John',
          customerEmail: 'john@example.com',
          serviceId: 'missing',
          bookingDate: futureDate,
          bookingTime: '10:00',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException for a past booking date', async () => {
      serviceRepo.findOne!.mockResolvedValue(mockService);

      await expect(
        service.create({
          customerName: 'John',
          customerEmail: 'john@example.com',
          serviceId: mockService.id,
          bookingDate: '2020-01-01',
          bookingTime: '10:00',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws ConflictException for a duplicate active slot', async () => {
      serviceRepo.findOne!.mockResolvedValue(mockService);
      bookingRepo.findOne!.mockResolvedValue({
        id: 'existing',
        status: BookingStatus.PENDING,
      });

      await expect(
        service.create({
          customerName: 'John',
          customerEmail: 'john@example.com',
          serviceId: mockService.id,
          bookingDate: futureDate,
          bookingTime: '10:00',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('allows a new booking when the conflicting slot was cancelled', async () => {
      serviceRepo.findOne!.mockResolvedValue(mockService);
      bookingRepo.findOne!.mockResolvedValue({
        id: 'existing',
        status: BookingStatus.CANCELLED,
      });
      bookingRepo.create!.mockImplementation((dto) => dto);
      bookingRepo.save!.mockImplementation((dto) =>
        Promise.resolve({ id: 'new-booking', ...dto }),
      );

      const result = await service.create({
        customerName: 'John',
        customerEmail: 'john@example.com',
        serviceId: mockService.id,
        bookingDate: futureDate,
        bookingTime: '10:00',
      });

      expect(result.status).toBe(BookingStatus.PENDING);
    });

    it('creates a booking with PENDING status when valid', async () => {
      serviceRepo.findOne!.mockResolvedValue(mockService);
      bookingRepo.findOne!.mockResolvedValue(null);
      bookingRepo.create!.mockImplementation((dto) => dto);
      bookingRepo.save!.mockImplementation((dto) =>
        Promise.resolve({ id: 'new-booking', ...dto }),
      );

      const result = await service.create({
        customerName: 'John',
        customerEmail: 'john@example.com',
        serviceId: mockService.id,
        bookingDate: futureDate,
        bookingTime: '10:00',
      });

      expect(result.status).toBe(BookingStatus.PENDING);
      expect(bookingRepo.save).toHaveBeenCalled();
    });
  });

  describe('updateStatus', () => {
    it('throws NotFoundException when the booking does not exist', async () => {
      bookingRepo.findOne!.mockResolvedValue(null);

      await expect(
        service.updateStatus('missing', { status: BookingStatus.CONFIRMED }),
      ).rejects.toThrow(NotFoundException);
    });

    it('prevents transitioning a cancelled booking to completed', async () => {
      bookingRepo.findOne!.mockResolvedValue({
        id: 'b1',
        status: BookingStatus.CANCELLED,
      });

      await expect(
        service.updateStatus('b1', { status: BookingStatus.COMPLETED }),
      ).rejects.toThrow(BadRequestException);
    });

    it('prevents transitioning a completed booking to any other status', async () => {
      bookingRepo.findOne!.mockResolvedValue({
        id: 'b1',
        status: BookingStatus.COMPLETED,
      });

      await expect(
        service.updateStatus('b1', { status: BookingStatus.CANCELLED }),
      ).rejects.toThrow(BadRequestException);
    });

    it('prevents jumping directly from PENDING to COMPLETED', async () => {
      bookingRepo.findOne!.mockResolvedValue({
        id: 'b1',
        status: BookingStatus.PENDING,
      });

      await expect(
        service.updateStatus('b1', { status: BookingStatus.COMPLETED }),
      ).rejects.toThrow(BadRequestException);
    });

    it('allows PENDING -> CONFIRMED -> COMPLETED', async () => {
      const booking = { id: 'b1', status: BookingStatus.CONFIRMED };
      bookingRepo.findOne!.mockResolvedValue(booking);
      bookingRepo.save!.mockImplementation((b) => Promise.resolve(b));

      const result = await service.updateStatus('b1', {
        status: BookingStatus.COMPLETED,
      });

      expect(result.status).toBe(BookingStatus.COMPLETED);
    });
  });

  describe('findAll', () => {
    it('returns paginated bookings with next/previous page metadata', async () => {
      const mockQb = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[{ id: 'b1' }], 15]),
      };
      bookingRepo.createQueryBuilder!.mockReturnValue(mockQb as any);

      const result = await service.findAll({ page: 1, limit: 10 });

      expect(result.meta).toEqual({
        total: 15,
        page: 1,
        limit: 10,
        totalPages: 2,
        hasNextPage: true,
        hasPreviousPage: false,
        nextPage: 2,
        previousPage: null,
      });
    });
  });

  describe('cancel', () => {
    it('cancels a PENDING booking', async () => {
      const booking = { id: 'b1', status: BookingStatus.PENDING };
      bookingRepo.findOne!.mockResolvedValue(booking);
      bookingRepo.save!.mockImplementation((b) => Promise.resolve(b));

      const result = await service.cancel('b1');
      expect(result.status).toBe(BookingStatus.CANCELLED);
    });

    it('cannot cancel an already completed booking', async () => {
      bookingRepo.findOne!.mockResolvedValue({
        id: 'b1',
        status: BookingStatus.COMPLETED,
      });

      await expect(service.cancel('b1')).rejects.toThrow(BadRequestException);
    });
  });
});
