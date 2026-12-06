import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { AuthenticatedRequest } from '../../auth/types/authenticated-request';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class GaDecisionAuthorityGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;
    if (!user) throw new ForbiddenException('User not authenticated.');

    // Protected System Owner retains the separate owner-level exception.
    if (user.isSystemOwner) return true;

    const roleCodes = new Set((user.userRoles ?? []).map((assignment) => assignment.role.code));
    if (roleCodes.has('SUPER_ADMINISTRATOR') || roleCodes.has('ADMINISTRATOR')) {
      throw new ForbiddenException({
        code: 'PLATFORM_ADMIN_HAS_NO_GA_DECISION_AUTHORITY',
        message: 'Platform Administrator roles do not confer General Assembly decision authority.',
      });
    }

    if (!roleCodes.has('GENERAL_ASSEMBLY_DECISION_AUTHORITY')) {
      throw new ForbiddenException({
        code: 'GENERAL_ASSEMBLY_DECISION_AUTHORITY_REQUIRED',
        message: 'Only an explicitly authorised General Assembly decision-maker may record this decision.',
      });
    }

    const now = new Date();
    const activeMember = await this.prisma.member.findFirst({
      where: {
        organizationId: user.organizationId,
        userId: user.id,
        status: 'ACTIVE',
        activationStatus: 'COMPLETED',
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
    if (!activeMember) {
      throw new ForbiddenException({
        code: 'GENERAL_ASSEMBLY_DECISION_AUTHORITY_REQUIRES_ACTIVE_MEMBER',
        message: 'An active, verified KUHRSA member account is required to exercise GA decision authority.',
      });
    }
    return true;
  }
}
