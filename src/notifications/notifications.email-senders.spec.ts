import { NotificationType } from '../../generated/prisma/client';
import { NotificationsService } from './notifications.service';

describe('NotificationsService email sender routing', () => {
  const service = new NotificationsService({} as any, {} as any);
  const originalEnv = { ...process.env };

  afterEach(() => {
    for (const key of [
      'EMAIL_FROM_GENERAL',
      'EMAIL_FROM_VERIFICATION',
      'EMAIL_FROM_NOTIFICATIONS',
      'EMAIL_FROM_SECURITY',
      'EMAIL_FROM_SUPPORT',
      'EMAIL_FROM',
    ]) {
      if (originalEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalEnv[key];
      }
    }
  });

  it('uses the general sender for member and migration welcome emails', () => {
    delete process.env.EMAIL_FROM_GENERAL;

    expect((service as any).getEmailFrom(NotificationType.MEMBER_WELCOME)).toBe(
      'KUHRSA Automated Services <kuhrsa.no-reply@nexushubgroup.co.ke>',
    );
    expect((service as any).getEmailFrom(NotificationType.MIGRATION_WELCOME)).toBe(
      'KUHRSA Automated Services <kuhrsa.no-reply@nexushubgroup.co.ke>',
    );
  });

  it('uses the security sender for password reset emails', () => {
    delete process.env.EMAIL_FROM_SECURITY;

    expect((service as any).getEmailFrom(NotificationType.PASSWORD_RESET)).toBe(
      'KUHRSA Security <kuhrsa.security@nexushubgroup.co.ke>',
    );
  });

  it('uses the notifications sender for routine member notices', () => {
    delete process.env.EMAIL_FROM_NOTIFICATIONS;

    for (const type of [
      NotificationType.ACCOUNT_ACTIVATED,
      NotificationType.MEMBERSHIP_RENEWAL,
      NotificationType.PAYMENT_CONFIRMATION,
      NotificationType.GENERAL_NOTICE,
    ]) {
      expect((service as any).getEmailFrom(type)).toBe(
        'KUHRSA Notifications <kuhrsa.notifications@nexushubgroup.co.ke>',
      );
    }
  });

  it('allows environment configuration to override the default sender identity', () => {
    process.env.EMAIL_FROM_SECURITY = 'Custom KUHRSA Security <security@example.org>';

    expect((service as any).getEmailFrom(NotificationType.PASSWORD_RESET)).toBe(
      'Custom KUHRSA Security <security@example.org>',
    );
  });

  it('does not use the legacy single EMAIL_FROM setting', () => {
    process.env.EMAIL_FROM = 'Legacy Sender <legacy@example.org>';
    delete process.env.EMAIL_FROM_NOTIFICATIONS;

    expect((service as any).getEmailFrom(NotificationType.GENERAL_NOTICE)).toBe(
      'KUHRSA Notifications <kuhrsa.notifications@nexushubgroup.co.ke>',
    );
  });
});
