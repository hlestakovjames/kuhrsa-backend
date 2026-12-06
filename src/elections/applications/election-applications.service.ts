import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ElectionApplicationStatus,
  ElectoralCommissionStatus,
  ElectoralCommissionerStatus,
  PositionSelectionMethod,
} from '../../../generated/prisma/client';
import { evaluateMembershipEligibility, EligibilityDecision } from '../../members/membership-eligibility';
import { PrismaService } from '../../prisma/prisma.service';

type ReviewStatus =
  | 'UNDER_REVIEW'
  | 'CLARIFICATION_REQUIRED'
  | 'APPROVED'
  | 'REJECTED';

@Injectable()
export class ElectionApplicationsService {
  constructor(private readonly prisma: PrismaService) {}

  private async resolveMemberId(organizationId: string, userId: string): Promise<string> {
    const member = await this.prisma.member.findFirst({
      where: { organizationId, userId },
      select: { id: true },
    });
    if (!member) {
      throw new ForbiddenException({ code: 'AUTHENTICATED_USER_HAS_NO_MEMBER_PROFILE' });
    }
    return member.id;
  }

  private evaluateMember(
    organizationId: string,
    member: {
      organizationId: string;
      category: 'STUDENT' | 'ALUMNI' | 'LECTURER';
      status: 'PENDING' | 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'ARCHIVED';
      activationStatus: 'NOT_REQUIRED' | 'PENDING' | 'COMPLETED' | 'EXPIRED';
      studentEntitlementStatus: 'UNVERIFIED' | 'VERIFIED' | 'LIMIT_REACHED' | 'NOT_APPLICABLE';
      disciplinaryStatus: 'CLEAR' | 'UNDER_REVIEW' | 'SANCTIONED';
      user: { status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'LOCKED' } | null;
      hasOutstandingDebt?: boolean;
      membershipPeriods: Array<{
        status: 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED';
        startsAt: Date;
        endsAt: Date;
      }>;
    } | null,
  ): EligibilityDecision {
    return evaluateMembershipEligibility({
      organizationId,
      purpose: 'ELECTIVE_CANDIDACY',
      evaluatedAt: new Date(),
      requiresActiveUser: true,
      positionSelectionMethod: 'ELECTIVE',
      member: member
        ? {
            organizationId: member.organizationId,
            category: member.category,
            status: member.status,
            activationStatus: member.activationStatus,
            userStatus: member.user?.status ?? null,
            studentEntitlement: member.studentEntitlementStatus,
            graduationStatus: 'NOT_APPLICABLE',
            disciplinaryStatus: member.disciplinaryStatus,
            hasOutstandingDebt: member.hasOutstandingDebt,
            membershipPeriods: member.membershipPeriods.map((period) => ({
              status: period.status,
              startsAt: period.startsAt,
              endsAt: period.endsAt,
            })),
          }
        : null,
    });
  }

  private async assertEligibleStudent(organizationId: string, memberId: string) {
    const member = await this.prisma.member.findFirst({
      where: { id: memberId, organizationId },
      include: {
        user: { select: { status: true } },
        membershipPeriods: true,
        memberCharges: { where: { balance: { gt: 0 }, status: { notIn: ['WAIVED', 'CANCELLED'] } }, select: { id: true } },
      },
    });
    const decision = this.evaluateMember(organizationId, member ? { ...member, hasOutstandingDebt: (member.memberCharges?.length ?? 0) > 0 } : null);
    if (!decision.eligible) {
      throw new ForbiddenException({
        code: 'ELECTION_CANDIDATE_INELIGIBLE',
        reasonCodes: decision.reasonCodes,
        policyVersion: decision.policyVersion,
      });
    }
    return decision;
  }

  async getMyEligibility(organizationId: string, userId: string) {
    const memberId = await this.resolveMemberId(organizationId, userId);
    const member = await this.prisma.member.findFirst({
      where: { id: memberId, organizationId },
      include: {
        user: { select: { status: true } },
        membershipPeriods: true,
        memberCharges: { where: { balance: { gt: 0 }, status: { notIn: ['WAIVED', 'CANCELLED'] } }, select: { id: true } },
      },
    });
    if (!member) throw new NotFoundException('Member not found.');
    return this.evaluateMember(organizationId, { ...member, hasOutstandingDebt: (member.memberCharges?.length ?? 0) > 0 });
  }

  async listOpenCycles(organizationId: string) {
    const now = new Date();
    return this.prisma.electionCycle.findMany({
      where: {
        organizationId,
        status: 'NOMINATIONS_OPEN',
        nominationsOpenAt: { lte: now },
        nominationsCloseAt: { gt: now },
        commission: { is: { status: ElectoralCommissionStatus.ACTIVE } },
      },
      select: {
        id: true,
        code: true,
        title: true,
        status: true,
        nominationsOpenAt: true,
        nominationsCloseAt: true,
      },
      orderBy: { nominationsCloseAt: 'asc' },
    });
  }

