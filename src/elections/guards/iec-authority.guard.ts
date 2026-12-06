import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../../auth/decorators/permissions/permissions.decorator';
import { AuthenticatedRequest } from '../../auth/types/authenticated-request';

const COMMISSIONER_PERMISSION_CODES = new Set([
  'elections.iec.commissioner',
  'elections.iec.close',
  'elections.voters.roll.freeze',
  'elections.candidates.review',
]);

/**
 * Constitutional IEC authority is checked independently from platform roles.
 *
 * GA approval requires the explicitly assigned GA_IEC_APPROVAL_AUTHORITY
 * role. Operational IEC routes require the dynamically derived IEC_COMMISSIONER
 * role, which is present only when the authenticated user is linked through
 * Member.userId to an active member on an approved Commissioner roster.
 *
 * System Owner keeps the platform-owner exception in the shared permission
 * layer, but that exception is not evidence of GA membership or Commissioner
 * appointment. Administrators may exercise a constitutional authority only
 * when they separately hold its explicit authority assignment.
 */
@Injectable()
export class IecAuthorityGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('User not authenticated.');
    }

    // Preserve the pre-existing protected System Owner platform exception.
    // This bypass does not create GA membership or a Commissioner appointment.
    if (user.isSystemOwner) {
      return true;
    }

    const requiredPermissions =
      this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];

    const roleCodes = new Set(
      (user.userRoles ?? []).map((assignment) => assignment.role.code),
    );

    const requiresGaAuthority = requiredPermissions.includes(
      'elections.iec.approval.record',
    );
    const requiresCommissionerAuthority = requiredPermissions.some((code) =>
      COMMISSIONER_PERMISSION_CODES.has(code),
    );

    const hasGaAuthority = roleCodes.has('GA_IEC_APPROVAL_AUTHORITY');
    const hasCommissionerAuthority = roleCodes.has('IEC_COMMISSIONER');

    if (
      (!requiresGaAuthority && !requiresCommissionerAuthority) ||
      (requiresGaAuthority && !hasGaAuthority) ||
      (requiresCommissionerAuthority && !hasCommissionerAuthority)
    ) {
      throw new ForbiddenException({
        code: 'IEC_EXPLICIT_AUTHORITY_ASSIGNMENT_REQUIRED',
        message:
          'Platform roles do not confer General Assembly or IEC Commissioner authority.',
      });
    }

    return true;
  }
}
