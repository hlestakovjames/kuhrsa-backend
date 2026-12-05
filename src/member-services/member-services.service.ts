import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { MemberServiceRequestStatus, Prisma, ServiceAccessClassification } from '../../generated/prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateMemberServiceRequestDto } from './dto/create-member-service-request.dto';
import { CreateMemberServiceDefinitionDto } from './dto/create-member-service-definition.dto';
import { UpdateMemberServiceRequestStatusDto } from './dto/update-member-service-request-status.dto';

type MemberServiceRequestWithDefinition = Prisma.MemberServiceRequestGetPayload<{
  include: { serviceDefinition: { select: { title: true; code: true } } };
}>;

function requestFingerprint(serviceCode: string, subject: string, description: string): string {
  return createHash('sha256')
    .update(JSON.stringify([serviceCode, subject, description]))
    .digest('hex');
}

@Injectable()
export class MemberServicesService {
  constructor(private readonly prisma: PrismaService) {}

  private async resolveIdempotentReplay(
    existing: MemberServiceRequestWithDefinition,
    fingerprint: string,
    serviceCode: string,
    subject: string,
    description: string,
  ) {
    const matches = existing.requestFingerprint
      ? existing.requestFingerprint === fingerprint
      : existing.serviceDefinition.code === serviceCode &&
        existing.subject === subject &&
        existing.description === description;

    if (!matches) {
      throw new ConflictException({
        code: 'IDEMPOTENCY_KEY_REUSED',
        message: 'This Idempotency-Key was already used for a different service request.',
      });
    }

    if (!existing.requestFingerprint) {
      const updated = await this.prisma.memberServiceRequest.update({
        where: { id: existing.id },
        data: { requestFingerprint: fingerprint },
        include: { serviceDefinition: { select: { title: true, code: true } } },
      });
      return this.toMemberRequest(updated);
    }

    return this.toMemberRequest(existing);
  }

  private async getMember(userId: string, organizationId: string) {
    const member = await this.prisma.member.findFirst({
      where: { userId, organizationId },
      select: { id: true, status: true, activationStatus: true },
    });
    if (!member) throw new ForbiddenException({ code: 'MEMBER_PROFILE_REQUIRED', message: 'A linked KUHRSA member profile is required.' });
    if (member.status === 'SUSPENDED' || member.status === 'ARCHIVED') {
      throw new ForbiddenException({ code: 'MEMBER_PROFILE_RESTRICTED', message: 'This member profile cannot submit service requests.' });
    }
    return member;
  }

  private async canAccess(classification: ServiceAccessClassification, memberId?: string) {
    if (classification === ServiceAccessClassification.PUBLIC || classification === ServiceAccessClassification.ACCOUNT_SUPPORT) return true;
    // Fail closed until the approved, organization-scoped former-member policy
    // and canonical membership-period evaluator are wired into this module.
    if (classification === ServiceAccessClassification.LIMITED_FORMER_MEMBER) return false;
    if (classification === ServiceAccessClassification.CURRENT_MEMBER) {
      if (!memberId) return false;
      const eligibleMember = await this.prisma.member.findFirst({
        where: { id: memberId, status: 'ACTIVE', activationStatus: { in: ['NOT_REQUIRED', 'COMPLETED'] } },
        select: { id: true },
      });
      if (!eligibleMember) return false;
      const now = new Date();
      return !!(await this.prisma.membershipPeriod.findFirst({
        where: { memberId, status: 'ACTIVE', startsAt: { lte: now }, endsAt: { gt: now } },
        select: { id: true },
      }));
    }
    return false;
  }

  async getCatalogue(userId: string, organizationId: string) {
    const member = await this.prisma.member.findFirst({
      where: { userId, organizationId },
      select: { id: true },
    });
    const services = await this.prisma.memberServiceDefinition.findMany({
      where: { organizationId, enabled: true },
      orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
    });
    return Promise.all(services.map(async (service) => {
      const available = await this.canAccess(service.accessClassification, member?.id);
      return {
        id: service.id,
        code: service.code,
        title: service.title,
        description: service.description,
        category: service.category,
        accessClassification: service.accessClassification,
        available,
        eligibilityCode: available ? null : 'SERVICE_ACCESS_NOT_AVAILABLE',
        nextStep: available ? null : 'Contact the Secretariat if you believe this service should be available.',
      };
    }));
  }

  async getMyRequests(userId: string, organizationId: string) {
    const member = await this.getMember(userId, organizationId);
    const requests = await this.prisma.memberServiceRequest.findMany({
      where: { organizationId, memberId: member.id },
      orderBy: { submittedAt: 'desc' },
      include: { serviceDefinition: { select: { title: true, code: true } } },
    });
    return requests.map((request) => this.toMemberRequest(request));
  }

