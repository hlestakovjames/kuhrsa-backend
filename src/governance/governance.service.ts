import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PositionAssignmentStatus,
  PositionStatus,
  Prisma,
  TermStatus,
} from '../../generated/prisma/client';

import { PrismaService } from '../prisma/prisma.service';

import { CreatePositionAssignmentDto } from './dto/create-position-assignment.dto';
import { CreatePositionDto } from './dto/create-position.dto';
import { CreateTermDto } from './dto/create-term.dto';
import { UpdatePositionAssignmentDto } from './dto/update-position-assignment.dto';
import { UpdatePositionDto } from './dto/update-position.dto';
import { UpdateTermDto } from './dto/update-term.dto';
import { CreateElectionGovernanceHandoffDto } from './dto/create-election-governance-handoff.dto';
import { CreateAppointmentRecommendationDto } from './dto/create-appointment-recommendation.dto';
import { DecideAppointmentNominationDto } from './dto/decide-appointment-nomination.dto';
import { FormalizeAppointmentDto } from './dto/formalize-appointment.dto';
import { RecordAppointmentOathDto } from './dto/record-appointment-oath.dto';

const PROTECTED_GOVERNANCE_ROLE_CODES = new Set([
  'SYSTEM_OWNER',
  'SUPER_ADMINISTRATOR',
  'ADMINISTRATOR',
]);

const PROTECTED_GOVERNANCE_PERMISSION_CODES = new Set([
  'governance.assignments.create',
  'governance.assignments.update',
  'governance.assignments.activate',
  'governance.assignments.end',
  'governance.assignments.revoke',
  'governance.positions.manage',
  'governance.terms.manage',
  'governance.appointments.recommend',
  'governance.appointments.ga_approve',
  'governance.appointments.formalize',
  'governance.appointments.oath_record',
]);

export type ElectionTallyResult = {
  positionId: string;
  candidates: Array<{ applicationId: string; votes: number }>;
};

export function resolveUniqueElectionWinners(results: unknown): Map<string, string> {
  if (!Array.isArray(results) || results.length === 0) {
    throw new ConflictException({ code: 'TALLY_RESULT_CANDIDATE_DATA_INVALID' });
  }
  const winners = new Map<string, string>();
  const seenApplicationIds = new Set<string>();
  for (const result of results as ElectionTallyResult[]) {
    const positionApplicationIds = new Set<string>();
    if (!result?.positionId || winners.has(result.positionId) ||
        !Array.isArray(result.candidates) || result.candidates.length === 0 ||
        result.candidates.some((candidate) => {
          if (!candidate?.applicationId || seenApplicationIds.has(candidate.applicationId) ||
              positionApplicationIds.has(candidate.applicationId) ||
              !Number.isInteger(candidate.votes) || candidate.votes < 0) return true;
          positionApplicationIds.add(candidate.applicationId);
          return false;
        })) {
      throw new ConflictException({ code: 'TALLY_RESULT_CANDIDATE_DATA_INVALID' });
    }
    positionApplicationIds.forEach((id) => seenApplicationIds.add(id));
    const highest = Math.max(...result.candidates.map((candidate) => candidate.votes));
    const leaders = result.candidates.filter((candidate) => candidate.votes === highest);
    if (leaders.length !== 1) {
      throw new ConflictException({
        code: 'TIED_POSITION_REQUIRES_DOCUMENTED_IEC_RESOLUTION',
        positionId: result.positionId,
      });
    }
    winners.set(result.positionId, leaders[0].applicationId);
  }
  return winners;
}

function isSafeGovernanceRolePermission(code: unknown): code is string {
  return (
    typeof code === 'string' &&
    !code.startsWith('users.') &&
    !code.startsWith('system.') &&
    !PROTECTED_GOVERNANCE_PERMISSION_CODES.has(code)
  );
}

@Injectable()
export class GovernanceService {
  constructor(private readonly prisma: PrismaService) {}

