import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role, User, UserRole } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';

const GOVERNANCE_ROLE_CODES = {
  SUPER_ADMINISTRATOR: 'SUPER_ADMINISTRATOR',
  ADMINISTRATOR: 'ADMINISTRATOR',
  EXECUTIVE: 'EXECUTIVE',
  MEMBER: 'MEMBER',
  SYSTEM_OWNER: 'SYSTEM_OWNER',
} as const;

const ROLE_LIMITS = {
  SUPER_ADMINISTRATOR: 3,
  ADMINISTRATOR: 10,
} as const;

@Injectable()
export class RolesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(organizationId: string) {
    const now = new Date();

    const roles = await this.prisma.role.findMany({
      where: {
        organizationId,
      },
      orderBy: {
        name: 'asc',
      },
      include: {
        userRoles: {
          where: this.activeAssignmentWhere(now),
          select: {
            id: true,
          },
        },
        rolePermissions: {
          select: {
            id: true,
          },
        },
      },
    });

    return roles.map((role) => ({
      id: role.id,
      organizationId: role.organizationId,
      name: role.name,
      code: role.code,
      description: role.description,
      isSystemRole: role.isSystemRole,
      createdAt: role.createdAt,
      updatedAt: role.updatedAt,
      userCount: role.userRoles.length,
      permissionCount: role.rolePermissions.length,
    }));
  }

  async findOne(id: string, organizationId: string) {
    const role = await this.prisma.role.findFirst({
      where: {
        id,
        organizationId,
      },
      include: {
        userRoles: {
          include: {
            user: {
              select: {
                id: true,
                email: true,
                status: true,
                isSystemOwner: true,
              },
            },
          },
        },
        rolePermissions: {
          include: {
            permission: true,
          },
        },
      },
    });

    if (!role) {
      throw new NotFoundException('Role not found.');
    }

    const now = new Date();

    return {
      id: role.id,
      organizationId: role.organizationId,
      name: role.name,
      code: role.code,
      description: role.description,
      isSystemRole: role.isSystemRole,
      createdAt: role.createdAt,
      updatedAt: role.updatedAt,

      users: role.userRoles.map((userRole) => ({
        id: userRole.user.id,
        email: userRole.user.email,
        status: userRole.user.status,
        isSystemOwner: userRole.user.isSystemOwner,
        assignedAt: userRole.assignedAt,
        assignedBy: userRole.assignedBy,
        startsAt: userRole.startsAt,
        endsAt: userRole.endsAt,
        revokedAt: userRole.revokedAt,
        isActive: this.isAssignmentActive(userRole, now),
      })),

      permissions: role.rolePermissions.map((rolePermission) => ({
        id: rolePermission.permission.id,
        name: rolePermission.permission.name,
        code: rolePermission.permission.code,
        description: rolePermission.permission.description,
      })),
    };
  }

  async create(
    organizationId: string,
    actorUserId: string,
    dto: CreateRoleDto,
  ) {
    const code = dto.code.trim().toUpperCase();

    if (
      Object.values(GOVERNANCE_ROLE_CODES).includes(code as any) ||
      code === 'GENERAL_ASSEMBLY_DECISION_AUTHORITY' ||
      code === 'GA_IEC_APPROVAL_AUTHORITY' ||
      code === 'IEC_COMMISSIONER'
    ) {
      throw new ForbiddenException(
        `${code} is a reserved built-in role code and cannot be created as a custom role.`,
      );
    }

    const existingRole = await this.prisma.role.findUnique({
      where: {
        organizationId_code: {
          organizationId,
          code,
        },
      },
    });

    if (existingRole) {
      throw new ConflictException('A role with this code already exists.');
    }

    const role = await this.prisma.$transaction(async (tx) => {
      const createdRole = await tx.role.create({
        data: {
          organizationId,
          name: dto.name.trim(),
          code,
          description: dto.description.trim(),
          isSystemRole: false,
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'CREATE',
          entityType: 'Role',
          entityId: createdRole.id,
          newValue: {
            name: createdRole.name,
            code: createdRole.code,
            description: createdRole.description,
            isSystemRole: false,
          },
        },
      });

      return createdRole;
    });

    return this.findOne(role.id, organizationId);
  }

  async update(
    id: string,
    organizationId: string,
    actorUserId: string,
    dto: UpdateRoleDto,
  ) {
    const existingRole = await this.prisma.role.findFirst({
      where: {
        id,
        organizationId,
      },
    });

    if (!existingRole) {
      throw new NotFoundException('Role not found.');
    }

    if (existingRole.isSystemRole) {
      throw new ForbiddenException(
        'System roles cannot be modified through role management.',
      );
    }

    const oldValue = {
      name: existingRole.name,
      description: existingRole.description,
    };

    const updatedRole = await this.prisma.$transaction(async (tx) => {
      const role = await tx.role.update({
        where: {
          id,
        },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description.trim() }
            : {}),
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'Role',
          entityId: role.id,
          oldValue,
          newValue: {
            name: role.name,
            description: role.description,
          },
        },
      });

      return role;
    });
    return this.findOne(updatedRole.id, organizationId);
  }

  async assignUser(
    roleId: string,
    userId: string,
    organizationId: string,
    actorUserId: string,
    startsAtInput?: string,
    endsAtInput?: string,
    authorityReferenceInput?: string,
  ) {
    const role = await this.prisma.role.findFirst({
      where: {
        id: roleId,
        organizationId,
      },
    });

    if (!role) {
      throw new NotFoundException('Role not found.');
    }

    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        organizationId,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found.');
    }

    if (role.code === 'IEC_COMMISSIONER') {
      throw new ForbiddenException(
        'IEC Commissioner authority is derived from an approved Commissioner roster and linked active member account; it cannot be assigned as a persistent role.',
      );
    }

    // Do not enable GA IEC grants until AI-02 supplies the authoritative
    // decision-recorder source and its effective-period/withdrawal contract.
    // A free-text authority reference cannot validate constitutional status.
    if (role.code === 'GA_IEC_APPROVAL_AUTHORITY') {
      if (role.isSystemRole !== true) {
        throw new ForbiddenException(
          'GA IEC approval authority must use its protected seeded system role.',
        );
      }
      throw new ConflictException({
        code: 'GA_IEC_AUTHORITY_SOURCE_NOT_CONFIGURED',
        message:
          'GA IEC approval authority assignment is unavailable until the authoritative GA decision-recorder source and validity/withdrawal rules are integrated.',
      });
    }

    if (role.code === 'GENERAL_ASSEMBLY_DECISION_AUTHORITY') {
      if (role.isSystemRole !== true) {
        throw new ForbiddenException(
          'General Assembly decision authority must use its protected seeded system role.',
        );
      }
      await this.requireSystemOwnerAuthorityCustodian(actorUserId, organizationId);
      if (user.status !== 'ACTIVE') {
        throw new ForbiddenException(
          'General Assembly decision authority can only be assigned to an active user account.',
        );
      }
      const authorityReference = authorityReferenceInput?.trim();
      if (!authorityReference) {
        throw new ConflictException(
          'A General Assembly resolution or approved authority reference is required.',
        );
      }
      return this.assignGeneralRole(
        role,
        user,
        organizationId,
        actorUserId,
        startsAtInput,
        endsAtInput,
        authorityReference,
      );
    }

    if (
      role.code === GOVERNANCE_ROLE_CODES.SYSTEM_OWNER ||
      user.isSystemOwner
    ) {
      throw new ForbiddenException(
        'System Owner is a protected platform identity and cannot be assigned through ordinary role management.',
      );
    }

    if (
      Object.values(GOVERNANCE_ROLE_CODES).includes(role.code as any) &&
      role.isSystemRole !== true
    ) {
      throw new ForbiddenException(
        `${role.code} is reserved for its seeded system role and cannot be assigned from a custom role record.`,
      );
    }

    if (
      role.code === GOVERNANCE_ROLE_CODES.SUPER_ADMINISTRATOR ||
      role.code === GOVERNANCE_ROLE_CODES.ADMINISTRATOR
    ) {
      await this.requirePrivilegedAppointmentPermission(
        actorUserId,
        organizationId,
        role.code === GOVERNANCE_ROLE_CODES.SUPER_ADMINISTRATOR
          ? 'system.super_administrators.manage'
          : 'system.administrators.manage',
      );
    }

    if (role.code === GOVERNANCE_ROLE_CODES.SUPER_ADMINISTRATOR) {
      return this.assignSuperAdministrator(
        role,
        user,
        organizationId,
        actorUserId,
        startsAtInput,
      );
    }

    if (role.code === GOVERNANCE_ROLE_CODES.ADMINISTRATOR) {
      return this.assignAdministrator(
        role,
        user,
        organizationId,
        actorUserId,
        startsAtInput,
        endsAtInput,
      );
    }

    if (role.code === GOVERNANCE_ROLE_CODES.EXECUTIVE) {
      return this.assignExecutive(
        role,
        user,
        organizationId,
        actorUserId,
        startsAtInput,
        endsAtInput,
      );
    }

    return this.assignGeneralRole(
      role,
      user,
      organizationId,
      actorUserId,
      startsAtInput,
      endsAtInput,
    );
  }

  async removeUser(
    roleId: string,
    userId: string,
    organizationId: string,
    actorUserId: string,
  ) {
    const role = await this.prisma.role.findFirst({
      where: {
        id: roleId,
        organizationId,
      },
    });

    if (!role) {
      throw new NotFoundException('Role not found.');
    }

    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        organizationId,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found.');
    }

    if (role.code === 'IEC_COMMISSIONER') {
      throw new ForbiddenException(
        'IEC Commissioner authority is derived from the approved roster and linked account; revoke the appointment or member link instead.',
      );
    }

    if (['GENERAL_ASSEMBLY_DECISION_AUTHORITY', 'GA_IEC_APPROVAL_AUTHORITY'].includes(role.code)) {
      if (role.isSystemRole !== true) {
        throw new ForbiddenException(
          'General Assembly decision authority must use its protected seeded system role.',
        );
      }
      await this.requireSystemOwnerAuthorityCustodian(actorUserId, organizationId);
    } else if (
      user.isSystemOwner ||
      role.code === GOVERNANCE_ROLE_CODES.SYSTEM_OWNER
    ) {
      throw new ForbiddenException(
        'System Owner identity and assignments cannot be changed through ordinary role management.',
      );
    }

    if (
      Object.values(GOVERNANCE_ROLE_CODES).includes(role.code as any) &&
      role.isSystemRole !== true
    ) {
      throw new ForbiddenException(
        `${role.code} is reserved for its seeded system role and cannot be changed through ordinary role management.`,
      );
    }

    if (
      role.code === GOVERNANCE_ROLE_CODES.SUPER_ADMINISTRATOR ||
      role.code === GOVERNANCE_ROLE_CODES.ADMINISTRATOR
    ) {
      await this.requirePrivilegedAppointmentPermission(
        actorUserId,
        organizationId,
        role.code === GOVERNANCE_ROLE_CODES.SUPER_ADMINISTRATOR
          ? 'system.super_administrators.manage'
          : 'system.administrators.manage',
      );
    }

    if (role.code === GOVERNANCE_ROLE_CODES.MEMBER) {
      throw new ForbiddenException(
        'The MEMBER role cannot be removed through role management.',
      );
    }

    const revokedAt = new Date();

    await this.prisma.$transaction(async (tx) => {
      const assignment = await tx.userRole.findUnique({
        where: {
          userId_roleId: {
            userId,
            roleId,
          },
        },
      });

      if (!assignment) {
        throw new NotFoundException(
          'This user does not have the specified role.',
        );
      }

      if (assignment.revokedAt) {
        throw new ConflictException(
          'This role assignment has already been revoked.',
        );
      }

      // The conditional update prevents duplicate revocation and avoids
      // revoking a term that was reappointed after it was read.
      const updateResult = await tx.userRole.updateMany({
        where: {
          id: assignment.id,
          revokedAt: null,
          assignedAt: assignment.assignedAt,
        },
        data: {
          revokedAt,
        },
      });

      if (updateResult.count !== 1) {
        throw new ConflictException(
          'This role assignment changed before it could be revoked. Refresh and try again.',
        );
      }

      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'ROLE_CHANGE',
          entityType: 'UserRole',
          entityId: assignment.id,
          oldValue: {
            userId,
            roleId,
            roleCode: role.code,
            startsAt: assignment.startsAt,
            endsAt: assignment.endsAt,
            revokedAt: assignment.revokedAt,
          },
          newValue: {
            userId,
            roleId,
            roleCode: role.code,
            startsAt: assignment.startsAt,
            endsAt: assignment.endsAt,
            revokedAt,
            action: 'REVOKE',
          },
        },
      });
    });

    return {
      message: 'Role revoked successfully.',
      userId,
      roleId,
      roleCode: role.code,
      revokedAt,
    };
  }

  private async assignSuperAdministrator(
    role: Role,
    user: User,
    organizationId: string,
    actorUserId: string,
    startsAtInput?: string,
  ) {
    const now = new Date();

    const startsAt = startsAtInput
      ? this.parseDate(startsAtInput, 'startsAt')
      : now;

    if (startsAt < now) {
      throw new ConflictException(
        'A Super Administrator appointment cannot start in the past.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await this.lockOrganizationRoleAssignments(tx, organizationId);

      const existingAssignment = await tx.userRole.findUnique({
        where: {
          userId_roleId: {
            userId: user.id,
            roleId: role.id,
          },
        },
      });

      if (this.hasOverlappingAppointment(existingAssignment, startsAt, null)) {
        throw new ConflictException(
          'This user already has an active Super Administrator appointment.',
        );
      }

      // Super Administrator appointments are indefinite. Count both current
      // and future non-revoked appointments so future starts reserve a place.
      const appointmentCount = await tx.userRole.count({
        where: {
          roleId: role.id,
          user: { organizationId },
          revokedAt: null,
          OR: [
            { endsAt: null },
            { endsAt: { gt: startsAt } },
          ],
        },
      });

      if (appointmentCount >= ROLE_LIMITS.SUPER_ADMINISTRATOR) {
        throw new ConflictException(
          `The organization can have a maximum of ${ROLE_LIMITS.SUPER_ADMINISTRATOR} Super Administrator appointments.`,
        );
      }
      await this.upsertAppointmentInTransaction(
        tx,
        existingAssignment,
        role.id,
        user.id,
        organizationId,
        actorUserId,
        startsAt,
        null,
      );
    });

    return this.findOne(role.id, organizationId);
  }

  private async assignAdministrator(
    role: Role,
    user: User,
    organizationId: string,
    actorUserId: string,
    startsAtInput?: string,
    endsAtInput?: string,
  ) {
    const now = new Date();

    if (!startsAtInput || !endsAtInput) {
      throw new ConflictException(
        'Administrator appointments require both startsAt and endsAt.',
      );
    }

    const startsAt = this.parseDate(startsAtInput, 'startsAt');

    const endsAt = this.parseDate(endsAtInput, 'endsAt');

    this.validateAppointmentWindow(startsAt, endsAt, now);

    await this.prisma.$transaction(async (tx) => {
      await this.lockOrganizationRoleAssignments(tx, organizationId);

      const existingAssignment = await tx.userRole.findUnique({
        where: {
          userId_roleId: {
            userId: user.id,
            roleId: role.id,
          },
        },
      });

      if (this.hasOverlappingAppointment(existingAssignment, startsAt, endsAt)) {
        throw new ConflictException(
          'This user already has an active Administrator appointment.',
        );
      }

      // Count appointments whose date windows overlap this proposed term.
      const appointmentCount = await tx.userRole.count({
        where: {
          roleId: role.id,
          user: { organizationId },
          revokedAt: null,
          startsAt: { lt: endsAt },
          OR: [
            { endsAt: null },
            { endsAt: { gt: startsAt } },
          ],
        },
      });

      if (appointmentCount >= ROLE_LIMITS.ADMINISTRATOR) {
        throw new ConflictException(
          `The organization can have a maximum of ${ROLE_LIMITS.ADMINISTRATOR} overlapping Administrator appointments.`,
        );
      }

      await this.upsertAppointmentInTransaction(
        tx,
        existingAssignment,
        role.id,
        user.id,
        organizationId,
        actorUserId,
        startsAt,
        endsAt,
      );
    });

    return this.findOne(role.id, organizationId);
  }

  private async assignExecutive(
    role: Role,
    user: User,
    organizationId: string,
    actorUserId: string,
    startsAtInput?: string,
    endsAtInput?: string,
  ) {
    const now = new Date();

    if (!startsAtInput || !endsAtInput) {
      throw new ConflictException(
        'Executive appointments require both startsAt and endsAt.',
      );
    }

    const startsAt = this.parseDate(startsAtInput, 'startsAt');
    const endsAt = this.parseDate(endsAtInput, 'endsAt');

    this.validateAppointmentWindow(startsAt, endsAt, now);

    await this.prisma.$transaction(async (tx) => {
      await this.lockOrganizationRoleAssignments(tx, organizationId);

      const existingAssignment = await tx.userRole.findUnique({
        where: {
          userId_roleId: {
            userId: user.id,
            roleId: role.id,
          },
        },
      });

      if (this.hasOverlappingAppointment(existingAssignment, startsAt, endsAt)) {
        throw new ConflictException(
          'This user already has an active Executive appointment.',
        );
      }

      await this.upsertAppointmentInTransaction(
        tx,
        existingAssignment,
        role.id,
        user.id,
        organizationId,
        actorUserId,
        startsAt,
        endsAt,
      );
    });

    return this.findOne(role.id, organizationId);
  }

  private async assignGeneralRole(
    role: Role,
    user: User,
    organizationId: string,
    actorUserId: string,
    startsAtInput?: string,
    endsAtInput?: string,
    authorityReference?: string,
  ) {
    const now = new Date();

    const startsAt = startsAtInput
      ? this.parseDate(startsAtInput, 'startsAt')
      : now;

    const endsAt = endsAtInput ? this.parseDate(endsAtInput, 'endsAt') : null;

    if (endsAt && endsAt <= startsAt) {
      throw new ConflictException('endsAt must be later than startsAt.');
    }

    await this.prisma.$transaction(async (tx) => {
      await this.lockOrganizationRoleAssignments(tx, organizationId);

      const existingAssignment = await tx.userRole.findUnique({
        where: {
          userId_roleId: {
            userId: user.id,
            roleId: role.id,
          },
        },
      });

      if (this.hasOverlappingAppointment(existingAssignment, startsAt, endsAt)) {
        throw new ConflictException('This user already has this role.');
      }

      await this.upsertAppointmentInTransaction(
        tx,
        existingAssignment,
        role.id,
        user.id,
        organizationId,
        actorUserId,
        startsAt,
        endsAt,
        authorityReference,
      );
    });

    return this.findOne(role.id, organizationId);
  }

  private async upsertAppointmentInTransaction(
    tx: Prisma.TransactionClient,
    existingAssignment: UserRole | null,
    roleId: string,
    userId: string,
    organizationId: string,
    actorUserId: string,
    startsAt: Date,
    endsAt: Date | null,
    authorityReference?: string,
  ) {
    let assignment: UserRole;

    if (existingAssignment) {
      assignment = await tx.userRole.update({
        where: {
          id: existingAssignment.id,
        },
        data: {
          startsAt,
          endsAt,
          revokedAt: null,
          assignedAt: new Date(),
          assignedBy: actorUserId,
        },
      });
    } else {
      assignment = await tx.userRole.create({
        data: {
          userId,
          roleId,
          assignedBy: actorUserId,
          startsAt,
          endsAt,
        },
      });
    }

    await tx.auditLog.create({
      data: {
        organizationId,
        actorUserId,
        action: 'ROLE_CHANGE',
        entityType: 'UserRole',
        entityId: assignment.id,
        oldValue: existingAssignment
          ? {
              userId,
              roleId,
              startsAt: existingAssignment.startsAt,
              endsAt: existingAssignment.endsAt,
              revokedAt: existingAssignment.revokedAt,
              action: 'REAPPOINT',
            }
          : undefined,
        newValue: {
          userId,
          roleId,
          startsAt,
          endsAt,
          revokedAt: null,
          ...(authorityReference ? { authorityReference } : {}),
          action: existingAssignment ? 'REAPPOINT' : 'ASSIGN',
        },
      },
    });
  }

  private async requireSystemOwnerAuthorityCustodian(
    actorUserId: string,
    organizationId: string,
  ) {
    const actor = await this.prisma.user.findFirst({
      where: {
        id: actorUserId,
        organizationId,
        status: 'ACTIVE',
      },
      select: { isSystemOwner: true },
    });

    if (actor?.isSystemOwner !== true) {
      throw new ForbiddenException(
        'Only the protected System Owner may administer explicit General Assembly authority assignments.',
      );
    }
  }

  private async requirePrivilegedAppointmentPermission(
    actorUserId: string,
    organizationId: string,
    permissionCode: string,
  ) {
    const now = new Date();
    const actor = await this.prisma.user.findFirst({
      where: {
        id: actorUserId,
        organizationId,
        status: 'ACTIVE',
      },
      select: {
        isSystemOwner: true,
        userRoles: {
          where: {
            revokedAt: null,
            startsAt: { lte: now },
            OR: [{ endsAt: null }, { endsAt: { gt: now } }],
          },
          select: {
            role: {
              select: {
                rolePermissions: {
                  where: { permission: { code: permissionCode } },
                  select: { id: true },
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
        `The ${permissionCode} permission is required for this privileged appointment change.`,
      );
    }
  }

  private async lockOrganizationRoleAssignments(
    tx: Prisma.TransactionClient,
    organizationId: string,
  ) {
    // Serialize capped-role checks per organization on PostgreSQL.
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "Organization"
      WHERE "id" = ${organizationId}
      FOR UPDATE
    `;
  }

  private activeAssignmentWhere(now: Date): Prisma.UserRoleWhereInput {
    return {
      revokedAt: null,
      startsAt: {
        lte: now,
      },
      OR: [
        {
          endsAt: {
            gt: now,
          },
        },
        {
          endsAt: null,
        },
      ],
    };
  }

  private hasOverlappingAppointment(
    assignment: UserRole | null,
    startsAt: Date,
    endsAt: Date | null,
  ) {
    if (!assignment || assignment.revokedAt) {
      return false;
    }

    const startsBeforeRequestedEnd =
      endsAt === null || assignment.startsAt < endsAt;
    const endsAfterRequestedStart =
      assignment.endsAt === null || assignment.endsAt > startsAt;

    return startsBeforeRequestedEnd && endsAfterRequestedStart;
  }

  private isAssignmentActive(assignment: UserRole, now: Date) {
    if (assignment.revokedAt) {
      return false;
    }

    if (assignment.startsAt > now) {
      return false;
    }

    if (assignment.endsAt && assignment.endsAt <= now) {
      return false;
    }

    return true;
  }

  private parseDate(value: string, fieldName: string) {
    const parsed = new Date(value);

    if (Number.isNaN(parsed.getTime())) {
      throw new ConflictException(`${fieldName} must be a valid ISO date.`);
    }

    return parsed;
  }

  private validateAppointmentWindow(startsAt: Date, endsAt: Date, now: Date) {
    if (endsAt <= startsAt) {
      throw new ConflictException('endsAt must be later than startsAt.');
    }

    if (startsAt < now) {
      throw new ConflictException('startsAt cannot be in the past.');
    }
  }
}
