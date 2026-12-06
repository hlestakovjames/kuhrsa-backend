import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ElectoralCommissionStatus, ElectoralCommissionerOffice, ElectoralCommissionerStatus } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { hashVoterRoll } from './election-voter-roll';
import { parseInstitutionalDate } from './institutional-date';


@Injectable()
export class ElectionsService {
  constructor(private readonly prisma: PrismaService) {}

  async listCycles(organizationId: string) {
    return this.prisma.electionCycle.findMany({
      where: { organizationId },
      include: {
        commission: {
          select: {
            id: true, status: true, invitationReference: true, invitationDate: true,
            gaApprovalReference: true, gaApprovalDate: true,
            commissioners: {
              select: {
                id: true, memberId: true, fullName: true, status: true, office: true,
                officeElectedAt: true, officeElectionReference: true,
                member: { select: { memberNumber: true } },
              },
              orderBy: { createdAt: 'asc' },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listMyIecCommissions(organizationId: string, actorUserId: string) {
    const member = await this.prisma.member.findFirst({
      where: { organizationId, userId: actorUserId }, select: { id: true },
    });
    if (!member) throw new ForbiddenException({ code: 'IEC_COMMISSIONER_MEMBER_LINK_REQUIRED' });
    return this.prisma.electoralCommission.findMany({
      where: {
        organizationId, status: ElectoralCommissionStatus.ACTIVE,
        commissioners: { some: { memberId: member.id, status: ElectoralCommissionerStatus.APPROVED } },
      },
      include: {
        electionCycle: { select: { id: true, code: true, title: true, status: true } },
        commissioners: {
          where: { status: ElectoralCommissionerStatus.APPROVED },
          select: { id: true, fullName: true, memberId: true, office: true, officeElectedAt: true, officeElectionReference: true },
          orderBy: { createdAt: 'asc' },
        },
      },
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

    const parsedScheduleDates = [
      input.nominationsOpenAt ? parseInstitutionalDate(input.nominationsOpenAt) : null,
      input.nominationsCloseAt ? parseInstitutionalDate(input.nominationsCloseAt) : null,
      input.campaignStartsAt ? parseInstitutionalDate(input.campaignStartsAt) : null,
      input.campaignEndsAt ? parseInstitutionalDate(input.campaignEndsAt) : null,
      input.votingStartsAt ? parseInstitutionalDate(input.votingStartsAt) : null,
      input.votingEndsAt ? parseInstitutionalDate(input.votingEndsAt) : null,
    ];
    if (parsedScheduleDates.some((date) => date !== null && !Number.isFinite(date.getTime()))) {
      throw new ConflictException({ code: 'INVALID_ELECTION_CYCLE_DATE' });
    }
    const [
      nominationsOpenAt, nominationsCloseAt, campaignStartsAt,
      campaignEndsAt, votingStartsAt, votingEndsAt,
    ] = parsedScheduleDates;

    return this.prisma.$transaction(async (tx) => {
      const cycle = await tx.electionCycle.create({
        data: {
          organizationId, createdBy: actorUserId, code, title,
          description: input.description?.trim() || null,
          nominationsOpenAt,
          nominationsCloseAt,
          campaignStartsAt,
          campaignEndsAt,
          votingStartsAt,
          votingEndsAt,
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
    if (input.invitationDate && !Number.isFinite(parseInstitutionalDate(input.invitationDate).getTime())) throw new ConflictException({ code: 'INVALID_IEC_INVITATION_DATE' });
    const existing = await this.prisma.electoralCommission.findUnique({ where: { electionCycleId: cycleId } });
    if (existing) throw new ConflictException({ code: 'IEC_ALREADY_EXISTS' });
    return this.prisma.$transaction(async (tx) => {
      const commission = await tx.electoralCommission.create({ data: {
        organizationId, electionCycleId: cycleId, createdBy: actorUserId,
        status: ElectoralCommissionStatus.SETUP,
        invitationReference: input.invitationReference?.trim() || null,
        invitationDate: input.invitationDate ? parseInstitutionalDate(input.invitationDate) : null,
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
      include: {
        commissioners: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true, memberId: true, fullName: true, status: true, office: true,
            officeElectedAt: true, officeElectionReference: true,
            member: { select: { memberNumber: true } },
          },
        },
        electionCycle: true,
      },
    });
    if (!commission) throw new NotFoundException('Electoral Commission not found.');
    return commission;
  }

  async replaceCommissioners(organizationId: string, actorUserId: string, commissionId: string, entries: Array<{
    fullName: string; email?: string; memberNumber?: string;
  }>) {
    const commission = await this.getCommission(organizationId, commissionId);
    if (commission.status !== ElectoralCommissionStatus.SETUP) {
      throw new ConflictException({ code: 'IEC_NOMINATIONS_LOCKED' });
    }
    if (!Array.isArray(entries) || entries.length !== 7 ||
        entries.some((entry) => !entry.fullName?.trim())) {
      throw new ConflictException({ code: 'IEC_REQUIRES_EXACTLY_SEVEN_NOMINEES' });
    }
    const resolvedEntries = await Promise.all(entries.map(async (entry) => {
      if (!entry.memberNumber?.trim()) return { ...entry, memberId: null };
      const member = await this.prisma.member.findFirst({
        where: { organizationId, memberNumber: entry.memberNumber.trim() },
        select: { id: true },
      });
      if (!member) throw new NotFoundException('A nominated Commissioner member number was not found in this organization.');
      return { ...entry, memberId: member.id };
    }));
    const normalizedNames = resolvedEntries.map((entry) => entry.fullName.trim().toLowerCase());
    if (new Set(normalizedNames).size !== normalizedNames.length) throw new ConflictException({ code: 'IEC_DUPLICATE_NOMINEE_NAME' });
    const memberIds = resolvedEntries.map((entry) => entry.memberId).filter(Boolean) as string[];
    if (new Set(memberIds).size !== memberIds.length) {
      throw new ConflictException({ code: 'IEC_DUPLICATE_MEMBER_NOMINEE' });
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.electoralCommissioner.deleteMany({ where: { commissionId } });
      await tx.electoralCommissioner.createMany({ data: resolvedEntries.map((entry) => ({
        commissionId, organizationId,
        fullName: entry.fullName.trim(),
        email: entry.email?.trim().toLowerCase() || null,
        memberId: entry.memberId,
        status: ElectoralCommissionerStatus.PROPOSED,
      })) });
      const updated = await tx.electoralCommission.findUniqueOrThrow({
        where: { id: commissionId }, include: { commissioners: { include: { member: { select: { memberNumber: true } } } } },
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
        include: { commissioners: { include: { member: { select: { memberNumber: true } } } } },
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
    const approvalDate = parseInstitutionalDate(input.approvalDate);
    if (!Number.isFinite(approvalDate.getTime()) || approvalDate.getTime() > Date.now()) throw new ConflictException({ code: 'INVALID_GA_APPROVAL_DATE' });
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

  async electInternalOffice(organizationId: string, actorUserId: string, commissionId: string, input: {
    commissionerId: string;
    office: ElectoralCommissionerOffice;
    electionDate: string;
    resolutionReference: string;
    votersPresent: number;
    votesFor: number;
    votesAgainst: number;
    abstentions: number;
  }) {
    const commission = await this.getCommission(organizationId, commissionId);
    if (commission.status !== ElectoralCommissionStatus.ACTIVE) {
      throw new ConflictException({ code: 'IEC_NOT_ACTIVE' });
    }
    const approved = commission.commissioners.filter((item) => item.status === ElectoralCommissionerStatus.APPROVED);
    if (approved.length !== 7) throw new ConflictException({ code: 'IEC_APPROVED_COMMISSIONER_ROSTER_INCOMPLETE' });

    const actorMember = await this.prisma.member.findFirst({
      where: { organizationId, userId: actorUserId }, select: { id: true },
    });
    if (!actorMember || !approved.some((item) => item.memberId === actorMember.id)) {
      throw new ForbiddenException({ code: 'IEC_COMMISSIONER_ONLY' });
    }
    const winner = approved.find((item) => item.id === input.commissionerId);
    if (!winner) throw new ConflictException({ code: 'IEC_INTERNAL_OFFICER_MUST_BE_APPROVED_COMMISSIONER' });

    const counts = [input.votersPresent, input.votesFor, input.votesAgainst, input.abstentions];
    if (counts.some((value) => !Number.isInteger(value) || value < 0) ||
        input.votersPresent < 1 || input.votersPresent > 7 ||
        input.votesFor + input.votesAgainst + input.abstentions !== input.votersPresent ||
        input.votesFor < 1 || !input.resolutionReference?.trim() || !input.electionDate) {
      throw new ConflictException({ code: 'IEC_INTERNAL_ELECTION_EVIDENCE_INVALID' });
    }
    const electionDate = parseInstitutionalDate(input.electionDate);
    if (!Number.isFinite(electionDate.getTime()) || electionDate.getTime() > Date.now()) {
      throw new ConflictException({ code: 'INVALID_IEC_INTERNAL_ELECTION_DATE' });
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.iecOfficerElection.findFirst({
        where: { commissionId, OR: [{ office: input.office }, { selectedCommissionerId: winner.id }] },
      });
      if (existing) throw new ConflictException({ code: 'IEC_INTERNAL_OFFICE_OR_WINNER_ALREADY_RECORDED' });
      const record = await tx.iecOfficerElection.create({ data: {
        organizationId, commissionId, office: input.office,
        selectedCommissionerId: winner.id, electionDate,
        resolutionReference: input.resolutionReference.trim(),
        votersPresent: input.votersPresent, votesFor: input.votesFor,
        votesAgainst: input.votesAgainst, abstentions: input.abstentions,
        recordedBy: actorUserId,
      }});
      const updatedWinner = await tx.electoralCommissioner.update({
        where: { id: winner.id },
        data: { office: input.office, officeElectedAt: electionDate, officeElectionReference: input.resolutionReference.trim() },
      });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'APPROVE',
        entityType: 'IecOfficerElection', entityId: record.id,
        newValue: {
          commissionId, office: input.office, commissionerId: winner.id,
          electionDate: electionDate.toISOString(), resolutionReference: record.resolutionReference,
          votersPresent: record.votersPresent, votesFor: record.votesFor,
          votesAgainst: record.votesAgainst, abstentions: record.abstentions,
        },
      }});
      return { election: record, commissioner: updatedWinner };
    });
  }

  async closeCommission(organizationId: string, actorUserId: string, commissionId: string, reportReference?: string) {
    const commission = await this.getCommission(organizationId, commissionId);
    const actorMember = await this.prisma.member.findFirst({ where: { organizationId, userId: actorUserId }, select: { id: true } });
    if (!actorMember || !commission.commissioners.some((item) => item.memberId === actorMember.id && item.status === ElectoralCommissionerStatus.APPROVED)) {
      throw new ForbiddenException({ code: 'IEC_COMMISSIONER_ONLY' });
    }

    if (commission.status === ElectoralCommissionStatus.ACTIVE) {
      if (commission.electionCycle.status !== 'ASSUMED' || !commission.electionCycle.petitionsClosedAt) {
        throw new ConflictException({ code: 'ELECTION_NOT_CONSTITUTIONALLY_COMPLETE' });
      }
      if (!reportReference?.trim()) throw new ConflictException({ code: 'IEC_FINAL_REPORT_REFERENCE_REQUIRED' });
      return this.prisma.$transaction(async (tx) => {
        const updated = await tx.electoralCommission.update({
          where: { id: commissionId },
          data: { status: ElectoralCommissionStatus.CLOSURE_PENDING, closureReportReference: reportReference.trim() },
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

    if (commission.status !== ElectoralCommissionStatus.CLOSURE_PENDING) {
      throw new ConflictException({ code: 'IEC_NOT_CLOSURE_PENDING' });
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.electoralCommission.update({
        where: { id: commissionId },
        data: { status: ElectoralCommissionStatus.CLOSED, closedAt: new Date() },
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

  async submitApplication(organizationId: string, actorUserId: string, memberId: string, cycleId: string, input: {
    positionId: string; runningMateMemberId?: string; statement?: string;
  }) {
    const cycle = await this.prisma.electionCycle.findFirst({ where: { id: cycleId, organizationId } });
    if (!cycle) throw new NotFoundException('Election cycle not found.');
    const now = new Date();
    if (cycle.status !== 'NOMINATIONS_OPEN' ||
        !cycle.nominationsOpenAt || !cycle.nominationsCloseAt ||
        now < cycle.nominationsOpenAt || now >= cycle.nominationsCloseAt) {
      throw new ConflictException({ code: 'ELECTION_NOMINATIONS_CLOSED' });
    }
    const position = await this.prisma.position.findFirst({
      where: { id: input.positionId, organizationId, status: 'ACTIVE', operationallyEnabled: true },
    });
    if (!position) throw new NotFoundException('Elective position not found.');
    if (!position.operationallyEnabled || position.selectionMethod !== 'ELECTIVE') {
      throw new ConflictException({ code: 'POSITION_NOT_ELECTIVE' });
    }
    if (position.code === 'VICE_CHAIRPERSON') {
      throw new ConflictException({ code: 'VICE_CHAIRPERSON_JOINT_TICKET_ONLY', message: 'Vice Chairperson applications are submitted together with the Chairperson joint ticket.' });
    }
    const candidateEligibility = await this.assertEligibleStudent(organizationId, memberId, position.selectionMethod);
    let runningMateMemberId: string | null = null;
    let runningMateEligibility: { policyVersion: string; evaluatedAt: Date; reasonCodes: string[] } | null = null;
    if (position.code === 'CHAIRPERSON') {
      if (!input.runningMateMemberId || input.runningMateMemberId === memberId) {
        throw new ConflictException({ code: 'CHAIRPERSON_JOINT_TICKET_REQUIRED' });
      }
      runningMateEligibility = await this.assertEligibleStudent(organizationId, input.runningMateMemberId, 'ELECTIVE');
      runningMateMemberId = input.runningMateMemberId;
    } else if (input.runningMateMemberId) {
      throw new ConflictException({ code: 'RUNNING_MATE_NOT_ALLOWED_FOR_POSITION' });
    }
    const commission = await this.prisma.electoralCommission.findUnique({ where: { electionCycleId: cycleId } });
    if (!commission || commission.status !== ElectoralCommissionStatus.ACTIVE) {
      throw new ConflictException({ code: 'ACTIVE_IEC_REQUIRED' });
    }
    return this.prisma.$transaction(async (tx) => {
      const application = await tx.electionApplication.create({
        data: {
          organizationId, electionCycleId: cycleId, memberId,
          positionId: position.id, runningMateMemberId,
          statement: input.statement?.trim() || null,
          eligibilityPolicyVersion: candidateEligibility.policyVersion,
          eligibilityEvaluatedAt: candidateEligibility.evaluatedAt,
          eligibilityReasonCodes: candidateEligibility.reasonCodes,
          runningMateEligibilityPolicyVersion: runningMateEligibility?.policyVersion ?? null,
          runningMateEligibilityEvaluatedAt: runningMateEligibility?.evaluatedAt ?? null,
          runningMateEligibilityReasonCodes: runningMateEligibility?.reasonCodes ?? [],
          status: 'SUBMITTED', submittedAt: now,
        },
        include: {
          position: { select: { id: true, code: true, name: true } },
          member: { select: { id: true, memberNumber: true } },
          runningMate: { select: { id: true, memberNumber: true } },
        },
      });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'CREATE',
        entityType: 'ElectionApplication', entityId: application.id,
        newValue: { electionCycleId: cycleId, memberId, positionId: position.id, status: application.status, jointTicket: Boolean(runningMateMemberId) },
      }});
      return application;
    });
  }

  async listMyApplications(organizationId: string, memberId: string) {
    return this.prisma.electionApplication.findMany({
      where: { organizationId, memberId },
      include: { electionCycle: { select: { id: true, title: true, status: true } }, position: { select: { id: true, name: true, code: true } }, runningMate: { select: { id: true, memberNumber: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listApplications(organizationId: string, cycleId: string) {
    const commission = await this.prisma.electoralCommission.findUnique({ where: { electionCycleId: cycleId } });
    if (!commission || commission.organizationId !== organizationId || commission.status !== ElectoralCommissionStatus.ACTIVE) {
      throw new ForbiddenException({ code: 'ACTIVE_IEC_REQUIRED' });
    }
    return this.prisma.electionApplication.findMany({
      where: { organizationId, electionCycleId: cycleId },
      include: { member: { select: { id: true, memberNumber: true, category: true } }, position: { select: { id: true, name: true, code: true } }, runningMate: { select: { id: true, memberNumber: true } } },
      orderBy: { submittedAt: 'asc' },
    });
  }

  async reviewApplication(organizationId: string, actorUserId: string, applicationId: string, status: 'UNDER_REVIEW' | 'CLARIFICATION_REQUIRED' | 'APPROVED' | 'REJECTED', reason?: string) {
    const application = await this.prisma.electionApplication.findFirst({
      where: { id: applicationId, organizationId },
      include: { electionCycle: { include: { commission: { include: { commissioners: true } } } } },
    });
    if (!application) throw new NotFoundException('Election application not found.');
    const commission = application.electionCycle.commission;
    if (!commission || commission.status !== ElectoralCommissionStatus.ACTIVE) throw new ForbiddenException({ code: 'ACTIVE_IEC_REQUIRED' });
    const actorMember = await this.prisma.member.findFirst({ where: { organizationId, userId: actorUserId }, select: { id: true } });
    if (!actorMember || !commission.commissioners.some((c) => c.memberId === actorMember.id && c.status === ElectoralCommissionerStatus.APPROVED)) {
      throw new ForbiddenException({ code: 'IEC_COMMISSIONER_ONLY' });
    }
    if (!['SUBMITTED','UNDER_REVIEW','CLARIFICATION_REQUIRED'].includes(application.status)) {
      throw new ConflictException({ code: 'APPLICATION_NOT_REVIEWABLE' });
    }
    if ((status === 'REJECTED' || status === 'CLARIFICATION_REQUIRED') && !reason?.trim()) {
      throw new ConflictException({ code: 'REVIEW_REASON_REQUIRED' });
    }
    let candidateEligibility: { policyVersion: string; evaluatedAt: Date; reasonCodes: string[] } | null = null;
    let runningMateEligibility: { policyVersion: string; evaluatedAt: Date; reasonCodes: string[] } | null = null;
    if (status === 'APPROVED') {
      const position = await this.prisma.position.findFirst({ where: { id: application.positionId, organizationId } });
      if (!position) throw new NotFoundException('Election position not found.');
      if (!position.operationallyEnabled || position.selectionMethod !== 'ELECTIVE') throw new ConflictException({ code: 'POSITION_NOT_ELECTIVE_OR_DISABLED' });
      candidateEligibility = await this.assertEligibleStudent(organizationId, application.memberId, 'ELECTIVE');
      if (application.runningMateMemberId) {
        runningMateEligibility = await this.assertEligibleStudent(organizationId, application.runningMateMemberId, 'ELECTIVE');
      }
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.electionApplication.update({
        where: { id: applicationId },
        data: {
          status, reviewedAt: new Date(), reviewedBy: actorUserId, reviewReason: reason?.trim() || null,
          ...(candidateEligibility ? {
            eligibilityPolicyVersion: candidateEligibility.policyVersion,
            eligibilityEvaluatedAt: candidateEligibility.evaluatedAt,
            eligibilityReasonCodes: candidateEligibility.reasonCodes,
          } : {}),
          ...(runningMateEligibility ? {
            runningMateEligibilityPolicyVersion: runningMateEligibility.policyVersion,
            runningMateEligibilityEvaluatedAt: runningMateEligibility.evaluatedAt,
            runningMateEligibilityReasonCodes: runningMateEligibility.reasonCodes,
          } : {}),
        },
      });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: status === 'APPROVED' ? 'APPROVE' : status === 'REJECTED' ? 'REJECT' : 'UPDATE',
        entityType: 'ElectionApplication', entityId: applicationId,
        oldValue: { status: application.status },
        newValue: { status, reviewReason: reason?.trim() || null },
      }});
      return updated;
    });
  }



  private async resolveMemberId(organizationId: string, userId: string): Promise<string> {
    const member = await this.prisma.member.findFirst({
      where: { organizationId, userId },
      select: { id: true },
    });
    if (!member) throw new ForbiddenException({ code: 'AUTHENTICATED_USER_HAS_NO_MEMBER_PROFILE' });
    return member.id;
  }

  async getMyEligibility(organizationId: string, userId: string) {
    return this.getMemberEligibility(organizationId, await this.resolveMemberId(organizationId, userId));
  }

  async listMyApplicationsForUser(organizationId: string, userId: string) {
    return this.listMyApplications(organizationId, await this.resolveMemberId(organizationId, userId));
  }

  async submitMyApplication(organizationId: string, userId: string, cycleId: string, input: {
    positionId: string; runningMateMemberId?: string; statement?: string;
  }) {
    return this.submitApplication(organizationId, userId, await this.resolveMemberId(organizationId, userId), cycleId, input);
  }

  async listMemberCycles(organizationId: string) {
    const now = new Date();
    return this.prisma.electionCycle.findMany({
      where: {
        organizationId, status: 'NOMINATIONS_OPEN',
        nominationsOpenAt: { lte: now }, nominationsCloseAt: { gt: now },
      },
      select: { id: true, code: true, title: true, description: true, status: true, nominationsOpenAt: true, nominationsCloseAt: true },
      orderBy: { nominationsCloseAt: 'asc' },
    });
  }

  async listElectivePositions(organizationId: string) {
    return this.prisma.position.findMany({
      where: { organizationId, status: 'ACTIVE', operationallyEnabled: true, selectionMethod: 'ELECTIVE' },
      select: { id: true, code: true, name: true, description: true },
      orderBy: { name: 'asc' },
    });
  }


  async lookupEligibleRunningMate(organizationId: string, memberNumber: string) {
    const member = await this.prisma.member.findFirst({
      where: { organizationId, memberNumber: memberNumber.trim(), category: 'STUDENT' },
      select: { id: true, memberNumber: true, user: { select: { firstName: true, lastName: true } } },
    });
    if (!member) throw new NotFoundException('Eligible Student member was not found.');
    await this.assertEligibleStudent(organizationId, member.id, 'ELECTIVE');
    return { id: member.id, memberNumber: member.memberNumber, displayName: [member.user?.firstName, member.user?.lastName].filter(Boolean).join(' ') };
  }


  async openNominations(organizationId: string, actorUserId: string, cycleId: string, input: {
    nominationsOpenAt: string; nominationsCloseAt: string;
    campaignStartsAt: string; campaignEndsAt: string;
    votingStartsAt: string; votingEndsAt: string;
    universityApprovalReference: string; universityApprovalAt: string;
  }) {
    const cycle = await this.prisma.electionCycle.findFirst({
      where: { id: cycleId, organizationId },
    });
    if (!cycle) throw new NotFoundException('Election cycle not found.');
    if (cycle.status !== 'DRAFT' && cycle.status !== 'ANNOUNCED') {
      throw new ConflictException({ code: 'ELECTION_CYCLE_NOT_READY_FOR_NOMINATIONS' });
    }
    const commission = await this.prisma.electoralCommission.findUnique({
      where: { electionCycleId: cycleId }, include: { commissioners: true },
    });
    if (!commission || commission.status !== ElectoralCommissionStatus.ACTIVE) {
      throw new ConflictException({ code: 'ACTIVE_IEC_REQUIRED' });
    }
    const electedOffices = new Set(commission.commissioners.filter((item) => item.office && item.officeElectionReference).map((item) => item.office));
    if (electedOffices.size !== 3) {
      throw new ConflictException({ code: 'IEC_INTERNAL_LEADERSHIP_INCOMPLETE' });
    }
    const actorMember = await this.prisma.member.findFirst({ where: { organizationId, userId: actorUserId }, select: { id: true } });
    if (!actorMember || !commission.commissioners.some((item) => item.memberId === actorMember.id && item.status === ElectoralCommissionerStatus.APPROVED)) {
      throw new ForbiddenException({ code: 'IEC_COMMISSIONER_ONLY' });
    }
    if (!input.universityApprovalReference?.trim() || !input.universityApprovalAt) {
      throw new ConflictException({ code: 'UNIVERSITY_ELECTION_APPROVAL_REQUIRED' });
    }
    const opensAt = parseInstitutionalDate(input.nominationsOpenAt);
    const closesAt = parseInstitutionalDate(input.nominationsCloseAt);
    const campaignStartsAt = parseInstitutionalDate(input.campaignStartsAt);
    const campaignEndsAt = parseInstitutionalDate(input.campaignEndsAt);
    const votingStartsAt = parseInstitutionalDate(input.votingStartsAt);
    const votingEndsAt = parseInstitutionalDate(input.votingEndsAt);
    const universityApprovalAt = parseInstitutionalDate(input.universityApprovalAt);
    if (![opensAt, closesAt, campaignStartsAt, campaignEndsAt, votingStartsAt, votingEndsAt, universityApprovalAt].every((date) => Number.isFinite(date.getTime())) ||
        closesAt <= opensAt || campaignStartsAt < closesAt || campaignEndsAt <= campaignStartsAt ||
        votingStartsAt < campaignEndsAt || votingEndsAt <= votingStartsAt || universityApprovalAt > opensAt) {
      throw new ConflictException({ code: 'INVALID_ELECTION_TIMETABLE' });
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.electionCycle.update({
        where: { id: cycleId },
        data: {
          status: 'NOMINATIONS_OPEN',
          nominationsOpenAt: opensAt,
          nominationsCloseAt: closesAt,
          campaignStartsAt,
          campaignEndsAt,
          votingStartsAt,
          votingEndsAt,
          universityApprovalReference: input.universityApprovalReference.trim(),
          universityApprovalAt,
        },
      });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'UPDATE',
        entityType: 'ElectionCycle', entityId: cycleId,
        oldValue: { status: cycle.status },
        newValue: { status: updated.status, nominationsOpenAt: opensAt.toISOString(), nominationsCloseAt: closesAt.toISOString(), campaignStartsAt: campaignStartsAt.toISOString(), campaignEndsAt: campaignEndsAt.toISOString(), votingStartsAt: votingStartsAt.toISOString(), votingEndsAt: votingEndsAt.toISOString(), universityApprovalReference: updated.universityApprovalReference, universityApprovalAt: universityApprovalAt.toISOString() },
      }});
      return updated;
    });
  }






  private async assertActiveCommissioner(organizationId: string, actorUserId: string, cycleId: string) {
    const commission = await this.prisma.electoralCommission.findFirst({
      where: { electionCycleId: cycleId, organizationId },
      include: { commissioners: true },
    });
    if (!commission || commission.status !== ElectoralCommissionStatus.ACTIVE) {
      throw new ForbiddenException({ code: 'ACTIVE_IEC_REQUIRED' });
    }
    const actorMember = await this.prisma.member.findFirst({
      where: { organizationId, userId: actorUserId }, select: { id: true },
    });
    if (!actorMember || !commission.commissioners.some((item) =>
      item.memberId === actorMember.id && item.status === ElectoralCommissionerStatus.APPROVED)) {
      throw new ForbiddenException({ code: 'IEC_COMMISSIONER_ONLY' });
    }
    return commission;
  }

  async configureBallotMethod(organizationId: string, actorUserId: string, cycleId: string, input: {
    method: 'PHYSICAL' | 'ELECTRONIC';
    iecResolutionReference: string;
    universityApprovalReference: string;
    universityApprovedAt: string;
  }) {
    const cycle = await this.prisma.electionCycle.findFirst({ where: { id: cycleId, organizationId } });
    if (!cycle) throw new NotFoundException('Election cycle not found.');
    if (cycle.status !== 'NOMINATIONS_OPEN') throw new ConflictException({ code: 'BALLOT_METHOD_CONFIGURATION_LOCKED' });
    const snapshot = await this.prisma.electionVoterRollSnapshot.findUnique({ where: { electionCycleId: cycleId }, select: { id: true } });
    if (!snapshot) throw new ConflictException({ code: 'APPROVED_VOTER_ROLL_REQUIRED' });
    await this.assertActiveCommissioner(organizationId, actorUserId, cycleId);
    if (!['PHYSICAL', 'ELECTRONIC'].includes(input.method) ||
        !input.iecResolutionReference?.trim() || !input.universityApprovalReference?.trim()) {
      throw new ConflictException({ code: 'BALLOT_METHOD_APPROVAL_EVIDENCE_REQUIRED' });
    }
    const approvedAt = parseInstitutionalDate(input.universityApprovedAt);
    if (!Number.isFinite(approvedAt.getTime()) || approvedAt > new Date() ||
        (cycle.votingStartsAt && approvedAt > cycle.votingStartsAt)) {
      throw new ConflictException({ code: 'INVALID_BALLOT_METHOD_APPROVAL_DATE' });
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.electionCycle.update({
        where: { id: cycleId },
        data: {
          ballotMethod: input.method,
          ballotMethodIecResolutionReference: input.iecResolutionReference.trim(),
          ballotMethodUniversityApprovalReference: input.universityApprovalReference.trim(),
          ballotMethodUniversityApprovedAt: approvedAt,
          ballotMethodConfiguredAt: new Date(),
          ballotMethodConfiguredBy: actorUserId,
        },
      });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'UPDATE',
        entityType: 'ElectionCycle', entityId: cycleId,
        oldValue: { ballotMethod: cycle.ballotMethod },
        newValue: {
          ballotMethod: updated.ballotMethod,
          iecResolutionReference: updated.ballotMethodIecResolutionReference,
          universityApprovalReference: updated.ballotMethodUniversityApprovalReference,
          universityApprovedAt: approvedAt.toISOString(),
        },
      }});
      return updated;
    });
  }

  async startCampaign(organizationId: string, actorUserId: string, cycleId: string) {
    const cycle = await this.prisma.electionCycle.findFirst({ where: { id: cycleId, organizationId } });
    if (!cycle) throw new NotFoundException('Election cycle not found.');
    if (cycle.status !== 'NOMINATIONS_OPEN') throw new ConflictException({ code: 'ELECTION_NOT_READY_FOR_CAMPAIGN' });
    const now = new Date();
    if (!cycle.campaignStartsAt || !cycle.campaignEndsAt ||
        now < cycle.campaignStartsAt || now >= cycle.campaignEndsAt) {
      throw new ConflictException({ code: 'OUTSIDE_APPROVED_CAMPAIGN_WINDOW' });
    }
    if (cycle.ballotMethod === 'NOT_CONFIGURED' || !cycle.ballotMethodIecResolutionReference ||
        !cycle.ballotMethodUniversityApprovalReference || !cycle.ballotMethodUniversityApprovedAt) {
      throw new ConflictException({ code: 'APPROVED_BALLOT_METHOD_REQUIRED' });
    }
    await this.assertActiveCommissioner(organizationId, actorUserId, cycleId);
    const snapshot = await this.prisma.electionVoterRollSnapshot.findUnique({ where: { electionCycleId: cycleId }, select: { id: true } });
    if (!snapshot) throw new ConflictException({ code: 'APPROVED_VOTER_ROLL_REQUIRED' });
    const unresolved = await this.prisma.electionApplication.count({
      where: { organizationId, electionCycleId: cycleId, status: { in: ['SUBMITTED', 'UNDER_REVIEW', 'CLARIFICATION_REQUIRED'] } },
    });
    if (unresolved > 0) throw new ConflictException({ code: 'CANDIDATE_VETTING_INCOMPLETE', unresolvedApplications: unresolved });
    const approved = await this.prisma.electionApplication.count({ where: { organizationId, electionCycleId: cycleId, status: 'APPROVED' } });
    if (approved === 0) throw new ConflictException({ code: 'NO_APPROVED_CANDIDATES' });
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.electionCycle.update({ where: { id: cycleId }, data: { status: 'CAMPAIGN' } });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'UPDATE', entityType: 'ElectionCycle', entityId: cycleId,
        oldValue: { status: cycle.status }, newValue: { status: updated.status, campaignStartsAt: cycle.campaignStartsAt, campaignEndsAt: cycle.campaignEndsAt },
      }});
      return updated;
    });
  }

  async openVoting(organizationId: string, actorUserId: string, cycleId: string) {
    const cycle = await this.prisma.electionCycle.findFirst({ where: { id: cycleId, organizationId } });
    if (!cycle) throw new NotFoundException('Election cycle not found.');
    if (cycle.status !== 'CAMPAIGN') throw new ConflictException({ code: 'ELECTION_NOT_IN_CAMPAIGN' });
    const now = new Date();
    if (!cycle.votingStartsAt || !cycle.votingEndsAt || now < cycle.votingStartsAt || now >= cycle.votingEndsAt) {
      throw new ConflictException({ code: 'OUTSIDE_APPROVED_VOTING_WINDOW' });
    }
    await this.assertActiveCommissioner(organizationId, actorUserId, cycleId);
    if (cycle.ballotMethod === 'ELECTRONIC') {
      throw new ConflictException({ code: 'ELECTRONIC_BALLOT_ENGINE_NOT_AVAILABLE', message: 'Electronic voting remains disabled until the anonymous ballot and exactly-once vote engine is implemented and independently reviewed.' });
    }
    if (cycle.ballotMethod !== 'PHYSICAL' || !cycle.ballotMethodIecResolutionReference ||
        !cycle.ballotMethodUniversityApprovalReference || !cycle.ballotMethodUniversityApprovedAt) {
      throw new ConflictException({ code: 'APPROVED_PHYSICAL_BALLOT_METHOD_REQUIRED' });
    }
    const snapshot = await this.prisma.electionVoterRollSnapshot.findUnique({ where: { electionCycleId: cycleId }, select: { id: true } });
    if (!snapshot) throw new ConflictException({ code: 'APPROVED_VOTER_ROLL_REQUIRED' });
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.electionCycle.update({ where: { id: cycleId }, data: { status: 'VOTING' } });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'UPDATE', entityType: 'ElectionCycle', entityId: cycleId,
        oldValue: { status: cycle.status }, newValue: { status: updated.status, ballotMethod: cycle.ballotMethod },
      }});
      return updated;
    });
  }

  async closeVoting(organizationId: string, actorUserId: string, cycleId: string) {
    const cycle = await this.prisma.electionCycle.findFirst({ where: { id: cycleId, organizationId } });
    if (!cycle) throw new NotFoundException('Election cycle not found.');
    if (cycle.status !== 'VOTING') throw new ConflictException({ code: 'ELECTION_NOT_VOTING' });
    if (!cycle.votingEndsAt || new Date() < cycle.votingEndsAt) {
      throw new ConflictException({ code: 'VOTING_WINDOW_NOT_ENDED' });
    }
    await this.assertActiveCommissioner(organizationId, actorUserId, cycleId);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.electionCycle.update({ where: { id: cycleId }, data: { status: 'TALLY_PENDING' } });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'UPDATE', entityType: 'ElectionCycle', entityId: cycleId,
        oldValue: { status: cycle.status }, newValue: { status: updated.status },
      }});
      return updated;
    });
  }

