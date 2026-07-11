import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { User } from '../users/entities/user.entity';

jest.mock('bcrypt');

describe('AuthService', () => {
  let service: AuthService;
  let userRepo: any;
  let jwtService: any;
  let configService: any;

  beforeEach(async () => {
    userRepo = {
      findOne: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      update: jest.fn(),
    };
    jwtService = {
      sign: jest
        .fn()
        .mockReturnValueOnce('signed-access-token')
        .mockReturnValueOnce('signed-refresh-token'),
    };
    configService = {
      get: jest.fn((key: string) => {
        if (key === 'JWT_REFRESH_SECRET') return 'refresh-secret';
        if (key === 'JWT_REFRESH_EXPIRES_IN') return '7d';
        if (key === 'JWT_SECRET') return 'access-secret';
        return undefined;
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: getRepositoryToken(User), useValue: userRepo },
        { provide: JwtService, useValue: jwtService },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  afterEach(() => jest.clearAllMocks());

  describe('register', () => {
    it('throws ConflictException if the email is already registered', async () => {
      userRepo.findOne.mockResolvedValue({ id: 'existing-user' });

      await expect(
        service.register({
          email: 'jane@example.com',
          password: 'password123',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('hashes the password and returns an access token', async () => {
      userRepo.findOne.mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-password');
      userRepo.create.mockImplementation((dto: any) => dto);
      userRepo.save.mockImplementation((dto: any) =>
        Promise.resolve({ id: 'user-1', ...dto }),
      );
      userRepo.update.mockResolvedValue({ affected: 1 });

      const result = await service.register({
        email: 'jane@example.com',
        password: 'password123',
        name: 'Jane',
      });

      expect(bcrypt.hash).toHaveBeenCalledWith('password123', 10);
      expect(result.accessToken).toBe('signed-access-token');
      expect(result.refreshToken).toBe('signed-refresh-token');
      expect(result.user.email).toBe('jane@example.com');
    });
  });

  describe('login', () => {
    it('throws UnauthorizedException when the user does not exist', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await expect(
        service.login({ email: 'jane@example.com', password: 'password123' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('throws UnauthorizedException on a wrong password', async () => {
      userRepo.findOne.mockResolvedValue({
        id: 'user-1',
        email: 'jane@example.com',
        password: 'hashed-password',
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(
        service.login({ email: 'jane@example.com', password: 'wrong' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('returns an access token on valid credentials', async () => {
      userRepo.findOne.mockResolvedValue({
        id: 'user-1',
        email: 'jane@example.com',
        password: 'hashed-password',
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-refresh-token');
      userRepo.update.mockResolvedValue({ affected: 1 });

      const result = await service.login({
        email: 'jane@example.com',
        password: 'password123',
      });

      expect(result.accessToken).toBe('signed-access-token');
      expect(result.refreshToken).toBe('signed-refresh-token');
    });
  });

  describe('refresh', () => {
    it('throws UnauthorizedException for invalid refresh token payload', async () => {
      jwtService.verifyAsync = jest
        .fn()
        .mockRejectedValue(new Error('invalid token'));

      await expect(
        service.refresh({ refreshToken: 'invalid-refresh-token' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('returns new tokens when refresh token is valid', async () => {
      jwtService.verifyAsync = jest.fn().mockResolvedValue({
        sub: 'user-1',
        email: 'jane@example.com',
      });
      userRepo.findOne.mockResolvedValue({
        id: 'user-1',
        email: 'jane@example.com',
        name: 'Jane',
        refreshTokenHash: 'stored-refresh-hash',
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      (bcrypt.hash as jest.Mock).mockResolvedValue('new-refresh-hash');
      userRepo.update.mockResolvedValue({ affected: 1 });
      jwtService.sign = jest
        .fn()
        .mockReturnValueOnce('new-access-token')
        .mockReturnValueOnce('new-refresh-token');

      const result = await service.refresh({
        refreshToken: 'valid-refresh-token',
      });

      expect(result.accessToken).toBe('new-access-token');
      expect(result.refreshToken).toBe('new-refresh-token');
      expect(userRepo.update).toHaveBeenCalledWith('user-1', {
        refreshTokenHash: 'new-refresh-hash',
      });
    });

    describe('logout', () => {
      it('throws UnauthorizedException when refresh token is invalid', async () => {
        jwtService.verifyAsync = jest
          .fn()
          .mockRejectedValue(new Error('invalid token'));

        await expect(
          service.logout({ refreshToken: 'invalid-refresh-token' }),
        ).rejects.toThrow(UnauthorizedException);
      });

      it('revokes refresh token hash and returns success message', async () => {
        jwtService.verifyAsync = jest.fn().mockResolvedValue({
          sub: 'user-1',
          email: 'jane@example.com',
        });
        userRepo.findOne.mockResolvedValue({
          id: 'user-1',
          email: 'jane@example.com',
          name: 'Jane',
          refreshTokenHash: 'stored-refresh-hash',
        });
        (bcrypt.compare as jest.Mock).mockResolvedValue(true);
        userRepo.update.mockResolvedValue({ affected: 1 });

        const result = await service.logout({
          refreshToken: 'valid-refresh-token',
        });

        expect(userRepo.update).toHaveBeenCalledWith('user-1', {
          refreshTokenHash: null,
        });
        expect(result).toEqual({ message: 'Logged out successfully' });
      });
    });
  });
});
