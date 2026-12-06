import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ElectoralCommissionStatus, ElectoralCommissionerStatus, IecInternalOffice } from '../../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CommissionerGaDecisionDto } from './dto/commissioner-ga-decision.dto';
import { CreateIecDto } from './dto/create-iec.dto';
import { NominateCommissionersDto } from './dto/nominate-commissioners.dto';
import { ElectInternalOfficeDto } from './dto/elect-internal-office.dto';

function parseInstitutionalDate(value: string): Date {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  return new Date(dateOnly ? `${value}T00:00:00.000+03:00` : value);
}

@Injectable()
export class IecEstablishmentService {
  constructor(private readonly prisma: PrismaService) {}

  listCyclesForSetup(organizationId: string) {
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

  async listForCycle(organizationId: string, cycleId: string) {
    const cycle = await this.prisma.electionCycle.findFirst({
      where: { id: cycleId, organizationId },
      select: { id: true },
    });
    if (!cycle) throw new NotFoundException('Election cycle not found.');
    return this.prisma.electoralCommission.findUnique({
      where: { electionCycleId: cycleId },
      include: {
        commissioners: { orderBy: { createdAt: 'asc' } },
        electionCycle: {
          select: { id: true, code: true, title: true, status: true },
        },
      },
    });
  }

  async getCommission(organizationId: string, commissionId: string) {
    const commission = await this.prisma.electoralCommission.findFirst({
      where: { id: commissionId, organizationId },
      include: {
        commissioners: { orderBy: { createdAt: 'asc' } },
        electionCycle: {
          select: { id: true, code: true, title: true, status: true },
        },
      },
    });
    if (!commission) throw new NotFoundException('Electoral Commission not found.');
    return commission;
  }

  async listPendingGaApproval(organizationId: string) {
    return this.prisma.electoralCommission.findMany({
      where: { organizationId, status: ElectoralCommissionStatus.AWAITING_GA_APPROVAL },
      include: {
        commissioners: { orderBy: { createdAt: 'asc' } },
        electionCycle: {
          select: { id: true, code: true, title: true, status: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async listMyActiveCommissions(organizationId: string, actorUserId: string) {
    const now = new Date();
    const member = await this.prisma.member.findFirst({
      where: {
        organizationId,
        userId: actorUserId,
        status: 'ACTIVE',
        activationStatus: 'COMPLETED',
        user: { is: { status: 'ACTIVE' } },
        membershipPeriods: {
          some: {
            status: 'ACTIVE',
            startsAt: { lte: now },
            endsAt: { gte: now },
          },
        },
      },
      select: { id: true },
    });
    if (!member) return [];
    return this.prisma.electoralCommission.findMany({
      where: {
        organizationId,
        status: ElectoralCommissionStatus.ACTIVE,
        commissioners: {
          some: { memberId: member.id, status: ElectoralCommissionerStatus.APPROVED },
        },
      },
      include: {
        electionCycle: { select: { id: true, code: true, title: true, status: true } },
        commissioners: {
          where: { status: ElectoralCommissionerStatus.APPROVED },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createCommission(
    organizationId: string,
    actorUserId: string,
    cycleId: string,
    input: CreateIecDto,
  ) {
    const cycle = await this.prisma.electionCycle.findFirst({
      where: { id: cycleId, organizationId },
      select: { id: true, status: true },
    });
    if (!cycle) throw new NotFoundException('Election cycle not found.');
    if (['FINAL_RESULTS', 'OATH_PENDING', 'ASSUMED', 'CLOSED', 'CANCELLED'].includes(cycle.status)) {
      throw new ConflictException({ code: 'IEC_CANNOT_BE_CREATED_OUTSIDE_ELECTION_PERIOD' });
    }

    const invitationReference = input.invitationReference.trim();
    const invitationDate = parseInstitutionalDate(input.invitationDate);
    if (!invitationReference || !Number.isFinite(invitationDate.getTime()) || invitationDate.getTime() > Date.now()) {
      throw new ConflictException({ code: 'VALID_EXECUTIVE_BOARD_INVITATION_EVIDENCE_REQUIRED' });
    }

    const existing = await this.prisma.electoralCommission.findUnique({
      where: { electionCycleId: cycleId },
      select: { id: true },
    });
    if (existing) throw new ConflictException({ code: 'IEC_ALREADY_EXISTS_FOR_ELECTION_CYCLE' });

    return this.prisma.$transaction(async (tx) => {
      const commission = await tx.electoralCommission.create({
        data: {
          organizationId,
          electionCycleId: cycleId,
          createdBy: actorUserId,
          invitationReference,
          invitationDate,
          status: ElectoralCommissionStatus.SETUP,
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'CREATE',
          entityType: 'ElectoralCommission',
          entityId: commission.id,
          newValue: {
            electionCycleId: cycleId,
            status: commission.status,
            invitationReference,
            invitationDate: invitationDate.toISOString(),
          },
        },
      });
      return commission;
    });
  }

  private async findVerifiedNominees(organizationId: string, memberNumbers: string[]) {
    const now = new Date();
    const normalized = memberNumbers.map((number) => number.trim().toUpperCase());
    if (normalized.length !== 7 || normalized.some((number) => !number) || new Set(normalized).size !== 7) {
      throw new ConflictException({ code: 'IEC_REQUIRES_SEVEN_UNIQUE_MEMBER_NUMBERS' });
    }

    const members = await this.prisma.member.findMany({
      where: {
        organizationId,
        memberNumber: { in: normalized },
        status: 'ACTIVE',
        activationStatus: 'COMPLETED',
        userId: { not: null },
        user: { is: { status: 'ACTIVE' } },
        membershipPeriods: {
          some: {
            status: 'ACTIVE',
            startsAt: { lte: now },
            endsAt: { gte: now },
          },
        },
      },
      select: {
        id: true,
        memberNumber: true,
        userId: true,
        user: {
          select: {
            id: true, firstName: true, middleName: true, lastName: true,
            status: true, isSystemOwner: true,
          },
        },
      },
    });

    const found = new Set(members.map((member) => member.memberNumber.toUpperCase()));
    const invalid = normalized.filter((number) => !found.has(number));
    if (invalid.length > 0 || members.length !== 7) {
      throw new ConflictException({
        code: 'IEC_NOMINEE_ACCOUNT_NOT_VERIFIED',
        message: 'Every proposed Commissioner must have an active KUHRSA membership, completed account activation and active linked user account.',
        invalidMemberNumbers: invalid,
      });
    }

    const mapped = members.map((member) => {
      const fullName = [member.user?.firstName, member.user?.middleName, member.user?.lastName]
        .filter((part): part is string => Boolean(part?.trim()))
        .join(' ')
        .trim();
      if (!fullName || !member.userId || !member.user || member.user.status !== 'ACTIVE' || member.user.isSystemOwner) {
        throw new ConflictException({ code: 'IEC_NOMINEE_ACCOUNT_NOT_VERIFIED' });
      }
      return { ...member, fullName };
    });
    return normalized.map((number) => mapped.find((member) => member.memberNumber.toUpperCase() === number)!);
  }

  async replaceCommissioners(
    organizationId: string,
    actorUserId: string,
    commissionId: string,
    input: NominateCommissionersDto,
  ) {
    const commission = await this.getCommission(organizationId, commissionId);
    if (commission.status !== ElectoralCommissionStatus.SETUP) {
      throw new ConflictException({ code: 'IEC_NOMINEE_ROSTER_LOCKED' });
    }

    const nominees = await this.findVerifiedNominees(organizationId, input.memberNumbers);
    return this.prisma.$transaction(async (tx) => {
      const previous = await tx.electoralCommissioner.findMany({
        where: { commissionId },
        select: { id: true, fullName: true, memberNumber: true, status: true },
      });
      await tx.electoralCommissioner.deleteMany({ where: { commissionId } });
      await tx.electoralCommissioner.createMany({
        data: nominees.map((member) => ({
          commissionId,
          organizationId,
          memberId: member.id,
          memberNumber: member.memberNumber,
          fullName: member.fullName,
          status: ElectoralCommissionerStatus.PROPOSED,
        })),
      });
      const updated = await tx.electoralCommission.findUniqueOrThrow({
        where: { id: commissionId },
        include: { commissioners: { orderBy: { createdAt: 'asc' } } },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'ElectoralCommission',
          entityId: commissionId,
          oldValue: { proposedCommissioners: previous },
          newValue: {
            proposedCommissioners: updated.commissioners.map((item) => ({
              id: item.id, memberNumber: item.memberNumber, fullName: item.fullName, status: item.status,
            })),
          },
        },
      });
      return updated;
    });
  }

  private async findVerifiedMember(organizationId: string, memberNumber: string) {
    const normalized = memberNumber.trim().toUpperCase();
    if (!normalized) throw new ConflictException({ code: 'IEC_REPLACEMENT_MEMBER_NUMBER_REQUIRED' });
    const member = await this.prisma.member.findFirst({
      where: {
        organizationId,
        memberNumber: normalized,
        status: 'ACTIVE',
        activationStatus: 'COMPLETED',
        userId: { not: null },
        user: { is: { status: 'ACTIVE' } },
        membershipPeriods: {
          some: {
            status: 'ACTIVE',
            startsAt: { lte: new Date() },
            endsAt: { gte: new Date() },
          },
        },
      },
      select: {
        id: true, memberNumber: true, userId: true,
        user: {
          select: {
            id: true, firstName: true, middleName: true, lastName: true,
            status: true, isSystemOwner: true,
          },
        },
      },
    });
    if (!member || !member.userId || !member.user || member.user.status !== 'ACTIVE' || member.user.isSystemOwner) {
      throw new ConflictException({ code: 'IEC_REPLACEMENT_MEMBER_ACCOUNT_NOT_VERIFIED' });
    }
    const fullName = [member.user.firstName, member.user.middleName, member.user.lastName]
      .filter((part): part is string => Boolean(part?.trim()))
      .join(' ')
      .trim();
    if (!fullName) throw new ConflictException({ code: 'IEC_REPLACEMENT_MEMBER_NAME_MISSING' });
    return { ...member, fullName };
  }

  async replaceUnapprovedCommissioner(
    organizationId: string,
    actorUserId: string,
    commissionId: string,
    commissionerId: string,
    memberNumber: string,
  ) {
    const commission = await this.getCommission(organizationId, commissionId);
    if (commission.status !== ElectoralCommissionStatus.AWAITING_GA_APPROVAL) {
      throw new ConflictException({ code: 'IEC_NOT_AWAITING_GA_APPROVAL' });
    }
    const rejected = commission.commissioners.find((item) => item.id === commissionerId);
    if (!rejected) throw new NotFoundException('Commissioner nominee not found.');
    if (
      rejected.status !== ElectoralCommissionerStatus.REJECTED &&
      rejected.status !== ElectoralCommissionerStatus.PROPOSED
    ) {
      throw new ConflictException({ code: 'ONLY_UNAPPROVED_NOMINEES_CAN_BE_REPLACED' });
    }

    const replacement = await this.findVerifiedMember(organizationId, memberNumber);
    if (
      replacement.id === rejected.memberId ||
      commission.commissioners.some((item) =>
        item.id !== commissionerId && item.memberId === replacement.id
      )
    ) {
      throw new ConflictException({ code: 'IEC_DUPLICATE_MEMBER_NOMINEE' });
    }

    return this.prisma.$transaction(async (tx) => {
      const removed = await tx.electoralCommissioner.deleteMany({
        where: {
          id: commissionerId,
          commissionId,
          organizationId,
          status: { in: [ElectoralCommissionerStatus.REJECTED, ElectoralCommissionerStatus.PROPOSED] },
        },
      });
      if (removed.count !== 1) throw new ConflictException({ code: 'IEC_UNAPPROVED_NOMINEE_CHANGED' });

      const replacementRecord = await tx.electoralCommissioner.create({
        data: {
          commissionId,
          organizationId,
          memberId: replacement.id,
          memberNumber: replacement.memberNumber,
          fullName: replacement.fullName,
          status: ElectoralCommissionerStatus.PROPOSED,
        },
      });
      const updated = await tx.electoralCommission.findFirstOrThrow({
        where: { id: commissionId, organizationId },
        include: { commissioners: { orderBy: { createdAt: 'asc' } } },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'ElectoralCommissioner',
          entityId: commissionerId,
          oldValue: {
            memberId: rejected.memberId,
            memberNumber: rejected.memberNumber,
            fullName: rejected.fullName,
            status: rejected.status,
            gaDecisionReference: rejected.gaDecisionReference,
            gaDecisionReason: rejected.gaDecisionReason,
          },
          newValue: {
            replacementRecordId: replacementRecord.id,
            memberId: replacement.id,
            memberNumber: replacement.memberNumber,
            fullName: replacement.fullName,
            status: ElectoralCommissionerStatus.PROPOSED,
            replacesCommissionerRecord: commissionerId,
          },
        },
      });
      return updated;
    });
  }

  async submitForGaApproval(organizationId: string, actorUserId: string, commissionId: string) {
    const commission = await this.getCommission(organizationId, commissionId);
    if (commission.status !== ElectoralCommissionStatus.SETUP) {
      throw new ConflictException({ code: 'IEC_NOT_IN_SETUP' });
    }
    if (!commission.invitationReference || !commission.invitationDate || commission.commissioners.length !== 7 ||
      commission.commissioners.some((item) => item.status !== ElectoralCommissionerStatus.PROPOSED)) {
      throw new ConflictException({
        code: 'IEC_SETUP_INCOMPLETE',
        message: 'An Executive Board invitation record and exactly seven verified proposed Commissioners are required.',
      });
    }
    await this.findVerifiedNominees(organizationId, commission.commissioners.map((item) => item.memberNumber));

    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.electoralCommission.updateMany({
        where: { id: commissionId, organizationId, status: ElectoralCommissionStatus.SETUP },
        data: { status: ElectoralCommissionStatus.AWAITING_GA_APPROVAL },
      });
      if (changed.count !== 1) throw new ConflictException({ code: 'IEC_SUBMISSION_STATE_CHANGED' });
      const updated = await tx.electoralCommission.findFirstOrThrow({
        where: { id: commissionId, organizationId },
        include: { commissioners: { orderBy: { createdAt: 'asc' } } },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'ElectoralCommission',
          entityId: commissionId,
          oldValue: { status: commission.status },
          newValue: { status: updated.status, nomineeCount: updated.commissioners.length },
        },
      });
      return updated;
    });
  }


  async electInternalOffice(
    organizationId: string,
    actorUserId: string,
    commissionId: string,
    input: ElectInternalOfficeDto,
  ) {
    const commission = await this.prisma.electoralCommission.findFirst({
      where: { id: commissionId, organizationId },
      include: { commissioners: { orderBy: { createdAt: 'asc' } } },
    });
    if (!commission) throw new NotFoundException('Electoral Commission not found.');
    if (commission.status !== ElectoralCommissionStatus.ACTIVE) {
      throw new ConflictException({ code: 'ACTIVE_IEC_REQUIRED_FOR_INTERNAL_LEADERSHIP_ELECTION' });
    }
    const approved = commission.commissioners.filter(
      (item) => item.status === ElectoralCommissionerStatus.APPROVED,
    );
    if (approved.length !== 7) {
      throw new ConflictException({ code: 'SEVEN_APPROVED_COMMISSIONERS_REQUIRED' });
    }
    const commissioner = approved.find((item) => item.id === input.commissionerId);
    if (!commissioner) throw new NotFoundException('Approved Commissioner not found in this IEC.');
    if (commissioner.office) {
      throw new ConflictException({ code: 'COMMISSIONER_ALREADY_HOLDS_INTERNAL_OFFICE' });
    }
    if (approved.some((item) => item.office === input.office)) {
      throw new ConflictException({ code: 'IEC_INTERNAL_OFFICE_ALREADY_FILLED' });
    }

    const electionDate = parseInstitutionalDate(input.electionDate);
    const reference = input.resolutionReference.trim();
    const present = input.votersPresent;
    const yes = input.votesFor;
    const no = input.votesAgainst;
    const abstentions = input.abstentions;
    if (!reference || !Number.isFinite(electionDate.getTime()) || electionDate.getTime() > Date.now()) {
      throw new ConflictException({ code: 'VALID_IEC_INTERNAL_ELECTION_EVIDENCE_REQUIRED' });
    }
    if (
      !Number.isInteger(present) || present < 1 || present > 7 ||
      !Number.isInteger(yes) || yes < 1 ||
      !Number.isInteger(no) || no < 0 ||
      !Number.isInteger(abstentions) || abstentions < 0 ||
      yes + no + abstentions !== present
    ) {
      throw new ConflictException({ code: 'IEC_INTERNAL_ELECTION_VOTE_TOTALS_INVALID' });
    }

    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.electoralCommissioner.updateMany({
        where: {
          id: input.commissionerId,
          commissionId,
          organizationId,
          status: ElectoralCommissionerStatus.APPROVED,
          office: null,
        },
        data: {
          office: input.office as IecInternalOffice,
          officeElectedAt: electionDate,
          officeElectionReference: reference,
          officeVotersPresent: present,
          officeVotesFor: yes,
          officeVotesAgainst: no,
          officeAbstentions: abstentions,
        },
      });
      if (changed.count !== 1) {
        throw new ConflictException({ code: 'IEC_INTERNAL_LEADERSHIP_RECORD_CHANGED' });
      }
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'ElectoralCommissioner',
          entityId: input.commissionerId,
          oldValue: { office: null },
          newValue: {
            office: input.office,
            electionDate: electionDate.toISOString(),
            resolutionReference: reference,
            votersPresent: present,
            votesFor: yes,
            votesAgainst: no,
            abstentions,
          },
        },
      });
      return tx.electoralCommission.findFirstOrThrow({
        where: { id: commissionId, organizationId },
        include: {
          electionCycle: { select: { id: true, code: true, title: true, status: true } },
          commissioners: { orderBy: { createdAt: 'asc' } },
        },
      });
    });
  }

  async recordCommissionerDecision(
    organizationId: string,
    actorUserId: string,
    commissionId: string,
    commissionerId: string,
    input: CommissionerGaDecisionDto,
  ) {
    const commission = await this.getCommission(organizationId, commissionId);
    if (commission.status !== ElectoralCommissionStatus.AWAITING_GA_APPROVAL) {
      throw new ConflictException({ code: 'IEC_NOT_AWAITING_GA_APPROVAL' });
    }
    if (commission.createdBy === actorUserId) {
      throw new ForbiddenException({ code: 'IEC_SUBMISSION_CREATOR_CANNOT_RECORD_GA_DECISION' });
    }
    const nominee = commission.commissioners.find((item) => item.id === commissionerId);
    if (!nominee) throw new NotFoundException('Proposed Commissioner not found.');
    if (nominee.status !== ElectoralCommissionerStatus.PROPOSED) {
      throw new ConflictException({ code: 'IEC_NOMINEE_ALREADY_DECIDED' });
    }

    const decisionDate = parseInstitutionalDate(input.decisionDate);
    const reference = input.resolutionReference.trim();
    const reason = input.reason?.trim() || null;
    if (!reference || !Number.isFinite(decisionDate.getTime()) || decisionDate.getTime() > Date.now()) {
      throw new ConflictException({ code: 'VALID_GA_DECISION_EVIDENCE_REQUIRED' });
    }
    if (input.decision === 'REJECTED' && !reason) {
      throw new ConflictException({ code: 'GA_REJECTION_REASON_REQUIRED' });
    }

    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.electoralCommissioner.updateMany({
        where: {
          id: commissionerId,
          commissionId,
          organizationId,
          status: ElectoralCommissionerStatus.PROPOSED,
        },
        data: {
          status: input.decision === 'APPROVED'
            ? ElectoralCommissionerStatus.APPROVED
            : ElectoralCommissionerStatus.REJECTED,
          gaDecisionReference: reference,
          gaDecisionDate: decisionDate,
          gaDecisionReason: reason,
          gaDecidedAt: new Date(),
          gaDecidedBy: actorUserId,
        },
      });
      if (changed.count !== 1) throw new ConflictException({ code: 'IEC_NOMINEE_ALREADY_DECIDED' });

      let approvedCount = commission.commissioners.filter((item) => item.status === ElectoralCommissionerStatus.APPROVED).length;
      if (input.decision === 'APPROVED') {
        approvedCount += 1;
        if (approvedCount === 7) {
          const activated = await tx.electoralCommission.updateMany({
            where: { id: commissionId, organizationId, status: ElectoralCommissionStatus.AWAITING_GA_APPROVAL },
            data: {
              status: ElectoralCommissionStatus.ACTIVE,
              gaApprovalReference: reference,
              gaApprovalDate: decisionDate,
              approvedAt: new Date(),
            },
          });
          if (activated.count !== 1) throw new ConflictException({ code: 'IEC_APPROVAL_STATE_CHANGED' });

          const approvedCommissioners = await tx.electoralCommissioner.findMany({
            where: { commissionId, organizationId, status: ElectoralCommissionerStatus.APPROVED },
            include: {
              member: {
                select: {
                  id: true, userId: true, status: true, activationStatus: true,
                  user: { select: { id: true, status: true, isSystemOwner: true } },
                  membershipPeriods: {
                    where: {
                      status: 'ACTIVE',
                      startsAt: { lte: new Date() },
                      endsAt: { gte: new Date() },
                    },
                    select: { id: true },
                  },
                },
              },
            },
          });
          if (approvedCommissioners.length !== 7 || approvedCommissioners.some((item) =>
            item.member.status !== 'ACTIVE' ||
            item.member.activationStatus !== 'COMPLETED' ||
            !item.member.userId ||
            !item.member.user ||
            item.member.user.status !== 'ACTIVE' ||
            item.member.user.isSystemOwner ||
            item.member.membershipPeriods.length === 0
          )) {
            throw new ConflictException({ code: 'IEC_APPROVED_MEMBER_ACCOUNT_NO_LONGER_VALID' });
          }

          const commissionerRole = await tx.role.findFirst({
            where: { organizationId, code: 'IEC_COMMISSIONER', isSystemRole: true },
            select: { id: true },
          });
          if (!commissionerRole) throw new ConflictException({ code: 'IEC_COMMISSIONER_SYSTEM_ROLE_MISSING' });

          const now = new Date();
          for (const item of approvedCommissioners) {
            const userId = item.member.userId!;
            const existingRole = await tx.userRole.findUnique({
              where: { userId_roleId: { userId, roleId: commissionerRole.id } },
            });
            if (existingRole && !existingRole.revokedAt && existingRole.startsAt <= now && (!existingRole.endsAt || existingRole.endsAt > now)) {
              continue;
            }
            if (existingRole) {
              await tx.userRole.update({
                where: { userId_roleId: { userId, roleId: commissionerRole.id } },
                data: {
                  assignedAt: now,
                  assignedBy: actorUserId,
                  startsAt: now,
                  endsAt: null,
                  revokedAt: null,
                },
              });
            } else {
              await tx.userRole.create({
                data: {
                  userId,
                  roleId: commissionerRole.id,
                  assignedBy: actorUserId,
                  startsAt: now,
                },
              });
            }
          }
        }
      }

      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: input.decision === 'APPROVED' ? 'APPROVE' : 'REJECT',
          entityType: 'ElectoralCommissioner',
          entityId: commissionerId,
          oldValue: { status: nominee.status },
          newValue: {
            status: input.decision,
            resolutionReference: reference,
            decisionDate: decisionDate.toISOString(),
            reason,
            approvedCount,
            commissionStatus: approvedCount === 7
              ? ElectoralCommissionStatus.ACTIVE
              : ElectoralCommissionStatus.AWAITING_GA_APPROVAL,
          },
        },
      });
      const finalCommission = await tx.electoralCommission.findFirstOrThrow({
        where: { id: commissionId, organizationId },
        include: { commissioners: { orderBy: { createdAt: 'asc' } } },
      });
      const finalCommissioner = finalCommission.commissioners.find((item) => item.id === commissionerId);
      return {
        commission: finalCommission,
        commissioner: finalCommissioner,
        approvedCount,
      };
    });
  }
}
