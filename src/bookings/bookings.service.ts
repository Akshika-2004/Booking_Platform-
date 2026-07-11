import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Booking, BookingStatus } from './entities/booking.entity';
import { Service } from '../services/entities/service.entity';
import { CreateBookingDto, UpdateBookingStatusDto } from './dto/booking.dto';
import { BookingQueryDto } from './dto/booking-query.dto';
import { buildPaginationMeta } from '../common/dto/pagination-meta.util';

// Terminal states from which a booking can no longer transition.
const TERMINAL_STATUSES = [BookingStatus.CANCELLED, BookingStatus.COMPLETED];

@Injectable()
export class BookingsService {
  constructor(
    @InjectRepository(Booking)
    private readonly bookingRepository: Repository<Booking>,
    @InjectRepository(Service)
    private readonly serviceRepository: Repository<Service>,
  ) {}

  async create(dto: CreateBookingDto) {
    // Rule: a booking must belong to an existing service.
    const service = await this.serviceRepository.findOne({
      where: { id: dto.serviceId },
    });
    if (!service) {
      throw new NotFoundException(
        `Service with id ${dto.serviceId} not found`,
      );
    }

    // Rule: booking dates cannot be in the past.
    this.assertNotPastDate(dto.bookingDate, dto.bookingTime);

    // Bonus rule: prevent duplicate bookings for the same service/date/time.
    const duplicate = await this.bookingRepository.findOne({
      where: {
        serviceId: dto.serviceId,
        bookingDate: dto.bookingDate,
        bookingTime: dto.bookingTime,
      },
    });
    if (duplicate && duplicate.status !== BookingStatus.CANCELLED) {
      throw new ConflictException(
        'This service is already booked for the selected date and time',
      );
    }

    const booking = this.bookingRepository.create({
      ...dto,
      status: BookingStatus.PENDING,
    });
    return this.bookingRepository.save(booking);
  }

  async findAll(query: BookingQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const qb = this.bookingRepository
      .createQueryBuilder('booking')
      .leftJoinAndSelect('booking.service', 'service');

    if (query.status) {
      qb.andWhere('booking.status = :status', { status: query.status });
    }

    if (query.search) {
      // LOWER()/LIKE instead of ILIKE so this stays cross-database compatible (Postgres + SQLite)
      qb.andWhere(
        '(LOWER(booking.customerName) LIKE LOWER(:search) OR LOWER(booking.customerEmail) LIKE LOWER(:search))',
        { search: `%${query.search}%` },
      );
    }

    qb.orderBy('booking.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [data, total] = await qb.getManyAndCount();

    return {
      data,
      meta: buildPaginationMeta(total, page, limit),
    };
  }

  async findOne(id: string) {
    const booking = await this.bookingRepository.findOne({
      where: { id },
      relations: ['service'],
    });
    if (!booking) {
      throw new NotFoundException(`Booking with id ${id} not found`);
    }
    return booking;
  }

  async updateStatus(id: string, dto: UpdateBookingStatusDto) {
    const booking = await this.findOne(id);
    this.assertValidTransition(booking.status, dto.status);
    booking.status = dto.status;
    return this.bookingRepository.save(booking);
  }

  async cancel(id: string) {
    const booking = await this.findOne(id);
    this.assertValidTransition(booking.status, BookingStatus.CANCELLED);
    booking.status = BookingStatus.CANCELLED;
    return this.bookingRepository.save(booking);
  }

  private assertNotPastDate(bookingDate: string, bookingTime: string) {
    const bookingDateTime = new Date(`${bookingDate}T${bookingTime}:00`);
    if (bookingDateTime.getTime() < Date.now()) {
      throw new BadRequestException('Booking date/time cannot be in the past');
    }
  }

  private assertValidTransition(
    current: BookingStatus,
    next: BookingStatus,
  ) {
    if (current === next) {
      return;
    }

    // Rule: cannot transition out of a terminal status (e.g. cancelled bookings
    // cannot be marked as completed, and completed bookings cannot be reopened).
    if (TERMINAL_STATUSES.includes(current)) {
      throw new BadRequestException(
        `Booking is already ${current} and cannot transition to ${next}`,
      );
    }

    // Rule: cancelled bookings cannot be marked as completed - covered generally,
    // but explicitly guard the completed transition too.
    if (next === BookingStatus.COMPLETED && current === BookingStatus.PENDING) {
      throw new BadRequestException(
        'A booking must be CONFIRMED before it can be marked as COMPLETED',
      );
    }
  }
}
