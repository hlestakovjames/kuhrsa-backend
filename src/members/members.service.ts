import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ConstitutionalMembershipCategory,
  DisciplinaryStatus,
  FinancialComplianceStatus,
  GoodStandingStatus,
  MemberActivationStatus,
  MemberCategory,
  MemberSource,
  MembershipPeriodStatus,
  StudentEntitlementStatus,
  Prisma,
  UserStatus,
} from '../../generated/prisma/client';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';

import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

import { CreateMemberDto } from './dto/create-member.dto';
import { LinkMemberAccountDto } from './dto/link-member-account.dto';
import { UpdateMemberDto } from './dto/update-member.dto';
import { VerifyStudentEntitlementDto } from './dto/verify-student-entitlement.dto';
import { MemberNumberService } from './member-number.service';

interface SafeMemberRecord {
  id: string;
  organizationId: string;
  category: MemberCategory;

  constitutionalCategory: ConstitutionalMembershipCategory;
  goodStandingStatus: GoodStandingStatus;
  financialStatus: FinancialComplianceStatus;
  disciplinaryStatus: DisciplinaryStatus;

  registrationNumber?: string | null;
  admissionNumber?: string | null;
  memberNumber: string;

  yearOfStudy?: number | null;
  graduationYear?: number | null;
  nationalId?: string | null;
  staffNumber?: string | null;
  position?: string | null;

  programme?: string | null;
  faculty?: string | null;
  department?: string | null;

  email?: string | null;
  phone?: string | null;
  address?: string | null;
  county?: string | null;

  status: string;
  source: MemberSource;
  activationStatus: MemberActivationStatus;
  createdAt: Date;
  updatedAt: Date;

  organization?: {
    id: string;
    name: string;
    code: string;
  } | null;

  user?: {
    id: string;
    firstName: string | null;
    middleName: string | null;
    lastName: string | null;
    email: string;
    status: string;
    isSystemOwner: boolean;
  } | null;
}