  async listElectivePositions(organizationId: string) {
    return this.prisma.position.findMany({
      where: {
        organizationId,
        status: 'ACTIVE',
        operationallyEnabled: true,
        selectionMethod: PositionSelectionMethod.ELECTIVE,
        code: { not: 'VICE_CHAIRPERSON' },
      },
      select: { id: true, code: true, name: true, description: true },
      orderBy: { name: 'asc' },
    });
  }

  async lookupRunningMate(organizationId: string, actorUserId: string, memberNumber: string) {
    const normalized = memberNumber?.trim();
    if (!normalized) throw new ConflictException({ code: 'RUNNING_MATE_MEMBER_NUMBER_REQUIRED' });
    const actorMemberId = await this.resolveMemberId(organizationId, actorUserId);
    const member = await this.prisma.member.findFirst({
      where: { organizationId, memberNumber: normalized },
      include: {
        user: { select: { firstName: true, lastName: true, status: true } },
        membershipPeriods: true,
        memberCharges: { where: { balance: { gt: 0 }, status: { notIn: ['WAIVED', 'CANCELLED'] } }, select: { id: true } },
      },
    });
    if (!member) throw new NotFoundException('KUHRSA member number was not found.');
    if (member.id === actorMemberId) {
      throw new ConflictException({ code: 'CANDIDATE_CANNOT_BE_OWN_RUNNING_MATE' });
    }
    const decision = this.evaluateMember(organizationId, { ...member, hasOutstandingDebt: member.memberCharges.length > 0 });
    if (!decision.eligible) {
      throw new ForbiddenException({
        code: 'RUNNING_MATE_INELIGIBLE',
        reasonCodes: decision.reasonCodes,
        policyVersion: decision.policyVersion,
      });
    }
    const displayName = [member.user?.firstName, member.user?.lastName]
      .filter(Boolean)
      .join(' ')
      .trim() || 'KUHRSA Member';
    return { id: member.id, memberNumber: member.memberNumber, displayName };
  }

  async submitMyApplication(
    organizationId: string,
    userId: string,
    cycleId: string,
    input: { positionId: string; runningMateMemberId?: string; statement?: string },
  ) {
    const memberId = await this.resolveMemberId(organizationId, userId);
    return this.submitApplication(organizationId, userId, memberId, cycleId, input);
  }

