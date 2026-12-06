import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

const PETITION_WINDOW_MS = 48 * 60 * 60 * 1000;

@Injectable()
export class ElectionResultsService {
  constructor(private readonly prisma: PrismaService) {}

  private async getCycle(organizationId: string, cycleId: string) {
    const cycle = await this.prisma.electionCycle.findFirst({
      where: { id: cycleId, organizationId },
    });
    if (!cycle) throw new NotFoundException('Election cycle not found.');
    return cycle;
  }

  private async assertActiveCommissioner(organizationId: string, actorUserId: string, cycleId: string) {
    const member = await this.prisma.member.findFirst({
      where: { organizationId, userId: actorUserId },
      select: { id: true },
    });
    if (!member) throw new ForbiddenException({ code: 'IEC_COMMISSIONER_MEMBER_LINK_REQUIRED' });
    const commission = await this.prisma.electoralCommission.findFirst({
      where: { organizationId, electionCycleId: cycleId, status: 'ACTIVE' },
      include: { commissioners: { where: { status: 'APPROVED' } } },
    });
    if (!commission) throw new ForbiddenException({ code: 'ACTIVE_IEC_REQUIRED' });
    const commissioner = commission.commissioners.find((item) => item.memberId === member.id);
    if (!commissioner) throw new ForbiddenException({ code: 'IEC_COMMISSIONER_ONLY' });
    return { commission, commissioner };
  }

