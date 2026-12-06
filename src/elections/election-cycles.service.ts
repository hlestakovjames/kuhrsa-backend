import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ElectionCycleDto } from './dto/election-cycle.dto';

type ParsedCycle = {
  code: string;
  title: string;
  description: string | null;
  nominationsOpenAt: Date;
  nominationsCloseAt: Date;
  campaignStartsAt: Date;
  campaignEndsAt: Date;
  votingStartsAt: Date;
  votingEndsAt: Date;
  organisationalApprovalReference: string;
  organisationalDecisionAt: Date;
  universityApprovalReference: string;
  universityApprovalAt: Date;
};

function parseInstitutionalDate(value: string): Date {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  return new Date(dateOnly ? `${value}T00:00:00.000+03:00` : value);
}

@Injectable()
export class ElectionCyclesService {
  constructor(private readonly prisma: PrismaService) {}

  private parseInput(input: ElectionCycleDto): ParsedCycle {
    const code = input.code.trim().toUpperCase();
    const title = input.title.trim();
    if (!/^[A-Z0-9][A-Z0-9_-]{2,39}$/.test(code)) {
      throw new ConflictException({
        code: 'INVALID_ELECTION_CYCLE_CODE',
        message: 'Use 3–40 letters, numbers, hyphens or underscores.',
      });
    }
    if (title.length < 3) {
      throw new ConflictException({ code: 'ELECTION_CYCLE_TITLE_TOO_SHORT' });
    }

    const dates = {
      nominationsOpenAt: parseInstitutionalDate(input.nominationsOpenAt),
      nominationsCloseAt: parseInstitutionalDate(input.nominationsCloseAt),
      campaignStartsAt: parseInstitutionalDate(input.campaignStartsAt),
      campaignEndsAt: parseInstitutionalDate(input.campaignEndsAt),
      votingStartsAt: parseInstitutionalDate(input.votingStartsAt),
      votingEndsAt: parseInstitutionalDate(input.votingEndsAt),
      organisationalDecisionAt: parseInstitutionalDate(input.organisationalDecisionAt),
      universityApprovalAt: parseInstitutionalDate(input.universityApprovalAt),
    };
    if (Object.values(dates).some((date) => !Number.isFinite(date.getTime()))) {
      throw new ConflictException({ code: 'INVALID_ELECTION_CYCLE_DATE' });
    }
    if (
      dates.nominationsOpenAt > dates.nominationsCloseAt ||
      dates.campaignStartsAt > dates.campaignEndsAt ||
      dates.votingStartsAt >= dates.votingEndsAt
    ) {
      throw new ConflictException({
        code: 'INVALID_ELECTION_CYCLE_TIMETABLE',
        message: 'Each election phase must have a valid opening and closing date.',
      });
    }
    if (
      dates.organisationalDecisionAt.getTime() > Date.now() ||
      dates.universityApprovalAt.getTime() > Date.now()
    ) {
      throw new ConflictException({ code: 'APPROVAL_DATE_CANNOT_BE_IN_THE_FUTURE' });
    }
    if (
      !input.organisationalApprovalReference.trim() ||
      !input.universityApprovalReference.trim()
    ) {
      throw new ConflictException({ code: 'ELECTION_APPROVAL_EVIDENCE_REQUIRED' });
    }

    return {
      code,
      title,
      description: input.description?.trim() || null,
      ...dates,
      organisationalApprovalReference: input.organisationalApprovalReference.trim(),
      universityApprovalReference: input.universityApprovalReference.trim(),
    };
  }

  list(organizationId: string) {
    return this.prisma.electionCycle.findMany({
      where: { organizationId },
      orderBy: [{ createdAt: 'desc' }, { code: 'asc' }],
    });
  }

  listForIecSetup(organizationId: string) {
    return this.prisma.electionCycle.findMany({
      where: { organizationId },
      include: {
        commission: {
          select: {
            id: true, status: true, invitationReference: true, invitationDate: true,
            gaApprovalReference: true, gaApprovalDate: true, approvedAt: true,
            commissioners: {
              select: {
                id: true, memberId: true, memberNumber: true, fullName: true, status: true,
                gaDecisionReference: true, gaDecisionDate: true, gaDecisionReason: true,
                gaDecidedAt: true, gaDecidedBy: true,
              },
              orderBy: { createdAt: 'asc' },
            },
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { code: 'asc' }],
    });
  }

  async create(organizationId: string, actorUserId: string, input: ElectionCycleDto) {
    const data = this.parseInput(input);
    const existing = await this.prisma.electionCycle.findUnique({
      where: {
        organizationId_code: { organizationId, code: data.code },
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException({ code: 'ELECTION_CYCLE_CODE_ALREADY_EXISTS' });
    }

    return this.prisma.$transaction(async (tx) => {
      const cycle = await tx.electionCycle.create({
        data: { ...data, organizationId, createdBy: actorUserId },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'CREATE',
          entityType: 'ElectionCycle',
          entityId: cycle.id,
          newValue: {
            code: cycle.code,
            title: cycle.title,
            status: cycle.status,
            organisationalApprovalReference: cycle.organisationalApprovalReference,
            universityApprovalReference: cycle.universityApprovalReference,
          },
        },
      });
      return cycle;
    });
  }

  async update(
    organizationId: string,
    actorUserId: string,
    cycleId: string,
    input: ElectionCycleDto,
  ) {
    const current = await this.prisma.electionCycle.findFirst({
      where: { id: cycleId, organizationId },
    });
    if (!current) throw new NotFoundException('Election cycle not found.');
    if (current.status !== 'DRAFT') {
      throw new ConflictException({
        code: 'ONLY_DRAFT_ELECTION_CYCLES_CAN_BE_EDITED',
      });
    }

    const data = this.parseInput(input);
    const duplicate = await this.prisma.electionCycle.findFirst({
      where: { organizationId, code: data.code, id: { not: cycleId } },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException({ code: 'ELECTION_CYCLE_CODE_ALREADY_EXISTS' });
    }

    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.electionCycle.updateMany({
        where: { id: cycleId, organizationId, status: 'DRAFT' },
        data,
      });
      if (changed.count !== 1) {
        throw new ConflictException({
          code: 'ONLY_DRAFT_ELECTION_CYCLES_CAN_BE_EDITED',
        });
      }
      const updated = await tx.electionCycle.findFirstOrThrow({
        where: { id: cycleId, organizationId },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'ElectionCycle',
          entityId: cycleId,
          oldValue: {
            code: current.code,
            title: current.title,
            status: current.status,
          },
          newValue: {
            code: updated.code,
            title: updated.title,
            status: updated.status,
          },
        },
      });
      return updated;
    });
  }
}
