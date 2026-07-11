import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { ServicesService } from './services.service';
import { Service } from './entities/service.entity';

describe('ServicesService', () => {
  let service: ServicesService;
  let repo: any;

  beforeEach(async () => {
    repo = {
      create: jest.fn(),
      save: jest.fn(),
      findOne: jest.fn(),
      remove: jest.fn(),
      createQueryBuilder: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ServicesService,
        { provide: getRepositoryToken(Service), useValue: repo },
      ],
    }).compile();

    service = module.get<ServicesService>(ServicesService);
  });

  afterEach(() => jest.clearAllMocks());

  it('creates a service', async () => {
    const dto = { title: 'Haircut', duration: 30, price: 20 };
    repo.create.mockReturnValue(dto);
    repo.save.mockResolvedValue({ id: '1', ...dto });

    const result = await service.create(dto as any);
    expect(result).toEqual({ id: '1', ...dto });
  });

  it('returns paginated services with next/previous page metadata', async () => {
    const mockQb = {
      where: jest.fn().mockReturnThis(),
      orWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue([[{ id: 's1' }], 25]),
    };
    repo.createQueryBuilder.mockReturnValue(mockQb);

    const result = await service.findAll({ page: 2, limit: 10 } as any);

    expect(result.meta).toEqual({
      total: 25,
      page: 2,
      limit: 10,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true,
      nextPage: 3,
      previousPage: 1,
    });
  });

  it('throws NotFoundException when a service does not exist', async () => {
    repo.findOne.mockResolvedValue(null);
    await expect(service.findOne('missing')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('returns a service when found', async () => {
    const existing = { id: '1', title: 'Haircut' };
    repo.findOne.mockResolvedValue(existing);
    const result = await service.findOne('1');
    expect(result).toEqual(existing);
  });

  it('updates a service', async () => {
    const existing = { id: '1', title: 'Haircut', price: 20 };
    repo.findOne.mockResolvedValue(existing);
    repo.save.mockImplementation((s: any) => Promise.resolve(s));

    const result = await service.update('1', { price: 25 } as any);
    expect(result.price).toBe(25);
  });

  it('removes a service', async () => {
    const existing = { id: '1', title: 'Haircut' };
    repo.findOne.mockResolvedValue(existing);
    repo.remove.mockResolvedValue(existing);

    const result = await service.remove('1');
    expect(result.message).toBe('Service deleted successfully');
  });
});
