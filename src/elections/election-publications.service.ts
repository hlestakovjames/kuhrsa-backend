import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ElectionPublicationDto, PublishElectionPublicationDto } from './dto/election-publication.dto';

function parseDate(value: string): Date {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  return new Date(dateOnly ? `${value}T00:00:00.000+03:00` : value);
}

@Injectable()
export class ElectionPublicationsService {
  constructor(private readonly prisma: PrismaService) {}

  private parseDraft(input: ElectionPublicationDto) {
    const fields = {
      headline: input.headline.trim(),
      summary: input.summary.trim(),
      details: input.details.trim(),
      timetable: input.timetable.trim(),
      nominationGuidance: input.nominationGuidance.trim(),
      candidateInformation: input.candidateInformation.trim(),
      helpContact: input.helpContact.trim(),
      visibleFrom: parseDate(input.visibleFrom),
    };
    if (Object.values(fields).some((value) => typeof value === 'string' ? !value : !Number.isFinite(value.getTime()))) {
      throw new ConflictException({ code: 'ELECTION_PUBLICATION_FIELDS_REQUIRED' });
    }
    return fields;
  }

  async listForCycle(organizationId: string, cycleId: string) {
    const cycle = await this.prisma.electionCycle.findFirst({
      where: { id: cycleId, organizationId },
      select: { id: true },
    });
    if (!cycle) throw new NotFoundException('Election cycle not found.');
    return this.prisma.electionPublication.findFirst({
      where: { organizationId, electionCycleId: cycleId },
      include: {
        electionCycle: {
          select: { id: true, code: true, title: true, status: true, nominationsOpenAt: true, nominationsCloseAt: true, campaignStartsAt: true, campaignEndsAt: true, votingStartsAt: true, votingEndsAt: true, universityApprovalReference: true, organisationalApprovalReference: true },
        },
      },
    });
  }