  async findMyGovernance(userId: string, organizationId: string) {
    const now = new Date();

    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        organizationId,
        status: 'ACTIVE',
      },
      select: {
        id: true,
        organizationId: true,
        firstName: true,
        lastName: true,
        email: true,

        member: {
          select: {
            id: true,
            memberNumber: true,
            registrationNumber: true,
            admissionNumber: true,
            category: true,
            yearOfStudy: true,
            graduationYear: true,
            programme: true,
            faculty: true,
            department: true,
            status: true,

            positionAssignments: {
              where: {
                status: PositionAssignmentStatus.ACTIVE,
                startsAt: {
                  lte: now,
                },
                endsAt: {
                  gt: now,
                },
                position: {
                  status: PositionStatus.ACTIVE,
                  operationallyEnabled: true,
                },
                term: {
                  status: TermStatus.ACTIVE,
                  startsAt: {
                    lte: now,
                  },
                  endsAt: {
                    gt: now,
                  },
                },
              },
              orderBy: [
                {
                  startsAt: 'desc',
                },
                {
                  createdAt: 'desc',
                },
              ],
              select: {
                id: true,
                status: true,
                startsAt: true,
                endsAt: true,
                assignedAt: true,
                endedAt: true,
                revokedAt: true,
                notes: true,

                position: {
                  select: {
                    id: true,
                    code: true,
                    name: true,
                    description: true,
                    status: true,
                    isExecutive: true,
                  },
                },

                term: {
                  select: {
                    id: true,
                    code: true,
                    name: true,
                    status: true,
                    startsAt: true,
                    endsAt: true,
                  },
                },

                roles: {
                  select: {
                    role: {
                      select: {
                        id: true,
                        code: true,
                        name: true,
                        description: true,
                        rolePermissions: {
                          select: {
                            permission: {
                              select: {
                                code: true,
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
          },
        },

        userRoles: {
          where: {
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
          },
          select: {
            id: true,
            startsAt: true,
            endsAt: true,

            role: {
              select: {
                id: true,
                code: true,
                name: true,
                isSystemRole: true,
                rolePermissions: {
                  select: {
                    permission: {
                      select: {
                        code: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('Authenticated user was not found.');
    }

    const assignments = user.member?.positionAssignments ?? [];

    const effectiveRoles = new Map<
      string,
      {
        id: string;
        code: string;
        name: string;
        startsAt: Date;
        endsAt: Date | null;
      }
    >();

    for (const userRole of user.userRoles) {
      effectiveRoles.set(userRole.role.id, {
        id: userRole.role.id,
        code: userRole.role.code,
        name: userRole.role.name,
        startsAt: userRole.startsAt,
        endsAt: userRole.endsAt,
      });
    }

    for (const assignment of assignments) {
      for (const assignmentRole of assignment.roles) {
        const role = assignmentRole.role;

        // Governance appointments must never surface administrative roles,
        // even if a role was changed after the appointment was created.
        if (
          PROTECTED_GOVERNANCE_ROLE_CODES.has(role.code) ||
          effectiveRoles.has(role.id)
        ) {
          continue;
        }

        effectiveRoles.set(role.id, {
          id: role.id,
          code: role.code,
          name: role.name,
          startsAt: assignment.startsAt,
          endsAt: assignment.endsAt,
        });
      }
    }

    const effectivePermissions = new Set<string>();

    for (const userRole of user.userRoles) {
      for (const rolePermission of userRole.role.rolePermissions) {
        const code = rolePermission.permission?.code;

        // Preserve protected permissions only for genuine seeded system
        // roles. Legacy custom-role grants are filtered just like they are
        // when the authenticated user is loaded by UsersService.
        if (
          code &&
          (userRole.role.isSystemRole ||
            isSafeGovernanceRolePermission(code))
        ) {
          effectivePermissions.add(code);
        }
      }
    }

    for (const assignment of assignments) {
      for (const assignmentRole of assignment.roles) {
        const role = assignmentRole.role;

        if (PROTECTED_GOVERNANCE_ROLE_CODES.has(role.code)) {
          continue;
        }

        for (const rolePermission of role.rolePermissions) {
          const code = rolePermission.permission?.code;

          if (isSafeGovernanceRolePermission(code)) {
            effectivePermissions.add(code);
          }
        }
      }
    }

    return {
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
      },

      member: user.member
        ? {
            id: user.member.id,
            memberNumber: user.member.memberNumber,
            registrationNumber: user.member.registrationNumber,
            admissionNumber: user.member.admissionNumber,
            category: user.member.category,
            yearOfStudy: user.member.yearOfStudy,
            graduationYear: user.member.graduationYear,
            programme: user.member.programme,
            faculty: user.member.faculty,
            department: user.member.department,
            status: user.member.status,
          }
        : null,

      governance: {
        hasActiveAssignment: assignments.length > 0,

        assignments: assignments.map((assignment) => ({
          id: assignment.id,
          status: assignment.status,
          startsAt: assignment.startsAt,
          endsAt: assignment.endsAt,
          assignedAt: assignment.assignedAt,
          endedAt: assignment.endedAt,
          revokedAt: assignment.revokedAt,
          notes: assignment.notes,
          position: assignment.position,
          term: assignment.term,
          roles: assignment.roles.map(({ role }) => ({
            id: role.id,
            code: role.code,
            name: role.name,
            description: role.description,
          })),
        })),
      },

      access: {
        roles: Array.from(effectiveRoles.values()),
        permissions: Array.from(effectivePermissions).sort(),
      },
    };
  }

  // ---------------------------------------------------------------------------
  // POSITIONS
  // ---------------------------------------------------------------------------

  async findAllPositions(organizationId: string) {
    // The operational catalogue excludes retired offices; historical assignments
    // remain accessible through their assignment records and position detail.
    return this.prisma.position.findMany({
      where: {
        organizationId,
        status: PositionStatus.ACTIVE,
        operationallyEnabled: true,
      },
      orderBy: [
        {
          isExecutive: 'desc',
        },
        {
          name: 'asc',
        },
      ],
    });
  }

  async findOnePosition(id: string, organizationId: string) {
    const position = await this.prisma.position.findFirst({
      where: {
        id,
        organizationId,
      },
      include: {
        assignments: {
          orderBy: {
            startsAt: 'desc',
          },
          select: {
            id: true,
            memberId: true,
            termId: true,
            status: true,
            startsAt: true,
            endsAt: true,
            assignedAt: true,
            endedAt: true,
            revokedAt: true,
          },
        },
      },
    });

    if (!position) {
      throw new NotFoundException('Governance position not found.');
    }

    return position;
  }

  async createPosition(
    organizationId: string,
    actorUserId: string,
    dto: CreatePositionDto,
  ) {
    const name = dto.name.trim();
    const code = dto.code.trim().toUpperCase();
    const description = dto.description?.trim() || null;
    const isExecutive = dto.isExecutive ?? true;

    const existingPosition = await this.prisma.position.findUnique({
      where: {
        organizationId_code: {
          organizationId,
          code,
        },
      },
    });

    if (existingPosition) {
      throw new ConflictException({
        code: 'POSITION_CODE_IN_USE',
        message:
          'A governance position with this code already exists in this organization.',
      });
    }

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const position = await tx.position.create({
        data: {
          organizationId,
          name,
          code,
          description,
          isExecutive,
          status: PositionStatus.INACTIVE,
          operationallyEnabled: false,
          constitutionalBasis: 'UNVERIFIED',
          selectionMethod: 'UNCLASSIFIED',
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'CREATE',
          entityType: 'Position',
          entityId: position.id,
          newValue: {
            name: position.name,
            code: position.code,
            description: position.description,
            isExecutive: position.isExecutive,
            status: position.status,
          },
        },
      });

      return position;
    });
  }

  async updatePosition(
    id: string,
    organizationId: string,
    actorUserId: string,
    dto: UpdatePositionDto,
  ) {
    const existingPosition = await this.prisma.position.findFirst({
      where: {
        id,
        organizationId,
      },
    });

    if (!existingPosition) {
      throw new NotFoundException('Governance position not found.');
    }

    const data: Prisma.PositionUpdateInput = {};

    // The name/code of a constitutionally classified office are not ordinary
    // administrative settings. Preserve the office identity; constitutional
    // amendments or authorised establishment changes require a separate process.
    if (
      existingPosition.constitutionalBasis !== 'UNVERIFIED' &&
      ((dto.name !== undefined && dto.name.trim() !== existingPosition.name) ||
       (dto.code !== undefined && dto.code.trim().toUpperCase() !== existingPosition.code))
    ) {
      throw new ConflictException({
        code: 'CONSTITUTIONALLY_CLASSIFIED_POSITION_IDENTITY_LOCKED',
        message: 'The identity of a constitutionally classified office cannot be changed through ordinary position administration.',
      });
    }

    if (dto.name !== undefined) {
      data.name = dto.name.trim();
    }

    if (dto.code !== undefined) {
      const code = dto.code.trim().toUpperCase();

      if (code !== existingPosition.code) {
        const duplicate = await this.prisma.position.findUnique({
          where: {
            organizationId_code: {
              organizationId,
              code,
            },
          },
        });

        if (duplicate && duplicate.id !== id) {
          throw new ConflictException({
            code: 'POSITION_CODE_IN_USE',
            message:
              'A governance position with this code already exists in this organization.',
          });
        }
      }

      data.code = code;
    }

    if (dto.description !== undefined) {
      data.description = dto.description.trim() || null;
    }

    if (dto.isExecutive !== undefined) {
      data.isExecutive = dto.isExecutive;
    }

    if (dto.status !== undefined) {
      data.status = dto.status;
    }

    if (Object.keys(data).length === 0) {
      return existingPosition;
    }

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const updatedPosition = await tx.position.update({
        where: {
          id,
        },
        data,
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'Position',
          entityId: updatedPosition.id,
          oldValue: {
            name: existingPosition.name,
            code: existingPosition.code,
            description: existingPosition.description,
            isExecutive: existingPosition.isExecutive,
            status: existingPosition.status,
          },
          newValue: {
            name: updatedPosition.name,
            code: updatedPosition.code,
            description: updatedPosition.description,
            isExecutive: updatedPosition.isExecutive,
            status: updatedPosition.status,
          },
        },
      });

      return updatedPosition;
    });
  }

  // ---------------------------------------------------------------------------
  // TERMS
  // ---------------------------------------------------------------------------

  async findAllTerms(organizationId: string) {
    return this.prisma.term.findMany({
      where: {
        organizationId,
      },
      orderBy: [
        {
          startsAt: 'desc',
        },
        {
          name: 'asc',
        },
      ],
    });
  }

  async findOneTerm(id: string, organizationId: string) {
    const term = await this.prisma.term.findFirst({
      where: {
        id,
        organizationId,
      },
      include: {
        assignments: {
          orderBy: {
            startsAt: 'desc',
          },
          select: {
            id: true,
            memberId: true,
            positionId: true,
            status: true,
            startsAt: true,
            endsAt: true,
            assignedAt: true,
            endedAt: true,
            revokedAt: true,
          },
        },
      },
    });

    if (!term) {
      throw new NotFoundException('Leadership term not found.');
    }

    return term;
  }

  async createTerm(
    organizationId: string,
    actorUserId: string,
    dto: CreateTermDto,
  ) {
    const name = dto.name.trim();
    const code = dto.code.trim().toUpperCase();
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);

    if (endsAt <= startsAt) {
      throw new ConflictException({
        code: 'INVALID_TERM_RANGE',
        message: 'Term end date must be after the term start date.',
      });
    }

    const existingTerm = await this.prisma.term.findUnique({
      where: {
        organizationId_code: {
          organizationId,
          code,
        },
      },
    });

    if (existingTerm) {
      throw new ConflictException({
        code: 'TERM_CODE_IN_USE',
        message:
          'A leadership term with this code already exists in this organization.',
      });
    }

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const term = await tx.term.create({
        data: {
          organizationId,
          name,
          code,
          startsAt,
          endsAt,
          status: TermStatus.DRAFT,
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'CREATE',
          entityType: 'Term',
          entityId: term.id,
          newValue: {
            name: term.name,
            code: term.code,
            startsAt: term.startsAt.toISOString(),
            endsAt: term.endsAt.toISOString(),
            status: term.status,
          },
        },
      });

      return term;
    });
  }

  async updateTerm(
    id: string,
    organizationId: string,
    actorUserId: string,
    dto: UpdateTermDto,
  ) {
    const existingTerm = await this.prisma.term.findFirst({
      where: {
        id,
        organizationId,
      },
    });

    if (!existingTerm) {
      throw new NotFoundException('Leadership term not found.');
    }

    const data: Prisma.TermUpdateInput = {};

    if (dto.name !== undefined) {
      data.name = dto.name.trim();
    }

    if (dto.code !== undefined) {
      const code = dto.code.trim().toUpperCase();

      if (code !== existingTerm.code) {
        const duplicate = await this.prisma.term.findUnique({
          where: {
            organizationId_code: {
              organizationId,
              code,
            },
          },
        });

        if (duplicate && duplicate.id !== id) {
          throw new ConflictException({
            code: 'TERM_CODE_IN_USE',
            message:
              'A leadership term with this code already exists in this organization.',
          });
        }
      }

      data.code = code;
    }

    const nextStartsAt =
      dto.startsAt !== undefined
        ? new Date(dto.startsAt)
        : existingTerm.startsAt;

    const nextEndsAt =
      dto.endsAt !== undefined ? new Date(dto.endsAt) : existingTerm.endsAt;

    if (dto.startsAt !== undefined || dto.endsAt !== undefined) {
      if (nextEndsAt <= nextStartsAt) {
        throw new ConflictException({
          code: 'INVALID_TERM_RANGE',
          message: 'Term end date must be after the term start date.',
        });
      }

      if (dto.startsAt !== undefined) {
        data.startsAt = nextStartsAt;
      }

      if (dto.endsAt !== undefined) {
        data.endsAt = nextEndsAt;
      }
    }

    if (dto.status !== undefined) {
      data.status = dto.status;
    }

    if (Object.keys(data).length === 0) {
      return existingTerm;
    }

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const updatedTerm = await tx.term.update({
        where: {
          id,
        },
        data,
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'Term',
          entityId: updatedTerm.id,
          oldValue: {
            name: existingTerm.name,
            code: existingTerm.code,
            startsAt: existingTerm.startsAt.toISOString(),
            endsAt: existingTerm.endsAt.toISOString(),
            status: existingTerm.status,
          },
          newValue: {
            name: updatedTerm.name,
            code: updatedTerm.code,
            startsAt: updatedTerm.startsAt.toISOString(),
            endsAt: updatedTerm.endsAt.toISOString(),
            status: updatedTerm.status,
          },
        },
      });

      return updatedTerm;
    });
  }

  // ---------------------------------------------------------------------------
  // POSITION ASSIGNMENTS
  // ---------------------------------------------------------------------------

  async findAllAssignments(organizationId: string) {
    return this.prisma.positionAssignment.findMany({
      where: {
        organizationId,
      },
      orderBy: [
        {
          startsAt: 'desc',
        },
        {
          assignedAt: 'desc',
        },
      ],
      include: {
        member: {
          select: {
            id: true,
            memberNumber: true,
            user: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
            email: true,
            phone: true,
          },
        },
        position: {
          select: {
            id: true,
            name: true,
            code: true,
            isExecutive: true,
            status: true,
          },
        },
        term: {
          select: {
            id: true,
            name: true,
            code: true,
            startsAt: true,
            endsAt: true,
            status: true,
          },
        },
        roles: {
          include: {
            role: {
              select: {
                id: true,
                name: true,
                code: true,
              },
            },
          },
        },
      },
    });
  }

  async findOneAssignment(id: string, organizationId: string) {
    const assignment = await this.prisma.positionAssignment.findFirst({
      where: {
        id,
        organizationId,
      },
      include: {
        member: {
          select: {
            id: true,
            memberNumber: true,
            user: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
            email: true,
            phone: true,
          },
        },
        position: true,
        term: true,
        roles: {
          include: {
            role: {
              select: {
                id: true,
                name: true,
                code: true,
                description: true,
              },
            },
          },
        },
      },
    });

    if (!assignment) {
      throw new NotFoundException('Position assignment not found.');
    }

    return assignment;
  }

  async createPositionAssignment(
    organizationId: string,
    actorUserId: string,
    dto: CreatePositionAssignmentDto,
  ) {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);

    if (endsAt <= startsAt) {
      throw new ConflictException({
        code: 'INVALID_ASSIGNMENT_RANGE',
        message: 'Assignment end date must be after the assignment start date.',
      });
    }

    const [member, position, term] = await Promise.all([
      this.prisma.member.findFirst({
        where: {
          id: dto.memberId,
          organizationId,
        },
        select: {
          id: true,
          memberNumber: true,
          user: {
            select: {
              firstName: true,
              lastName: true,
            },
          },
        },
      }),
      this.prisma.position.findFirst({
        where: {
          id: dto.positionId,
          organizationId,
        },
      }),
      this.prisma.term.findFirst({
        where: {
          id: dto.termId,
          organizationId,
        },
      }),
    ]);

    if (!member) {
      throw new NotFoundException('KUHRSA member not found.');
    }

    if (!position) {
      throw new NotFoundException('Governance position not found.');
    }

    if (!term) {
      throw new NotFoundException('Leadership term not found.');
    }

    if (position.selectionMethod === 'APPOINTED') {
      throw new ConflictException({ code: 'APPOINTMENT_WORKFLOW_REQUIRED', message: 'Appointed offices must use the Executive Board recommendation and General Assembly approval workflow.' });
    }

    if (position.status !== PositionStatus.ACTIVE) {
      throw new ConflictException({
        code: 'POSITION_NOT_ACTIVE',
        message: 'Only an active governance position can receive assignments.',
      });
    }

    if (
      term.status === TermStatus.COMPLETED ||
      term.status === TermStatus.CANCELLED
    ) {
      throw new ConflictException({
        code: 'TERM_NOT_ASSIGNABLE',
        message:
          'A completed or cancelled leadership term cannot receive new assignments.',
      });
    }

    if (startsAt < term.startsAt || endsAt > term.endsAt) {
      throw new ConflictException({
        code: 'ASSIGNMENT_OUTSIDE_TERM',
        message: 'The assignment dates must fall within the leadership term.',
      });
    }

    const roleIds = [...new Set(dto.roleIds ?? [])];

    if (roleIds.length > 0) {
      await this.validatePositionAssignmentRoles(organizationId, roleIds);
    }

    const conflictingPositionAssignment =
      await this.prisma.positionAssignment.findFirst({
        where: {
          organizationId,
          positionId: dto.positionId,
          termId: dto.termId,
          status: {
            in: [
              PositionAssignmentStatus.PENDING,
              PositionAssignmentStatus.ACTIVE,
            ],
          },
          startsAt: {
            lt: endsAt,
          },
          endsAt: {
            gt: startsAt,
          },
        },
      });

    if (conflictingPositionAssignment) {
      throw new ConflictException({
        code: 'POSITION_ALREADY_ASSIGNED',
        message:
          'This position already has a pending or active assignment during the selected period.',
      });
    }

    if (position.isExecutive) {
      const conflictingMemberAssignment =
        await this.prisma.positionAssignment.findFirst({
          where: {
            organizationId,
            memberId: dto.memberId,
            termId: dto.termId,
            status: {
              in: [
                PositionAssignmentStatus.PENDING,
                PositionAssignmentStatus.ACTIVE,
              ],
            },
            position: {
              isExecutive: true,
            },
            startsAt: {
              lt: endsAt,
            },
            endsAt: {
              gt: startsAt,
            },
          },
        });

      if (conflictingMemberAssignment) {
        throw new ConflictException({
          code: 'MEMBER_ALREADY_ASSIGNED',
          message:
            'This member already has a pending or active executive position during the selected period.',
        });
      }
    }

    const notes = dto.notes?.trim() || null;

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const assignment = await tx.positionAssignment.create({
        data: {
          organizationId,
          memberId: dto.memberId,
          positionId: dto.positionId,
          termId: dto.termId,
          status: PositionAssignmentStatus.PENDING,
          startsAt,
          endsAt,
          assignedBy: actorUserId,
          notes,
          roles:
            roleIds.length > 0
              ? {
                  create: roleIds.map((roleId) => ({
                    roleId,
                    assignedBy: actorUserId,
                  })),
                }
              : undefined,
        },
        include: {
          member: {
            select: {
              id: true,
              memberNumber: true,
              user: {
                select: {
                  firstName: true,
                  lastName: true,
                },
              },
            },
          },
          position: {
            select: {
              id: true,
              name: true,
              code: true,
            },
          },
          term: {
            select: {
              id: true,
              name: true,
              code: true,
            },
          },
          roles: {
            include: {
              role: {
                select: {
                  id: true,
                  name: true,
                  code: true,
                },
              },
            },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'CREATE',
          entityType: 'PositionAssignment',
          entityId: assignment.id,
          newValue: {
            memberId: assignment.memberId,
            positionId: assignment.positionId,
            termId: assignment.termId,
            status: assignment.status,
            startsAt: assignment.startsAt.toISOString(),
            endsAt: assignment.endsAt.toISOString(),
            roleIds,
            notes: assignment.notes,
          },
        },
      });

      return assignment;
    });
  }



  // ---------------------------------------------------------------------------
  // APPOINTED OFFICER NOMINATIONS — Executive Board recommendation, GA decision,
  // administrative formal appointment, then oath before activation.
  // ---------------------------------------------------------------------------

  async lookupAppointmentMember(organizationId: string, memberNumber: string) {
    const member = await this.prisma.member.findFirst({
      where: { organizationId, memberNumber: memberNumber.trim(), category: 'STUDENT' },
      select: { id: true, memberNumber: true, category: true, constitutionalCategory: true, status: true, yearOfStudy: true, goodStandingStatus: true, financialStatus: true, disciplinaryStatus: true },
    });
    if (!member) throw new NotFoundException('Student member not found.');
    return member;
  }

  async listAppointmentNominations(organizationId: string) {
    return this.prisma.appointmentNomination.findMany({
      where: { organizationId },
      orderBy: [{ recommendedAt: 'desc' }, { createdAt: 'desc' }],
      include: {
        member: { select: { id: true, memberNumber: true, category: true, yearOfStudy: true, user: { select: { firstName: true, lastName: true } } } },
        position: { select: { id: true, code: true, name: true, selectionMethod: true, status: true } },
        term: { select: { id: true, code: true, name: true, startsAt: true, endsAt: true, status: true } },
        assignment: { select: { id: true, status: true, startsAt: true, endsAt: true } },
      },
    });
  }

  async recommendAppointment(organizationId: string, actorUserId: string, dto: CreateAppointmentRecommendationDto) {
    const [member, position, term] = await Promise.all([
      this.prisma.member.findFirst({ where: { id: dto.memberId, organizationId }, select: {
        id: true, memberNumber: true, category: true, constitutionalCategory: true,
        status: true, goodStandingStatus: true, financialStatus: true,
        disciplinaryStatus: true, yearOfStudy: true,
      } }),
      this.prisma.position.findFirst({ where: { id: dto.positionId, organizationId } }),
      this.prisma.term.findFirst({ where: { id: dto.termId, organizationId } }),
    ]);
    if (!member) throw new NotFoundException('KUHRSA member not found.');
    if (!position) throw new NotFoundException('Governance position not found.');
    if (!term) throw new NotFoundException('Leadership term not found.');

    const appointedCodes = new Set([
      'LEGAL_REPRESENTATIVE_YEAR_1', 'LEGAL_REPRESENTATIVE_YEAR_2',
      'LEGAL_REPRESENTATIVE_YEAR_3', 'LEGAL_REPRESENTATIVE_YEAR_4', 'ICT_MANAGER',
    ]);
    if (!appointedCodes.has(position.code) || position.selectionMethod !== 'APPOINTED' || position.status !== PositionStatus.ACTIVE) {
      throw new ConflictException({ code: 'POSITION_NOT_APPOINTED', message: 'Only an active, approved appointed office can use this workflow.' });
    }
    if (member.category !== 'STUDENT' || member.constitutionalCategory !== 'ORDINARY' ||
        member.status !== 'ACTIVE' || member.goodStandingStatus !== 'GOOD_STANDING' ||
        member.financialStatus !== 'PAID' || member.disciplinaryStatus !== 'CLEAR') {
      throw new ConflictException({ code: 'APPOINTMENT_CANDIDATE_INELIGIBLE', message: 'The nominee must be an active Ordinary Student Member in good standing, financially compliant and free of a current disciplinary sanction.' });
    }
    const yearByPosition: Record<string, number> = {
      LEGAL_REPRESENTATIVE_YEAR_1: 1, LEGAL_REPRESENTATIVE_YEAR_2: 2,
      LEGAL_REPRESENTATIVE_YEAR_3: 3, LEGAL_REPRESENTATIVE_YEAR_4: 4,
    };
    const requiredYear = yearByPosition[position.code];
    if (position.code === 'ICT_MANAGER' && !dto.competenceEvidenceReference?.trim()) {
      throw new ConflictException({ code: 'ICT_COMPETENCE_EVIDENCE_REQUIRED', message: 'The Executive Board must record evidence of the ICT Manager nominee\'s practical ICT competence.' });
    }
    if (requiredYear && member.yearOfStudy !== requiredYear) {
      throw new ConflictException({ code: 'LEGAL_REPRESENTATIVE_YEAR_MISMATCH', message: 'A Legal Representative must be a current student in the specific year represented.' });
    }
    if (term.status !== TermStatus.ACTIVE) {
      throw new ConflictException({ code: 'APPOINTMENT_TERM_NOT_ACTIVE', message: 'Appointed officers must serve within the current active Executive Board term.' });
    }
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    if (endsAt.getTime() !== term.endsAt.getTime() || startsAt < term.startsAt || startsAt >= endsAt) {
      throw new ConflictException({ code: 'APPOINTMENT_MUST_END_WITH_EXECUTIVE_TERM', message: 'The appointment must end with the current Executive Board term.' });
    }
    const existing = await this.prisma.appointmentNomination.findFirst({
      where: { organizationId, positionId: position.id, termId: term.id, status: { in: ['RECOMMENDED','GA_APPROVED','APPOINTED','OATH_COMPLETED'] } },
    });
    if (existing) throw new ConflictException({ code: 'POSITION_HAS_PENDING_OR_FILLED_NOMINATION', message: 'This appointed office already has a live nomination or appointment for the selected term.' });

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const nomination = await tx.appointmentNomination.create({ data: {
        organizationId, memberId: member.id, positionId: position.id, termId: term.id,
        startsAt, endsAt, executiveBoardResolutionReference: dto.executiveBoardResolutionReference.trim(),
        competenceEvidenceReference: dto.competenceEvidenceReference?.trim() || null,
        diversityConsiderationNote: dto.diversityConsiderationNote?.trim() || null,
        recommendedByUserId: actorUserId, notes: dto.notes?.trim() || null,
      } });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'CREATE', entityType: 'AppointmentNomination', entityId: nomination.id,
        newValue: { memberId: member.id, positionId: position.id, termId: term.id, status: nomination.status, executiveBoardResolutionReference: nomination.executiveBoardResolutionReference, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() },
      } });
      return nomination;
    });
  }

  async decideAppointmentNomination(id: string, organizationId: string, actorUserId: string, dto: DecideAppointmentNominationDto) {
    const nomination = await this.prisma.appointmentNomination.findFirst({ where: { id, organizationId }, include: { position: true } });
    if (!nomination) throw new NotFoundException('Appointment nomination not found.');
    if (nomination.status !== 'RECOMMENDED') throw new ConflictException({ code: 'NOMINATION_NOT_AWAITING_GA', message: 'Only a recommended nomination can receive a General Assembly decision.' });
    if (nomination.recommendedByUserId === actorUserId) throw new ForbiddenException({ code: 'GA_DECISION_ACTOR_MUST_BE_INDEPENDENT', message: 'The General Assembly decision must be recorded by an actor other than the Executive Board recommender.' });
    if (!dto.approved && !dto.rejectionReason?.trim()) throw new ConflictException({ code: 'REJECTION_REASON_REQUIRED', message: 'A reason must be recorded when a nomination is rejected.' });

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const resolutionDate = new Date(dto.resolutionDate);
      const establishesOffice = dto.approved && dto.establishesOffice === true;
      const updated = await tx.appointmentNomination.update({ where: { id }, data: {
        status: dto.approved ? 'GA_APPROVED' : 'GA_REJECTED',
        gaResolutionReference: dto.resolutionReference.trim(),
        gaResolutionDate: resolutionDate,
        gaApprovedByUserId: actorUserId,
        gaDecisionAt: new Date(),
        rejectionReason: dto.approved ? null : dto.rejectionReason!.trim(),
      } });
      if (establishesOffice) {
        if (nomination.position.constitutionalBasis !== 'GA_ESTABLISHMENT_REQUIRED') {
          throw new ConflictException({ code: 'POSITION_NOT_AWAITING_GA_ESTABLISHMENT', message: 'This office is not classified as requiring General Assembly establishment evidence.' });
        }
        const establishedPosition = await tx.position.update({ where: { id: nomination.positionId }, data: {
          establishmentResolutionReference: dto.resolutionReference.trim(),
          establishmentResolutionDate: resolutionDate,
        } });
        await tx.auditLog.create({ data: {
          organizationId, actorUserId, action: 'UPDATE', entityType: 'Position', entityId: nomination.positionId,
          oldValue: { establishmentResolutionReference: nomination.position.establishmentResolutionReference, establishmentResolutionDate: nomination.position.establishmentResolutionDate?.toISOString() ?? null },
          newValue: { establishmentResolutionReference: establishedPosition.establishmentResolutionReference, establishmentResolutionDate: establishedPosition.establishmentResolutionDate?.toISOString() ?? null, source: 'GENERAL_ASSEMBLY_APPOINTMENT_RESOLUTION' },
        } });
      }
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: dto.approved ? 'APPROVE' : 'REJECT',
        entityType: 'AppointmentNomination', entityId: id,
        oldValue: { status: nomination.status },
        newValue: { status: updated.status, resolutionReference: updated.gaResolutionReference, resolutionDate: updated.gaResolutionDate?.toISOString(), establishesOffice, rejectionReason: updated.rejectionReason },
      } });
      return updated;
    });
  }

  async formalizeAppointment(id: string, organizationId: string, actorUserId: string, dto: FormalizeAppointmentDto) {
    const nomination = await this.prisma.appointmentNomination.findFirst({
      where: { id, organizationId },
      include: { position: true, term: true, member: true },
    });
    if (!nomination) throw new NotFoundException('Appointment nomination not found.');
    if (nomination.status !== 'GA_APPROVED' || !nomination.gaResolutionReference) {
      throw new ConflictException({ code: 'GENERAL_ASSEMBLY_APPROVAL_REQUIRED', message: 'Admin may only formally appoint a nominee after recorded General Assembly approval.' });
    }
    if (nomination.member.category !== 'STUDENT' || nomination.member.constitutionalCategory !== 'ORDINARY' ||
        nomination.member.status !== 'ACTIVE' || nomination.member.goodStandingStatus !== 'GOOD_STANDING' ||
        nomination.member.financialStatus !== 'PAID' || nomination.member.disciplinaryStatus !== 'CLEAR') {
      throw new ConflictException({ code: 'APPOINTMENT_CANDIDATE_NO_LONGER_ELIGIBLE', message: 'The nominee no longer satisfies the approved active Ordinary Student Member and good-standing requirements.' });
    }
    const yearByPosition: Record<string, number> = {
      LEGAL_REPRESENTATIVE_YEAR_1: 1, LEGAL_REPRESENTATIVE_YEAR_2: 2,
      LEGAL_REPRESENTATIVE_YEAR_3: 3, LEGAL_REPRESENTATIVE_YEAR_4: 4,
    };
    if (yearByPosition[nomination.position.code] && nomination.member.yearOfStudy !== yearByPosition[nomination.position.code]) {
      throw new ConflictException({ code: 'LEGAL_REPRESENTATIVE_YEAR_MISMATCH', message: 'The nominee must still be in the specific academic year represented at formal appointment.' });
    }
    if (nomination.position.code === 'ICT_MANAGER' && !nomination.competenceEvidenceReference) {
      throw new ConflictException({ code: 'ICT_COMPETENCE_EVIDENCE_REQUIRED', message: 'ICT competence evidence is required before formal appointment.' });
    }
    // These five appointed offices are confirmed operational KUHRSA positions.
    // Their operational establishment is not conditional on being expressly named
    // in the Constitution or on a separate GA office-creation resolution. The GA
    // still approves each nominee; Admin then formalises that approved appointment.
    const confirmedAppointedOfficeCodes = new Set([
      'LEGAL_REPRESENTATIVE_YEAR_1',
      'LEGAL_REPRESENTATIVE_YEAR_2',
      'LEGAL_REPRESENTATIVE_YEAR_3',
      'LEGAL_REPRESENTATIVE_YEAR_4',
      'ICT_MANAGER',
    ]);
    if (confirmedAppointedOfficeCodes.has(nomination.position.code)) {
      if (dto.constitutionalAuthorityReference.trim() !== nomination.gaResolutionReference) {
        throw new ConflictException({ code: 'APPOINTMENT_AUTHORITY_REFERENCE_MISMATCH', message: 'The appointment authority reference must match the General Assembly resolution approving this nominee.' });
      }
    } else {
      if (nomination.position.constitutionalBasis !== 'GA_ESTABLISHMENT_REQUIRED' ||
          !nomination.position.establishmentResolutionReference ||
          !nomination.position.establishmentResolutionDate) {
        throw new ConflictException({ code: 'OFFICE_ESTABLISHMENT_RESOLUTION_REQUIRED', message: 'The General Assembly must have an explicit recorded resolution establishing this appointed office before formal appointment.' });
      }
      if (dto.constitutionalAuthorityReference.trim() !== nomination.position.establishmentResolutionReference) {
        throw new ConflictException({ code: 'OFFICE_ESTABLISHMENT_REFERENCE_MISMATCH', message: 'The constitutional authority reference must match the recorded General Assembly office-establishment resolution.' });
      }
    }
    if (nomination.term.status !== TermStatus.ACTIVE || nomination.endsAt.getTime() !== nomination.term.endsAt.getTime()) {
      throw new ConflictException({ code: 'APPOINTMENT_TERM_INVALID', message: 'The appointment must remain within the current Executive Board term.' });
    }
    const roleIds = [...new Set(dto.roleIds ?? [])];
    if (roleIds.length > 0) await this.validatePositionAssignmentRoles(organizationId, roleIds);
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const assignment = await tx.positionAssignment.create({ data: {
        organizationId, memberId: nomination.memberId, positionId: nomination.positionId, termId: nomination.termId,
        appointmentNominationId: nomination.id, status: PositionAssignmentStatus.PENDING,
        // A zero-length pending interval prevents the assignment from becoming effective before oath.
        // The actual start is set atomically when the oath is recorded.
        startsAt: nomination.endsAt, endsAt: nomination.endsAt, assignedBy: actorUserId,
        notes: 'Formal appointment following General Assembly approval. Awaiting constitutional oath and activation.',
        roles: roleIds.length > 0 ? { create: roleIds.map((roleId) => ({ roleId, assignedBy: actorUserId })) } : undefined,
      } });
      const updated = await tx.appointmentNomination.update({ where: { id }, data: {
        status: 'APPOINTED', constitutionalAuthorityReference: dto.constitutionalAuthorityReference.trim(),
        appointmentLetterReference: dto.appointmentLetterReference.trim(),
        appointedByUserId: actorUserId, appointedAt: new Date(),
      } });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'APPROVE', entityType: 'AppointmentNomination', entityId: id,
        oldValue: { status: nomination.status },
        newValue: { status: updated.status, assignmentId: assignment.id, constitutionalAuthorityReference: updated.constitutionalAuthorityReference, appointmentLetterReference: updated.appointmentLetterReference },
      } });
      return { nomination: updated, assignment };
    });
  }

  async recordAppointmentOath(id: string, organizationId: string, actorUserId: string, dto: RecordAppointmentOathDto) {
    const nomination = await this.prisma.appointmentNomination.findFirst({
      where: { id, organizationId }, include: { assignment: true, term: true },
    });
    if (!nomination) throw new NotFoundException('Appointment nomination not found.');
    if (nomination.status !== 'APPOINTED' || !nomination.assignment) throw new ConflictException({ code: 'FORMAL_APPOINTMENT_REQUIRED', message: 'A formal appointment must exist before oath evidence can be recorded.' });
    const oathCompletedAt = new Date();
    if (nomination.term.status !== TermStatus.ACTIVE || oathCompletedAt >= nomination.endsAt ||
        oathCompletedAt >= nomination.term.endsAt) {
      throw new ConflictException({ code: 'APPOINTMENT_TERM_ENDED_BEFORE_OATH', message: 'The oath must be completed before the current Executive Board term ends; an appointment cannot take effect after the term.' });
    }
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const positionConflict = await tx.positionAssignment.findFirst({ where: {
        id: { not: nomination.assignment!.id }, organizationId, positionId: nomination.positionId,
        termId: nomination.termId, status: { in: [PositionAssignmentStatus.PENDING, PositionAssignmentStatus.ACTIVE] },
        startsAt: { lt: nomination.endsAt }, endsAt: { gt: oathCompletedAt },
      } });
      if (positionConflict) throw new ConflictException({ code: 'POSITION_ALREADY_ASSIGNED', message: 'This appointed office already has a pending or active assignment during the remaining term.' });
      const memberConflict = await tx.positionAssignment.findFirst({ where: {
        id: { not: nomination.assignment!.id }, organizationId, memberId: nomination.memberId,
        termId: nomination.termId, status: { in: [PositionAssignmentStatus.PENDING, PositionAssignmentStatus.ACTIVE] },
        position: { isExecutive: true }, startsAt: { lt: nomination.endsAt }, endsAt: { gt: oathCompletedAt },
      } });
      if (memberConflict) throw new ConflictException({ code: 'MEMBER_ALREADY_ASSIGNED', message: 'This nominee already has another pending or active executive assignment during the remaining term.' });
      const assignment = await tx.positionAssignment.update({ where: { id: nomination.assignment!.id }, data: {
        startsAt: oathCompletedAt,
        notes: 'Formal appointment and constitutional oath completed. Assignment is effective from the oath completion time; activation remains separately controlled.',
      } });
      const updated = await tx.appointmentNomination.update({ where: { id }, data: {
        status: 'OATH_COMPLETED', startsAt: oathCompletedAt,
        oathEvidenceReference: dto.oathEvidenceReference.trim(),
        declarationEvidenceReference: dto.declarationEvidenceReference.trim(),
        oathRecordedByUserId: actorUserId, oathCompletedAt,
      } });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'UPDATE', entityType: 'AppointmentNomination', entityId: id,
        oldValue: { status: nomination.status, startsAt: nomination.startsAt.toISOString(), assignmentStartsAt: nomination.assignment!.startsAt.toISOString() },
        newValue: { status: updated.status, startsAt: updated.startsAt.toISOString(), assignmentStartsAt: assignment.startsAt.toISOString(), oathEvidenceReference: updated.oathEvidenceReference, declarationEvidenceReference: updated.declarationEvidenceReference, oathCompletedAt: updated.oathCompletedAt?.toISOString() },
      } });
      return { nomination: updated, assignment };
    });
  }

  async listEligibleElectionHandoffs(organizationId: string) {
    return this.prisma.electionCycle.findMany({
      where: {
        organizationId, status: 'ASSUMED',
        finalResultsAt: { not: null },
        finalResultsResolutionReference: { not: null },
        oathCompletedAt: { not: null }, oathEvidenceReference: { not: null },
        assumedAt: { not: null }, assumptionEvidenceReference: { not: null },
        tally: { isNot: null },
      },
      select: {
        id: true, code: true, title: true, status: true,
        finalResultsResolutionReference: true, assumedAt: true,
        assumptionEvidenceReference: true,
      },
      orderBy: { assumedAt: 'desc' },
    });
  }

  async getElectionHandoffTally(organizationId: string, cycleId: string) {
    const cycle = await this.prisma.electionCycle.findFirst({
      where: {
        id: cycleId, organizationId, status: 'ASSUMED',
        finalResultsAt: { not: null }, finalResultsResolutionReference: { not: null },
        oathCompletedAt: { not: null }, oathEvidenceReference: { not: null },
        assumedAt: { not: null }, assumptionEvidenceReference: { not: null },
      },
      select: { id: true },
    });
    if (!cycle) throw new NotFoundException('Eligible assumed election cycle not found.');
    const tally = await this.prisma.electionTally.findFirst({
      where: { organizationId, electionCycleId: cycleId },
      select: { results: true },
    });
    if (!tally) throw new NotFoundException('Election tally has not been declared.');
    return tally;
  }

  async createElectionGovernanceHandoff(
    organizationId: string,
    actorUserId: string,
    dto: CreateElectionGovernanceHandoffDto,
  ) {
    const [cycle, term, tally] = await Promise.all([
      this.prisma.electionCycle.findFirst({
        where: { id: dto.electionCycleId, organizationId },
        select: {
          id: true, code: true, status: true, finalResultsAt: true,
          finalResultsResolutionReference: true, oathCompletedAt: true,
          oathEvidenceReference: true, assumedAt: true, assumptionEvidenceReference: true,
        },
      }),
      this.prisma.term.findFirst({ where: { id: dto.termId, organizationId } }),
      this.prisma.electionTally.findFirst({
        where: { organizationId, electionCycleId: dto.electionCycleId },
      }),
    ]);
    if (!cycle) throw new NotFoundException('Election cycle not found.');
    if (cycle.status !== 'ASSUMED' || !cycle.finalResultsAt ||
        !cycle.finalResultsResolutionReference || !cycle.oathCompletedAt ||
        !cycle.oathEvidenceReference || !cycle.assumedAt || !cycle.assumptionEvidenceReference) {
      throw new ConflictException({
        code: 'ELECTION_ASSUMPTION_AND_FINAL_RESULTS_REQUIRED',
        message: 'Only a cycle with final results, recorded oath and confirmed assumption can be handed off.',
      });
    }
    if (!term) throw new NotFoundException('Leadership term not found.');
    if (term.status === TermStatus.COMPLETED || term.status === TermStatus.CANCELLED) {
      throw new ConflictException({ code: 'TERM_NOT_ASSIGNABLE' });
    }
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(endsAt.getTime()) ||
        endsAt <= startsAt || startsAt < term.startsAt || endsAt > term.endsAt) {
      throw new ConflictException({ code: 'INVALID_ELECTION_HANDOFF_DATE_RANGE' });
    }
    if (!tally || !Array.isArray(tally.results)) {
      throw new ConflictException({ code: 'DECLARED_ELECTION_TALLY_REQUIRED' });
    }

    const applicationIds = [...new Set(dto.winningApplicationIds)];
    if (applicationIds.length !== dto.winningApplicationIds.length) {
      throw new ConflictException({ code: 'DUPLICATE_WINNING_APPLICATION_IDS' });
    }
    const applications = await this.prisma.electionApplication.findMany({
      where: {
        organizationId, electionCycleId: dto.electionCycleId,
        id: { in: applicationIds }, status: 'APPROVED',
      },
      include: {
        position: true,
        member: { select: { id: true, memberNumber: true } },
        runningMate: { select: { id: true, memberNumber: true } },
      },
    });
    if (applications.length !== applicationIds.length) {
      throw new ConflictException({ code: 'HANDOFF_APPLICATIONS_MUST_BE_APPROVED_IN_THIS_CYCLE' });
    }

    const uniqueWinners = resolveUniqueElectionWinners(tally.results);
    if (uniqueWinners.size !== applicationIds.length ||
        [...uniqueWinners.values()].some((id) => !applicationIds.includes(id)) ||
        applicationIds.some((id) => ![...uniqueWinners.values()].includes(id))) {
      throw new ConflictException({
        code: 'HANDOFF_MUST_INCLUDE_EVERY_UNIQUE_TALLY_WINNER',
        message: 'The submitted applications must exactly match the unique highest-vote candidate for every contested elective position.',
      });
    }

    const assignmentRows: Array<{
      memberId: string; positionId: string; sourceElectionApplicationId: string;
      positionCode: string; applicationId: string;
    }> = [];
    const memberIds = new Set<string>();
    for (const application of applications) {
      if (application.position.selectionMethod !== 'ELECTIVE' ||
          application.position.status !== PositionStatus.ACTIVE ||
          !application.position.operationallyEnabled) {
        throw new ConflictException({ code: 'ELECTION_WINNER_POSITION_NOT_ACTIVE_ELECTIVE' });
      }
      if (memberIds.has(application.memberId)) {
        throw new ConflictException({ code: 'MEMBER_SELECTED_FOR_MULTIPLE_EXECUTIVE_OFFICES' });
      }
      memberIds.add(application.memberId);
      assignmentRows.push({
        memberId: application.memberId, positionId: application.positionId,
        sourceElectionApplicationId: application.id, positionCode: application.position.code,
        applicationId: application.id,
      });

      if (application.position.code === 'CHAIRPERSON') {
        if (!application.runningMateMemberId || !application.runningMate) {
          throw new ConflictException({ code: 'CHAIRPERSON_WINNER_REQUIRES_APPROVED_RUNNING_MATE' });
        }
        if (memberIds.has(application.runningMateMemberId)) {
          throw new ConflictException({ code: 'RUNNING_MATE_ALREADY_SELECTED_FOR_ANOTHER_OFFICE' });
        }
        const vicePosition = await this.prisma.position.findFirst({
          where: { organizationId, code: 'VICE_CHAIRPERSON', status: PositionStatus.ACTIVE, operationallyEnabled: true, selectionMethod: 'ELECTIVE' },
        });
        if (!vicePosition) throw new ConflictException({ code: 'VICE_CHAIRPERSON_ELECTIVE_POSITION_NOT_CONFIGURED' });
        memberIds.add(application.runningMateMemberId);
        assignmentRows.push({
          memberId: application.runningMateMemberId, positionId: vicePosition.id,
          sourceElectionApplicationId: application.id, positionCode: vicePosition.code,
          applicationId: application.id,
        });
      }
    }

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Keep duplicate/overlap checks in the same serializable transaction as
      // assignment creation. This prevents two concurrent handoffs from both
      // passing preflight checks and creating conflicting office-bearers.
      const priorHandoff = await tx.positionAssignment.findFirst({
        where: {
          organizationId, termId: term.id,
          sourceElectionApplicationId: { in: applicationIds },
        },
        select: { id: true },
      });
      if (priorHandoff) throw new ConflictException({ code: 'ELECTION_HANDOFF_ALREADY_CREATED' });

      for (const row of assignmentRows) {
        const positionConflict = await tx.positionAssignment.findFirst({
          where: {
            organizationId, positionId: row.positionId, termId: term.id,
            status: { in: [PositionAssignmentStatus.PENDING, PositionAssignmentStatus.ACTIVE] },
            startsAt: { lt: endsAt }, endsAt: { gt: startsAt },
          },
          select: { id: true },
        });
        if (positionConflict) throw new ConflictException({ code: 'POSITION_ALREADY_ASSIGNED', positionId: row.positionId });
        const memberConflict = await tx.positionAssignment.findFirst({
          where: {
            organizationId, memberId: row.memberId, termId: term.id,
            status: { in: [PositionAssignmentStatus.PENDING, PositionAssignmentStatus.ACTIVE] },
            position: { isExecutive: true },
            startsAt: { lt: endsAt }, endsAt: { gt: startsAt },
          },
          select: { id: true },
        });
        if (memberConflict) throw new ConflictException({ code: 'MEMBER_ALREADY_ASSIGNED', memberId: row.memberId });
      }

      const created: Prisma.PositionAssignmentGetPayload<{}>[] = [];
      for (const row of assignmentRows) {
        const assignment = await tx.positionAssignment.create({
          data: {
            organizationId, memberId: row.memberId, positionId: row.positionId, termId: term.id,
            status: PositionAssignmentStatus.PENDING, startsAt, endsAt, assignedBy: actorUserId,
            sourceElectionApplicationId: row.sourceElectionApplicationId,
            notes: `Created from assumed election cycle ${cycle.code}; final results resolution ${cycle.finalResultsResolutionReference}. Pending governance activation.`,
          },
        });
        created.push(assignment);
        await tx.auditLog.create({
          data: {
            organizationId, actorUserId, action: 'CREATE', entityType: 'PositionAssignment',
            entityId: assignment.id,
            newValue: {
              source: 'ELECTION_HANDOFF', electionCycleId: cycle.id,
              sourceElectionApplicationId: row.sourceElectionApplicationId,
              memberId: row.memberId, positionId: row.positionId, termId: term.id,
              status: 'PENDING', startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(),
              finalResultsResolutionReference: cycle.finalResultsResolutionReference,
              assumptionEvidenceReference: cycle.assumptionEvidenceReference,
            },
          },
        });
      }
      return { electionCycleId: cycle.id, termId: term.id, status: 'PENDING_GOVERNANCE_ACTIVATION', assignments: created };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async updatePositionAssignment(
    id: string,
    organizationId: string,
    actorUserId: string,
    dto: UpdatePositionAssignmentDto,
  ) {
    const existingAssignment = await this.prisma.positionAssignment.findFirst({
      where: {
        id,
        organizationId,
      },
      include: {
        position: true,
        term: true,
      },
    });

    if (!existingAssignment) {
      throw new NotFoundException('Position assignment not found.');
    }

    if (existingAssignment.status !== PositionAssignmentStatus.PENDING) {
      throw new ConflictException({
        code: 'ASSIGNMENT_NOT_EDITABLE',
        message:
          'Only pending position assignments can be edited. End or revoke an active assignment instead.',
      });
    }

    const startsAt =
      dto.startsAt !== undefined
        ? new Date(dto.startsAt)
        : existingAssignment.startsAt;

    const endsAt =
      dto.endsAt !== undefined
        ? new Date(dto.endsAt)
        : existingAssignment.endsAt;

    if (endsAt <= startsAt) {
      throw new ConflictException({
        code: 'INVALID_ASSIGNMENT_RANGE',
        message: 'Assignment end date must be after the assignment start date.',
      });
    }

    if (
      startsAt < existingAssignment.term.startsAt ||
      endsAt > existingAssignment.term.endsAt
    ) {
      throw new ConflictException({
        code: 'ASSIGNMENT_OUTSIDE_TERM',
        message: 'The assignment dates must fall within the leadership term.',
      });
    }

    const data: Prisma.PositionAssignmentUpdateInput = {};

    if (dto.startsAt !== undefined) {
      data.startsAt = startsAt;
    }

    if (dto.endsAt !== undefined) {
      data.endsAt = endsAt;
    }

    if (dto.notes !== undefined) {
      data.notes = dto.notes.trim() || null;
    }

    if (dto.roleIds !== undefined) {
      const roleIds = [...new Set(dto.roleIds)];

      await this.validatePositionAssignmentRoles(organizationId, roleIds);

      data.roles = {
        deleteMany: {},
        create: roleIds.map((roleId) => ({
          roleId,
          assignedBy: actorUserId,
        })),
      };
    }

    const overlappingAssignment =
      await this.prisma.positionAssignment.findFirst({
        where: {
          organizationId,
          id: {
            not: id,
          },
          positionId: existingAssignment.positionId,
          termId: existingAssignment.termId,
          status: {
            in: [
              PositionAssignmentStatus.PENDING,
              PositionAssignmentStatus.ACTIVE,
            ],
          },
          startsAt: {
            lt: endsAt,
          },
          endsAt: {
            gt: startsAt,
          },
        },
      });

    if (overlappingAssignment) {
      throw new ConflictException({
        code: 'POSITION_ALREADY_ASSIGNED',
        message:
          'This position already has another pending or active assignment during the selected period.',
      });
    }

    if (Object.keys(data).length === 0) {
      return this.findOneAssignment(id, organizationId);
    }

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const updatedAssignment = await tx.positionAssignment.update({
        where: {
          id,
        },
        data,
        include: {
          member: {
            select: {
              id: true,
              memberNumber: true,
              user: {
                select: {
                  firstName: true,
                  lastName: true,
                },
              },
            },
          },
          position: {
            select: {
              id: true,
              name: true,
              code: true,
            },
          },
          term: {
            select: {
              id: true,
              name: true,
              code: true,
            },
          },
          roles: {
            include: {
              role: {
                select: {
                  id: true,
                  name: true,
                  code: true,
                },
              },
            },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'PositionAssignment',
          entityId: updatedAssignment.id,
          oldValue: {
            startsAt: existingAssignment.startsAt.toISOString(),
            endsAt: existingAssignment.endsAt.toISOString(),
            notes: existingAssignment.notes,
            status: existingAssignment.status,
          },
          newValue: {
            startsAt: updatedAssignment.startsAt.toISOString(),
            endsAt: updatedAssignment.endsAt.toISOString(),
            notes: updatedAssignment.notes,
            status: updatedAssignment.status,
            roleIds: updatedAssignment.roles.map(
              (assignmentRole) => assignmentRole.roleId,
            ),
          },
        },
      });

      return updatedAssignment;
    });
  }

  async activatePositionAssignment(
    id: string,
    organizationId: string,
    actorUserId: string,
  ) {
    const assignment = await this.prisma.positionAssignment.findFirst({
      where: {
        id,
        organizationId,
      },
      include: {
        position: true,
        term: true,
        appointmentNomination: true,
      },
    });

    if (!assignment) {
      throw new NotFoundException('Position assignment not found.');
    }

    if (assignment.status !== PositionAssignmentStatus.PENDING) {
      throw new ConflictException({
        code: 'ASSIGNMENT_NOT_PENDING',
        message: 'Only a pending position assignment can be activated.',
      });
    }

    if (assignment.position.selectionMethod === 'APPOINTED' &&
        (!assignment.appointmentNomination || assignment.appointmentNomination.status !== 'OATH_COMPLETED' ||
         !assignment.appointmentNomination.oathEvidenceReference || !assignment.appointmentNomination.declarationEvidenceReference)) {
      throw new ConflictException({ code: 'APPOINTED_OFFICER_OATH_REQUIRED', message: 'The appointed officer must complete the constitutional oath and integrity/confidentiality declaration before activation.' });
    }

    if (assignment.position.status !== PositionStatus.ACTIVE || !assignment.position.operationallyEnabled) {
      throw new ConflictException({
        code: 'POSITION_NOT_ACTIVE',
        message: 'The assigned governance position is not active.',
      });
    }

    if (assignment.term.status !== TermStatus.ACTIVE) {
      throw new ConflictException({
        code: 'TERM_NOT_ACTIVE',
        message:
          'The leadership term must be ACTIVE before an assignment can be activated.',
      });
    }

    const now = new Date();

    if (now < assignment.startsAt) {
      throw new ConflictException({
        code: 'ASSIGNMENT_NOT_STARTED',
        message:
          'This assignment cannot be activated before its scheduled start date.',
      });
    }

    if (now >= assignment.endsAt) {
      throw new ConflictException({
        code: 'ASSIGNMENT_EXPIRED',
        message: 'This assignment has already passed its end date.',
      });
    }

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const updatedAssignment = await tx.positionAssignment.update({
        where: {
          id,
        },
        data: {
          status: PositionAssignmentStatus.ACTIVE,
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'PositionAssignment',
          entityId: updatedAssignment.id,
          oldValue: {
            status: PositionAssignmentStatus.PENDING,
          },
          newValue: {
            status: PositionAssignmentStatus.ACTIVE,
          },
        },
      });

      return updatedAssignment;
    });
  }

  async endPositionAssignment(
    id: string,
    organizationId: string,
    actorUserId: string,
  ) {
    const assignment = await this.prisma.positionAssignment.findFirst({
      where: {
        id,
        organizationId,
      },
    });

    if (!assignment) {
      throw new NotFoundException('Position assignment not found.');
    }

    if (assignment.status !== PositionAssignmentStatus.ACTIVE) {
      throw new ConflictException({
        code: 'ASSIGNMENT_NOT_ACTIVE',
        message: 'Only an active position assignment can be ended.',
      });
    }

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const updatedAssignment = await tx.positionAssignment.update({
        where: {
          id,
        },
        data: {
          status: PositionAssignmentStatus.ENDED,
          endedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'PositionAssignment',
          entityId: updatedAssignment.id,
          oldValue: {
            status: PositionAssignmentStatus.ACTIVE,
          },
          newValue: {
            status: PositionAssignmentStatus.ENDED,
            endedAt: updatedAssignment.endedAt?.toISOString(),
          },
        },
      });

      return updatedAssignment;
    });
  }

  async revokePositionAssignment(
    id: string,
    organizationId: string,
    actorUserId: string,
  ) {
    const assignment = await this.prisma.positionAssignment.findFirst({
      where: {
        id,
        organizationId,
      },
    });

    if (!assignment) {
      throw new NotFoundException('Position assignment not found.');
    }

    if (
      assignment.status !== PositionAssignmentStatus.PENDING &&
      assignment.status !== PositionAssignmentStatus.ACTIVE
    ) {
      throw new ConflictException({
        code: 'ASSIGNMENT_NOT_REVOCABLE',
        message: 'Only pending or active position assignments can be revoked.',
      });
    }

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const updatedAssignment = await tx.positionAssignment.update({
        where: {
          id,
        },
        data: {
          status: PositionAssignmentStatus.REVOKED,
          revokedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'PositionAssignment',
          entityId: updatedAssignment.id,
          oldValue: {
            status: assignment.status,
          },
          newValue: {
            status: PositionAssignmentStatus.REVOKED,
            revokedAt: updatedAssignment.revokedAt?.toISOString(),
          },
        },
      });

      return updatedAssignment;
    });
  }
  private async validatePositionAssignmentRoles(
    organizationId: string,
    roleIds: string[],
  ) {
    if (roleIds.length === 0) {
      return;
    }

    const roles = await this.prisma.role.findMany({
      where: {
        organizationId,
        id: { in: roleIds },
      },
      select: {
        id: true,
        code: true,
        rolePermissions: {
          select: {
            permission: {
              select: { code: true },
            },
          },
        },
      },
    });

    if (roles.length !== roleIds.length) {
      throw new NotFoundException(
        'One or more management roles were not found in this organization.',
      );
    }

    const protectedRoleCodes = new Set([
      'SYSTEM_OWNER',
      'SUPER_ADMINISTRATOR',
      'ADMINISTRATOR',
    ]);
    const protectedPermissionCodes = new Set([
      'governance.assignments.create',
      'governance.assignments.update',
      'governance.assignments.activate',
      'governance.assignments.end',
      'governance.assignments.revoke',
      'governance.positions.manage',
      'governance.terms.manage',
    ]);

    const privilegedRole = roles.find(
      (role) =>
        protectedRoleCodes.has(role.code) ||
        role.rolePermissions.some(({ permission }) => {
          const code = permission.code;
          return (
            code.startsWith('users.') ||
            code.startsWith('system.') ||
            protectedPermissionCodes.has(code)
          );
        }),
    );

    if (privilegedRole) {
      throw new ForbiddenException({
        code: 'PRIVILEGED_ROLE_NOT_ALLOWED_FOR_GOVERNANCE_ASSIGNMENT',
        message:
          'Administrative and access-management roles must be assigned through dedicated role management, not governance position assignments.',
      });
    }
  }

}