  async configureBallotMethod(
    organizationId: string,
    actorUserId: string,
    cycleId: string,
    input: {
      method: 'PHYSICAL' | 'ELECTRONIC';
      iecResolutionReference: string;
      universityApprovalReference: string;
      universityApprovedAt: string;
    },
  ) {
    const cycle = await this.getCycle(organizationId, cycleId);
    if (cycle.status !== 'NOMINATIONS_OPEN') {
      throw new ConflictException({ code: 'BALLOT_METHOD_CONFIGURATION_LOCKED' });
    }
    const snapshot = await this.prisma.voterRollSnapshot.findUnique({
      where: { electionCycleId: cycleId },
      select: { id: true },
    });
    if (!snapshot) throw new ConflictException({ code: 'APPROVED_VOTER_ROLL_REQUIRED' });
    await this.assertActiveCommissioner(organizationId, actorUserId, cycleId);
    const approvedAt = new Date(input.universityApprovedAt);
    if (
      !['PHYSICAL', 'ELECTRONIC'].includes(input.method) ||
      !input.iecResolutionReference?.trim() ||
      !input.universityApprovalReference?.trim() ||
      !Number.isFinite(approvedAt.getTime()) ||
      approvedAt > new Date() ||
      (cycle.votingStartsAt && approvedAt > cycle.votingStartsAt)
    ) {
      throw new ConflictException({ code: 'BALLOT_METHOD_APPROVAL_EVIDENCE_REQUIRED' });
    }
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.electionCycle.updateMany({
        where: { id: cycleId, organizationId, status: 'NOMINATIONS_OPEN' },
        data: {
          ballotMethod: input.method,
          ballotMethodIecResolutionReference: input.iecResolutionReference.trim(),
          ballotMethodUniversityApprovalReference: input.universityApprovalReference.trim(),
          ballotMethodUniversityApprovedAt: approvedAt,
          ballotMethodConfiguredAt: new Date(),
          ballotMethodConfiguredBy: actorUserId,
        },
      });
      if (changed.count !== 1) throw new ConflictException({ code: 'BALLOT_METHOD_CONFIGURATION_LOCKED' });
      const updated = await tx.electionCycle.findFirstOrThrow({ where: { id: cycleId, organizationId } });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'ElectionCycle',
          entityId: cycleId,
          oldValue: { ballotMethod: cycle.ballotMethod },
          newValue: {
            ballotMethod: updated.ballotMethod,
            iecResolutionReference: updated.ballotMethodIecResolutionReference,
            universityApprovalReference: updated.ballotMethodUniversityApprovalReference,
            universityApprovedAt: approvedAt.toISOString(),
          },
        },
      });
      return updated;
    });
  }

  async startCampaign(organizationId: string, actorUserId: string, cycleId: string) {
    const cycle = await this.getCycle(organizationId, cycleId);
    if (cycle.status !== 'NOMINATIONS_OPEN') throw new ConflictException({ code: 'ELECTION_NOT_READY_FOR_CAMPAIGN' });
    const now = new Date();
    if (!cycle.campaignStartsAt || !cycle.campaignEndsAt || now < cycle.campaignStartsAt || now >= cycle.campaignEndsAt) {
      throw new ConflictException({ code: 'OUTSIDE_APPROVED_CAMPAIGN_WINDOW' });
    }
    if (
      cycle.ballotMethod === 'NOT_CONFIGURED' ||
      !cycle.ballotMethodIecResolutionReference ||
      !cycle.ballotMethodUniversityApprovalReference ||
      !cycle.ballotMethodUniversityApprovedAt
    ) throw new ConflictException({ code: 'APPROVED_BALLOT_METHOD_REQUIRED' });
    await this.assertActiveCommissioner(organizationId, actorUserId, cycleId);
    const snapshot = await this.prisma.voterRollSnapshot.findUnique({ where: { electionCycleId: cycleId }, select: { id: true } });
    if (!snapshot) throw new ConflictException({ code: 'APPROVED_VOTER_ROLL_REQUIRED' });
    const unresolved = await this.prisma.electionApplication.count({
      where: { organizationId, electionCycleId: cycleId, status: { in: ['SUBMITTED', 'UNDER_REVIEW', 'CLARIFICATION_REQUIRED'] } },
    });
    if (unresolved) throw new ConflictException({ code: 'CANDIDATE_VETTING_INCOMPLETE', unresolvedApplications: unresolved });
    const approved = await this.prisma.electionApplication.count({
      where: { organizationId, electionCycleId: cycleId, status: 'APPROVED' },
    });
    if (!approved) throw new ConflictException({ code: 'NO_APPROVED_CANDIDATES' });
    return this.transitionCycle(organizationId, actorUserId, cycleId, 'NOMINATIONS_OPEN', 'CAMPAIGN');
  }

  async openVoting(organizationId: string, actorUserId: string, cycleId: string) {
    const cycle = await this.getCycle(organizationId, cycleId);
    if (cycle.status !== 'CAMPAIGN') throw new ConflictException({ code: 'ELECTION_NOT_IN_CAMPAIGN' });
    const now = new Date();
    if (!cycle.votingStartsAt || !cycle.votingEndsAt || now < cycle.votingStartsAt || now >= cycle.votingEndsAt) {
      throw new ConflictException({ code: 'OUTSIDE_APPROVED_VOTING_WINDOW' });
    }
    await this.assertActiveCommissioner(organizationId, actorUserId, cycleId);
    if (cycle.ballotMethod === 'ELECTRONIC') {
      throw new ConflictException({
        code: 'ELECTRONIC_BALLOT_ENGINE_NOT_AVAILABLE',
        message: 'Electronic voting remains disabled until ballot secrecy, identity/ballot separation, replay prevention and exactly-once vote handling are independently verified.',
      });
    }
    if (
      cycle.ballotMethod !== 'PHYSICAL' ||
      !cycle.ballotMethodIecResolutionReference ||
      !cycle.ballotMethodUniversityApprovalReference ||
      !cycle.ballotMethodUniversityApprovedAt
    ) throw new ConflictException({ code: 'APPROVED_PHYSICAL_BALLOT_METHOD_REQUIRED' });
    const snapshot = await this.prisma.voterRollSnapshot.findUnique({ where: { electionCycleId: cycleId }, select: { id: true } });
    if (!snapshot) throw new ConflictException({ code: 'APPROVED_VOTER_ROLL_REQUIRED' });
    return this.transitionCycle(organizationId, actorUserId, cycleId, 'CAMPAIGN', 'VOTING');
  }

  async closeVoting(organizationId: string, actorUserId: string, cycleId: string) {
    const cycle = await this.getCycle(organizationId, cycleId);
    if (cycle.status !== 'VOTING') throw new ConflictException({ code: 'ELECTION_NOT_VOTING' });
    if (!cycle.votingEndsAt || new Date() < cycle.votingEndsAt) {
      throw new ConflictException({ code: 'VOTING_WINDOW_NOT_ENDED' });
    }
    await this.assertActiveCommissioner(organizationId, actorUserId, cycleId);
    return this.transitionCycle(organizationId, actorUserId, cycleId, 'VOTING', 'TALLY_PENDING');
  }

  private async transitionCycle(
    organizationId: string,
    actorUserId: string,
    cycleId: string,
    expectedStatus: string,
    nextStatus: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.electionCycle.updateMany({
        where: { id: cycleId, organizationId, status: expectedStatus as never },
        data: { status: nextStatus as never },
      });
      if (changed.count !== 1) throw new ConflictException({ code: 'ELECTION_STATUS_CHANGED' });
      const updated = await tx.electionCycle.findFirstOrThrow({ where: { id: cycleId, organizationId } });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'ElectionCycle',
          entityId: cycleId,
          oldValue: { status: expectedStatus },
          newValue: { status: nextStatus },
        },
      });
      return updated;
    });
  }

  async recordTally(
    organizationId: string,
    actorUserId: string,
    cycleId: string,
    input: {
      evidenceReference: string;
      iecResolutionReference: string;
      results: Array<{
        positionId: string;
        candidates: Array<{ applicationId: string; votes: number }>;
        validVotes?: number;
        invalidVotes?: number;
      }>;
    },
  ) {
    const cycle = await this.getCycle(organizationId, cycleId);
    if (cycle.status !== 'TALLY_PENDING') throw new ConflictException({ code: 'ELECTION_NOT_READY_FOR_TALLY' });
    if (cycle.ballotMethod !== 'PHYSICAL') throw new ConflictException({ code: 'PHYSICAL_BALLOT_TALLY_ONLY' });
    await this.assertActiveCommissioner(organizationId, actorUserId, cycleId);
    if (!input.evidenceReference?.trim() || !input.iecResolutionReference?.trim() || !input.results?.length) {
      throw new ConflictException({ code: 'TALLY_EVIDENCE_AND_RESULTS_REQUIRED' });
    }
    const snapshot = await this.prisma.voterRollSnapshot.findUnique({
      where: { electionCycleId: cycleId },
      select: { eligibleCount: true },
    });
    if (!snapshot) throw new ConflictException({ code: 'APPROVED_VOTER_ROLL_REQUIRED' });
    const approved = await this.prisma.electionApplication.findMany({
      where: { organizationId, electionCycleId: cycleId, status: 'APPROVED' },
      select: { id: true, positionId: true },
    });
    if (!approved.length) throw new ConflictException({ code: 'NO_APPROVED_CANDIDATES' });
    const usedApplications = new Set<string>();
    const usedPositions = new Set<string>();
    const normalizedResults = input.results.map((result) => {
      if (!result.positionId || !result.candidates?.length || usedPositions.has(result.positionId)) {
        throw new ConflictException({ code: 'INVALID_TALLY_POSITION_RESULTS' });
      }
      usedPositions.add(result.positionId);
      let votesTotal = 0;
      const candidates = result.candidates.map((candidate) => {
        if (!Number.isSafeInteger(candidate.votes) || candidate.votes < 0 || usedApplications.has(candidate.applicationId)) {
          throw new ConflictException({ code: 'INVALID_TALLY_CANDIDATE_VOTES' });
        }
        const application = approved.find((item) => item.id === candidate.applicationId && item.positionId === result.positionId);
        if (!application) throw new ConflictException({ code: 'TALLY_CANDIDATE_NOT_APPROVED_FOR_POSITION' });
        usedApplications.add(candidate.applicationId);
        votesTotal += candidate.votes;
        if (!Number.isSafeInteger(votesTotal)) throw new ConflictException({ code: 'TALLY_VOTE_TOTAL_OUT_OF_RANGE' });
        return { applicationId: candidate.applicationId, votes: candidate.votes };
      });
      const expected = approved.filter((item) => item.positionId === result.positionId).map((item) => item.id).sort();
      const supplied = candidates.map((item) => item.applicationId).sort();
      if (expected.length !== supplied.length || expected.some((id, i) => id !== supplied[i])) {
        throw new ConflictException({ code: 'TALLY_MUST_INCLUDE_EVERY_APPROVED_CANDIDATE_FOR_POSITION' });
      }
      const validVotes = result.validVotes ?? votesTotal;
      const invalidVotes = result.invalidVotes ?? 0;
      if (
        !Number.isSafeInteger(validVotes) ||
        !Number.isSafeInteger(invalidVotes) ||
        validVotes !== votesTotal ||
        invalidVotes < 0 ||
        validVotes + invalidVotes > snapshot.eligibleCount
      ) throw new ConflictException({ code: 'TALLY_TOTALS_EXCEED_VOTER_ROLL_OR_ARE_INVALID' });
      return { positionId: result.positionId, candidates, validVotes, invalidVotes };
    });
    const expectedPositions = new Set(approved.map((item) => item.positionId));
    if (expectedPositions.size !== usedPositions.size || [...expectedPositions].some((id) => !usedPositions.has(id))) {
      throw new ConflictException({ code: 'TALLY_MUST_COVER_ALL_APPROVED_ELECTIVE_POSITIONS' });
    }
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.electionCycle.updateMany({
        where: { id: cycleId, organizationId, status: 'TALLY_PENDING' },
        data: { status: 'PETITIONS' },
      });
      if (changed.count !== 1) throw new ConflictException({ code: 'ELECTION_TALLY_ALREADY_RECORDED' });
      const tally = await tx.electionTally.create({
        data: {
          organizationId,
          electionCycleId: cycleId,
          results: normalizedResults,
          eligibleVoterCount: snapshot.eligibleCount,
          evidenceReference: input.evidenceReference.trim(),
          iecResolutionReference: input.iecResolutionReference.trim(),
          declaredAt: new Date(),
          declaredBy: actorUserId,
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'APPROVE',
          entityType: 'ElectionTally',
          entityId: tally.id,
          newValue: {
            electionCycleId: cycleId,
            evidenceReference: tally.evidenceReference,
            iecResolutionReference: tally.iecResolutionReference,
            eligibleVoterCount: tally.eligibleVoterCount,
            resultPositionCount: normalizedResults.length,
            declaredAt: tally.declaredAt.toISOString(),
          },
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'ElectionCycle',
          entityId: cycleId,
          oldValue: { status: 'TALLY_PENDING' },
          newValue: { status: 'PETITIONS' },
        },
      });
      return tally;
    });
  }

  async getTally(organizationId: string, cycleId: string) {
    const cycle = await this.getCycle(organizationId, cycleId);
    const tally = await this.prisma.electionTally.findFirst({
      where: { organizationId, electionCycleId: cycle.id },
    });
    if (!tally) throw new NotFoundException('Election tally has not been declared.');
    return tally;
  }

  async filePetition(organizationId: string, actorUserId: string, cycleId: string, input: { grounds: string; evidenceReference: string }) {
    const cycle = await this.getCycle(organizationId, cycleId);
    if (cycle.status !== 'PETITIONS') throw new ConflictException({ code: 'ELECTION_NOT_IN_PETITION_WINDOW' });
    const member = await this.prisma.member.findFirst({
      where: {
        organizationId,
        userId: actorUserId,
        status: 'ACTIVE',
        activationStatus: 'COMPLETED',
        user: { is: { status: 'ACTIVE' } },
      },
      select: { id: true },
    });
    if (!member) throw new ForbiddenException({ code: 'ELECTION_PETITION_MEMBER_ACCOUNT_REQUIRED' });
    const tally = await this.prisma.electionTally.findFirst({ where: { organizationId, electionCycleId: cycleId } });
    if (!tally) throw new ConflictException({ code: 'RESULTS_NOT_DECLARED' });
    const now = new Date();
    const deadline = new Date(tally.declaredAt.getTime() + PETITION_WINDOW_MS);
    if (now < tally.declaredAt || now > deadline) {
      throw new ConflictException({ code: 'ELECTION_PETITION_WINDOW_CLOSED', petitionDeadline: deadline.toISOString() });
    }
    const [voter, candidate] = await Promise.all([
      this.prisma.voterRollEntry.findFirst({
        where: {
          organizationId,
          snapshot: { is: { electionCycleId: cycleId } },
          memberId: member.id,
          eligible: true,
        },
        select: { id: true },
      }),
      this.prisma.electionApplication.findFirst({
        where: {
          organizationId,
          electionCycleId: cycleId,
          status: 'APPROVED',
          OR: [{ memberId: member.id }, { runningMateMemberId: member.id }],
        },
        select: { id: true },
      }),
    ]);
    if (!voter && !candidate) throw new ForbiddenException({ code: 'PETITION_FILER_MUST_BE_A_CANDIDATE_OR_VOTER' });
    if (!input.grounds?.trim() || !input.evidenceReference?.trim()) {
      throw new ConflictException({ code: 'PETITION_GROUNDS_AND_EVIDENCE_REQUIRED' });
    }
    return this.prisma.$transaction(async (tx) => {
      const cycleLock = await tx.electionCycle.updateMany({
        where: { id: cycleId, organizationId, status: 'PETITIONS' },
        data: { updatedAt: new Date() },
      });
      if (cycleLock.count !== 1) throw new ConflictException({ code: 'ELECTION_PETITION_WINDOW_CLOSED' });
      const currentTally = await tx.electionTally.findFirst({ where: { organizationId, electionCycleId: cycleId } });
      if (!currentTally) throw new ConflictException({ code: 'RESULTS_NOT_DECLARED' });
      const currentDeadline = currentTally.declaredAt.getTime() + PETITION_WINDOW_MS;
      const filingTime = Date.now();
      if (filingTime < currentTally.declaredAt.getTime() || filingTime > currentDeadline) {
        throw new ConflictException({ code: 'ELECTION_PETITION_WINDOW_CLOSED', petitionDeadline: new Date(currentDeadline).toISOString() });
      }
      const petition = await tx.electionPetition.create({
        data: {
          organizationId,
          electionCycleId: cycleId,
          filerMemberId: member.id,
          filerRole: voter && candidate ? 'CANDIDATE_AND_VOTER' : candidate ? 'CANDIDATE' : 'VOTER',
          grounds: input.grounds.trim(),
          evidenceReference: input.evidenceReference.trim(),
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'CREATE',
          entityType: 'ElectionPetition',
          entityId: petition.id,
          newValue: { electionCycleId: cycleId, filerRole: petition.filerRole, status: petition.status },
        },
      });
      return petition;
    });
  }

  async listPetitions(organizationId: string, cycleId: string) {
    await this.getCycle(organizationId, cycleId);
    return this.prisma.electionPetition.findMany({
      where: { organizationId, electionCycleId: cycleId },
      include: {
        filer: { select: { memberNumber: true } },
        conflicts: { select: { commissionerId: true, declaration: true, reason: true, declaredAt: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async declarePetitionConflict(
    organizationId: string,
    actorUserId: string,
    petitionId: string,
    input: { declaration: 'NO_CONFLICT' | 'RECUSED'; reason?: string },
  ) {
    const petition = await this.prisma.electionPetition.findFirst({ where: { id: petitionId, organizationId } });
    if (!petition) throw new NotFoundException('Election petition not found.');
    if (!['FILED', 'UNDER_REVIEW'].includes(petition.status)) throw new ConflictException({ code: 'PETITION_NO_LONGER_UNDER_REVIEW' });
    const { commissioner } = await this.assertActiveCommissioner(organizationId, actorUserId, petition.electionCycleId);
    if (!['NO_CONFLICT', 'RECUSED'].includes(input.declaration) || (input.declaration === 'RECUSED' && !input.reason?.trim())) {
      throw new ConflictException({ code: 'PETITION_CONFLICT_DECLARATION_INVALID' });
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        const record = await tx.electionPetitionConflict.create({
          data: {
            organizationId,
            petitionId,
            commissionerId: commissioner.id,
            declaration: input.declaration,
            reason: input.reason?.trim() || null,
            declaredBy: actorUserId,
          },
        });
        await tx.electionPetition.update({ where: { id: petitionId }, data: { status: 'UNDER_REVIEW' } });
        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId,
            action: 'CREATE',
            entityType: 'ElectionPetitionConflict',
            entityId: record.id,
            newValue: { petitionId, commissionerId: commissioner.id, declaration: record.declaration },
          },
        });
        return record;
      });
    } catch (error: any) {
      if (error?.code === 'P2002') throw new ConflictException({ code: 'PETITION_CONFLICT_ALREADY_DECLARED' });
      throw error;
    }
  }

  async determinePetition(
    organizationId: string,
    actorUserId: string,
    petitionId: string,
    input: { decisionText: string; resolutionReference: string },
  ) {
    const petition = await this.prisma.electionPetition.findFirst({ where: { id: petitionId, organizationId } });
    if (!petition) throw new NotFoundException('Election petition not found.');
    if (!['FILED', 'UNDER_REVIEW'].includes(petition.status)) throw new ConflictException({ code: 'PETITION_ALREADY_DETERMINED' });
    const { commission, commissioner } = await this.assertActiveCommissioner(organizationId, actorUserId, petition.electionCycleId);
    const declarations = await this.prisma.electionPetitionConflict.findMany({ where: { organizationId, petitionId } });
    if (declarations.length !== commission.commissioners.length) {
      throw new ConflictException({ code: 'ALL_COMMISSIONERS_MUST_DECLARE_CONFLICT_STATUS' });
    }
    const ownDeclaration = declarations.find((item) => item.commissionerId === commissioner.id);
    if (!ownDeclaration || ownDeclaration.declaration !== 'NO_CONFLICT') {
      throw new ForbiddenException({ code: 'RECUSED_COMMISSIONER_CANNOT_RECORD_DETERMINATION' });
    }
    if (!input.decisionText?.trim() || !input.resolutionReference?.trim()) {
      throw new ConflictException({ code: 'IEC_DETERMINATION_RESOLUTION_REQUIRED' });
    }
    const decidedAt = new Date();
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.electionPetition.updateMany({
        where: { id: petitionId, organizationId, status: { in: ['FILED', 'UNDER_REVIEW'] } },
        data: {
          status: 'DETERMINED',
          decisionText: input.decisionText.trim(),
          decisionResolutionReference: input.resolutionReference.trim(),
          decidedAt,
          recordedBy: actorUserId,
        },
      });
      if (changed.count !== 1) throw new ConflictException({ code: 'PETITION_ALREADY_DETERMINED' });
      const updated = await tx.electionPetition.findFirstOrThrow({ where: { id: petitionId, organizationId } });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'APPROVE',
          entityType: 'ElectionPetition',
          entityId: petitionId,
          oldValue: { status: petition.status },
          newValue: {
            status: updated.status,
            decisionResolutionReference: updated.decisionResolutionReference,
            decidedAt: decidedAt.toISOString(),
          },
        },
      });
      return updated;
    });
  }

  async finalizeResults(organizationId: string, actorUserId: string, cycleId: string, resolutionReference: string) {
    const cycle = await this.getCycle(organizationId, cycleId);
    if (cycle.status !== 'PETITIONS') throw new ConflictException({ code: 'ELECTION_NOT_IN_PETITION_STAGE' });
    const tally = await this.prisma.electionTally.findUnique({ where: { electionCycleId: cycleId } });
    if (!tally) throw new ConflictException({ code: 'DECLARED_TALLY_REQUIRED' });
    const petitionDeadline = new Date(tally.declaredAt.getTime() + PETITION_WINDOW_MS);
    if (new Date() < petitionDeadline) throw new ConflictException({ code: 'PETITION_WINDOW_NOT_EXPIRED', petitionDeadline: petitionDeadline.toISOString() });
    if (!resolutionReference?.trim()) throw new ConflictException({ code: 'FINAL_RESULTS_RESOLUTION_REQUIRED' });
    await this.assertActiveCommissioner(organizationId, actorUserId, cycleId);
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.electionCycle.updateMany({
        where: { id: cycleId, organizationId, status: 'PETITIONS' },
        data: {
          status: 'FINAL_RESULTS',
          finalResultsAt: new Date(),
          petitionsClosedAt: new Date(),
          finalResultsResolutionReference: resolutionReference.trim(),
        },
      });
      if (changed.count !== 1) throw new ConflictException({ code: 'ELECTION_FINALISATION_ALREADY_COMPLETED' });
      const openPetitions = await tx.electionPetition.count({
        where: { organizationId, electionCycleId: cycleId, status: { not: 'DETERMINED' } },
      });
      if (openPetitions) throw new ConflictException({ code: 'UNRESOLVED_ELECTION_PETITIONS', count: openPetitions });
      const updated = await tx.electionCycle.findFirstOrThrow({ where: { id: cycleId, organizationId } });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'APPROVE',
          entityType: 'ElectionCycle',
          entityId: cycleId,
          oldValue: { status: cycle.status },
          newValue: { status: updated.status, resolutionReference: resolutionReference.trim() },
        },
      });
      return updated;
    });
  }

  async listMemberPetitionCycles(organizationId: string, actorUserId: string) {
    const member = await this.prisma.member.findFirst({
      where: {
        organizationId,
        userId: actorUserId,
        status: 'ACTIVE',
        activationStatus: 'COMPLETED',
        user: { is: { status: 'ACTIVE' } },
      },
      select: { id: true },
    });
    if (!member) return [];
    const cycles = await this.prisma.electionCycle.findMany({
      where: { organizationId, status: 'PETITIONS', tally: { isNot: null } },
      include: { tally: { select: { declaredAt: true } } },
      orderBy: { createdAt: 'desc' },
    });
    const now = Date.now();
    const eligible = await Promise.all(cycles.map(async (cycle) => {
      const voter = await this.prisma.voterRollEntry.findFirst({
        where: { organizationId, memberId: member.id, eligible: true, snapshot: { is: { electionCycleId: cycle.id } } },
        select: { id: true },
      });
      const candidate = await this.prisma.electionApplication.findFirst({
        where: {
          organizationId,
          electionCycleId: cycle.id,
          status: 'APPROVED',
          OR: [{ memberId: member.id }, { runningMateMemberId: member.id }],
        },
        select: { id: true },
      });
      const declaredAt = cycle.tally?.declaredAt;
      return {
        cycle,
        canFile: Boolean(voter || candidate),
        inWindow: Boolean(declaredAt && now >= declaredAt.getTime() && now <= declaredAt.getTime() + PETITION_WINDOW_MS),
      };
    }));
    return eligible.filter((item) => item.canFile && item.inWindow && item.cycle.tally).map(({ cycle }) => ({
      id: cycle.id,
      code: cycle.code,
      title: cycle.title,
      declaredAt: cycle.tally!.declaredAt,
      petitionDeadline: new Date(cycle.tally!.declaredAt.getTime() + PETITION_WINDOW_MS),
    }));
  }
}