  private async submitApplication(
    organizationId: string,
    actorUserId: string,
    memberId: string,
    cycleId: string,
    input: { positionId: string; runningMateMemberId?: string; statement?: string },
  ) {
    const cycle = await this.prisma.electionCycle.findFirst({
      where: { id: cycleId, organizationId },
      include: { commission: true },
    });
    if (!cycle) throw new NotFoundException('Election cycle not found.');
    const now = new Date();
    if (
      cycle.status !== 'NOMINATIONS_OPEN' ||
      now < cycle.nominationsOpenAt ||
      now >= cycle.nominationsCloseAt
    ) {
      throw new ConflictException({ code: 'ELECTION_NOMINATIONS_CLOSED' });
    }
    if (!cycle.commission || cycle.commission.status !== ElectoralCommissionStatus.ACTIVE) {
      throw new ConflictException({ code: 'ACTIVE_IEC_REQUIRED' });
    }

    const position = await this.prisma.position.findFirst({
      where: {
        id: input.positionId,
        organizationId,
        status: 'ACTIVE',
        operationallyEnabled: true,
        selectionMethod: PositionSelectionMethod.ELECTIVE,
      },
    });
    if (!position) throw new NotFoundException('Active elective position not found.');
    if (position.code === 'VICE_CHAIRPERSON') {
      throw new ConflictException({
        code: 'VICE_CHAIRPERSON_JOINT_TICKET_ONLY',
        message: 'Vice Chairperson applications are submitted with the Chairperson joint ticket.',
      });
    }

    const candidateEligibility = await this.assertEligibleStudent(organizationId, memberId);
    let runningMateMemberId: string | null = null;
    let runningMateEligibility: EligibilityDecision | null = null;

    if (position.code === 'CHAIRPERSON') {
      if (!input.runningMateMemberId || input.runningMateMemberId === memberId) {
        throw new ConflictException({ code: 'CHAIRPERSON_JOINT_TICKET_REQUIRED' });
      }
      const vicePosition = await this.prisma.position.findFirst({
        where: {
          organizationId,
          code: 'VICE_CHAIRPERSON',
          status: 'ACTIVE',
          operationallyEnabled: true,
          selectionMethod: PositionSelectionMethod.ELECTIVE,
        },
        select: { id: true },
      });
      if (!vicePosition) {
        throw new ConflictException({ code: 'VICE_CHAIRPERSON_POSITION_NOT_OPERATIONAL' });
      }
      runningMateEligibility = await this.assertEligibleStudent(organizationId, input.runningMateMemberId);
      runningMateMemberId = input.runningMateMemberId;
      const jointTicketConflict = await this.prisma.electionApplication.findFirst({
        where: {
          electionCycleId: cycleId,
          OR: [
            { memberId: { in: [memberId, runningMateMemberId] } },
            { runningMateMemberId: { in: [memberId, runningMateMemberId] } },
          ],
        },
        select: { id: true },
      });
      if (jointTicketConflict) {
        throw new ConflictException({ code: 'JOINT_TICKET_MEMBER_ALREADY_APPLIED' });
      }
    } else {
      if (input.runningMateMemberId) {
        throw new ConflictException({ code: 'RUNNING_MATE_NOT_ALLOWED_FOR_POSITION' });
      }
      const jointTicketConflict = await this.prisma.electionApplication.findFirst({
        where: {
          electionCycleId: cycleId,
          OR: [
            { runningMateMemberId: memberId },
            { memberId, position: { is: { code: 'CHAIRPERSON' } } },
          ],
        },
        select: { id: true },
      });
      if (jointTicketConflict) {
        throw new ConflictException({ code: 'JOINT_TICKET_MEMBER_CANNOT_SUBMIT_SEPARATE_APPLICATION' });
      }
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const application = await tx.electionApplication.create({
          data: {
            organizationId,
            electionCycleId: cycleId,
            memberId,
            positionId: position.id,
            runningMateMemberId,
            statement: input.statement?.trim() || null,
            status: ElectionApplicationStatus.SUBMITTED,
            submittedAt: now,
            eligibilityPolicyVersion: candidateEligibility.policyVersion,
            eligibilityEvaluatedAt: candidateEligibility.evaluatedAt,
            eligibilityReasonCodes: candidateEligibility.reasonCodes,
            runningMateEligibilityPolicyVersion: runningMateEligibility?.policyVersion ?? null,
            runningMateEligibilityEvaluatedAt: runningMateEligibility?.evaluatedAt ?? null,
            runningMateEligibilityReasonCodes: runningMateEligibility?.reasonCodes ?? [],
          },
          include: {
            position: { select: { id: true, code: true, name: true } },
            member: { select: { id: true, memberNumber: true } },
            runningMate: { select: { id: true, memberNumber: true } },
          },
        });
        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId,
            action: 'CREATE',
            entityType: 'ElectionApplication',
            entityId: application.id,
            newValue: {
              electionCycleId: cycleId,
              memberId,
              positionId: position.id,
              runningMateMemberId,
              status: application.status,
              eligibilityPolicyVersion: candidateEligibility.policyVersion,
              eligibilityReasonCodes: candidateEligibility.reasonCodes,
            },
          },
        });
        return application;
      });
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
        throw new ConflictException({ code: 'ELECTION_APPLICATION_ALREADY_EXISTS' });
      }
      throw error;
    }
  }

  async listMyApplications(organizationId: string, userId: string) {
    const memberId = await this.resolveMemberId(organizationId, userId);
    return this.prisma.electionApplication.findMany({
      where: { organizationId, memberId },
      include: {
        electionCycle: { select: { id: true, title: true, status: true } },
        position: { select: { id: true, name: true, code: true } },
        runningMate: { select: { id: true, memberNumber: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listApplications(organizationId: string, actorUserId: string, cycleId: string) {
    const commission = await this.prisma.electoralCommission.findUnique({
      where: { electionCycleId: cycleId },
      include: { commissioners: true },
    });
    if (!commission || commission.organizationId !== organizationId ||
        commission.status !== ElectoralCommissionStatus.ACTIVE) {
      throw new ForbiddenException({ code: 'ACTIVE_IEC_REQUIRED' });
    }
    const actorMember = await this.prisma.member.findFirst({
      where: { organizationId, userId: actorUserId },
      select: { id: true },
    });
    if (
      !actorMember ||
      !commission.commissioners.some((item) =>
        item.memberId === actorMember.id && item.status === ElectoralCommissionerStatus.APPROVED,
      )
    ) {
      throw new ForbiddenException({ code: 'IEC_COMMISSIONER_ONLY_FOR_THIS_ELECTION' });
    }
    return this.prisma.electionApplication.findMany({
      where: { organizationId, electionCycleId: cycleId },
      include: {
        member: { select: { id: true, memberNumber: true, category: true } },
        position: { select: { id: true, name: true, code: true } },
        runningMate: { select: { id: true, memberNumber: true } },
      },
      orderBy: { submittedAt: 'asc' },
    });
  }

  async reviewApplication(
    organizationId: string,
    actorUserId: string,
    applicationId: string,
    status: ReviewStatus,
    reason?: string,
  ) {
    const application = await this.prisma.electionApplication.findFirst({
      where: { id: applicationId, organizationId },
      include: {
        electionCycle: { include: { commission: { include: { commissioners: true } } } },
        position: true,
      },
    });
    if (!application) throw new NotFoundException('Election application not found.');
    const commission = application.electionCycle.commission;
    if (!commission || commission.status !== ElectoralCommissionStatus.ACTIVE) {
      throw new ForbiddenException({ code: 'ACTIVE_IEC_REQUIRED' });
    }
    const actorMember = await this.prisma.member.findFirst({
      where: { organizationId, userId: actorUserId },
      select: { id: true },
    });
    if (
      !actorMember ||
      !commission.commissioners.some((item) =>
        item.memberId === actorMember.id && item.status === ElectoralCommissionerStatus.APPROVED,
      )
    ) {
      throw new ForbiddenException({ code: 'IEC_COMMISSIONER_ONLY' });
    }
    const reviewableStatuses = new Set<ElectionApplicationStatus>([
      ElectionApplicationStatus.SUBMITTED,
      ElectionApplicationStatus.UNDER_REVIEW,
      ElectionApplicationStatus.CLARIFICATION_REQUIRED,
    ]);
    if (!reviewableStatuses.has(application.status)) {
      throw new ConflictException({ code: 'APPLICATION_NOT_REVIEWABLE' });
    }
    if (
      (status === 'REJECTED' || status === 'CLARIFICATION_REQUIRED') &&
      !reason?.trim()
    ) {
      throw new ConflictException({ code: 'REVIEW_REASON_REQUIRED' });
    }

    let candidateEligibility: EligibilityDecision | null = null;
    let runningMateEligibility: EligibilityDecision | null = null;
    if (status === 'APPROVED') {
      if (
        application.position.status !== 'ACTIVE' ||
        !application.position.operationallyEnabled ||
        application.position.selectionMethod !== PositionSelectionMethod.ELECTIVE
      ) {
        throw new ConflictException({ code: 'POSITION_NOT_ELECTIVE_OR_DISABLED' });
      }
      candidateEligibility = await this.assertEligibleStudent(organizationId, application.memberId);
      if (application.runningMateMemberId) {
        const vicePosition = await this.prisma.position.findFirst({
          where: {
            organizationId,
            code: 'VICE_CHAIRPERSON',
            status: 'ACTIVE',
            operationallyEnabled: true,
            selectionMethod: PositionSelectionMethod.ELECTIVE,
          },
          select: { id: true },
        });
        if (!vicePosition) {
          throw new ConflictException({ code: 'VICE_CHAIRPERSON_POSITION_NOT_OPERATIONAL' });
        }
        runningMateEligibility = await this.assertEligibleStudent(
          organizationId,
          application.runningMateMemberId,
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.electionApplication.update({
        where: { id: applicationId },
        data: {
          status: status as ElectionApplicationStatus,
          reviewedAt: new Date(),
          reviewedBy: actorUserId,
          reviewReason: reason?.trim() || null,
          ...(candidateEligibility
            ? {
                eligibilityPolicyVersion: candidateEligibility.policyVersion,
                eligibilityEvaluatedAt: candidateEligibility.evaluatedAt,
                eligibilityReasonCodes: candidateEligibility.reasonCodes,
              }
            : {}),
          ...(runningMateEligibility
            ? {
                runningMateEligibilityPolicyVersion: runningMateEligibility.policyVersion,
                runningMateEligibilityEvaluatedAt: runningMateEligibility.evaluatedAt,
                runningMateEligibilityReasonCodes: runningMateEligibility.reasonCodes,
              }
            : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action:
            status === 'APPROVED'
              ? 'APPROVE'
              : status === 'REJECTED'
                ? 'REJECT'
                : 'UPDATE',
          entityType: 'ElectionApplication',
          entityId: applicationId,
          oldValue: { status: application.status },
          newValue: {
            status,
            reviewReason: reason?.trim() || null,
            eligibilityPolicyVersion: candidateEligibility?.policyVersion ?? null,
            runningMateEligibilityPolicyVersion: runningMateEligibility?.policyVersion ?? null,
          },
        },
      });
      return updated;
    });
  }
}
