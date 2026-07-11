import { registerAs } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { User } from '../users/entities/user.entity';
import { Service } from '../services/entities/service.entity';
import { Booking } from '../bookings/entities/booking.entity';

export const entities = [User, Service, Booking];

export default registerAs('database', (): TypeOrmModuleOptions => {
  const dbType = process.env.DB_TYPE || 'sqlite';

  if (dbType === 'postgres') {
    return {
      type: 'postgres',
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432', 10),
      username: process.env.DB_USERNAME || 'postgres',
      password: process.env.DB_PASSWORD || 'postgres',
      database: process.env.DB_DATABASE || 'booking_platform',
      entities,
      synchronize: false,
      autoLoadEntities: true,
    };
  }

  return {
    type: 'sqlite',
    database: process.env.DB_SQLITE_PATH || 'db/booking-platform.sqlite',
    entities,
    synchronize: false,
    autoLoadEntities: true,
  };
});
