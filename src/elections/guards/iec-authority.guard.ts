import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { AuthenticatedRequest } from '../../auth/types/authenticated-request';

/**
 * IEC constitutional authority is separate from platform administration.
 * Super Administrator and ordinary Administrator are excluded from IEC
 * operational and decision authority. The protected System Owner is not
 * excluded by this policy; their existing platform-owner authority remains
 * unchanged. The shared permission guard grants the System Owner a general
 * platform bypass.
 */
@Injectable()
export class IecAuthorityGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('User not authenticated.');
    }

    const isPlatformAdministrator = user.userRoles?.some(
      (assignment) => ['SUPER_ADMINISTRATOR', 'ADMINISTRATOR'].includes(assignment.role.code),
    ) ?? false;

    if (!user.isSystemOwner && isPlatformAdministrator) {
      throw new ForbiddenException({
        code: 'PLATFORM_ADMIN_HAS_NO_IEC_AUTHORITY',
        message: 'IEC authority belongs to the approved Electoral Commission, not Super Administrators or ordinary Administrators.',
      });
    }

    return true;
  }
}