  async freezeVoterRoll(organizationId: string, actorUserId: string, cycleId: string, input: {
    cutoffAt: string;
    approvalReference: string;
  }) {
    const cycle = await this.prisma.electionCycle.findFirst({ where: { id: cycleId, organizationId } });
    if (!cycle) throw new NotFoundException('Election cycle not found.');
    if (cycle.status !== 'NOMINATIONS_OPEN' || !cycle.nominationsCloseAt ||
        !cycle.universityApprovalReference || !cycle.universityApprovalAt) {
      throw new ConflictException({ code: 'ELECTION_NOT_READY_FOR_VOTER_ROLL' });
    }
    if (!cycle.votingStartsAt || !cycle.votingEndsAt || cycle.votingEndsAt <= cycle.votingStartsAt) {
      throw new ConflictException({ code: 'VOTING_WINDOW_NOT_CONFIGURED' });
    }
    const cutoffAt = parseInstitutionalDate(input.cutoffAt);
    if (!Number.isFinite(cutoffAt.getTime()) || cutoffAt > new Date() ||
        cutoffAt < cycle.nominationsCloseAt || cutoffAt > cycle.votingStartsAt) {
      throw new ConflictException({ code: 'INVALID_VOTER_ROLL_CUTOFF' });
    }
    if (!input.approvalReference?.trim()) {
      throw new ConflictException({ code: 'VOTER_ROLL_APPROVAL_REFERENCE_REQUIRED' });
    }
    const commission = await this.prisma.electoralCommission.findUnique({
      where: { electionCycleId: cycleId }, include: { commissioners: true },
    });
    if (!commission || commission.status !== ElectoralCommissionStatus.ACTIVE) {
      throw new ForbiddenException({ code: 'ACTIVE_IEC_REQUIRED' });
    }
    const actorMember = await this.prisma.member.findFirst({
      where: { organizationId, userId: actorUserId }, select: { id: true },
    });
    if (!actorMember || !commission.commissioners.some((item) =>
      item.memberId === actorMember.id && item.status === ElectoralCommissionerStatus.APPROVED)) {
      throw new ForbiddenException({ code: 'IEC_COMMISSIONER_ONLY' });
    }
    const unresolved = await this.prisma.electionApplication.count({
      where: {
        organizationId, electionCycleId: cycleId,
        status: { in: ['SUBMITTED', 'UNDER_REVIEW', 'CLARIFICATION_REQUIRED'] },
      },
    });
    if (unresolved > 0) throw new ConflictException({ code: 'CANDIDATE_VETTING_INCOMPLETE', unresolvedApplications: unresolved });
    const approvedCandidates = await this.prisma.electionApplication.count({
      where: { organizationId, electionCycleId: cycleId, status: 'APPROVED' },
    });
    if (approvedCandidates === 0) throw new ConflictException({ code: 'NO_APPROVED_CANDIDATES' });
    const existing = await this.prisma.electionVoterRollSnapshot.findUnique({ where: { electionCycleId: cycleId } });
    if (existing) throw new ConflictException({ code: 'VOTER_ROLL_ALREADY_FROZEN', snapshotId: existing.id });

    const students = await this.prisma.member.findMany({
      where: { organizationId, category: 'STUDENT' },
      include: { user: { select: { status: true } }, membershipPeriods: true },
    });
    const { evaluateMembershipEligibility } = await import('../members/membership-eligibility');
    const eligible = students.filter((member) => evaluateMembershipEligibility({
      organizationId,
      purpose: 'VOTE',
      evaluatedAt: cutoffAt,
      requiresActiveUser: true,
      member: {
        organizationId: member.organizationId,
        category: member.category,
        status: member.status,
        activationStatus: member.activationStatus,
        userStatus: member.user?.status ?? null,
        studentEntitlement: member.studentEntitlementStatus,
        graduationStatus: 'NOT_APPLICABLE',
        membershipPeriods: member.membershipPeriods.map((period) => ({
          status: period.status, startsAt: period.startsAt, endsAt: period.endsAt,
        })),
      },
    }).eligible);
    const eligibleIds = eligible.map((member) => member.id).sort();
    if (eligibleIds.length === 0) throw new ConflictException({ code: 'VOTER_ROLL_HAS_NO_ELIGIBLE_STUDENTS' });
    const snapshotHash = hashVoterRoll({
      electionCycleId: cycleId,
      cutoffAt,
      policyVersion: 'KUHRSA-MEMBERSHIP-ELIGIBILITY-1',
      eligibleMemberIds: eligibleIds,
    });

    return this.prisma.$transaction(async (tx) => {
      const snapshot = await tx.electionVoterRollSnapshot.create({
        data: {
          organizationId, electionCycleId: cycleId, cutoffAt,
          approvedAt: new Date(), approvedBy: actorUserId,
          approvalReference: input.approvalReference.trim(),
          policyVersion: 'KUHRSA-MEMBERSHIP-ELIGIBILITY-1',
          eligibleCount: eligible.length, ineligibleCount: students.length - eligible.length,
          snapshotHash, createdBy: actorUserId,
          entries: { createMany: { data: eligible.map((member) => ({
            organizationId, memberId: member.id, memberNumberSnapshot: member.memberNumber,
          })) } },
        },
      });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'APPROVE',
        entityType: 'ElectionVoterRollSnapshot', entityId: snapshot.id,
        newValue: {
          electionCycleId: cycleId, cutoffAt: cutoffAt.toISOString(),
          eligibleCount: snapshot.eligibleCount, ineligibleCount: snapshot.ineligibleCount,
          snapshotHash, policyVersion: snapshot.policyVersion,
          approvalReference: snapshot.approvalReference,
        },
      }});
      return snapshot;
    });
  }

  async getVoterRollSummary(organizationId: string, cycleId: string, actorUserId: string) {
    const commission = await this.prisma.electoralCommission.findUnique({
      where: { electionCycleId: cycleId }, include: { commissioners: true },
    });
    if (!commission || commission.organizationId !== organizationId ||
        commission.status !== ElectoralCommissionStatus.ACTIVE) {
      throw new ForbiddenException({ code: 'ACTIVE_IEC_REQUIRED' });
    }
    const actorMember = await this.prisma.member.findFirst({
      where: { organizationId, userId: actorUserId }, select: { id: true },
    });
    if (!actorMember || !commission.commissioners.some((item) =>
      item.memberId === actorMember.id && item.status === ElectoralCommissionerStatus.APPROVED)) {
      throw new ForbiddenException({ code: 'IEC_COMMISSIONER_ONLY' });
    }
    const snapshot = await this.prisma.electionVoterRollSnapshot.findUnique({
      where: { electionCycleId: cycleId },
      select: {
        id: true, cutoffAt: true, frozenAt: true, approvedAt: true,
        approvalReference: true, policyVersion: true, eligibleCount: true,
        ineligibleCount: true, snapshotHash: true,
      },
    });
    return snapshot;
  }

  private async assertEligibleStudent(
    organizationId: string,
    memberId: string,
    selectionMethod: 'ELECTIVE',
  ) {
    const member = await this.prisma.member.findFirst({
      where: { id: memberId, organizationId, category: 'STUDENT' },
      include: { user: { select: { status: true } }, membershipPeriods: true },
    });
    const { evaluateMembershipEligibility } = await import('../members/membership-eligibility');
    const decision = evaluateMembershipEligibility({
      organizationId,
      purpose: 'ELECTIVE_CANDIDACY',
      evaluatedAt: new Date(),
      requiresActiveUser: true,
      positionSelectionMethod: selectionMethod,
      member: member ? {
        organizationId: member.organizationId,
        category: member.category,
        status: member.status,
        activationStatus: member.activationStatus,
        userStatus: member.user?.status ?? null,
        studentEntitlement: member.studentEntitlementStatus,
        graduationStatus: 'NOT_APPLICABLE',
        membershipPeriods: member.membershipPeriods.map((period) => ({
          status: period.status,
          startsAt: period.startsAt,
          endsAt: period.endsAt,
        })),
      } : null,
    });
    if (!decision.eligible) {
      throw new ForbiddenException({
        code: 'ELECTION_CANDIDATE_INELIGIBLE',
        reasonCodes: decision.reasonCodes,
        policyVersion: decision.policyVersion,
      });
    }
    return decision;
  }

  async getMemberEligibility(organizationId: string, memberId: string) {
    const member = await this.prisma.member.findFirst({
      where: { id: memberId, organizationId },
      include: { user: { select: { status: true } }, membershipPeriods: true },
    });
    if (!member) throw new NotFoundException('Member not found.');
    const { evaluateMembershipEligibility } = await import('../members/membership-eligibility');
    return evaluateMembershipEligibility({
      organizationId,
      purpose: 'VOTE',
      evaluatedAt: new Date(),
      requiresActiveUser: true,
      member: {
        organizationId: member.organizationId,
        category: member.category,
        status: member.status,
        activationStatus: member.activationStatus,
        userStatus: member.user?.status ?? null,
        studentEntitlement: member.studentEntitlementStatus,
        graduationStatus: member.category === 'ALUMNI' ? 'UNCONFIRMED' : 'NOT_APPLICABLE',
        membershipPeriods: member.membershipPeriods.map((period) => ({
          status: period.status, startsAt: period.startsAt, endsAt: period.endsAt,
        })),
      },
    });
  }


  async recordTally(organizationId: string, actorUserId: string, cycleId: string, input: {
    evidenceReference: string; iecResolutionReference: string;
    results: Array<{ positionId: string; candidates: Array<{ applicationId: string; votes: number }>; validVotes?: number; invalidVotes?: number }>;
  }) {
    const cycle = await this.prisma.electionCycle.findFirst({ where: { id: cycleId, organizationId } });
    if (!cycle) throw new NotFoundException('Election cycle not found.');
    if (cycle.status !== 'TALLY_PENDING') throw new ConflictException({ code: 'ELECTION_NOT_READY_FOR_TALLY' });
    await this.assertActiveCommissioner(organizationId, actorUserId, cycleId);
    if (!input.evidenceReference?.trim() || !input.iecResolutionReference?.trim() ||
        !Array.isArray(input.results) || input.results.length === 0) {
      throw new ConflictException({ code: 'TALLY_EVIDENCE_AND_RESULTS_REQUIRED' });
    }
    const snapshot = await this.prisma.electionVoterRollSnapshot.findUnique({
      where: { electionCycleId: cycleId }, select: { eligibleCount: true },
    });
    if (!snapshot) throw new ConflictException({ code: 'APPROVED_VOTER_ROLL_REQUIRED' });
    const approved = await this.prisma.electionApplication.findMany({
      where: { organizationId, electionCycleId: cycleId, status: 'APPROVED' },
      select: { id: true, positionId: true },
    });
    const submittedApplicationIds = new Set<string>();
    const submittedPositions = new Set<string>();
    const normalizedResults = input.results.map((result) => {
      if (!result.positionId || !Array.isArray(result.candidates) || result.candidates.length === 0 ||
          submittedPositions.has(result.positionId)) throw new ConflictException({ code: 'INVALID_TALLY_POSITION_RESULTS' });
      submittedPositions.add(result.positionId);
      let votesTotal = 0;
      const candidates = result.candidates.map((candidate) => {
        if (!Number.isSafeInteger(candidate.votes) || candidate.votes < 0 ||
            submittedApplicationIds.has(candidate.applicationId)) throw new ConflictException({ code: 'INVALID_TALLY_CANDIDATE_VOTES' });
        const application = approved.find((item) => item.id === candidate.applicationId && item.positionId === result.positionId);
        if (!application) throw new ConflictException({ code: 'TALLY_CANDIDATE_NOT_APPROVED_FOR_POSITION' });
        submittedApplicationIds.add(candidate.applicationId);
        votesTotal += candidate.votes;
        if (!Number.isSafeInteger(votesTotal)) throw new ConflictException({ code: 'TALLY_VOTE_TOTAL_OUT_OF_RANGE' });
        return { applicationId: candidate.applicationId, votes: candidate.votes };
      });
      const expected = approved.filter((item) => item.positionId === result.positionId).map((item) => item.id).sort();
      const supplied = candidates.map((item) => item.applicationId).sort();
      if (expected.length !== supplied.length || expected.some((id, index) => id !== supplied[index])) {
        throw new ConflictException({ code: 'TALLY_MUST_INCLUDE_EVERY_APPROVED_CANDIDATE_FOR_POSITION' });
      }
      const validVotes = result.validVotes ?? votesTotal;
      const invalidVotes = result.invalidVotes ?? 0;
      if (!Number.isSafeInteger(validVotes) || !Number.isSafeInteger(invalidVotes) || validVotes !== votesTotal ||
          invalidVotes < 0 || validVotes + invalidVotes > snapshot.eligibleCount) {
        throw new ConflictException({ code: 'TALLY_TOTALS_EXCEED_VOTER_ROLL_OR_ARE_INVALID' });
      }
      return { positionId: result.positionId, candidates, validVotes, invalidVotes };
    });
    const expectedPositions = new Set(approved.map((item) => item.positionId));
    if (expectedPositions.size !== submittedPositions.size ||
        [...expectedPositions].some((id) => !submittedPositions.has(id))) {
      throw new ConflictException({ code: 'TALLY_MUST_COVER_ALL_APPROVED_ELECTIVE_POSITIONS' });
    }
    return this.prisma.$transaction(async (tx) => {
      const tally = await tx.electionTally.create({ data: {
        organizationId, electionCycleId: cycleId, results: normalizedResults,
        eligibleVoterCount: snapshot.eligibleCount,
        evidenceReference: input.evidenceReference.trim(),
        iecResolutionReference: input.iecResolutionReference.trim(),
        declaredAt: new Date(), declaredBy: actorUserId,
      }});
      const updated = await tx.electionCycle.update({ where: { id: cycleId }, data: { status: 'PETITIONS' } });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'APPROVE', entityType: 'ElectionTally', entityId: tally.id,
        newValue: { electionCycleId: cycleId, evidenceReference: tally.evidenceReference,
          iecResolutionReference: tally.iecResolutionReference, declaredAt: tally.declaredAt.toISOString(),
          eligibleVoterCount: tally.eligibleVoterCount, resultPositionCount: normalizedResults.length },
      }});
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'UPDATE', entityType: 'ElectionCycle', entityId: cycleId,
        oldValue: { status: cycle.status }, newValue: { status: updated.status },
      }});
      return tally;
    });
  }

  async getTally(organizationId: string, cycleId: string) {
    const tally = await this.prisma.electionTally.findFirst({ where: { organizationId, electionCycleId: cycleId } });
    if (!tally) throw new NotFoundException('Election tally has not been declared.');
    return tally;
  }

  async filePetition(organizationId: string, actorUserId: string, cycleId: string, input: {
    grounds: string; evidenceReference: string;
  }) {
    const member = await this.prisma.member.findFirst({
      where: { organizationId, userId: actorUserId }, select: { id: true },
    });
    if (!member) throw new ForbiddenException({ code: 'ELECTION_PETITION_MEMBER_ACCOUNT_REQUIRED' });
    const tally = await this.prisma.electionTally.findFirst({ where: { organizationId, electionCycleId: cycleId } });
    if (!tally) throw new ConflictException({ code: 'RESULTS_NOT_DECLARED' });
    const now = new Date();
    if (now < tally.declaredAt || now.getTime() > tally.declaredAt.getTime() + 48 * 60 * 60 * 1000) {
      throw new ConflictException({ code: 'ELECTION_PETITION_WINDOW_CLOSED', petitionDeadline: new Date(tally.declaredAt.getTime() + 48 * 60 * 60 * 1000).toISOString() });
    }
    const [voter, candidate] = await Promise.all([
      this.prisma.electionEligibleVoter.findFirst({
        where: { organizationId, snapshot: { is: { electionCycleId: cycleId } }, memberId: member.id }, select: { id: true },
      }),
      this.prisma.electionApplication.findFirst({
        where: { organizationId, electionCycleId: cycleId, memberId: member.id, status: 'APPROVED' }, select: { id: true },
      }),
    ]);
    if (!voter && !candidate) throw new ForbiddenException({ code: 'PETITION_FILER_MUST_BE_A_CANDIDATE_OR_VOTER' });
    if (!input.grounds?.trim() || !input.evidenceReference?.trim()) {
      throw new ConflictException({ code: 'PETITION_GROUNDS_AND_EVIDENCE_REQUIRED' });
    }
    return this.prisma.$transaction(async (tx) => {
      const petition = await tx.electionPetition.create({ data: {
        organizationId, electionCycleId: cycleId, filerMemberId: member.id,
        filerRole: candidate && voter ? 'CANDIDATE_AND_VOTER' : candidate ? 'CANDIDATE' : 'VOTER',
        grounds: input.grounds.trim(), evidenceReference: input.evidenceReference.trim(),
      }});
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'CREATE', entityType: 'ElectionPetition', entityId: petition.id,
        newValue: { electionCycleId: cycleId, filerRole: petition.filerRole, status: petition.status },
      }});
      return petition;
    });
  }

  async listPetitions(organizationId: string, cycleId: string) {
    const cycle = await this.prisma.electionCycle.findFirst({ where: { id: cycleId, organizationId }, select: { id: true } });
    if (!cycle) throw new NotFoundException('Election cycle not found.');
    return this.prisma.electionPetition.findMany({
      where: { organizationId, electionCycleId: cycleId },
      include: { conflicts: { select: { commissionerId: true, declaration: true, reason: true, declaredAt: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  async declarePetitionConflict(organizationId: string, actorUserId: string, petitionId: string, input: {
    declaration: 'NO_CONFLICT' | 'RECUSED'; reason?: string;
  }) {
    const petition = await this.prisma.electionPetition.findFirst({ where: { id: petitionId, organizationId } });
    if (!petition) throw new NotFoundException('Election petition not found.');
    if (petition.status !== 'FILED' && petition.status !== 'UNDER_REVIEW') {
      throw new ConflictException({ code: 'PETITION_NO_LONGER_UNDER_REVIEW' });
    }
    const commission = await this.assertActiveCommissioner(organizationId, actorUserId, petition.electionCycleId);
    const actorMember = await this.prisma.member.findFirst({ where: { organizationId, userId: actorUserId }, select: { id: true } });
    const commissioner = commission.commissioners.find((item) => item.memberId === actorMember?.id && item.status === 'APPROVED');
    if (!commissioner) throw new ForbiddenException({ code: 'IEC_COMMISSIONER_ONLY' });
    if (!['NO_CONFLICT', 'RECUSED'].includes(input.declaration) ||
        (input.declaration === 'RECUSED' && !input.reason?.trim())) {
      throw new ConflictException({ code: 'PETITION_CONFLICT_DECLARATION_INVALID' });
    }
    const existing = await this.prisma.electionPetitionConflict.findUnique({
      where: { petitionId_commissionerId: { petitionId, commissionerId: commissioner.id } },
    });
    if (existing) throw new ConflictException({ code: 'PETITION_CONFLICT_ALREADY_DECLARED' });
    return this.prisma.$transaction(async (tx) => {
      const record = await tx.electionPetitionConflict.create({ data: {
        organizationId, petitionId, commissionerId: commissioner.id,
        declaration: input.declaration, reason: input.reason?.trim() || null, declaredBy: actorUserId,
      }});
      await tx.electionPetition.update({ where: { id: petitionId }, data: { status: 'UNDER_REVIEW' } });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'CREATE', entityType: 'ElectionPetitionConflict', entityId: record.id,
        newValue: { petitionId, commissionerId: commissioner.id, declaration: record.declaration },
      }});
      return record;
    });
  }

  async determinePetition(organizationId: string, actorUserId: string, petitionId: string, input: {
    decisionText: string; resolutionReference: string;
  }) {
    const petition = await this.prisma.electionPetition.findFirst({ where: { id: petitionId, organizationId } });
    if (!petition) throw new NotFoundException('Election petition not found.');
    if (petition.status !== 'FILED' && petition.status !== 'UNDER_REVIEW') {
      throw new ConflictException({ code: 'PETITION_ALREADY_DETERMINED' });
    }
    const commission = await this.assertActiveCommissioner(organizationId, actorUserId, petition.electionCycleId);
    const actorMember = await this.prisma.member.findFirst({ where: { organizationId, userId: actorUserId }, select: { id: true } });
    const actorCommissioner = commission.commissioners.find((item) => item.memberId === actorMember?.id && item.status === 'APPROVED');
    if (!actorCommissioner) throw new ForbiddenException({ code: 'IEC_COMMISSIONER_ONLY' });
    const declarations = await this.prisma.electionPetitionConflict.findMany({ where: { organizationId, petitionId } });
    if (declarations.length !== commission.commissioners.filter((item) => item.status === 'APPROVED').length) {
      throw new ConflictException({ code: 'ALL_COMMISSIONERS_MUST_DECLARE_CONFLICT_STATUS' });
    }
    const ownDeclaration = declarations.find((item) => item.commissionerId === actorCommissioner.id);
    if (!ownDeclaration || ownDeclaration.declaration !== 'NO_CONFLICT') {
      throw new ForbiddenException({ code: 'RECUSED_COMMISSIONER_CANNOT_RECORD_DETERMINATION' });
    }
    if (!input.decisionText?.trim() || !input.resolutionReference?.trim()) {
      throw new ConflictException({ code: 'IEC_DETERMINATION_RESOLUTION_REQUIRED' });
    }
    const decidedAt = new Date();
    const late = decidedAt.getTime() > petition.createdAt.getTime() + 7 * 24 * 60 * 60 * 1000;
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.electionPetition.update({ where: { id: petitionId }, data: {
        status: 'DETERMINED', decisionText: input.decisionText.trim(),
        decisionResolutionReference: input.resolutionReference.trim(), decidedAt, recordedBy: actorUserId,
      }});
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'APPROVE', entityType: 'ElectionPetition', entityId: petitionId,
        oldValue: { status: petition.status },
        newValue: { status: updated.status, decisionResolutionReference: updated.decisionResolutionReference, decidedAt: decidedAt.toISOString(), determinationLate: late },
      }});
      return updated;
    });
  }

  async finalizeResults(organizationId: string, actorUserId: string, cycleId: string, resolutionReference: string) {
    const cycle = await this.prisma.electionCycle.findFirst({ where: { id: cycleId, organizationId } });
    if (!cycle) throw new NotFoundException('Election cycle not found.');
    if (cycle.status !== 'PETITIONS') throw new ConflictException({ code: 'ELECTION_NOT_IN_PETITION_STAGE' });
    const tally = await this.prisma.electionTally.findUnique({ where: { electionCycleId: cycleId } });
    if (!tally) throw new ConflictException({ code: 'DECLARED_TALLY_REQUIRED' });
    const petitionDeadline = new Date(tally.declaredAt.getTime() + 48 * 60 * 60 * 1000);
    if (new Date() < petitionDeadline) throw new ConflictException({ code: 'PETITION_WINDOW_NOT_EXPIRED', petitionDeadline: petitionDeadline.toISOString() });
    const openPetitions = await this.prisma.electionPetition.count({
      where: { organizationId, electionCycleId: cycleId, status: { not: 'DETERMINED' } },
    });
    if (openPetitions > 0) throw new ConflictException({ code: 'UNRESOLVED_ELECTION_PETITIONS', count: openPetitions });
    if (!resolutionReference?.trim()) throw new ConflictException({ code: 'FINAL_RESULTS_RESOLUTION_REQUIRED' });
    await this.assertActiveCommissioner(organizationId, actorUserId, cycleId);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.electionCycle.update({
        where: { id: cycleId },
        data: { status: 'FINAL_RESULTS', finalResultsAt: new Date(), petitionsClosedAt: new Date(), finalResultsResolutionReference: resolutionReference.trim() },
      });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'APPROVE', entityType: 'ElectionCycle', entityId: cycleId,
        oldValue: { status: cycle.status }, newValue: { status: updated.status, resolutionReference: resolutionReference.trim() },
      }});
      return updated;
    });
  }


  async recordOathCompletion(organizationId: string, actorUserId: string, cycleId: string, evidenceReference: string) {
    const cycle = await this.prisma.electionCycle.findFirst({ where: { id: cycleId, organizationId } });
    if (!cycle) throw new NotFoundException('Election cycle not found.');
    if (cycle.status !== 'FINAL_RESULTS') throw new ConflictException({ code: 'FINAL_RESULTS_REQUIRED_BEFORE_OATH' });
    if (!evidenceReference?.trim()) throw new ConflictException({ code: 'OATH_EVIDENCE_REFERENCE_REQUIRED' });
    await this.assertActiveCommissioner(organizationId, actorUserId, cycleId);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.electionCycle.update({ where: { id: cycleId }, data: {
        status: 'OATH_PENDING', oathCompletedAt: new Date(), oathEvidenceReference: evidenceReference.trim(),
      }});
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'APPROVE', entityType: 'ElectionCycle', entityId: cycleId,
        oldValue: { status: cycle.status }, newValue: { status: updated.status, oathEvidenceReference: updated.oathEvidenceReference, oathCompletedAt: updated.oathCompletedAt?.toISOString() },
      }});
      return updated;
    });
  }

  async recordAssumption(organizationId: string, actorUserId: string, cycleId: string, evidenceReference: string) {
    const cycle = await this.prisma.electionCycle.findFirst({ where: { id: cycleId, organizationId } });
    if (!cycle) throw new NotFoundException('Election cycle not found.');
    if (cycle.status !== 'OATH_PENDING' || !cycle.oathCompletedAt || !cycle.oathEvidenceReference) {
      throw new ConflictException({ code: 'OATH_COMPLETION_REQUIRED_BEFORE_ASSUMPTION' });
    }
    if (!evidenceReference?.trim()) throw new ConflictException({ code: 'ASSUMPTION_EVIDENCE_REFERENCE_REQUIRED' });
    await this.assertActiveCommissioner(organizationId, actorUserId, cycleId);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.electionCycle.update({ where: { id: cycleId }, data: {
        status: 'ASSUMED', assumedAt: new Date(), assumptionEvidenceReference: evidenceReference.trim(),
      }});
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'APPROVE', entityType: 'ElectionCycle', entityId: cycleId,
        oldValue: { status: cycle.status }, newValue: { status: updated.status, assumptionEvidenceReference: updated.assumptionEvidenceReference, assumedAt: updated.assumedAt?.toISOString() },
      }});
      return updated;
    });
  }

  async listMemberPetitionCycles(organizationId: string, actorUserId: string) {
    const member = await this.prisma.member.findFirst({ where: { organizationId, userId: actorUserId }, select: { id: true } });
    if (!member) return [];
    const cycles = await this.prisma.electionCycle.findMany({
      where: { organizationId, status: 'PETITIONS', tally: { isNot: null } },
      include: { tally: { select: { declaredAt: true } } },
      orderBy: { createdAt: 'desc' },
    });
    const now = Date.now();
    return cycles.filter((cycle) => cycle.tally &&
      now >= cycle.tally.declaredAt.getTime() &&
      now <= cycle.tally.declaredAt.getTime() + 48 * 60 * 60 * 1000
    ).map((cycle) => ({
      id: cycle.id, code: cycle.code, title: cycle.title, status: cycle.status,
      declaredAt: cycle.tally!.declaredAt,
      petitionDeadline: new Date(cycle.tally!.declaredAt.getTime() + 48 * 60 * 60 * 1000),
    }));
  }

}