  async getMyRequest(userId: string, organizationId: string, requestId: string) {
    const member = await this.getMember(userId, organizationId);
    const request = await this.prisma.memberServiceRequest.findFirst({
      where: { id: requestId, organizationId, memberId: member.id },
      include: { serviceDefinition: { select: { title: true, code: true } } },
    });
    if (!request) throw new NotFoundException('Service request not found.');
    return this.toMemberRequest(request);
  }

  async createRequest(userId: string, organizationId: string, idempotencyKey: string | undefined, dto: CreateMemberServiceRequestDto) {
    if (!idempotencyKey || idempotencyKey.length < 16 || idempotencyKey.length > 128) {
      throw new ConflictException({ code: 'IDEMPOTENCY_KEY_REQUIRED', message: 'A valid Idempotency-Key header is required.' });
    }

    const serviceCode = dto.serviceCode.trim().toUpperCase();
    const subject = dto.subject.trim();
    const description = dto.description.trim();
    const fingerprint = requestFingerprint(serviceCode, subject, description);
    const member = await this.getMember(userId, organizationId);

    const existing = await this.prisma.memberServiceRequest.findFirst({
      where: { memberId: member.id, idempotencyKey },
      include: { serviceDefinition: { select: { title: true, code: true } } },
    });
    if (existing) {
      return this.resolveIdempotentReplay(existing, fingerprint, serviceCode, subject, description);
    }

    const service = await this.prisma.memberServiceDefinition.findFirst({
      where: { organizationId, code: serviceCode, enabled: true },
    });
    if (!service) throw new NotFoundException('The selected service is not available.');
    if (!(await this.canAccess(service.accessClassification, member.id))) {
      throw new ForbiddenException({ code: 'SERVICE_ACCESS_DENIED', message: 'Your current membership access does not permit this service.' });
    }

    const reference = `MS-${new Date().getUTCFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const request = await tx.memberServiceRequest.create({
          data: {
            organizationId, memberId: member.id, serviceDefinitionId: service.id,
            reference, idempotencyKey, requestFingerprint: fingerprint,
            subject, description, status: MemberServiceRequestStatus.SUBMITTED,
            activities: { create: { actorUserId: userId, message: 'Request submitted by member.', isMemberVisible: true, toStatus: MemberServiceRequestStatus.SUBMITTED } },
          },
          include: { serviceDefinition: { select: { title: true, code: true } } },
        });
        await tx.auditLog.create({
          data: { organizationId, actorUserId: userId, action: 'CREATE', entityType: 'MemberServiceRequest', entityId: request.id, newValue: { reference, serviceCode: service.code, status: request.status } },
        });
        return request;
      });
      return this.toMemberRequest(created);
    } catch (error) {
      // Two identical requests can race between the initial lookup and insert.
      // The unique (memberId, idempotencyKey) constraint chooses the winner.
      if ((error as { code?: string })?.code !== 'P2002') throw error;
      const raced = await this.prisma.memberServiceRequest.findFirst({
        where: { memberId: member.id, idempotencyKey },
        include: { serviceDefinition: { select: { title: true, code: true } } },
      });
      if (!raced) throw error;
      return this.resolveIdempotentReplay(raced, fingerprint, serviceCode, subject, description);
    }
  }

  async findAllRequests(organizationId: string) {
    const requests = await this.prisma.memberServiceRequest.findMany({
      where: { organizationId },
      orderBy: { submittedAt: 'desc' },
      include: {
        serviceDefinition: { select: { title: true, code: true } },
        member: { select: { id: true, memberNumber: true, category: true } },
      },
    });
    return requests.map((request) => ({
      ...this.toMemberRequest(request),
      member: request.member,
    }));
  }

  async updateRequestStatus(id: string, organizationId: string, actorUserId: string, dto: UpdateMemberServiceRequestStatusDto) {
    const existing = await this.prisma.memberServiceRequest.findFirst({
      where: { id, organizationId },
      include: { serviceDefinition: { select: { title: true, code: true } } },
    });
    if (!existing) throw new NotFoundException('Service request not found.');

    const transitions: Record<MemberServiceRequestStatus, MemberServiceRequestStatus[]> = {
      SUBMITTED: [MemberServiceRequestStatus.RECEIVED, MemberServiceRequestStatus.IN_REVIEW, MemberServiceRequestStatus.REJECTED, MemberServiceRequestStatus.WITHDRAWN],
      RECEIVED: [MemberServiceRequestStatus.IN_REVIEW, MemberServiceRequestStatus.IN_PROGRESS, MemberServiceRequestStatus.WAITING_FOR_MEMBER, MemberServiceRequestStatus.WAITING_FOR_EXTERNAL_PARTY, MemberServiceRequestStatus.REJECTED],
      IN_REVIEW: [MemberServiceRequestStatus.IN_PROGRESS, MemberServiceRequestStatus.WAITING_FOR_MEMBER, MemberServiceRequestStatus.WAITING_FOR_EXTERNAL_PARTY, MemberServiceRequestStatus.REJECTED],
      IN_PROGRESS: [MemberServiceRequestStatus.WAITING_FOR_MEMBER, MemberServiceRequestStatus.WAITING_FOR_EXTERNAL_PARTY, MemberServiceRequestStatus.RESOLVED, MemberServiceRequestStatus.REJECTED],
      WAITING_FOR_MEMBER: [MemberServiceRequestStatus.IN_REVIEW, MemberServiceRequestStatus.IN_PROGRESS, MemberServiceRequestStatus.RESOLVED, MemberServiceRequestStatus.CLOSED],
      WAITING_FOR_EXTERNAL_PARTY: [MemberServiceRequestStatus.IN_REVIEW, MemberServiceRequestStatus.IN_PROGRESS, MemberServiceRequestStatus.RESOLVED, MemberServiceRequestStatus.CLOSED],
      RESOLVED: [MemberServiceRequestStatus.IN_PROGRESS, MemberServiceRequestStatus.CLOSED],
      REJECTED: [MemberServiceRequestStatus.CLOSED],
      WITHDRAWN: [MemberServiceRequestStatus.CLOSED],
      CLOSED: [],
    };
    if (dto.status !== existing.status && !transitions[existing.status].includes(dto.status)) {
      throw new ConflictException({
        code: 'INVALID_SERVICE_REQUEST_TRANSITION',
        message: `A request cannot move from ${existing.status} to ${dto.status}.`,
      });
    }

    const response = dto.memberVisibleResponse?.trim() || null;
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.memberServiceRequest.updateMany({
        where: {
          id,
          organizationId,
          status: existing.status,
          updatedAt: existing.updatedAt,
        },
        data: {
          status: dto.status,
          ...(response ? { latestMemberVisibleResponse: response } : {}),
          updatedAt: new Date(),
        },
      });
      if (changed.count !== 1) {
        throw new ConflictException({
          code: 'SERVICE_REQUEST_CONCURRENT_UPDATE',
          message: 'This request changed while you were updating it. Reload the request and try again.',
        });
      }

      await tx.memberServiceRequestActivity.create({
        data: {
          requestId: id,
          actorUserId,
          message: response || `Request status changed to ${dto.status}.`,
          isMemberVisible: !!response,
          fromStatus: existing.status,
          toStatus: dto.status,
        },
      });

      const updated = await tx.memberServiceRequest.findFirst({
        where: { id, organizationId },
        include: { serviceDefinition: { select: { title: true, code: true } } },
      });
      if (!updated) throw new NotFoundException('Service request not found.');

      await tx.auditLog.create({
        data: {
          organizationId, actorUserId, action: 'UPDATE',
          entityType: 'MemberServiceRequest', entityId: id,
          oldValue: { status: existing.status },
          newValue: { status: updated.status, memberVisibleResponse: response },
        },
      });
      return this.toMemberRequest(updated);
    });
  }

  async createDefinition(organizationId: string, actorUserId: string, dto: CreateMemberServiceDefinitionDto) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.memberServiceDefinition.findUnique({ where: { organizationId_code: { organizationId, code } } });
    if (existing) throw new ConflictException({ code: 'SERVICE_CODE_IN_USE', message: 'A service with this code already exists.' });
    return this.prisma.$transaction(async (tx) => {
      const service = await tx.memberServiceDefinition.create({
        data: { organizationId, code, title: dto.title.trim(), description: dto.description.trim(), category: dto.category.trim(), accessClassification: dto.accessClassification, enabled: dto.enabled ?? true, sortOrder: dto.sortOrder ?? 0 },
      });
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'CREATE', entityType: 'MemberServiceDefinition', entityId: service.id, newValue: { code, accessClassification: service.accessClassification, enabled: service.enabled } } });
      return service;
    });
  }

  private toMemberRequest(request: Prisma.MemberServiceRequestGetPayload<{ include: { serviceDefinition: { select: { title: true; code: true } } } }>) {
    return {
      id: request.id,
      reference: request.reference,
      serviceCode: request.serviceDefinition.code,
      serviceTitle: request.serviceDefinition.title,
      subject: request.subject,
      description: request.description,
      status: request.status,
      submittedAt: request.submittedAt,
      updatedAt: request.updatedAt,
      latestMemberVisibleResponse: request.latestMemberVisibleResponse,
    };
  }
}
