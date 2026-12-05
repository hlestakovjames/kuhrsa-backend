import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ElectoralCommissionStatus, ElectoralCommissionerOffice, ElectoralCommissionerStatus } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ElectionsService {
  constructor(private readonly prisma: PrismaService) {}

  async listCycles(organizationId: string) {
    return this.prisma.electionCycle.findMany({
      where: { organizationId },
      include: { commission: { include: { commissioners: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createCycle(organizationId: string, actorUserId: string, input: {
    code: string; title: string; description?: string;
    nominationsOpenAt?: string; nominationsCloseAt?: string;
    campaignStartsAt?: string; campaignEndsAt?: string;
    votingStartsAt?: string; votingEndsAt?: string;
  }) {
    const code = input.code?.trim().toUpperCase();
    const title = input.title?.trim();
    if (!code || !title) throw new ConflictException({ code: 'ELECTION_CYCLE_FIELDS_REQUIRED' });
    return this.prisma.$transaction(async (tx) => {
      const cycle = await tx.electionCycle.create({
        data: {
          organizationId, createdBy: actorUserId, code, title,
          description: input.description?.trim() || null,
          nominationsOpenAt: input.nominationsOpenAt ? new Date(input.nominationsOpenAt) : null,
          nominationsCloseAt: input.nominationsCloseAt ? new Date(input.nominationsCloseAt) : null,
          campaignStartsAt: input.campaignStartsAt ? new Date(input.campaignStartsAt) : null,
          campaignEndsAt: input.campaignEndsAt ? new Date(input.campaignEndsAt) : null,
          votingStartsAt: input.votingStartsAt ? new Date(input.votingStartsAt) : null,
          votingEndsAt: input.votingEndsAt ? new Date(input.votingEndsAt) : null,
        },
      });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'CREATE',
        entityType: 'ElectionCycle', entityId: cycle.id,
        newValue: { code, title, status: cycle.status },
      }});
      return cycle;
    });
  }

  async createCommission(organizationId: string, actorUserId: string, cycleId: string, input: {
    invitationReference?: string; invitationDate?: string;
  }) {
    const cycle = await this.prisma.electionCycle.findFirst({ where: { id: cycleId, organizationId } });
    if (!cycle) throw new NotFoundException('Election cycle not found.');
    const existing = await this.prisma.electoralCommission.findUnique({ where: { electionCycleId: cycleId } });
    if (existing) throw new ConflictException({ code: 'IEC_ALREADY_EXISTS' });
    return this.prisma.$transaction(async (tx) => {
      const commission = await tx.electoralCommission.create({ data: {
        organizationId, electionCycleId: cycleId, createdBy: actorUserId,
        status: ElectoralCommissionStatus.SETUP,
        invitationReference: input.invitationReference?.trim() || null,
        invitationDate: input.invitationDate ? new Date(input.invitationDate) : null,
      }});
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'CREATE',
        entityType: 'ElectoralCommission', entityId: commission.id,
        newValue: { electionCycleId: cycleId, status: commission.status },
      }});
      return commission;
    });
  }

  async getCommission(organizationId: string, commissionId: string) {
    const commission = await this.prisma.electoralCommission.findFirst({
      where: { id: commissionId, organizationId },
      include: { commissioners: { orderBy: { createdAt: 'asc' } }, electionCycle: true },
    });
    if (!commission) throw new NotFoundException('Electoral Commission not found.');
    return commission;
  }

  async replaceCommissioners(organizationId: string, actorUserId: string, commissionId: string, entries: Array<{
    fullName: string; email?: string; memberId?: string;
  }>) {
    const commission = await this.getCommission(organizationId, commissionId);
    if (commission.status !== ElectoralCommissionStatus.SETUP) {
      throw new ConflictException({ code: 'IEC_NOMINATIONS_LOCKED' });
    }
    if (!Array.isArray(entries) || entries.length !== 7 ||
        entries.some((entry) => !entry.fullName?.trim())) {
      throw new ConflictException({ code: 'IEC_REQUIRES_EXACTLY_SEVEN_NOMINEES' });
    }
    const memberIds = entries.map((entry) => entry.memberId).filter(Boolean) as string[];
    if (new Set(memberIds).size !== memberIds.length) {
      throw new ConflictException({ code: 'IEC_DUPLICATE_MEMBER_NOMINEE' });
    }
    if (memberIds.length) {
      const count = await this.prisma.member.count({ where: { organizationId, id: { in: memberIds } } });
      if (count !== memberIds.length) throw new NotFoundException('One or more nominated members were not found in this organization.');
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.electoralCommissioner.deleteMany({ where: { commissionId } });
      await tx.electoralCommissioner.createMany({ data: entries.map((entry) => ({
        commissionId, organizationId,
        fullName: entry.fullName.trim(),
        email: entry.email?.trim().toLowerCase() || null,
        memberId: entry.memberId || null,
        status: ElectoralCommissionerStatus.PROPOSED,
      })) });
      const updated = await tx.electoralCommission.findUniqueOrThrow({
        where: { id: commissionId }, include: { commissioners: true },
      });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'UPDATE',
        entityType: 'ElectoralCommission', entityId: commissionId,
        newValue: { proposedCommissioners: updated.commissioners.map((c) => ({ id: c.id, fullName: c.fullName, memberId: c.memberId })) },
      }});
      return updated;
    });
  }

  async submitForGaApproval(organizationId: string, actorUserId: string, commissionId: string) {
    const commission = await this.getCommission(organizationId, commissionId);
    if (commission.status !== ElectoralCommissionStatus.SETUP) throw new ConflictException({ code: 'IEC_NOT_IN_SETUP' });
    if (!commission.invitationReference || !commission.invitationDate || commission.commissioners.length !== 7) {
      throw new ConflictException({ code: 'IEC_SETUP_INCOMPLETE', message: 'An Executive Board invitation record and exactly seven proposed Commissioners are required.' });
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.electoralCommission.update({
        where: { id: commissionId },
        data: { status: ElectoralCommissionStatus.AWAITING_GA_APPROVAL },
        include: { commissioners: true },
      });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'UPDATE',
        entityType: 'ElectoralCommission', entityId: commissionId,
        oldValue: { status: commission.status }, newValue: { status: updated.status },
      }});
      return updated;
    });
  }

  async recordGaApproval(organizationId: string, actorUserId: string, commissionId: string, input: {
    resolutionReference: string; approvalDate: string;
  }, isSuperAdmin: boolean) {
    if (isSuperAdmin) throw new ForbiddenException({ code: 'SUPER_ADMIN_HAS_NO_IEC_DECISION_AUTHORITY' });
    const commission = await this.getCommission(organizationId, commissionId);
    if (commission.status !== ElectoralCommissionStatus.AWAITING_GA_APPROVAL) {
      throw new ConflictException({ code: 'IEC_NOT_AWAITING_GA_APPROVAL' });
    }
    if (commission.createdBy === actorUserId) {
      throw new ForbiddenException({ code: 'IEC_CREATOR_CANNOT_RECORD_OWN_GA_APPROVAL' });
    }
    if (commission.commissioners.length !== 7 || !input.resolutionReference?.trim() || !input.approvalDate) {
      throw new ConflictException({ code: 'GA_APPROVAL_EVIDENCE_REQUIRED' });
    }
    const approvalDate = new Date(input.approvalDate);
    if (!Number.isFinite(approvalDate.getTime())) throw new ConflictException({ code: 'INVALID_GA_APPROVAL_DATE' });
    return this.prisma.$transaction(async (tx) => {
      await tx.electoralCommissioner.updateMany({
        where: { commissionId }, data: { status: ElectoralCommissionerStatus.APPROVED },
      });
      const updated = await tx.electoralCommission.update({
        where: { id: commissionId },
        data: {
          status: ElectoralCommissionStatus.ACTIVE,
          gaApprovalReference: input.resolutionReference.trim(),
          gaApprovalDate: approvalDate,
          approvedAt: new Date(),
        },
        include: { commissioners: true },
      });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'APPROVE',
        entityType: 'ElectoralCommission', entityId: commissionId,
        oldValue: { status: commission.status },
        newValue: { status: updated.status, gaApprovalReference: updated.gaApprovalReference, gaApprovalDate: approvalDate.toISOString() },
      }});
      return updated;
    });
  }

  async electInternalOffice(organizationId: string, actorUserId: string, commissionId: string, commissionerId: string, office: ElectoralCommissionerOffice) {
    const commission = await this.getCommission(organizationId, commissionId);
    if (commission.status !== ElectoralCommissionStatus.ACTIVE) throw new ConflictException({ code: 'IEC_NOT_ACTIVE' });
    const actorMember = await this.prisma.member.findFirst({ where: { organizationId, userId: actorUserId }, select: { id: true } });
    if (!actorMember || !commission.commissioners.some((c) => c.memberId === actorMember.id && c.status === ElectoralCommissionerStatus.APPROVED)) {
      throw new ForbiddenException({ code: 'IEC_COMMISSIONER_ONLY' });
    }
    const target = commission.commissioners.find((c) => c.id === commissionerId && c.status === ElectoralCommissionerStatus.APPROVED);
    if (!target) throw new NotFoundException('Approved Commissioner not found.');
    return this.prisma.$transaction(async (tx) => {
      await tx.electoralCommissioner.updateMany({ where: { commissionId, office }, data: { office: null, officeElectedAt: null } });
      const updated = await tx.electoralCommissioner.update({
        where: { id: commissionerId },
        data: { office, officeElectedAt: new Date() },
      });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'UPDATE',
        entityType: 'ElectoralCommissioner', entityId: commissionerId,
        newValue: { office, electedByCommissionerMemberId: actorMember.id },
      }});
      return updated;
    });
  }

  async closeCommission(organizationId: string, actorUserId: string, commissionId: string, reportReference: string) {
    const commission = await this.getCommission(organizationId, commissionId);
    if (commission.status !== ElectoralCommissionStatus.CLOSURE_PENDING) throw new ConflictException({ code: 'IEC_NOT_CLOSURE_PENDING' });
    if (!reportReference?.trim()) throw new ConflictException({ code: 'IEC_FINAL_REPORT_REFERENCE_REQUIRED' });
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.electoralCommission.update({
        where: { id: commissionId },
        data: { status: ElectoralCommissionStatus.CLOSED, closureReportReference: reportReference.trim(), closedAt: new Date() },
      });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'UPDATE',
        entityType: 'ElectoralCommission', entityId: commissionId,
        oldValue: { status: commission.status },
        newValue: { status: updated.status, closureReportReference: updated.closureReportReference },
      }});
      return updated;
    });
  }
}
