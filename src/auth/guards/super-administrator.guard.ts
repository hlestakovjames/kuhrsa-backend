import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { AuthenticatedRequest } from '../types/authenticated-request';

/**
 * Requires an explicit Super Administrator role assignment.
 * Unlike the generic RolesGuard, this guard does not grant access solely
 * because an account is marked as the protected System Owner identity.
 */
@Injectable()
export class SuperAdministratorGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('User not authenticated.');
    }

    const isSuperAdministrator = (user.userRoles ?? []).some(
      (userRole) => userRole.role.code === 'SUPER_ADMINISTRATOR',
    );

    if (!isSuperAdministrator) {
      throw new ForbiddenException(
        'Only Super Administrators may verify student four-year entitlement.',
      );
    }

    return true;
  }
}
