import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { evaluateMembershipEligibility } from '../../members/membership-eligibility';
import { PrismaService } from '../../prisma/prisma.service';

const POLICY_VERSION = 'KUHRSA-MEMBERSHIP-ELIGIBILITY-2';

function parseInstitutionalDate(value: string): Date {
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value);
  const normalized = hasZone ? value : `${value}+03:00`;
  return new Date(normalized);
}

@Injectable()
export class ElectionVoterRollService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(organizationId: string, cycleId: string) {
    const cycle = await this.prisma.electionCycle.findFirst({
      where: { id: cycleId, organizationId },
      select: { id: true },
    });
    if (!cycle) throw new NotFoundException('Election cycle not found.');

    return this.prisma.voterRollSnapshot.findFirst({
      where: { organizationId, electionCycleId: cycleId },
      select: {
        id: true,
        cutoffAt: true,
        frozenAt: true,
        approvedAt: true,
        approvalReference: true,
        policyVersion: true,
        eligibleCount: true,
        ineligibleCount: true,
        snapshotHash: true,
      },
    });
  }

  async freeze(
    organizationId: string,
    actorUserId: string,
    cycleId: string,
    input: { cutoffAt: string; approvalReference: string },
  ) {
    const cutoffAt = parseInstitutionalDate(input.cutoffAt);
    const approvalReference = input.approvalReference.trim();
    const now = new Date();

    if (!Number.isFinite(cutoffAt.getTime()) || cutoffAt > now) {
      throw new ConflictException({
        code: 'VOTER_ROLL_CUTOFF_INVALID',
        message: 'The eligibility cutoff must be a valid date and time that has already passed.',
      });
    }
    if (!approvalReference) {
      throw new ConflictException({ code: 'VOTER_ROLL_APPROVAL_REFERENCE_REQUIRED' });
    }

    const cycle = await this.prisma.electionCycle.findFirst({
      where: { id: cycleId, organizationId },
      include: { commission: { select: { status: true } } },
    });
    if (!cycle) throw new NotFoundException('Election cycle not found.');
    if (!cycle.commission || cycle.commission.status !== 'ACTIVE') {
      throw new ConflictException({ code: 'ACTIVE_IEC_REQUIRED' });
    }
    if (cycle.nominationsCloseAt > now || cutoffAt < cycle.nominationsCloseAt) {
      throw new ConflictException({
        code: 'NOMINATIONS_MUST_CLOSE_BEFORE_VOTER_ROLL_CUTOFF',
        message: 'Nominations must be closed and the approved cutoff must not precede the nomination deadline.',
      });
    }
    if (cutoffAt > cycle.votingStartsAt || now >= cycle.votingStartsAt) {
      throw new ConflictException({
        code: 'VOTER_ROLL_MUST_BE_FROZEN_BEFORE_VOTING',
        message: 'The voter roll must be frozen before the scheduled voting start.',
      });
    }

    const unresolvedApplications = await this.prisma.electionApplication.count({
      where: {
        organizationId,
        electionCycleId: cycleId,
        status: { in: ['SUBMITTED', 'UNDER_REVIEW', 'CLARIFICATION_REQUIRED'] },
      },
    });
    if (unresolvedApplications > 0) {
      throw new ConflictException({
        code: 'CANDIDATE_VETTING_INCOMPLETE',
        message: 'All submitted candidate applications must be approved or rejected before the voter roll is frozen.',
        unresolvedApplications,
      });
    }

    const existing = await this.prisma.voterRollSnapshot.findUnique({
      where: { electionCycleId: cycleId },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException({
        code: 'VOTER_ROLL_ALREADY_FROZEN',
        message: 'An approved voter-roll snapshot already exists for this election cycle.',
      });
    }

    const students = await this.prisma.member.findMany({
      where: { organizationId, category: 'STUDENT' },
      include: {
        user: { select: { status: true } },
        memberCharges: {
          where: {
            balance: { gt: 0 },
            status: { notIn: ['WAIVED', 'CANCELLED'] },
            feeSchedule: { feeDefinition: { type: { in: ['ADMISSION', 'ANNUAL_MEMBERSHIP'] } } },
          },
          select: { id: true },
        },
        membershipPeriods: {
          select: { status: true, startsAt: true, endsAt: true },
        },
      },
      orderBy: { memberNumber: 'asc' },
    });

    if (students.length === 0) {
      throw new ConflictException({ code: 'NO_STUDENT_MEMBERS_TO_SNAPSHOT' });
    }

    const evaluated = students.map((member) => {
      const decision = evaluateMembershipEligibility({
        organizationId,
        purpose: 'VOTE',
        evaluatedAt: cutoffAt,
        requiresActiveUser: false,
        member: {
          organizationId: member.organizationId,
          category: member.category,
          status: member.status,
          activationStatus: member.activationStatus,
          userStatus: member.user?.status ?? null,
          studentEntitlement: member.studentEntitlementStatus,
          graduationStatus: 'NOT_APPLICABLE',
          hasOutstandingMembershipBalance: member.memberCharges.length > 0,
          membershipPeriods: member.membershipPeriods,
        },
      });
      return {
        memberId: member.id,
        memberNumber: member.memberNumber,
        eligible: decision.eligible,
        reasonCodes: decision.reasonCodes,
      };
    });

    const eligibleCount = evaluated.filter((entry) => entry.eligible).length;
    const ineligibleCount = evaluated.length - eligibleCount;
    const canonicalEntries = evaluated.map((entry) => ({
      memberNumber: entry.memberNumber,
      eligible: entry.eligible,
      reasonCodes: [...entry.reasonCodes].sort(),
    }));
    const snapshotHash = createHash('sha256')
      .update(JSON.stringify({
        electionCycleId: cycleId,
        cutoffAt: cutoffAt.toISOString(),
        policyVersion: POLICY_VERSION,
        entries: canonicalEntries,
      }))
      .digest('hex');

    try {
      return await this.prisma.$transaction(async (tx) => {
        const snapshot = await tx.voterRollSnapshot.create({
          data: {
            organizationId,
            electionCycleId: cycleId,
            cutoffAt,
            frozenAt: now,
            approvedAt: now,
            approvalReference,
            approvedBy: actorUserId,
            policyVersion: POLICY_VERSION,
            eligibleCount,
            ineligibleCount,
            snapshotHash,
          },
        });

        await tx.voterRollEntry.createMany({
          data: evaluated.map((entry) => ({
            snapshotId: snapshot.id,
            organizationId,
            memberId: entry.memberId,
            memberNumber: entry.memberNumber,
            eligible: entry.eligible,
            reasonCodes: entry.reasonCodes,
            evaluatedAt: cutoffAt,
          })),
        });

        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId,
            action: 'APPROVE',
            entityType: 'VoterRollSnapshot',
            entityId: snapshot.id,
            newValue: {
              electionCycleId: cycleId,
              cutoffAt: cutoffAt.toISOString(),
              approvalReference,
              eligibleCount,
              ineligibleCount,
              policyVersion: POLICY_VERSION,
              snapshotHash,
            },
          },
        });

        return {
          id: snapshot.id,
          cutoffAt: snapshot.cutoffAt,
          frozenAt: snapshot.frozenAt,
          approvedAt: snapshot.approvedAt,
          approvalReference: snapshot.approvalReference,
          policyVersion: snapshot.policyVersion,
          eligibleCount: snapshot.eligibleCount,
          ineligibleCount: snapshot.ineligibleCount,
          snapshotHash: snapshot.snapshotHash,
        };
      });
    } catch (error) {
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw new ConflictException({ code: 'VOTER_ROLL_ALREADY_FROZEN' });
      }
      throw error;
    }
  }
}