@Injectable()
export class MembersService {
  private readonly logger = new Logger(MembersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly memberNumberService: MemberNumberService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async findAll(organizationId: string) {
    const members = await this.prisma.member.findMany({
      where: {
        organizationId,
      },
      orderBy: {
        createdAt: 'desc',
      },
      include: {
        organization: true,
        user: {
          select: {
            id: true,
            firstName: true,
            middleName: true,
            lastName: true,
            email: true,
            status: true,
            isSystemOwner: true,
          },
        },
      },
    });

    return members.map((member) => this.toSafeMember(member));
  }

  async findOne(id: string, organizationId: string) {
    const member = await this.prisma.member.findFirst({
      where: {
        id,
        organizationId,
      },
      include: {
        organization: true,
        user: {
          select: {
            id: true,
            firstName: true,
            middleName: true,
            lastName: true,
            email: true,
            status: true,
            isSystemOwner: true,
          },
        },
      },
    });

    if (!member) {
      throw new NotFoundException('Member not found.');
    }

    return this.toSafeMember(member);
  }

  async create(
    organizationId: string,
    actorUserId: string,
    dto: CreateMemberDto,
    sourceOverride?: MemberSource,
  ) {
    const category = dto.category;

    const registrationNumber = dto.registrationNumber?.trim() || undefined;

    const nationalId = dto.nationalId?.trim() || undefined;

    const staffNumber = dto.staffNumber?.trim() || undefined;

    const email = dto.email?.toLowerCase().trim();

    const source = sourceOverride ?? dto.source ?? MemberSource.REGISTRATION;

    if (!email) {
      throw new ConflictException(
        'An email address is required when creating a member through this endpoint.',
      );
    }

    if (registrationNumber) {
      const existingRegistration = await this.prisma.member.findUnique({
        where: {
          registrationNumber,
        },
      });

      if (existingRegistration) {
        throw new ConflictException({
          code: 'MEMBER_IDENTIFIER_IN_USE',
          message:
            'A member with this registration/admission number already exists.',
        });
      }
    }

    if (nationalId) {
      const existingNationalId = await this.prisma.member.findUnique({
        where: {
          nationalId,
        },
      });

      if (existingNationalId) {
        throw new ConflictException({
          code: 'NATIONAL_ID_IN_USE',
          message: 'A member with this National ID already exists.',
        });
      }
    }

    if (staffNumber) {
      const existingStaffNumber = await this.prisma.member.findUnique({
        where: {
          staffNumber,
        },
      });

      if (existingStaffNumber) {
        throw new ConflictException({
          code: 'STAFF_NUMBER_IN_USE',
          message: 'A member with this staff/employee number already exists.',
        });
      }
    }

    const existingUser = await this.prisma.user.findUnique({
      where: {
        email,
      },
      select: {
        id: true,
        organizationId: true,
        email: true,
        member: {
          select: {
            id: true,
          },
        },
      },
    });

    if (existingUser && existingUser.organizationId !== organizationId) {
      throw new ConflictException(
        'The supplied email belongs to a user in another organization.',
      );
    }

    if (existingUser?.member) {
      throw new ConflictException(
        'This user is already linked to a member record.',
      );
    }

    const existingMemberEmail = await this.prisma.member.findFirst({
      where: {
        organizationId,
        email,
      },
      select: { id: true },
    });

    if (existingMemberEmail) {
      throw new ConflictException({
        code: 'MEMBER_EMAIL_IN_USE',
        message: 'This email address is already assigned to a KUHRSA member record.',
      });
    }

    const createdMember = await this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const memberNumber = await this.memberNumberService.generate(
          category,
          tx,
        );

        let userId = existingUser?.id;

        if (!userId) {
          const temporaryPassword = randomBytes(32).toString('hex');

          const passwordHash = await bcrypt.hash(temporaryPassword, 12);

          const user = await tx.user.create({
            data: {
              organizationId,
              firstName: dto.firstName.trim(),
              middleName: dto.middleName?.trim() || null,
              lastName: dto.lastName.trim(),
              email,
              passwordHash,
              status:
                source === MemberSource.REGISTRATION
                  ? UserStatus.ACTIVE
                  : UserStatus.INACTIVE,
            },
          });

          userId = user.id;
        } else {
          await tx.user.update({
            where: {
              id: userId,
            },
            data: {
              firstName: dto.firstName.trim(),
              middleName: dto.middleName?.trim() || null,
              lastName: dto.lastName.trim(),
            },
          });
        }

        const member = await tx.member.create({
          data: {
            organizationId,
            category,
            registrationNumber,
            memberNumber,
            userId,
            source,

            yearOfStudy:
              category === MemberCategory.STUDENT ? dto.yearOfStudy : null,

            graduationYear:
              category === MemberCategory.ALUMNI ? dto.graduationYear : null,

            nationalId: category === MemberCategory.ALUMNI ? nationalId : null,

            staffNumber:
              category === MemberCategory.LECTURER ? staffNumber : null,

            position:
              category === MemberCategory.LECTURER
                ? dto.position?.trim() || null
                : null,

            programme:
              category === MemberCategory.STUDENT ||
              category === MemberCategory.ALUMNI
                ? dto.programme?.trim() || null
                : null,

            faculty: dto.faculty.trim(),

            department: dto.department.trim(),

            email,

            phone: dto.phone?.trim() || null,

            address: dto.address?.trim() || null,

            county: dto.county?.trim() || null,

            activationStatus:
              source === MemberSource.REGISTRATION
                ? MemberActivationStatus.NOT_REQUIRED
                : MemberActivationStatus.PENDING,
          },

          include: {
            organization: true,
            user: {
              select: {
                id: true,
                firstName: true,
                middleName: true,
                lastName: true,
                email: true,
                status: true,
                isSystemOwner: true,
              },
            },
          },
        });

        /*
         * Manual administrative entries receive a pending period at creation,
         * consistent with migration imports. This does not activate the member
         * or period and does not bypass account verification or Finance.
         * Public registration creates its period in AuthService; migration
         * imports create theirs in MigrationsService.
         */
        if (source === MemberSource.MANUAL_ENTRY) {
          const membership = this.getCurrentMembershipDates();

          await tx.membershipPeriod.create({
            data: {
              memberId: member.id,
              organizationId,
              membershipYear: membership.membershipYear,
              startsAt: membership.startsAt,
              endsAt: membership.endsAt,
              status: MembershipPeriodStatus.PENDING,
            },
          });
        }

        const memberRole = await tx.role.findUnique({
          where: {
            organizationId_code: {
              organizationId,
              code: 'MEMBER',
            },
          },
        });

        if (!memberRole) {
          throw new NotFoundException('Default MEMBER role is not configured.');
        }

        const existingUserRole = await tx.userRole.findUnique({
          where: {
            userId_roleId: {
              userId,
              roleId: memberRole.id,
            },
          },
        });

        if (!existingUserRole) {
          await tx.userRole.create({
            data: {
              userId,
              roleId: memberRole.id,
              assignedBy: actorUserId,
            },
          });
        }

        if (source !== MemberSource.REGISTRATION) {
          const token = randomBytes(32).toString('hex');

          const tokenHash = await bcrypt.hash(token, 12);

          const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

          await tx.memberActivation.create({
            data: {
              memberId: member.id,
              tokenHash,
              expiresAt,
            },
          });
        }

        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId,
            action: 'CREATE',
            entityType: 'Member',
            entityId: member.id,
            newValue: {
              category: member.category,
              registrationNumber: member.registrationNumber,
              memberNumber: member.memberNumber,
              yearOfStudy: member.yearOfStudy,
              graduationYear: member.graduationYear,
              nationalId: member.nationalId ? '[PROTECTED]' : null,
              staffNumber: member.staffNumber,
              position: member.position,
              programme: member.programme,
              faculty: member.faculty,
              department: member.department,
              status: member.status,
              source: member.source,
              activationStatus: member.activationStatus,
              userId: member.userId,
            },
          },
        });

        return member;
      },
    );

    /*
     * Notification delivery happens after the member transaction
     * succeeds so a failed email can never roll back membership creation.
     */
    if (source === MemberSource.MANUAL_ENTRY && createdMember.email) {
      try {
        await this.notificationsService.sendMemberWelcome(createdMember.id);
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Unknown member welcome notification error.';

        /*
         * This protects member creation from notification failures.
         * The notification service already records normal delivery
         * failures as FAILED notifications.
         */
        console.error(
          `Member welcome notification failed for ${createdMember.id}: ${message}`,
        );
      }
    }

    return this.toSafeMember(createdMember);
  }

  async update(
    id: string,
    organizationId: string,
    actorUserId: string,
    dto: UpdateMemberDto,
  ) {
    const existingMember = await this.prisma.member.findFirst({
      where: {
        id,
        organizationId,
      },
      include: {
        user: true,
      },
    });

    if (!existingMember) {
      throw new NotFoundException('Member not found.');
    }

    if (existingMember.user?.isSystemOwner) {
      throw new ForbiddenException(
        'The System Owner membership cannot be modified through ordinary member management.',
      );
    }

    const normalizeString = (
      value: string | null | undefined,
    ) => {
      if (value === undefined) {
        return undefined;
      }

      if (value === null) {
        return null;
      }

      const normalized = value.trim();

      return normalized.length > 0 ? normalized : null;
    };

    const registrationNumber =
      dto.registrationNumber !== undefined
        ? normalizeString(dto.registrationNumber)
        : undefined;

    const admissionNumber =
      dto.admissionNumber !== undefined
        ? normalizeString(dto.admissionNumber)
        : undefined;

    const nationalId =
      dto.nationalId !== undefined
        ? normalizeString(dto.nationalId)
        : undefined;

    const staffNumber =
      dto.staffNumber !== undefined
        ? normalizeString(dto.staffNumber)
        : undefined;

    const programme =
      dto.programme !== undefined ? normalizeString(dto.programme) : undefined;

    const faculty =
      dto.faculty !== undefined ? normalizeString(dto.faculty) : undefined;

    const department =
      dto.department !== undefined
        ? normalizeString(dto.department)
        : undefined;

    const position =
      dto.position !== undefined ? normalizeString(dto.position) : undefined;

    const phone =
      dto.phone !== undefined ? normalizeString(dto.phone) : undefined;

    const address =
      dto.address !== undefined ? normalizeString(dto.address) : undefined;

    const county =
      dto.county !== undefined ? normalizeString(dto.county) : undefined;

    const effectiveEmail =
      dto.email !== undefined
        ? normalizeString(dto.email)?.toLowerCase() ?? null
        : existingMember.email?.trim().toLowerCase() ?? null;

    if (
      !effectiveEmail ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(effectiveEmail)
    ) {
      throw new ConflictException({
        code: 'MEMBER_EMAIL_REQUIRED',
        message:
          'A valid email address is required. Supply or correct the member email before updating this record.',
      });
    }

    if (
      dto.email !== undefined &&
      existingMember.user &&
      effectiveEmail !== existingMember.user.email.trim().toLowerCase()
    ) {
      throw new ConflictException({
        code: 'MEMBER_EMAIL_CHANGE_REQUIRES_ACCOUNT_FLOW',
        message:
          'A linked member email must be changed through the account email-change and verification process.',
      });
    }

    const email = dto.email !== undefined ? effectiveEmail : undefined;

    if (
      dto.email !== undefined &&
      effectiveEmail !== existingMember.email?.trim().toLowerCase()
    ) {
      const duplicateMember = await this.prisma.member.findFirst({
        where: {
          organizationId,
          email: effectiveEmail,
          id: { not: id },
        },
        select: { id: true },
      });

      if (duplicateMember) {
        throw new ConflictException({
          code: 'MEMBER_EMAIL_IN_USE',
          message: 'This email address is already assigned to another KUHRSA member.',
        });
      }

      const existingAccount = await this.prisma.user.findUnique({
        where: { email: effectiveEmail },
        select: { id: true },
      });

      if (existingAccount && existingAccount.id !== existingMember.userId) {
        throw new ConflictException({
          code: 'MEMBER_EMAIL_IN_USE',
          message: 'This email address is already associated with another KUHRSA account.',
        });
      }
    }

    if (registrationNumber !== undefined && registrationNumber !== null) {
      if (registrationNumber !== existingMember.registrationNumber) {
        const duplicate = await this.prisma.member.findUnique({
          where: {
            registrationNumber,
          },
        });

        if (duplicate && duplicate.id !== id) {
          throw new ConflictException(
            'A member with this registration number already exists.',
          );
        }
      }
    }

    if (nationalId !== undefined && nationalId !== null) {
      if (nationalId !== existingMember.nationalId) {
        const duplicate = await this.prisma.member.findUnique({
          where: {
            nationalId,
          },
        });

        if (duplicate && duplicate.id !== id) {
          throw new ConflictException(
            'A member with this National ID already exists.',
          );
        }
      }
    }

    if (staffNumber !== undefined && staffNumber !== null) {
      if (staffNumber !== existingMember.staffNumber) {
        const duplicate = await this.prisma.member.findUnique({
          where: {
            staffNumber,
          },
        });

        if (duplicate && duplicate.id !== id) {
          throw new ConflictException(
            'A member with this staff/employee number already exists.',
          );
        }
      }
    }

    const oldValue = {
      category: existingMember.category,
      constitutionalCategory: existingMember.constitutionalCategory,
      registrationNumber: existingMember.registrationNumber,
      admissionNumber: existingMember.admissionNumber,
      nationalId: existingMember.nationalId,
      staffNumber: existingMember.staffNumber,
      yearOfStudy: existingMember.yearOfStudy,
      graduationYear: existingMember.graduationYear,
      programme: existingMember.programme,
      faculty: existingMember.faculty,
      department: existingMember.department,
      position: existingMember.position,
      email: existingMember.email,
      phone: existingMember.phone,
      address: existingMember.address,
      county: existingMember.county,
      memberNumber: existingMember.memberNumber,
      status: existingMember.status,
      source: existingMember.source,
      activationStatus: existingMember.activationStatus,
      userId: existingMember.userId,
    };

    const updatedMember = await this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const data: {
          registrationNumber?: string | null;
          admissionNumber?: string | null;
          nationalId?: string | null;
          staffNumber?: string | null;
          yearOfStudy?: number | null;
          graduationYear?: number | null;
          programme?: string | null;
          faculty?: string | null;
          department?: string | null;
          position?: string | null;
          email?: string | null;
          phone?: string | null;
          address?: string | null;
          county?: string | null;
        } = {};

        if (registrationNumber !== undefined) {
          data.registrationNumber = registrationNumber;
        }

        if (admissionNumber !== undefined) {
          data.admissionNumber = admissionNumber;
        }

        if (nationalId !== undefined) {
          data.nationalId = nationalId;
        }

        if (staffNumber !== undefined) {
          data.staffNumber = staffNumber;
        }

        if (dto.yearOfStudy !== undefined) {
          data.yearOfStudy = dto.yearOfStudy;
        }

        if (dto.graduationYear !== undefined) {
          data.graduationYear = dto.graduationYear;
        }

        if (programme !== undefined) {
          data.programme = programme;
        }

        if (faculty !== undefined) {
          data.faculty = faculty;
        }

        if (department !== undefined) {
          data.department = department;
        }

        if (position !== undefined) {
          data.position = position;
        }

        if (email !== undefined) {
          data.email = email;
        }

        if (phone !== undefined) {
          data.phone = phone;
        }

        if (address !== undefined) {
          data.address = address;
        }

        if (county !== undefined) {
          data.county = county;
        }

        const member = await tx.member.update({
          where: {
            id,
          },
          data,
          include: {
            organization: true,
            user: {
              select: {
                id: true,
                firstName: true,
                middleName: true,
                lastName: true,
                email: true,
                status: true,
                isSystemOwner: true,
              },
            },
          },
        });

        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId,
            action: 'UPDATE',
            entityType: 'Member',
            entityId: member.id,
            oldValue,
            newValue: {
              category: member.category,
              constitutionalCategory: member.constitutionalCategory,
              registrationNumber: member.registrationNumber,
              admissionNumber: member.admissionNumber,
              nationalId: member.nationalId,
              staffNumber: member.staffNumber,
              yearOfStudy: member.yearOfStudy,
              graduationYear: member.graduationYear,
              programme: member.programme,
              faculty: member.faculty,
              department: member.department,
              position: member.position,
              email: member.email,
              phone: member.phone,
              address: member.address,
              county: member.county,
              memberNumber: member.memberNumber,
              status: member.status,
              source: member.source,
              activationStatus: member.activationStatus,
              userId: member.userId,
            },
          },
        });

        return member;
      },
    );

    return this.toSafeMember(updatedMember);
  }

  async linkAccount(
    id: string,
    organizationId: string,
    actorUserId: string,
    dto: LinkMemberAccountDto,
  ) {
    const member = await this.prisma.member.findFirst({
      where: {
        id,
        organizationId,
      },
      include: {
        user: true,
      },
    });

    if (!member) {
      throw new NotFoundException('Member not found.');
    }

    if (member.userId) {
      throw new ConflictException({
        code: 'MEMBER_ACCOUNT_ALREADY_LINKED',
        message: 'This member is already linked to a user account.',
      });
    }

    if (
      member.source !== MemberSource.MIGRATION_IMPORT &&
      member.source !== MemberSource.MIGRATION_MANUAL
    ) {
      throw new ConflictException({
        code: 'INVALID_MEMBER_SOURCE',
        message:
          'Account linking through this endpoint is only available for migrated members.',
      });
    }

    const email = dto.email.trim().toLowerCase();

    const existingUser = await this.prisma.user.findUnique({
      where: {
        email,
      },
      include: {
        member: true,
      },
    });

    if (existingUser) {
      throw new ConflictException({
        code: 'EMAIL_IN_USE',
        message: existingUser.member
          ? 'This email is already linked to another KUHRSA member.'
          : 'This email is already associated with a KUHRSA account.',
      });
    }

    const migrationRow = await this.prisma.migrationBatchRow.findFirst({
      where: {
        memberId: id,
      },
      orderBy: {
        createdAt: 'desc',
      },
      select: {
        firstName: true,
        middleName: true,
        lastName: true,
      },
    });

    const firstName = migrationRow?.firstName?.trim() || 'KUHRSA';

    const middleName =
      migrationRow?.middleName?.trim() || null;

    const lastName = migrationRow?.lastName?.trim() || 'Member';

    const temporaryPassword = randomBytes(32).toString('hex');

    const passwordHash = await bcrypt.hash(temporaryPassword, 12);

    const activationToken = randomBytes(32).toString('hex');

    const tokenHash = await bcrypt.hash(activationToken, 12);

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const result = await this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const user = await tx.user.create({
          data: {
            organizationId,
            firstName,
            middleName,
            lastName,
            email,
            passwordHash,
            status: UserStatus.INACTIVE,
          },
        });

        const memberRole = await tx.role.findUnique({
          where: {
            organizationId_code: {
              organizationId,
              code: 'MEMBER',
            },
          },
        });

        if (!memberRole) {
          throw new NotFoundException('Default MEMBER role is not configured.');
        }

        await tx.userRole.create({
          data: {
            userId: user.id,
            roleId: memberRole.id,
            assignedBy: actorUserId,
          },
        });

        const updatedMember = await tx.member.update({
          where: {
            id: member.id,
          },
          data: {
            userId: user.id,
            email,
            activationStatus: MemberActivationStatus.PENDING,
          },
          include: {
            organization: true,
            user: {
              select: {
                id: true,
                firstName: true,
                middleName: true,
                lastName: true,
                email: true,
                status: true,
                isSystemOwner: true,
              },
            },
          },
        });

        await tx.memberActivation.upsert({
          where: {
            memberId: member.id,
          },
          create: {
            memberId: member.id,
            tokenHash,
            expiresAt,
          },
          update: {
            tokenHash,
            expiresAt,
            usedAt: null,
            revokedAt: null,
          },
        });

        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId,
            action: 'UPDATE',
            entityType: 'Member',
            entityId: member.id,
            oldValue: {
              memberNumber: member.memberNumber,
              userId: null,
              email: member.email,
              activationStatus: member.activationStatus,
            },
            newValue: {
              memberNumber: updatedMember.memberNumber,
              userId: user.id,
              email,
              activationStatus: updatedMember.activationStatus,
            },
          },
        });

        return {
          member: updatedMember,
          activationToken,
        };
      },
    );

    return {
      message: 'User account linked to the migrated member successfully.',
      member: this.toSafeMember(result.member),
      activationToken: result.activationToken,
      activationExpiresAt: expiresAt,
    };
  }

  async lookupActivationEligibility(
    identifier: string,
    email: string,
    phone: string,
  ) {
    const normalizedIdentifier = identifier.trim();

    const normalizedEmail = email.trim().toLowerCase();

    const normalizedPhone = phone.trim();

    const member = await this.prisma.member.findFirst({
      where: {
        OR: [
          {
            memberNumber: normalizedIdentifier.toUpperCase(),
          },
          {
            registrationNumber: normalizedIdentifier,
          },
        ],
      },
      include: {
        user: true,
      },
    });

    if (!member || !member.user) {
      throw new NotFoundException({
        code: 'MEMBER_NOT_FOUND',
        message: 'No matching KUHRSA membership record was found.',
      });
    }

    const storedEmail = member.user.email.trim().toLowerCase();

    const storedPhone = member.phone?.trim() ?? '';

    if (storedEmail !== normalizedEmail || storedPhone !== normalizedPhone) {
      throw new NotFoundException({
        code: 'MEMBER_NOT_FOUND',
        message: 'No matching KUHRSA membership record was found.',
      });
    }

    if (
      member.activationStatus === MemberActivationStatus.COMPLETED ||
      member.user.status === UserStatus.ACTIVE
    ) {
      return {
        exists: true,
        eligible: false,
        code: 'ALREADY_ACTIVE',
        message: 'Your KUHRSA account is already active. Please log in.',
        member: {
          id: member.id,
          memberNumber: member.memberNumber,
          category: member.category,
          registrationNumber: member.registrationNumber,
          admissionNumber: member.admissionNumber,
          activationStatus: member.activationStatus,
        },
      };
    }

    const activationEligibleSource =
      member.source === MemberSource.REGISTRATION ||
      member.source === MemberSource.MANUAL_ENTRY ||
      member.source === MemberSource.MIGRATION_IMPORT ||
      member.source === MemberSource.MIGRATION_MANUAL;

    if (!activationEligibleSource) {
      return {
        exists: true,
        eligible: false,
        code: 'ACTIVATION_NOT_AVAILABLE',
        message:
          'This KUHRSA membership is not currently eligible for activation.',
        member: {
          id: member.id,
          memberNumber: member.memberNumber,
          category: member.category,
          registrationNumber: member.registrationNumber,
          admissionNumber: member.admissionNumber,
          activationStatus: member.activationStatus,
        },
      };
    }

    if (member.activationStatus !== MemberActivationStatus.PENDING) {
      return {
        exists: true,
        eligible: false,
        code: 'ACTIVATION_NOT_AVAILABLE',
        message:
          'This KUHRSA membership is not currently eligible for activation.',
        member: {
          id: member.id,
          memberNumber: member.memberNumber,
          category: member.category,
          registrationNumber: member.registrationNumber,
          admissionNumber: member.admissionNumber,
          activationStatus: member.activationStatus,
        },
      };
    }

    const activationToken = randomBytes(32).toString('hex');

    const tokenHash = await bcrypt.hash(activationToken, 12);

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.memberActivation.upsert({
        where: {
          memberId: member.id,
        },
        create: {
          memberId: member.id,
          tokenHash,
          expiresAt,
        },
        update: {
          tokenHash,
          expiresAt,
          usedAt: null,
        },
      });

      await tx.member.update({
        where: {
          id: member.id,
        },
        data: {
          activationStatus: MemberActivationStatus.PENDING,
        },
      });
    });

    return {
      exists: true,
      eligible: true,
      code: 'ELIGIBLE',
      message: 'KUHRSA membership record found. You may continue.',
      activationToken,
      activationExpiresAt: expiresAt,
      member: {
        id: member.id,
        memberNumber: member.memberNumber,
        category: member.category,
        registrationNumber: member.registrationNumber,
        admissionNumber: member.admissionNumber,
        activationStatus: MemberActivationStatus.PENDING,
      },
    };
  }

  async getBulkActivationSummary(organizationId: string) {
    const now = new Date();
    const activationSources = {
      in: [
        MemberSource.MANUAL_ENTRY,
        MemberSource.MIGRATION_IMPORT,
        MemberSource.MIGRATION_MANUAL,
      ],
    };

    const [pendingRevocation, eligibleForResend] = await Promise.all([
      this.prisma.member.count({
        where: {
          organizationId,
          source: activationSources,
          activationStatus: MemberActivationStatus.PENDING,
          user: { is: { status: { not: UserStatus.ACTIVE } } },
          activation: {
            is: {
              usedAt: null,
              revokedAt: null,
              expiresAt: { gt: now },
            },
          },
        },
      }),
      this.prisma.member.count({
        where: {
          organizationId,
          source: activationSources,
          activationStatus: { not: MemberActivationStatus.COMPLETED },
          email: { not: null },
          user: { is: { status: { not: UserStatus.ACTIVE } } },
        },
      }),
    ]);

    return { pendingRevocation, eligibleForResend };
  }

  async bulkRevokeActivationLinks(
    organizationId: string,
    actorUserId: string,
  ) {
    const now = new Date();
    const eligibleMembers = await this.prisma.member.findMany({
      where: {
        organizationId,
        source: {
          in: [
            MemberSource.MANUAL_ENTRY,
            MemberSource.MIGRATION_IMPORT,
            MemberSource.MIGRATION_MANUAL,
          ],
        },
        activationStatus: MemberActivationStatus.PENDING,
        user: { is: { status: { not: UserStatus.ACTIVE } } },
        activation: {
          is: {
            usedAt: null,
            revokedAt: null,
            expiresAt: { gt: now },
          },
        },
      },
      select: { id: true, memberNumber: true },
      orderBy: { createdAt: 'asc' },
    });

    let revoked = 0;
    let skipped = 0;
    let failed = 0;
    const results: Array<{
      memberNumber: string;
      status: 'REVOKED' | 'SKIPPED' | 'FAILED';
      message?: string;
    }> = [];

    for (const member of eligibleMembers) {
      try {
        await this.revokeActivation(member.id, organizationId, actorUserId);
        revoked += 1;
        results.push({ memberNumber: member.memberNumber, status: 'REVOKED' });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown revocation error.';
        if (error instanceof ConflictException) {
          skipped += 1;
          results.push({ memberNumber: member.memberNumber, status: 'SKIPPED', message });
        } else {
          failed += 1;
          results.push({ memberNumber: member.memberNumber, status: 'FAILED', message });
        }
      }
    }

    return {
      message: 'Bulk activation-link revocation completed.',
      totalEligible: eligibleMembers.length,
      processed: revoked + skipped + failed,
      revoked,
      skipped,
      failed,
      results,
    };
  }

  async bulkResendActivationEmails(
    organizationId: string,
    actorUserId: string,
  ) {
    const eligibleMembers = await this.prisma.member.findMany({
      where: {
        organizationId,
        source: {
          in: [
            MemberSource.MANUAL_ENTRY,
            MemberSource.MIGRATION_IMPORT,
            MemberSource.MIGRATION_MANUAL,
          ],
        },
        activationStatus: { not: MemberActivationStatus.COMPLETED },
        email: { not: null },
        user: { is: { status: { not: UserStatus.ACTIVE } } },
      },
      select: { id: true, memberNumber: true },
      orderBy: { createdAt: 'asc' },
    });

    let generated = 0;
    let sent = 0;
    let failed = 0;
    let skipped = 0;
    const results: Array<{
      memberNumber: string;
      status: 'SENT' | 'FAILED' | 'SKIPPED';
      message?: string;
    }> = [];

    for (const member of eligibleMembers) {
      try {
        const result = await this.resendActivation(
          member.id,
          organizationId,
          actorUserId,
        );
        generated += 1;
        const deliveryStatus = result.notificationDelivery.email.status;
        if (deliveryStatus === 'SENT') {
          sent += 1;
          results.push({ memberNumber: member.memberNumber, status: 'SENT' });
        } else if (deliveryStatus === 'FAILED') {
          failed += 1;
          results.push({
            memberNumber: member.memberNumber,
            status: 'FAILED',
            message: result.notificationDelivery.email.errorMessage,
          });
        } else {
          skipped += 1;
          results.push({
            memberNumber: member.memberNumber,
            status: 'SKIPPED',
            message: 'Activation link generated, but email delivery was not confirmed.',
          });
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown resend error.';
        if (error instanceof ConflictException) {
          skipped += 1;
          results.push({ memberNumber: member.memberNumber, status: 'SKIPPED', message });
        } else {
          failed += 1;
          results.push({ memberNumber: member.memberNumber, status: 'FAILED', message });
        }
      }
    }

    return {
      message: 'Bulk activation email resend completed. SMS was not sent.',
      totalEligible: eligibleMembers.length,
      processed: eligibleMembers.length,
      generated,
      sent,
      failed,
      skipped,
      results,
    };
  }

  async revokeActivation(
    id: string,
    organizationId: string,
    actorUserId: string,
  ) {
    const member = await this.prisma.member.findFirst({
      where: { id, organizationId },
      include: { user: true },
    });

    if (!member) {
      throw new NotFoundException('Member not found.');
    }

    const activationEligibleSource =
      member.source === MemberSource.MANUAL_ENTRY ||
      member.source === MemberSource.MIGRATION_IMPORT ||
      member.source === MemberSource.MIGRATION_MANUAL;

    if (!activationEligibleSource) {
      throw new ConflictException({
        code: 'INVALID_MEMBER_SOURCE',
        message: 'Activation revocation is only available for members that require administrator-issued activation.',
      });
    }

    if (!member.user) {
      throw new ConflictException({
        code: 'MEMBER_ACCOUNT_NOT_LINKED',
        message: 'This member does not have a linked user account.',
      });
    }

    if (
      member.activationStatus === MemberActivationStatus.COMPLETED ||
      member.user.status === UserStatus.ACTIVE
    ) {
      throw new ConflictException({
        code: 'ALREADY_ACTIVE',
        message: 'This member account is already active. Its activation cannot be revoked.',
      });
    }

    const now = new Date();
    const activation = await this.prisma.memberActivation.findUnique({
      where: { memberId: member.id },
    });

    if (
      !activation ||
      activation.usedAt ||
      activation.revokedAt ||
      activation.expiresAt <= now
    ) {
      throw new ConflictException({
        code: 'NO_ACTIVE_ACTIVATION',
        message: 'There is no active, unused activation link to revoke.',
      });
    }

    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const revoked = await tx.memberActivation.updateMany({
        where: {
          id: activation.id,
          usedAt: null,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: { revokedAt: now },
      });

      if (revoked.count !== 1) {
        throw new ConflictException({
          code: 'ACTIVATION_NO_LONGER_VALID',
          message: 'The activation link has already been used, expired, or revoked.',
        });
      }

      await tx.member.update({
        where: { id: member.id },
        data: { activationStatus: MemberActivationStatus.EXPIRED },
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'MemberActivation',
          entityId: member.id,
          oldValue: {
            memberNumber: member.memberNumber,
            activationStatus: member.activationStatus,
            activationExpiresAt: activation.expiresAt,
          },
          newValue: {
            memberNumber: member.memberNumber,
            activationStatus: MemberActivationStatus.EXPIRED,
            activationRevokedAt: now,
          },
        },
      });
    });

    return {
      message: 'The member activation link has been revoked.',
      activationRevoked: true,
      revokedAt: now,
      member: {
        id: member.id,
        memberNumber: member.memberNumber,
        activationStatus: MemberActivationStatus.EXPIRED,
      },
    };
  }

  async resendActivation(
    id: string,
    organizationId: string,
    actorUserId: string,
  ) {
    const member = await this.prisma.member.findFirst({
      where: {
        id,
        organizationId,
      },
      include: {
        user: true,
      },
    });

    if (!member) {
      throw new NotFoundException('Member not found.');
    }

    const activationEligibleSource =
      member.source === MemberSource.MANUAL_ENTRY ||
      member.source === MemberSource.MIGRATION_IMPORT ||
      member.source === MemberSource.MIGRATION_MANUAL;

    if (!activationEligibleSource) {
      throw new ConflictException({
        code: 'INVALID_MEMBER_SOURCE',
        message:
          'Activation resend is only available for members that require activation.',
      });
    }

    if (!member.user) {
      throw new ConflictException({
        code: 'MEMBER_ACCOUNT_NOT_LINKED',
        message:
          'This member does not have a linked user account. Link the account first.',
      });
    }

    if (
      member.activationStatus === MemberActivationStatus.COMPLETED ||
      member.user.status === UserStatus.ACTIVE
    ) {
      throw new ConflictException({
        code: 'ALREADY_ACTIVE',
        message:
          'This member account is already active. No activation resend is required.',
      });
    }

    const activationToken = randomBytes(32).toString('hex');

    const tokenHash = await bcrypt.hash(activationToken, 12);

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const activation = await this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const activation = await tx.memberActivation.upsert({
          where: {
            memberId: member.id,
          },
          create: {
            memberId: member.id,
            tokenHash,
            expiresAt,
          },
          update: {
            tokenHash,
            expiresAt,
            usedAt: null,
            revokedAt: null,
          },
        });

        await tx.member.update({
          where: {
            id: member.id,
          },
          data: {
            activationStatus: MemberActivationStatus.PENDING,
          },
        });

        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId,
            action: 'UPDATE',
            entityType: 'MemberActivation',
            entityId: member.id,
            oldValue: {
              memberNumber: member.memberNumber,
              activationStatus: member.activationStatus,
            },
            newValue: {
              memberNumber: member.memberNumber,
              activationStatus: MemberActivationStatus.PENDING,
              activationExpiresAt: expiresAt,
            },
          },
        });

        return activation;
      },
    );

    /*
     * Activation credentials are committed before delivery is attempted.
     * Keep delivery outcome separate so callers can distinguish a valid
     * regenerated activation state from a successfully delivered message.
     */
    let emailDelivery: {
      status: 'SENT' | 'FAILED' | 'SKIPPED' | 'UNKNOWN';
      recipient: string | null;
      errorMessage?: string;
    } = {
      status: member.email ? 'UNKNOWN' : 'SKIPPED',
      recipient: member.email,
    };
    let smsDelivery: {
      status: 'SENT' | 'FAILED' | 'SKIPPED' | 'UNKNOWN';
      recipient: string | null;
      errorMessage?: string;
    } = {
      status: 'SKIPPED',
      recipient: null,
    };

    try {
      if (member.source === MemberSource.MANUAL_ENTRY) {
        if (member.email) {
          const result = await this.notificationsService.sendMemberWelcome(
            member.id,
          );
          emailDelivery.status =
            result.status === 'SENT'
              ? 'SENT'
              : result.status === 'FAILED'
                ? 'FAILED'
                : 'UNKNOWN';
        }
      } else {
        const results = await this.notificationsService.sendMigrationWelcome(
          member.id,
          organizationId,
          { email: true, sms: false },
        );

        if (member.email) {
          const emailResult = results[0] as
            | { status?: string }
            | undefined;
          emailDelivery.status =
            emailResult?.status === 'SENT' ||
            emailResult?.status === 'FAILED'
              ? emailResult.status
              : 'UNKNOWN';
        }
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unknown activation notification delivery error.';

      if (member.email) {
        emailDelivery = {
          status: 'FAILED',
          recipient: member.email,
          errorMessage: message,
        };
      }
      this.logger.warn(
        `Activation notification delivery failed for member ${member.id}: ${message}`,
      );
    }

    return {
      message: 'Activation credentials have been regenerated.',
      activationGenerated: true,
      notificationDelivery: {
        email: emailDelivery,
        sms: smsDelivery,
      },
      member: {
        id: member.id,
        memberNumber: member.memberNumber,
        category: member.category,
        email: member.user.email,
        activationStatus: MemberActivationStatus.PENDING,
      },
      activationToken,
      activationExpiresAt: activation.expiresAt,
    };
  }

  async verifyActivation(
    token: string,
    memberNumber: string,
    firstName: string,
    lastName: string,
    email: string,
  ) {
    const now = new Date();

    const activations = await this.prisma.memberActivation.findMany({
      where: {
        usedAt: null,
        revokedAt: null,
        expiresAt: {
          gt: now,
        },
      },
      include: {
        member: {
          include: {
            user: true,
            organization: true,
          },
        },
      },
    });

    let matchedActivation: (typeof activations)[number] | null = null;

    for (const activation of activations) {
      const matches = await bcrypt.compare(token, activation.tokenHash);

      if (matches) {
        matchedActivation = activation;
        break;
      }
    }

    if (!matchedActivation) {
      throw new NotFoundException({
        code: 'MEMBER_NOT_FOUND',
        message:
          'We could not find a valid KUHRSA membership activation request.',
      });
    }

    const member = matchedActivation.member;

    if (!member.user) {
      throw new ConflictException({
        code: 'MEMBER_ACCOUNT_NOT_LINKED',
        message:
          'This KUHRSA membership has not yet been linked to a user account.',
      });
    }

    if (
      member.activationStatus === MemberActivationStatus.COMPLETED ||
      member.user.status === UserStatus.ACTIVE
    ) {
      return {
        verified: false,
        code: 'ALREADY_ACTIVE',
        message: 'Your KUHRSA account is already active. Please log in.',
        member: {
          id: member.id,
          memberNumber: member.memberNumber,
          category: member.category,
          activationStatus: member.activationStatus,
        },
      };
    }

    const activationEligibleSource =
      member.source === MemberSource.REGISTRATION ||
      member.source === MemberSource.MANUAL_ENTRY ||
      member.source === MemberSource.MIGRATION_IMPORT ||
      member.source === MemberSource.MIGRATION_MANUAL;

    if (!activationEligibleSource) {
      throw new ConflictException({
        code: 'ACTIVATION_NOT_AVAILABLE',
        message: 'This activation flow is not available for this membership.',
      });
    }

    if (member.activationStatus !== MemberActivationStatus.PENDING) {
      throw new ConflictException({
        code: 'ACTIVATION_NOT_AVAILABLE',
        message:
          'This KUHRSA membership is not currently eligible for activation.',
      });
    }

    const storedFirstName = member.user.firstName?.trim().toLowerCase() ?? '';

    const storedLastName = member.user.lastName?.trim().toLowerCase() ?? '';

    const suppliedFirstName = firstName.trim().toLowerCase();

    const suppliedLastName = lastName.trim().toLowerCase();

    const storedEmail = member.user.email?.trim().toLowerCase() ?? '';

    const suppliedEmail = email.trim().toLowerCase();

    const memberNumberMatches =
      member.memberNumber.trim().toLowerCase() ===
      memberNumber.trim().toLowerCase();

    const firstNameMatches = storedFirstName === suppliedFirstName;

    const lastNameMatches = storedLastName === suppliedLastName;

    const emailMatches =
      storedEmail.length > 0 && storedEmail === suppliedEmail;

    if (
      !memberNumberMatches ||
      !firstNameMatches ||
      !lastNameMatches ||
      !emailMatches
    ) {
      throw new ConflictException({
        code: 'VERIFICATION_FAILED',
        message:
          'The details provided do not match the KUHRSA membership record.',
      });
    }

    const paymentRequired = member.source === MemberSource.REGISTRATION;

    return {
      verified: true,
      code: 'VERIFIED',
      message:
        'Membership details verified successfully. You may now continue with activation.',
      member: {
        id: member.id,
        memberNumber: member.memberNumber,
        category: member.category,
        constitutionalCategory: member.constitutionalCategory,
        activationStatus: member.activationStatus,
        source: member.source,
      },
      payment: {
        required: paymentRequired,
        reason: paymentRequired ? 'INITIAL_REGISTRATION' : 'EXISTING_MEMBER',
      },
    };
  }

  async activateByToken(token: string, password: string) {
    const now = new Date();

    const activations = await this.prisma.memberActivation.findMany({
      where: {
        usedAt: null,
        revokedAt: null,
        expiresAt: {
          gt: now,
        },
      },
      include: {
        member: {
          include: {
            user: true,
            organization: true,
          },
        },
      },
    });

    let matchedActivation: (typeof activations)[number] | null = null;

    for (const activation of activations) {
      const matches = await bcrypt.compare(token, activation.tokenHash);

      if (matches) {
        matchedActivation = activation;
        break;
      }
    }

    if (!matchedActivation) {
      throw new NotFoundException({
        code: 'MEMBER_NOT_FOUND',
        message: 'This activation link is invalid or has expired.',
      });
    }

    const member = matchedActivation.member;

    if (!member.user) {
      throw new ConflictException({
        code: 'MEMBER_ACCOUNT_NOT_LINKED',
        message: 'This membership is not yet linked to a KUHRSA account.',
      });
    }

    if (
      member.activationStatus === MemberActivationStatus.COMPLETED ||
      member.user.status === UserStatus.ACTIVE
    ) {
      throw new ConflictException({
        code: 'ALREADY_ACTIVE',
        message: 'Your KUHRSA account is already active. Please log in.',
      });
    }

    const activationEligibleSource =
      member.source === MemberSource.MANUAL_ENTRY ||
      member.source === MemberSource.MIGRATION_IMPORT ||
      member.source === MemberSource.MIGRATION_MANUAL;

    if (!activationEligibleSource) {
      throw new ConflictException({
        code: 'ACTIVATION_NOT_AVAILABLE',
        message: 'This activation flow is not available for this membership.',
      });
    }

    if (member.activationStatus !== MemberActivationStatus.PENDING) {
      throw new ConflictException({
        code: 'ACTIVATION_NOT_AVAILABLE',
        message:
          'This KUHRSA membership is not currently eligible for activation.',
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const activated = await this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const user = await tx.user.update({
          where: {
            id: member.user!.id,
          },
          data: {
            passwordHash,
            status: UserStatus.ACTIVE,
          },
        });

        const updatedMember = await tx.member.update({
          where: {
            id: member.id,
          },
          data: {
            activationStatus: MemberActivationStatus.COMPLETED,
          },
          include: {
            organization: true,
            user: {
              select: {
                id: true,
                firstName: true,
                middleName: true,
                lastName: true,
                email: true,
                status: true,
                isSystemOwner: true,
              },
            },
          },
        });

        const consumedActivation = await tx.memberActivation.updateMany({
          where: {
            id: matchedActivation.id,
            usedAt: null,
            revokedAt: null,
            expiresAt: { gt: now },
          },
          data: {
            usedAt: now,
          },
        });

        if (consumedActivation.count !== 1) {
          throw new ConflictException({
            code: 'ACTIVATION_NO_LONGER_VALID',
            message: 'This activation link has already been used, expired, or revoked.',
          });
        }

        await tx.auditLog.create({
          data: {
            organizationId: member.organizationId,
            actorUserId: member.user?.id,
            action: 'ACTIVATE',
            entityType: 'MemberActivation',
            entityId: member.id,
            newValue: {
              memberId: member.id,
              memberNumber: member.memberNumber,
              userId: user.id,
              activationStatus: MemberActivationStatus.COMPLETED,
            },
          },
        });

        return updatedMember;
      },
    );

    try {
      await this.notificationsService.notifyMemberAccountActivated(
        activated.id,
        activated.organizationId,
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown notification error.';
      this.logger.error(
        `Account activation notification failed for member ${activated.id}: ${message}`,
      );
    }

    return {
      message: 'Membership activation completed successfully.',
      member: this.toSafeMember(activated),
    };
  }

  async verifyStudentEntitlement(
    id: string,
    organizationId: string,
    actorUserId: string,
    dto: VerifyStudentEntitlementDto,
  ) {
    const existingMember = await this.prisma.member.findFirst({
      where: { id, organizationId },
      select: {
        id: true,
        category: true,
        studentEntitlementStatus: true,
        studentEntitlementEvidenceReference: true,
        studentEntitlementVerifiedAt: true,
        studentEntitlementVerifiedBy: true,
        studentEntitlementVerificationNotes: true,
      },
    });

    if (!existingMember) {
      throw new NotFoundException('Member not found.');
    }

    if (existingMember.category !== MemberCategory.STUDENT) {
      throw new BadRequestException({
        code: 'STUDENT_ENTITLEMENT_NOT_APPLICABLE',
        message: 'Four-year student entitlement can only be verified for student members.',
      });
    }

    if (existingMember.studentEntitlementStatus === StudentEntitlementStatus.VERIFIED) {
      throw new ConflictException({
        code: 'STUDENT_ENTITLEMENT_ALREADY_VERIFIED',
        message: 'This student entitlement has already been verified.',
      });
    }

    const evidenceReference = dto.evidenceReference.trim();
    if (!evidenceReference) {
      throw new BadRequestException('A supporting evidence reference is required.');
    }

    const verifiedAt = new Date();
    const updated = await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const result = await tx.member.updateMany({
        where: {
          id,
          organizationId,
          category: MemberCategory.STUDENT,
          studentEntitlementStatus: { not: StudentEntitlementStatus.VERIFIED },
        },
        data: {
          studentEntitlementStatus: StudentEntitlementStatus.VERIFIED,
          studentEntitlementEvidenceReference: evidenceReference,
          studentEntitlementVerifiedAt: verifiedAt,
          studentEntitlementVerifiedBy: actorUserId,
          studentEntitlementVerificationNotes: dto.verificationNotes?.trim() || null,
        },
      });

      if (result.count !== 1) {
        throw new ConflictException({
          code: 'STUDENT_ENTITLEMENT_ALREADY_VERIFIED',
          message: 'This student entitlement has already been verified or is no longer eligible for verification.',
        });
      }

      const member = await tx.member.findFirstOrThrow({
        where: { id, organizationId },
        select: {
          id: true,
          memberNumber: true,
          category: true,
          studentEntitlementStatus: true,
          studentEntitlementEvidenceReference: true,
          studentEntitlementVerifiedAt: true,
          studentEntitlementVerifiedBy: true,
          studentEntitlementVerificationNotes: true,
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'APPROVE',
          entityType: 'StudentEntitlementVerification',
          entityId: member.id,
          oldValue: {
            status: existingMember.studentEntitlementStatus,
            evidenceReference: existingMember.studentEntitlementEvidenceReference,
            verifiedAt: existingMember.studentEntitlementVerifiedAt,
            verifiedBy: existingMember.studentEntitlementVerifiedBy,
          },
          newValue: {
            status: member.studentEntitlementStatus,
            evidenceReference: member.studentEntitlementEvidenceReference,
            verifiedAt: member.studentEntitlementVerifiedAt,
            verifiedBy: member.studentEntitlementVerifiedBy,
            verificationNotes: member.studentEntitlementVerificationNotes,
          },
          reason: dto.verificationNotes?.trim() || 'Four-year student entitlement verified.',
        },
      });

      return member;
    });

    return {
      message: 'Student four-year entitlement verified successfully.',
      member: updated,
    };
  }

  async approve(id: string, organizationId: string, actorUserId: string) {
    return this.changeStatus(
      id,
      organizationId,
      actorUserId,
      'ACTIVE',
      'APPROVE',
    );
  }

  async activate(id: string, organizationId: string, actorUserId: string) {
    return this.changeStatus(
      id,
      organizationId,
      actorUserId,
      'ACTIVE',
      'ACTIVATE',
    );
  }

  async suspend(id: string, organizationId: string, actorUserId: string) {
    return this.changeStatus(
      id,
      organizationId,
      actorUserId,
      'SUSPENDED',
      'SUSPEND',
    );
  }

  private async changeStatus(
    id: string,
    organizationId: string,
    actorUserId: string,
    status: 'ACTIVE' | 'SUSPENDED',
    action: 'APPROVE' | 'ACTIVATE' | 'SUSPEND',
  ) {
    const existingMember = await this.prisma.member.findFirst({
      where: {
        id,
        organizationId,
      },
      include: {
        user: true,
      },
    });

    if (!existingMember) {
      throw new NotFoundException('Member not found.');
    }

    if (existingMember.user?.isSystemOwner) {
      throw new ForbiddenException(
        'The System Owner membership status cannot be changed through ordinary member management.',
      );
    }

    const oldStatus = existingMember.status;

    /*
     * Public registrations must pass the dedicated verified-payment
     * activation workflow. Administrative approval changes only the
     * membership record status and must never bypass the Finance-backed
     * initial settlement and account activation requirements.
     */
    if (
      status === 'ACTIVE' &&
      existingMember.source === MemberSource.REGISTRATION &&
      (existingMember.activationStatus !== MemberActivationStatus.COMPLETED ||
        existingMember.user?.status !== UserStatus.ACTIVE)
    ) {
      throw new ConflictException({
        code: 'REGISTRATION_ACTIVATION_REQUIRED',
        message:
          'New registrations can only become active through the verified membership activation workflow after all required initial obligations are satisfied.',
      });
    }

    /*
     * Manual-entry membership approval is a separate step from account
     * activation. Do not approve the membership until the member has
     * completed the one-time account activation flow and the linked user
     * account is active. Email verification is an additional approved
     * precondition, but must be enforced only after AI-01 confirms the
     * authoritative shared verification state/contract.
     */
    if (
      status === 'ACTIVE' &&
      existingMember.source === MemberSource.MANUAL_ENTRY &&
      (existingMember.activationStatus !== MemberActivationStatus.COMPLETED ||
        existingMember.user?.status !== UserStatus.ACTIVE)
    ) {
      throw new ConflictException({
        code: 'MANUAL_ENTRY_ACCOUNT_ACTIVATION_REQUIRED',
        message:
          'The member must complete account activation before membership approval.',
      });
    }

    if (action === 'APPROVE' && oldStatus !== 'PENDING') {
      throw new ConflictException('Only pending members can be approved.');
    }

    const updatedMember = await this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const member = await tx.member.update({
          where: {
            id,
          },
          data: {
            status,
          },
          include: {
            organization: true,
            user: {
              select: {
                id: true,
                firstName: true,
                middleName: true,
                lastName: true,
                email: true,
                status: true,
                isSystemOwner: true,
              },
            },
          },
        });

        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId,
            action,
            entityType: 'Member',
            entityId: member.id,
            oldValue: {
              category: member.category,
              memberNumber: member.memberNumber,
              status: oldStatus,
            },
            newValue: {
              category: member.category,
              memberNumber: member.memberNumber,
              status: member.status,
            },
          },
        });

        return member;
      },
    );

    return this.toSafeMember(updatedMember);
  }

  private getCurrentMembershipDates(): {
    membershipYear: string;
    startsAt: Date;
    endsAt: Date;
  } {
    const now = new Date();
    const startYear =
      now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;

    return {
      membershipYear: `${startYear}/${startYear + 1}`,
      startsAt: new Date(startYear, 8, 1, 0, 0, 0, 0),
      endsAt: new Date(startYear + 1, 7, 31, 23, 59, 59, 999),
    };
  }

  private toSafeMember(member: SafeMemberRecord) {
    return {
      id: member.id,

      organizationId: member.organizationId,

      category: member.category,

      constitutionalCategory: member.constitutionalCategory,

      goodStandingStatus: member.goodStandingStatus,

      financialStatus: member.financialStatus,

      disciplinaryStatus: member.disciplinaryStatus,

      registrationNumber: member.registrationNumber ?? null,

      admissionNumber: member.admissionNumber ?? null,

      memberNumber: member.memberNumber,

      yearOfStudy: member.yearOfStudy ?? null,

      graduationYear: member.graduationYear ?? null,

      nationalId: member.nationalId ?? null,

      staffNumber: member.staffNumber ?? null,

      position: member.position ?? null,

      programme: member.programme ?? null,

      faculty: member.faculty ?? null,

      department: member.department ?? null,

      email: member.email ?? null,

      phone: member.phone ?? null,

      address: member.address ?? null,

      county: member.county ?? null,

      status: member.status,

      source: member.source,

      activationStatus: member.activationStatus,

      createdAt: member.createdAt,

      updatedAt: member.updatedAt,

      organization: member.organization
        ? {
            id: member.organization.id,
            name: member.organization.name,
            code: member.organization.code,
          }
        : null,

      user: member.user
        ? {
            id: member.user.id,

            firstName: member.user.firstName ?? null,

            middleName: member.user.middleName ?? null,

            lastName: member.user.lastName ?? null,

            email: member.user.email,

            status: member.user.status,

            isSystemOwner: member.user.isSystemOwner,
          }
        : null,
    };
  }
}
