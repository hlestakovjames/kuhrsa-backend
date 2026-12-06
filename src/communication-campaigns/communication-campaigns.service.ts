import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AuditAction,
  CommunicationCampaignStatus,
  CommunicationTemplateStatus,
  MemberCategory,
  MemberStatus,
  Prisma,
} from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCommunicationTemplateDto } from './dto/create-communication-template.dto';
import { UpdateCommunicationTemplateDto } from './dto/update-communication-template.dto';
import { CreateCommunicationCampaignDto } from './dto/create-communication-campaign.dto';
import { UpdateCommunicationCampaignDto } from './dto/update-communication-campaign.dto';

const ALLOWED_PLACEHOLDERS = new Set(['firstName', 'lastName', 'memberNumber', 'category']);

@Injectable()
export class CommunicationCampaignsService {
  constructor(private readonly prisma: PrismaService) {}

  private validateTemplateContent(subject: string, bodyText: string) {
    const placeholders = `${subject}\n${bodyText}`.match(/{{\s*([^{}]+?)\s*}}/g) ?? [];
    for (const token of placeholders) {
      const key = token.replace(/[{}\s]/g, '');
      if (!ALLOWED_PLACEHOLDERS.has(key)) {
        throw new BadRequestException(`Unsupported template placeholder: ${token}`);
      }
    }
  }

  async listTemplates(organizationId: string) {
    return this.prisma.communicationTemplate.findMany({
      where: { organizationId },
      orderBy: [{ status: 'asc' }, { name: 'asc' }],
      include: {
        versions: { orderBy: { version: 'desc' }, take: 1 },
        _count: { select: { versions: true, campaigns: true } },
      },
    });
  }

  async createTemplate(organizationId: string, userId: string, dto: CreateCommunicationTemplateDto) {
    this.validateTemplateContent(dto.subject, dto.bodyText);
    const existing = await this.prisma.communicationTemplate.findFirst({
      where: { organizationId, key: dto.key },
      select: { id: true },
    });
    if (existing) throw new ConflictException('A template with this key already exists.');

    const template = await this.prisma.$transaction(async (tx) => {
      const created = await tx.communicationTemplate.create({
        data: {
          organizationId,
          key: dto.key,
          name: dto.name,
          description: dto.description,
          createdByUserId: userId,
          updatedByUserId: userId,
        },
      });
      await tx.communicationTemplateVersion.create({
        data: {
          templateId: created.id,
          version: 1,
          subject: dto.subject,
          bodyText: dto.bodyText,
          createdByUserId: userId,
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId, actorUserId: userId, action: AuditAction.CREATE,
          entityType: 'CommunicationTemplate', entityId: created.id,
          newValue: { key: dto.key, name: dto.name, version: 1 },
          reason: 'Communication template created.',
        },
      });
      return created;
    });
    return this.getTemplate(template.id, organizationId);
  }

  async getTemplate(id: string, organizationId: string) {
    const template = await this.prisma.communicationTemplate.findFirst({
      where: { id, organizationId },
      include: { versions: { orderBy: { version: 'desc' } } },
    });
    if (!template) throw new NotFoundException('Communication template not found.');
    return template;
  }

