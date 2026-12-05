import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { AuthenticatedRequest } from '../../auth/types/authenticated-request';

/**
 * IEC constitutional authority is separate from platform administration.
 * Neither protected System Owner nor Super Administrator may exercise IEC
 * operational or decision permissions. Technical workspace setup is governed
 * separately by the explicit setup permission. The shared permission guard
 * grants the System Owner a general platform bypass.
 */
@Injectable()
export class IecAuthorityGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('User not authenticated.');
    }

    const isSuperAdministrator = user.userRoles?.some(
      (assignment) => assignment.role.code === 'SUPER_ADMINISTRATOR',
    ) ?? false;

    if (user.isSystemOwner || isSuperAdministrator) {
      throw new ForbiddenException({
        code: 'PLATFORM_ADMIN_HAS_NO_IEC_AUTHORITY',
        message: 'IEC authority belongs to the approved Electoral Commission, not platform administrators.',
      });
    }

    return true;
  }
}
