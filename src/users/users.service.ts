import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateMyProfileDto } from './dto/update-my-profile.dto';
import { UpdateUserDto } from './dto/update-user.dto';

const PROTECTED_ELECTION_PERMISSION_CODES = new Set([
  'elections.voters.roll.freeze',
  'elections.candidates.review',
  'elections.candidates.approve',
  'elections.eligibility.manage',
  'elections.voters.manage',
  'elections.voting.manage',
  'elections.results.finalize',
]);

function isProtectedElectionPermission(code: string) {
  return (
    code.startsWith('elections.iec.') ||
    PROTECTED_ELECTION_PERMISSION_CODES.has(code)
  );
}

interface SafeUserRecord {
  id: string;
  organizationId: string;

  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;

  email: string;
  status: string;
  isSystemOwner: boolean;

  lastLoginAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;

  organization?: {
    id: string;
    name: string;
    code: string;
  } | null;

  member?: {
    id: string;
    registrationNumber?: string | null;
    memberNumber: string;
    status: string;
  } | null;

  userRoles?: Array<{
    role: {
      id: string;
      name: string;
      code: string;
    };
  }>;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findByEmail(email: string) {
    const now = new Date();

    const user = await this.prisma.user.findUnique({
      where: {
        email: email.toLowerCase().trim(),
      },
      include: {
        organization: true,
        member: {
          include: {
            commissionerNominations: {
              where: {
                status: 'APPROVED',
                commission: { is: { status: { in: ['ACTIVE', 'CLOSURE_PENDING'] } } },
              },
              select: {
                id: true,
                organizationId: true,
                memberId: true,
                status: true,
                updatedAt: true,
                commission: {
                  select: { id: true, status: true, approvedAt: true },
                },
              },
            },
            positionAssignments: {
              where: {
                status: 'ACTIVE',
                startsAt: {
                  lte: now,
                },
                endsAt: {
                  gt: now,
                },
                position: {
                  status: 'ACTIVE',
                },
                term: {
                  status: 'ACTIVE',
                  startsAt: {
                    lte: now,
                  },
                  endsAt: {
                    gt: now,
                  },
                },
              },
              include: {
                position: true,
                term: true,
                roles: {
                  include: {
                    role: {
                      include: {
                        rolePermissions: {
                          include: {
                            permission: true,
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        userRoles: {
          where: this.activeUserRoleWhere(now),
          include: {
            role: {
              include: {
                rolePermissions: {
                  include: {
                    permission: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    return this.withEffectiveRoles(user);
  }

  async findByRegistrationNumber(registrationNumber: string) {
    const now = new Date();

    const user = await this.prisma.user.findFirst({
      where: {
        member: {
          registrationNumber: registrationNumber.trim(),
        },
      },
      include: {
        organization: true,
        member: {
          include: {
            commissionerNominations: {
              where: {
                status: 'APPROVED',
                commission: { is: { status: { in: ['ACTIVE', 'CLOSURE_PENDING'] } } },
              },
              select: {
                id: true,
                organizationId: true,
                memberId: true,
                status: true,
                updatedAt: true,
                commission: {
                  select: { id: true, status: true, approvedAt: true },
                },
              },
            },
            positionAssignments: {
              where: {
                status: 'ACTIVE',
                startsAt: {
                  lte: now,
                },
                endsAt: {
                  gt: now,
                },
                position: {
                  status: 'ACTIVE',
                },
                term: {
                  status: 'ACTIVE',
                  startsAt: {
                    lte: now,
                  },
                  endsAt: {
                    gt: now,
                  },
                },
              },
              include: {
                position: true,
                term: true,
                roles: {
                  include: {
                    role: {
                      include: {
                        rolePermissions: {
                          include: {
                            permission: true,
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        userRoles: {
          where: this.activeUserRoleWhere(now),
          include: {
            role: {
              include: {
                rolePermissions: {
                  include: {
                    permission: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    return this.withEffectiveRoles(user);
  }

  async findById(id: string) {
    const now = new Date();

    const user = await this.prisma.user.findUnique({
      where: {
        id,
      },
      include: {
        organization: true,
        member: {
          include: {
            commissionerNominations: {
              where: {
                status: 'APPROVED',
                commission: { is: { status: { in: ['ACTIVE', 'CLOSURE_PENDING'] } } },
              },
              select: {
                id: true,
                organizationId: true,
                memberId: true,
                status: true,
                updatedAt: true,
                commission: {
                  select: { id: true, status: true, approvedAt: true },
                },
              },
            },
            positionAssignments: {
              where: {
                status: 'ACTIVE',
                startsAt: {
                  lte: now,
                },
                endsAt: {
                  gt: now,
                },
                position: {
                  status: 'ACTIVE',
                },
                term: {
                  status: 'ACTIVE',
                  startsAt: {
                    lte: now,
                  },
                  endsAt: {
                    gt: now,
                  },
                },
              },
              include: {
                position: true,
                term: true,
                roles: {
                  include: {
                    role: {
                      include: {
                        rolePermissions: {
                          include: {
                            permission: true,
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        userRoles: {
          where: this.activeUserRoleWhere(now),
          include: {
            role: {
              include: {
                rolePermissions: {
                  include: {
                    permission: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    return this.withEffectiveRoles(user);
  }

  async updateLastLogin(id: string) {
    return this.prisma.user.update({
      where: {
        id,
      },
      data: {
        lastLoginAt: new Date(),
      },
    });
  }

  async findAll(organizationId: string) {
    const now = new Date();

    const users = await this.prisma.user.findMany({
      where: {
        organizationId,
      },
      orderBy: {
        createdAt: 'desc',
      },
      include: {
        organization: true,
        member: true,
        userRoles: {
          where: this.activeUserRoleWhere(now),
          include: {
            role: true,
          },
        },
      },
    });

    return users.map((user) => this.toSafeUser(user));
  }

  async findOne(id: string, organizationId: string) {
    const now = new Date();

    const user = await this.prisma.user.findFirst({
      where: {
        id,
        organizationId,
      },
      include: {
        organization: true,
        member: true,
        userRoles: {
          where: this.activeUserRoleWhere(now),
          include: {
            role: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found.');
    }

    return this.toSafeUser(user);
  }

  async create(
    organizationId: string,
    actorUserId: string,
    dto: CreateUserDto,
  ) {
    const email = dto.email.toLowerCase().trim();

    const existingUser = await this.prisma.user.findUnique({
      where: {
        email,
      },
    });

    if (existingUser) {
      throw new ConflictException('A user with this email already exists.');
    }

    const memberRole = await this.prisma.role.findUnique({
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

    const passwordHash = await bcrypt.hash(dto.password, 12);

    const user = await this.prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          organizationId,
          firstName: dto.firstName.trim(),
          lastName: dto.lastName.trim(),
          email,
          passwordHash,
          status: 'ACTIVE',
        },
        include: {
          organization: true,
          member: true,
          userRoles: {
            include: {
              role: true,
            },
          },
        },
      });

      await tx.userRole.create({
        data: {
          userId: createdUser.id,
          roleId: memberRole.id,
          assignedBy: actorUserId,
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'CREATE',
          entityType: 'User',
          entityId: createdUser.id,
          newValue: {
            id: createdUser.id,
            firstName: createdUser.firstName,
            lastName: createdUser.lastName,
            email: createdUser.email,
            status: createdUser.status,
            role: {
              id: memberRole.id,
              name: memberRole.name,
              code: memberRole.code,
            },
          },
        },
      });

      return createdUser;
    });

    return this.findOne(user.id, organizationId);
  }

  async updateMyProfile(
    userId: string,
    organizationId: string,
    dto: UpdateMyProfileDto,
  ) {
    const existingUser = await this.prisma.user.findFirst({
      where: {
        id: userId,
        organizationId,
        status: 'ACTIVE',
      },
    });

    if (!existingUser) {
      throw new NotFoundException('Authenticated user was not found.');
    }

    const oldValue = {
      firstName: existingUser.firstName,
      lastName: existingUser.lastName,
      phone: existingUser.phone,
    };

    const updatedUser = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: {
          id: existingUser.id,
        },
        data: {
          ...(dto.firstName !== undefined
            ? {
                firstName: dto.firstName.trim(),
              }
            : {}),

          ...(dto.lastName !== undefined
            ? {
                lastName: dto.lastName.trim(),
              }
            : {}),

          ...(dto.phone !== undefined
            ? {
                phone: dto.phone.trim(),
              }
            : {}),
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId: existingUser.id,
          action: 'UPDATE',
          entityType: 'User',
          entityId: user.id,
          oldValue,
          newValue: {
            firstName: user.firstName,
            lastName: user.lastName,
            phone: user.phone,
          },
        },
      });

      return user;
    });

    return this.findOne(updatedUser.id, organizationId);
  }

  async update(
    id: string,
    organizationId: string,
    actorUserId: string,
    dto: UpdateUserDto,
  ) {
    const email = dto.email?.toLowerCase().trim();
    const isSensitiveAccountMutation =
      dto.email !== undefined || dto.status !== undefined;

    const updatedUser = await this.prisma.$transaction(async (tx) => {
      // Role appointment writes use the same organization-row lock. Taking it
      // before reading the target's assignments prevents a concurrent
      // privileged appointment from racing an email/status mutation.
      if (isSensitiveAccountMutation) {
        await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "Organization"
          WHERE "id" = ${organizationId}
          FOR UPDATE
        `;
      }

      const now = new Date();
      const existingUser = await tx.user.findFirst({
        where: {
          id,
          organizationId,
        },
        include: {
          userRoles: {
            where: {
              revokedAt: null,
              OR: [{ endsAt: null }, { endsAt: { gt: now } }],
            },
            select: {
              role: {
                select: {
                  code: true,
                },
              },
            },
          },
        },
      });

      if (!existingUser) {
        throw new NotFoundException('User not found.');
      }

      if (existingUser.isSystemOwner) {
        throw new ForbiddenException(
          'The System Owner account cannot be modified through user management.',
        );
      }

      if (isSensitiveAccountMutation) {
        const targetRoleCodes = new Set(
          existingUser.userRoles.map((assignment) => assignment.role.code),
        );
        const requiredPermission = targetRoleCodes.has('SUPER_ADMINISTRATOR')
          ? 'system.super_administrators.manage'
          : targetRoleCodes.has('ADMINISTRATOR')
            ? 'system.administrators.manage'
            : null;

        if (requiredPermission) {
          await this.requirePrivilegedAccountManagementPermission(
            tx,
            actorUserId,
            organizationId,
            requiredPermission,
          );
        }
      }

      if (email && email !== existingUser.email) {
        const emailOwner = await tx.user.findUnique({
          where: {
            email,
          },
        });

        if (emailOwner && emailOwner.id !== id) {
          throw new ConflictException('A user with this email already exists.');
        }
      }

      const oldValue = {
        firstName: existingUser.firstName,
        lastName: existingUser.lastName,
        email: existingUser.email,
        status: existingUser.status,
      };

      const user = await tx.user.update({
        where: {
          id,
        },
        data: {
          ...(dto.firstName !== undefined
            ? {
                firstName: dto.firstName.trim(),
              }
            : {}),
          ...(dto.lastName !== undefined
            ? {
                lastName: dto.lastName.trim(),
              }
            : {}),
          ...(email !== undefined
            ? {
                email,
              }
            : {}),
          ...(dto.status !== undefined
            ? {
                status: dto.status,
              }
            : {}),
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'User',
          entityId: user.id,
          oldValue,
          newValue: {
            firstName: user.firstName,
            lastName: user.lastName,
            email: user.email,
            status: user.status,
          },
        },
      });

      return user;
    });

    return this.findOne(updatedUser.id, organizationId);
  }

  private async requirePrivilegedAccountManagementPermission(
    tx: Prisma.TransactionClient,
    actorUserId: string,
    organizationId: string,
    permissionCode: string,
  ) {
    const now = new Date();
    const actor = await tx.user.findFirst({
      where: {
        id: actorUserId,
        organizationId,
        status: 'ACTIVE',
      },
      select: {
        isSystemOwner: true,
        userRoles: {
          where: this.activeUserRoleWhere(now),
          select: {
            role: {
              select: {
                rolePermissions: {
                  where: {
                    permission: {
                      code: permissionCode,
                    },
                  },
                  select: {
                    id: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    const authorized =
      actor?.isSystemOwner === true ||
      actor?.userRoles.some(
        (assignment) => assignment.role.rolePermissions.length > 0,
      ) === true;

    if (!authorized) {
      throw new ForbiddenException(
        `The ${permissionCode} permission is required to change the email or status of this privileged account.`,
      );
    }
  }

  private activeUserRoleWhere(now: Date) {
    return {
      revokedAt: null,
      startsAt: {
        lte: now,
      },
      OR: [
        {
          endsAt: null,
        },
        {
          endsAt: {
            gt: now,
          },
        },
      ],
    } satisfies Prisma.UserRoleWhereInput;
  }

  private withEffectiveRoles<T extends any>(user: T | null): T | null {
    if (!user) {
      return null;
    }

    const directRoles = Array.isArray((user as any).userRoles)
      ? (user as any).userRoles
      : [];

    const positionAssignments = Array.isArray(
      (user as any).member?.positionAssignments,
    )
      ? (user as any).member.positionAssignments
      : [];

    const linkedMember = (user as any).member;
    const commissionerNominations = Array.isArray(
      linkedMember?.commissionerNominations,
    )
      ? linkedMember.commissionerNominations
      : [];

    const reservedBuiltInRoleCodes = new Set([
      'SYSTEM_OWNER',
      'SUPER_ADMINISTRATOR',
      'ADMINISTRATOR',
      'EXECUTIVE',
      'MEMBER',
      'GENERAL_ASSEMBLY_DECISION_AUTHORITY',
      'GA_IEC_APPROVAL_AUTHORITY',
      'IEC_COMMISSIONER',
    ]);
    const protectedCustomRolePermissionCodes = new Set([
      'governance.assignments.create',
      'governance.assignments.update',
      'governance.assignments.activate',
      'governance.assignments.end',
      'governance.assignments.revoke',
      'governance.positions.manage',
      'governance.terms.manage',
    ]);

    // Custom roles may grant ordinary module permissions, but they must not
    // confer user/access administration, system administration, or protected
    // governance mutation capabilities. Keep built-in system roles intact.
    const effectiveRoles = directRoles
      .filter((userRole: any) => {
        const role = userRole.role;

        // IEC_COMMISSIONER is synthetic: its authority must always be derived
        // from the approved roster and Member.userId link below. Even a
        // persisted row pointing at a seeded role must never grant it.
        if (role?.code === 'IEC_COMMISSIONER') {
          return false;
        }

        // A reserved code is trusted only when it belongs to a genuine
        // seeded system role. Never let a malformed custom role inherit the
        // built-in role's identity or bypass custom-role permission filtering.
        return !(
          role &&
          reservedBuiltInRoleCodes.has(role.code) &&
          role.isSystemRole !== true
        );
      })
      .map((userRole: any) => {
        const role = userRole.role;

        if (!role || role.isSystemRole) {
          return userRole;
        }

        return {
          ...userRole,
        role: {
          ...role,
          rolePermissions: (role.rolePermissions ?? []).filter(
            (rolePermission: any) => {
              const code = rolePermission.permission?.code;
              return (
                typeof code === 'string' &&
                !code.startsWith('users.') &&
                !code.startsWith('system.') &&
                !isProtectedElectionPermission(code) &&
                !protectedCustomRolePermissionCodes.has(code)
              );
            },
          ),
          },
        };
      });

    const protectedGovernanceRoleCodes = new Set([
      'SYSTEM_OWNER',
      'SUPER_ADMINISTRATOR',
      'ADMINISTRATOR',
      'GENERAL_ASSEMBLY_DECISION_AUTHORITY',
      'GA_IEC_APPROVAL_AUTHORITY',
      'IEC_COMMISSIONER',
    ]);
    const protectedGovernancePermissionCodes = new Set([
      'governance.assignments.create',
      'governance.assignments.update',
      'governance.assignments.activate',
      'governance.assignments.end',
      'governance.assignments.revoke',
      'governance.positions.manage',
      'governance.terms.manage',
    ]);

    for (const assignment of positionAssignments) {
      for (const assignmentRole of assignment.roles ?? []) {
        const role = assignmentRole.role;

        if (!role || protectedGovernanceRoleCodes.has(role.code)) {
          continue;
        }

        // Governance-derived roles must never confer administrative or
        // access-management privileges, even if a custom role is edited
        // after the position assignment was created.
        const safeRole = {
          ...role,
          rolePermissions: (role.rolePermissions ?? []).filter(
            (rolePermission: any) => {
              const code = rolePermission.permission?.code;
              return (
                typeof code === 'string' &&
                !code.startsWith('users.') &&
                !code.startsWith('system.') &&
                !isProtectedElectionPermission(code) &&
                !protectedGovernancePermissionCodes.has(code)
              );
            },
          ),
        };

        const alreadyIncluded = effectiveRoles.some(
          (userRole: any) => userRole.role?.id === role.id,
        );

        if (!alreadyIncluded) {
          effectiveRoles.push({
            id: `position-assignment-role:${assignment.id}:${role.id}`,
            userId: (user as any).id,
            roleId: role.id,
            assignedAt: assignmentRole.assignedAt,
            assignedBy: assignmentRole.assignedBy,
            startsAt: assignment.startsAt,
            endsAt: assignment.endsAt,
            revokedAt: null,
            role: safeRole,
          });
        }
      }
    }

    // Commissioner permissions are derived from the authoritative approved
    // IEC roster and the Member.userId foreign-key relationship. This is
    // intentionally computed on every JWT validation: a proposed/unlinked,
    // suspended, withdrawn, removed, or closed-commission entry cannot leave
    // a persistent permission grant behind. Linking an approved member later
    // makes the authority effective without relying on names or email values.
    const isActiveLinkedMember =
      (user as any).status === 'ACTIVE' &&
      linkedMember?.userId === (user as any).id &&
      linkedMember?.organizationId === (user as any).organizationId &&
      linkedMember?.status === 'ACTIVE' &&
      ['COMPLETED', 'NOT_REQUIRED'].includes(linkedMember?.activationStatus);

    const activeCommissionerNominations = isActiveLinkedMember
      ? commissionerNominations.filter(
          (nomination: any) =>
            nomination.memberId === linkedMember.id &&
            nomination.organizationId === linkedMember.organizationId &&
            nomination.status === 'APPROVED' &&
            ['ACTIVE', 'CLOSURE_PENDING'].includes(nomination.commission?.status),
        )
      : [];

    if (activeCommissionerNominations.length > 0) {
      const hasActiveCommission = activeCommissionerNominations.some(
        (nomination: any) => nomination.commission?.status === 'ACTIVE',
      );
      const permissionCodes = new Set<string>(['elections.iec.close']);

      if (hasActiveCommission) {
        permissionCodes.add('elections.iec.commissioner');
        permissionCodes.add('elections.voters.roll.freeze');
        permissionCodes.add('elections.candidates.review');
      }

      const authorityStart =
        activeCommissionerNominations
          .map((nomination: any) => nomination.commission?.approvedAt ?? nomination.updatedAt)
          .filter((date: any) => date instanceof Date)
          .sort((a: Date, b: Date) => a.getTime() - b.getTime())[0] ??
        new Date();

      effectiveRoles.push({
        id: `dynamic-iec-commissioner:${(user as any).id}`,
        userId: (user as any).id,
        roleId: 'dynamic-iec-commissioner',
        assignedAt: authorityStart,
        assignedBy: null,
        startsAt: authorityStart,
        endsAt: null,
        revokedAt: null,
        role: {
          id: 'dynamic-iec-commissioner',
          name: 'Approved IEC Commissioner',
          code: 'IEC_COMMISSIONER',
          isSystemRole: true,
          rolePermissions: [...permissionCodes].map((code) => ({
            permission: { code },
          })),
        },
      });
    }

    return {
      ...(user as any),
      userRoles: effectiveRoles,
    } as T;
  }

  private toSafeUser(user: SafeUserRecord) {
    return {
      id: user.id,
      organizationId: user.organizationId,
      firstName: user.firstName ?? null,
      lastName: user.lastName ?? null,
      phone: user.phone ?? null,
      email: user.email,
      status: user.status,
      isSystemOwner: user.isSystemOwner,
      lastLoginAt: user.lastLoginAt ?? null,
      createdAt: user.createdAt ?? null,
      updatedAt: user.updatedAt ?? null,

      organization: user.organization
        ? {
            id: user.organization.id,
            name: user.organization.name,
            code: user.organization.code,
          }
        : null,

      member: user.member
        ? {
            id: user.member.id,
            registrationNumber: user.member.registrationNumber ?? null,
            memberNumber: user.member.memberNumber,
            status: user.member.status,
          }
        : null,

      roles:
        user.userRoles?.map((userRole) => ({
          id: userRole.role.id,
          name: userRole.role.name,
          code: userRole.role.code,
        })) ?? [],
    };
  }
}