  async updateTemplate(id: string, organizationId: string, userId: string, dto: UpdateCommunicationTemplateDto) {
    const current = await this.getTemplate(id, organizationId);
    if (current.status !== CommunicationTemplateStatus.ACTIVE) {
      throw new BadRequestException('Archived templates cannot be edited.');
    }
    const latest = current.versions[0];
    const subject = dto.subject ?? latest?.subject;
    const bodyText = dto.bodyText ?? latest?.bodyText;
    if (!subject || !bodyText) throw new BadRequestException('Template subject and body are required.');
    this.validateTemplateContent(subject, bodyText);

    const contentChanged = dto.subject !== undefined || dto.bodyText !== undefined;
    await this.prisma.$transaction(async (tx) => {
      await tx.communicationTemplate.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(contentChanged ? { currentVersion: current.currentVersion + 1 } : {}),
          updatedByUserId: userId,
        },
      });
      if (contentChanged) {
        await tx.communicationTemplateVersion.create({
          data: {
            templateId: id,
            version: current.currentVersion + 1,
            subject,
            bodyText,
            createdByUserId: userId,
          },
        });
      }
      await tx.auditLog.create({
        data: {
          organizationId, actorUserId: userId, action: AuditAction.UPDATE,
          entityType: 'CommunicationTemplate', entityId: id,
          oldValue: { name: current.name, description: current.description, version: current.currentVersion },
          newValue: { name: dto.name ?? current.name, description: dto.description ?? current.description, version: current.currentVersion + (contentChanged ? 1 : 0) },
          reason: contentChanged ? 'Communication template content version updated.' : 'Communication template details updated.',
        },
      });
    });
    return this.getTemplate(id, organizationId);
  }

  async archiveTemplate(id: string, organizationId: string, userId: string) {
    const current = await this.getTemplate(id, organizationId);
    if (current.status === CommunicationTemplateStatus.ARCHIVED) return current;
    await this.prisma.$transaction(async (tx) => {
      await tx.communicationTemplate.update({ where: { id }, data: { status: CommunicationTemplateStatus.ARCHIVED, updatedByUserId: userId } });
      await tx.auditLog.create({
        data: {
          organizationId, actorUserId: userId, action: AuditAction.UPDATE,
          entityType: 'CommunicationTemplate', entityId: id,
          oldValue: { status: current.status }, newValue: { status: CommunicationTemplateStatus.ARCHIVED },
          reason: 'Communication template archived.',
        },
      });
    });
    return this.getTemplate(id, organizationId);
  }

  async listCampaigns(organizationId: string) {
    return this.prisma.communicationCampaign.findMany({
      where: { organizationId },
      orderBy: { updatedAt: 'desc' },
      include: {
        template: { select: { id: true, key: true, name: true, status: true } },
        createdBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        reviewedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    });
  }

  async getCampaign(id: string, organizationId: string) {
    const campaign = await this.prisma.communicationCampaign.findFirst({
      where: { id, organizationId },
      include: {
        template: { select: { id: true, key: true, name: true, status: true } },
        templateVersionRecord: { select: { id: true, version: true } },
        createdBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        reviewedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    });
    if (!campaign) throw new NotFoundException('Communication campaign not found.');
    return campaign;
  }

  private categoriesFromAudience(audience: Prisma.JsonValue): MemberCategory[] {
    if (!audience || typeof audience !== 'object' || Array.isArray(audience)) return [];
    const categories = (audience as Prisma.JsonObject).categories;
    if (!Array.isArray(categories)) return [];
    return categories.filter((value): value is MemberCategory =>
      typeof value === 'string' && Object.values(MemberCategory).includes(value as MemberCategory),
    );
  }

  private audienceWhere(organizationId: string, categories: MemberCategory[]): Prisma.MemberWhereInput {
    return {
      organizationId,
      status: MemberStatus.ACTIVE,
      email: { not: null },
      OR: [
        { notificationPreference: null },
        { notificationPreference: { is: { emailEnabled: true, announcements: true } } },
      ],
      ...(categories.length ? { category: { in: categories } } : {}),
    };
  }

  private async countAudience(organizationId: string, categories: MemberCategory[]) {
    return this.prisma.member.count({ where: this.audienceWhere(organizationId, categories) });
  }

  async previewCampaign(id: string, organizationId: string, page = 1, limit = 25) {
    const campaign = await this.getCampaign(id, organizationId);
    const categories = this.categoriesFromAudience(campaign.audience);
    const safePage = Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1;
    const safeLimit = Number.isFinite(limit) ? Math.min(100, Math.max(1, Math.floor(limit))) : 25;
    const where = this.audienceWhere(organizationId, categories);
    const [eligibleRecipients, records] = await Promise.all([
      this.countAudience(organizationId, categories),
      this.prisma.member.findMany({
        where,
        orderBy: [{ memberNumber: 'asc' }],
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
        select: {
          id: true,
          memberNumber: true,
          category: true,
          email: true,
          user: { select: { firstName: true, lastName: true } },
        },
      }),
    ]);
    const recipients = records.map((member) => ({
      id: member.id,
      firstName: member.user?.firstName ?? '',
      lastName: member.user?.lastName ?? '',
      memberNumber: member.memberNumber,
      category: member.category,
      email: member.email,
    }));
    const sample = recipients[0] ?? {
      firstName: 'Member',
      lastName: '',
      memberNumber: 'KUHRSA-MEMBER',
      category: categories[0] ?? 'STUDENT',
    };
    const render = (value: string) => value.replace(/{{\\s*(firstName|lastName|memberNumber|category)\\s*}}/g, (_match, key: keyof typeof sample) => String(sample[key] ?? ''));
    return {
      campaignId: campaign.id,
      status: campaign.status,
      audience: { memberStatus: 'ACTIVE', categories },
      eligibleRecipients,
      recipients,
      pagination: {
        page: safePage,
        limit: safeLimit,
        totalPages: Math.ceil(eligibleRecipients / safeLimit),
      },
      subjectPreview: render(campaign.subjectSnapshot),
      bodyPreview: render(campaign.bodySnapshot),
      renderedFor: recipients[0] ? { id: recipients[0].id, name: `${recipients[0].firstName} ${recipients[0].lastName}`.trim() } : null,
      dispatchEnabled: false,
      note: 'Live recipient preview from active KUHRSA members who have an email address and have not opted out of email announcements. Preview only; no messages are sent.',
    };
  }

  async createCampaign(organizationId: string, userId: string, dto: CreateCommunicationCampaignDto) {
    const template = await this.prisma.communicationTemplate.findFirst({
      where: { id: dto.templateId, organizationId, status: CommunicationTemplateStatus.ACTIVE },
    });
    if (!template) throw new NotFoundException('Active communication template not found.');
    const version = await this.prisma.communicationTemplateVersion.findFirst({
      where: { templateId: template.id, version: template.currentVersion },
    });
    if (!version) throw new NotFoundException('Current template version not found.');
    const audience = { memberStatus: 'ACTIVE', categories: dto.categories ?? [] } as Prisma.InputJsonValue;
    const campaign = await this.prisma.$transaction(async (tx) => {
      const created = await tx.communicationCampaign.create({
        data: {
          organizationId, title: dto.title, templateId: template.id,
          templateVersionId: version.id, templateVersion: version.version,
          subjectSnapshot: version.subject, bodySnapshot: version.bodyText,
          audience, createdByUserId: userId,
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId, actorUserId: userId, action: AuditAction.CREATE,
          entityType: 'CommunicationCampaign', entityId: created.id,
          newValue: { title: dto.title, templateId: template.id, templateVersion: version.version, audience },
          reason: 'Communication campaign draft created.',
        },
      });
      return created;
    });
    return this.getCampaign(campaign.id, organizationId);
  }

  async updateCampaign(id: string, organizationId: string, userId: string, dto: UpdateCommunicationCampaignDto) {
    const current = await this.getCampaign(id, organizationId);
    if (current.status !== CommunicationCampaignStatus.DRAFT && current.status !== CommunicationCampaignStatus.REJECTED) {
      throw new BadRequestException('Only draft or rejected campaigns can be edited.');
    }
    const categories = dto.categories ?? this.categoriesFromAudience(current.audience);
    const audience = { memberStatus: 'ACTIVE', categories } as Prisma.InputJsonValue;
    await this.prisma.$transaction(async (tx) => {
      await tx.communicationCampaign.update({
        where: { id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title } : {}),
          audience,
          status: CommunicationCampaignStatus.DRAFT,
          reviewedByUserId: null,
          reviewedAt: null,
          submittedAt: null,
          reviewNote: null,
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId, actorUserId: userId, action: AuditAction.UPDATE,
          entityType: 'CommunicationCampaign', entityId: id,
          oldValue: { title: current.title, audience: current.audience, status: current.status },
          newValue: { title: dto.title ?? current.title, audience, status: CommunicationCampaignStatus.DRAFT },
          reason: 'Communication campaign draft updated.',
        },
      });
    });
    return this.getCampaign(id, organizationId);
  }

  async submitCampaign(id: string, organizationId: string, userId: string) {
    const current = await this.getCampaign(id, organizationId);
    if (current.status !== CommunicationCampaignStatus.DRAFT) {
      throw new BadRequestException('Only draft campaigns can be submitted for approval.');
    }
    const preview = await this.previewCampaign(id, organizationId);
    if (preview.eligibleRecipients < 1) {
      throw new BadRequestException('The selected audience has no active members with an email address.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.communicationCampaign.update({
        where: { id },
        data: { status: CommunicationCampaignStatus.PENDING_APPROVAL, submittedAt: new Date(), reviewedByUserId: null, reviewedAt: null, reviewNote: null },
      });
      await tx.auditLog.create({
        data: {
          organizationId, actorUserId: userId, action: AuditAction.UPDATE,
          entityType: 'CommunicationCampaign', entityId: id,
          oldValue: { status: current.status }, newValue: { status: CommunicationCampaignStatus.PENDING_APPROVAL },
          reason: 'Communication campaign submitted for approval.',
        },
      });
    });
    return this.getCampaign(id, organizationId);
  }

  async approveCampaign(id: string, organizationId: string, reviewerUserId: string) {
    const current = await this.getCampaign(id, organizationId);
    if (current.status !== CommunicationCampaignStatus.PENDING_APPROVAL) {
      throw new BadRequestException('Only campaigns awaiting approval can be approved.');
    }
    if (current.createdByUserId === reviewerUserId) {
      throw new ForbiddenException('Campaign authors cannot approve their own campaigns.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.communicationCampaign.update({
        where: { id },
        data: { status: CommunicationCampaignStatus.APPROVED, reviewedByUserId: reviewerUserId, reviewedAt: new Date(), reviewNote: null },
      });
      await tx.auditLog.create({
        data: {
          organizationId, actorUserId: reviewerUserId, action: AuditAction.APPROVE,
          entityType: 'CommunicationCampaign', entityId: id,
          oldValue: { status: current.status }, newValue: { status: CommunicationCampaignStatus.APPROVED },
          reason: 'Communication campaign approved. Approval does not dispatch messages.',
        },
      });
    });
    return this.getCampaign(id, organizationId);
  }

  async rejectCampaign(id: string, organizationId: string, reviewerUserId: string, note: string) {
    const current = await this.getCampaign(id, organizationId);
    if (current.status !== CommunicationCampaignStatus.PENDING_APPROVAL) {
      throw new BadRequestException('Only campaigns awaiting approval can be rejected.');
    }
    if (current.createdByUserId === reviewerUserId) {
      throw new ForbiddenException('Campaign authors cannot review their own campaigns.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.communicationCampaign.update({
        where: { id },
        data: { status: CommunicationCampaignStatus.REJECTED, reviewedByUserId: reviewerUserId, reviewedAt: new Date(), reviewNote: note },
      });
      await tx.auditLog.create({
        data: {
          organizationId, actorUserId: reviewerUserId, action: AuditAction.REJECT,
          entityType: 'CommunicationCampaign', entityId: id,
          oldValue: { status: current.status }, newValue: { status: CommunicationCampaignStatus.REJECTED, note },
          reason: 'Communication campaign rejected for revision.',
        },
      });
    });
    return this.getCampaign(id, organizationId);
  }
}
