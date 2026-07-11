import { ApiProperty } from '@nestjs/swagger';
import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MinLength,
} from 'class-validator';
import { BookingStatus } from '../entities/booking.entity';

export class CreateBookingDto {
  @ApiProperty({ example: 'John Smith' })
  @IsString()
  @MinLength(2)
  customerName: string;

  @ApiProperty({ example: 'john@example.com' })
  @IsEmail()
  customerEmail: string;

  @ApiProperty({ example: '+94771234567', required: false })
  @IsOptional()
  @IsString()
  customerPhone?: string;

  @ApiProperty({ example: 'a3f1e2c4-1234-5678-9abc-def012345678' })
  @IsUUID()
  serviceId: string;

  @ApiProperty({ example: '2026-08-15', description: 'YYYY-MM-DD' })
  @IsDateString()
  bookingDate: string;

  @ApiProperty({ example: '14:30', description: 'HH:mm (24-hour)' })
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, {
    message: 'bookingTime must be in HH:mm 24-hour format',
  })
  bookingTime: string;

  @ApiProperty({ example: 'Please use the side entrance', required: false })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateBookingStatusDto {
  @ApiProperty({ enum: BookingStatus, example: BookingStatus.CONFIRMED })
  @IsEnum(BookingStatus)
  status: BookingStatus;
}
