import { DataSource, DataSourceOptions } from 'typeorm';
import { config } from 'dotenv';
import { join } from 'path';
import { entities } from '../config/typeorm.config';

config();

const dbType = process.env.DB_TYPE || 'sqlite';
const isCompiled = __filename.endsWith('.js');

const baseOptions =
  dbType === 'postgres'
    ? {
        type: 'postgres' as const,
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '5432', 10),
        username: process.env.DB_USERNAME || 'postgres',
        password: process.env.DB_PASSWORD || 'postgres',
        database: process.env.DB_DATABASE || 'booking_platform',
      }
    : {
        type: 'sqlite' as const,
        database: process.env.DB_SQLITE_PATH || 'db/booking-platform.sqlite',
      };

export const dataSourceOptions: DataSourceOptions = {
  ...baseOptions,
  entities,
  migrations: [
    join(__dirname, isCompiled ? 'migrations/*.js' : 'migrations/*.ts'),
  ],
  synchronize: false,
};

const dataSource = new DataSource(dataSourceOptions);
export default dataSource;