  async createDraft(
    organizationId: string,
    actorUserId: string,
    cycleId: string,
    input: ElectionPublicationDto,
  ) {
    const cycle = await this.prisma.electionCycle.findFirst({
      where: { id: cycleId, organizationId },
      select: { id: true },
    });
    if (!cycle) throw new NotFoundException('Election cycle not found.');

    const existing = await this.prisma.electionPublication.findUnique({
      where: { electionCycleId: cycleId },
      select: { id: true, status: true },
    });
    if (existing) {
      throw new ConflictException({
        code: 'ELECTION_PUBLICATION_ALREADY_EXISTS',
        message: 'A publication record already exists for this election cycle.',
      });
    }

    const data = this.parseDraft(input);
    return this.prisma.$transaction(async (tx) => {
      const publication = await tx.electionPublication.create({
        data: { ...data, organizationId, electionCycleId: cycleId, createdBy: actorUserId },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'CREATE',
          entityType: 'ElectionPublication',
          entityId: publication.id,
          newValue: {
            electionCycleId: cycleId,
            headline: publication.headline,
            status: publication.status,
            visibleFrom: publication.visibleFrom.toISOString(),
          },
        },
      });
      return publication;
    });
  }

  async updateDraft(
    organizationId: string,
    actorUserId: string,
    publicationId: string,
    input: ElectionPublicationDto,
  ) {
    const current = await this.prisma.electionPublication.findFirst({
      where: { id: publicationId, organizationId },
    });
    if (!current) throw new NotFoundException('Election publication not found.');
    if (current.status !== 'DRAFT') {
      throw new ConflictException({ code: 'ONLY_DRAFT_PUBLICATIONS_CAN_BE_EDITED' });
    }
    const data = this.parseDraft(input);
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.electionPublication.updateMany({
        where: { id: publicationId, organizationId, status: 'DRAFT' },
        data,
      });
      if (changed.count !== 1) {
        throw new ConflictException({ code: 'ONLY_DRAFT_PUBLICATIONS_CAN_BE_EDITED' });
      }
      const updated = await tx.electionPublication.findFirstOrThrow({
        where: { id: publicationId, organizationId },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'ElectionPublication',
          entityId: publicationId,
          oldValue: { headline: current.headline, status: current.status, visibleFrom: current.visibleFrom.toISOString() },
          newValue: { headline: updated.headline, status: updated.status, visibleFrom: updated.visibleFrom.toISOString() },
        },
      });
      return updated;
    });
  }

  async publish(
    organizationId: string,
    actorUserId: string,
    publicationId: string,
    input: PublishElectionPublicationDto,
  ) {
    const current = await this.prisma.electionPublication.findFirst({
      where: { id: publicationId, organizationId },
    });
    if (!current) throw new NotFoundException('Election publication not found.');
    if (current.status !== 'DRAFT') {
      throw new ConflictException({ code: 'ONLY_DRAFT_PUBLICATIONS_CAN_BE_PUBLISHED' });
    }
    const approvalReference = input.publicationApprovalReference.trim();
    const approvedAt = parseDate(input.publicationApprovedAt);
    if (!approvalReference || !Number.isFinite(approvedAt.getTime()) || approvedAt.getTime() > Date.now()) {
      throw new ConflictException({ code: 'VALID_PUBLICATION_APPROVAL_EVIDENCE_REQUIRED' });
    }

    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.electionPublication.updateMany({
        where: { id: publicationId, organizationId, status: 'DRAFT' },
        data: {
          status: 'PUBLISHED',
          publicationApprovalReference: approvalReference,
          publicationApprovedAt: approvedAt,
          publishedBy: actorUserId,
          publishedAt: new Date(),
        },
      });
      if (changed.count !== 1) {
        throw new ConflictException({ code: 'ONLY_DRAFT_PUBLICATIONS_CAN_BE_PUBLISHED' });
      }
      const published = await tx.electionPublication.findFirstOrThrow({
        where: { id: publicationId, organizationId },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'ElectionPublication',
          entityId: publicationId,
          oldValue: { status: current.status },
          newValue: {
            status: published.status,
            publicationApprovalReference: published.publicationApprovalReference,
            publicationApprovedAt: published.publicationApprovedAt?.toISOString() ?? null,
            publishedAt: published.publishedAt?.toISOString() ?? null,
            visibleFrom: published.visibleFrom.toISOString(),
          },
        },
      });
      return published;
    });
  }

  async withdraw(
    organizationId: string,
    actorUserId: string,
    publicationId: string,
    reason: string,
  ) {
    const current = await this.prisma.electionPublication.findFirst({
      where: { id: publicationId, organizationId },
    });
    if (!current) throw new NotFoundException('Election publication not found.');
    if (current.status !== 'PUBLISHED') {
      throw new ConflictException({ code: 'ONLY_PUBLISHED_NOTICES_CAN_BE_WITHDRAWN' });
    }
    const cleanReason = reason.trim();
    if (!cleanReason) throw new ConflictException({ code: 'WITHDRAWAL_REASON_REQUIRED' });

    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.electionPublication.updateMany({
        where: { id: publicationId, organizationId, status: 'PUBLISHED' },
        data: {
          status: 'WITHDRAWN',
          withdrawnAt: new Date(),
          withdrawalReason: cleanReason,
        },
      });
      if (changed.count !== 1) {
        throw new ConflictException({ code: 'ONLY_PUBLISHED_NOTICES_CAN_BE_WITHDRAWN' });
      }
      const withdrawn = await tx.electionPublication.findFirstOrThrow({
        where: { id: publicationId, organizationId },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'ElectionPublication',
          entityId: publicationId,
          oldValue: { status: current.status },
          newValue: { status: withdrawn.status, withdrawalReason: withdrawn.withdrawalReason, withdrawnAt: withdrawn.withdrawnAt?.toISOString() ?? null },
        },
      });
      return withdrawn;
    });
  }

  listMemberPublications(organizationId: string) {
    return this.prisma.electionPublication.findMany({
      where: {
        organizationId,
        status: 'PUBLISHED',
        visibleFrom: { lte: new Date() },
      },
      include: {
        electionCycle: {
          select: {
            id: true, code: true, title: true,
            nominationsOpenAt: true, nominationsCloseAt: true,
            campaignStartsAt: true, campaignEndsAt: true,
            votingStartsAt: true, votingEndsAt: true,
          },
        },
      },
      orderBy: [{ visibleFrom: 'desc' }, { publishedAt: 'desc' }],
    });
  }
}
