import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { AuthenticatedRequest } from '../../auth/types/authenticated-request';

/**
 * IEC constitutional decision authority is separate from platform administration.
 * This guard is applied only to IEC decision/Commissioner routes. Technical
 * setup routes use the dedicated elections.iec.setup permission and deliberately
 * remain available to authorised platform administrators. The protected System
 * Owner retains the existing platform-owner authority and general permission bypass.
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
