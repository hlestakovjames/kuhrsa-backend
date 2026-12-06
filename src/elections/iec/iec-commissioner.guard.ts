import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ElectoralCommissionStatus, ElectoralCommissionerStatus } from '../../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthenticatedRequest } from '../../auth/types/authenticated-request';

@Injectable()
export class IecCommissionerGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;
    if (!user || user.isSystemOwner) {
      throw new ForbiddenException({
        code: 'SYSTEM_OWNER_IS_NOT_AN_IEC_COMMISSIONER',
        message: 'The protected System Owner identity is separate from IEC Commissioner membership.',
      });
    }

    const roleCodes = new Set((user.userRoles ?? []).map((assignment) => assignment.role.code));
    if (!roleCodes.has('IEC_COMMISSIONER')) {
      throw new ForbiddenException({
        code: 'IEC_COMMISSIONER_ROLE_REQUIRED',
        message: 'IEC Commissioner access is assigned only after all seven nominees receive individual GA approval.',
      });
    }

    const now = new Date();
    const member = await this.prisma.member.findFirst({
      where: {
        organizationId: user.organizationId,
        userId: user.id,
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
        electoralCommissioners: {
          some: {
            status: ElectoralCommissionerStatus.APPROVED,
            commission: { is: { status: ElectoralCommissionStatus.ACTIVE } },
          },
        },
      },
      select: { id: true },
    });

    if (!member) {
      throw new ForbiddenException({
        code: 'ACTIVE_APPROVED_IEC_COMMISSIONER_REQUIRED',
        message: 'An active member account with an approved Commissioner appointment in an active IEC is required.',
      });
    }
    return true;
  }
}
