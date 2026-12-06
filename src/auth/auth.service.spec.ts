import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { MemberCategory } from '../../generated/prisma/client';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { PrismaService } from '../prisma/prisma.service';
import { MemberNumberService } from '../members/member-number.service';
import { NotificationsService } from '../notifications/notifications.service';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: any;
  let memberNumberService: { generate: jest.Mock };

  beforeEach(async () => {
    prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      member: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      organization: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'organization-1',
          name: 'KUHRSA',
        }),
      },
      role: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'member-role-1',
          code: 'MEMBER',
        }),
      },
      $transaction: jest.fn(),
    };
    memberNumberService = {
      generate: jest.fn().mockResolvedValue('KUHRSA-STD-0001'),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: UsersService, useValue: {} },
        { provide: JwtService, useValue: {} },
        { provide: MemberNumberService, useValue: memberNumberService },
        { provide: NotificationsService, useValue: { sendMemberWelcome: jest.fn() } },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('creates public registrations as inactive and pending until activation requirements are completed', async () => {
    const createdUser = {
      id: 'user-1',
      firstName: 'Test',
      lastName: 'Student',
      email: 'student@example.test',
      phone: '+254712345678',
      status: 'INACTIVE',
      passwordHash: null,
    };
    const createdMember = {
      id: 'member-1',
      memberNumber: 'KUHRSA-STD-0001',
      category: MemberCategory.STUDENT,
      constitutionalCategory: 'ORDINARY',
      registrationNumber: 'KU/HR/001/26',
      yearOfStudy: 1,
      graduationYear: null,
      staffNumber: null,
      position: null,
      programme: 'Human Resource Management',
      faculty: 'Business',
      department: 'Human Resource',
      status: 'PENDING',
      source: 'REGISTRATION',
      activationStatus: 'PENDING',
    };
    const now = new Date();
    const membershipStartYear =
      now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
    const createdPeriod = {
      id: 'period-1',
      membershipYear: `${membershipStartYear}/${membershipStartYear + 1}`,
      startsAt: new Date(membershipStartYear, 8, 1),
      endsAt: new Date(
        membershipStartYear + 1,
        7,
        31,
        23,
        59,
        59,
        999,
      ),
      status: 'PENDING',
    };

    const tx = {
      user: { create: jest.fn().mockResolvedValue(createdUser) },
      member: { create: jest.fn().mockResolvedValue(createdMember) },
      membershipPeriod: {
        create: jest.fn().mockResolvedValue(createdPeriod),
      },
      userRole: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma.$transaction.mockImplementation(
      async (callback: (transaction: typeof tx) => Promise<unknown>) =>
        callback(tx),
    );

    const result = await service.register({
      firstName: ' Test ',
      lastName: ' Student ',
      category: MemberCategory.STUDENT,
      registrationNumber: ' KU/HR/001/26 ',
      yearOfStudy: 1,
      programme: 'Human Resource Management',
      faculty: 'Business',
      department: 'Human Resource',
      email: ' STUDENT@EXAMPLE.TEST ',
      phone: '0712345678',
    });

    expect(tx.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'INACTIVE',
          passwordHash: null,
          isSystemOwner: false,
        }),
      }),
    );
    expect(tx.member.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'PENDING',
          source: 'REGISTRATION',
          activationStatus: 'PENDING',
        }),
      }),
    );
    expect(tx.membershipPeriod.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'PENDING',
          memberId: 'member-1',
          organizationId: 'organization-1',
        }),
      }),
    );
    expect(result.user.status).toBe('INACTIVE');
    expect(result.member.status).toBe('PENDING');
    expect(result.membership.status).toBe('PENDING');
  });
});
