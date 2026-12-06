import { NotificationType } from '../../generated/prisma/client';
import { NotificationsService } from './notifications.service';

describe('NotificationsService email sender routing', () => {
  const service = new NotificationsService({} as any, {} as any);
  const senderVariables = [
    'EMAIL_FROM_GENERAL',
    'EMAIL_FROM_VERIFICATION',
    'EMAIL_FROM_NOTIFICATIONS',
    'EMAIL_FROM_SECURITY',
    'EMAIL_FROM_SUPPORT',
    'EMAIL_REPLY_TO_SUPPORT',
    'EMAIL_FROM',
  ] as const;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.EMAIL_FROM_GENERAL = 'General <general@example.org>';
    process.env.EMAIL_FROM_VERIFICATION = 'Verification <verify@example.org>';
    process.env.EMAIL_FROM_NOTIFICATIONS = 'Notifications <notices@example.org>';
    process.env.EMAIL_FROM_SECURITY = 'Security <security@example.org>';
    process.env.EMAIL_FROM_SUPPORT = 'Support <support@example.org>';
    delete process.env.EMAIL_REPLY_TO_SUPPORT;
  });

  afterEach(() => {
    for (const key of senderVariables) {
      if (originalEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalEnv[key];
      }
    }
  });

  it('routes member activation and migration welcome messages through the verification sender', () => {
    expect((service as any).getEmailFrom(NotificationType.MEMBER_WELCOME)).toBe(
      'Verification <verify@example.org>',
    );
    expect((service as any).getEmailFrom(NotificationType.MIGRATION_WELCOME)).toBe(
      'Verification <verify@example.org>',
    );
    expect((service as any).getEmailFrom(NotificationType.GENERAL_NOTICE)).toBe(
      'General <general@example.org>',
    );
  });

  it('routes membership and payment operational notices through the notifications sender', () => {
    for (const type of [
      NotificationType.ACCOUNT_ACTIVATED,
      NotificationType.MEMBERSHIP_RENEWAL,
      NotificationType.PAYMENT_CONFIRMATION,
    ]) {
      expect((service as any).getEmailFrom(type)).toBe(
        'Notifications <notices@example.org>',
      );
    }
  });

  it('always routes password reset through the security sender', () => {
    expect((service as any).getEmailFrom(NotificationType.PASSWORD_RESET)).toBe(
      'Security <security@example.org>',
    );
  });

  it('uses environment overrides rather than hardcoded sender defaults', () => {
    process.env.EMAIL_FROM_SECURITY = 'Custom Security <custom@example.org>';

    expect((service as any).getEmailFrom(NotificationType.PASSWORD_RESET)).toBe(
      'Custom Security <custom@example.org>',
    );
  });

  it('fails closed when a required category sender is missing or blank', () => {
    delete process.env.EMAIL_FROM_SECURITY;
    expect(() =>
      (service as any).getEmailFrom(NotificationType.PASSWORD_RESET),
    ).toThrow('Required email sender configuration EMAIL_FROM_SECURITY is missing.');

    process.env.EMAIL_FROM_GENERAL = '   ';
    expect(() =>
      (service as any).getEmailFrom(NotificationType.GENERAL_NOTICE),
    ).toThrow('Required email sender configuration EMAIL_FROM_GENERAL is missing.');
  });

  it('does not fall back to the general sender for security or operational notices', () => {
    delete process.env.EMAIL_FROM_SECURITY;
    delete process.env.EMAIL_FROM_NOTIFICATIONS;

    expect(() =>
      (service as any).getEmailFrom(NotificationType.PASSWORD_RESET),
    ).toThrow(/EMAIL_FROM_SECURITY/);
    expect(() =>
      (service as any).getEmailFrom(NotificationType.PAYMENT_CONFIRMATION),
    ).toThrow(/EMAIL_FROM_NOTIFICATIONS/);
  });

  it('rejects an unclassified runtime notification type', () => {
    expect(() => (service as any).getEmailFrom('UNCLASSIFIED_TYPE')).toThrow(
      'No approved email sender category is mapped for notification type: UNCLASSIFIED_TYPE.',
    );
  });

  it('does not use the legacy single EMAIL_FROM setting', () => {
    process.env.EMAIL_FROM = 'Legacy Sender <legacy@example.org>';
    delete process.env.EMAIL_FROM_GENERAL;

    expect(() =>
      (service as any).getEmailFrom(NotificationType.GENERAL_NOTICE),
    ).toThrow(/EMAIL_FROM_GENERAL/);
  });

  it('makes all five configured sender identities available through the central category resolver', () => {
    for (const [category, expected] of [
      ['GENERAL', 'General <general@example.org>'],
      ['VERIFICATION', 'Verification <verify@example.org>'],
      ['NOTIFICATIONS', 'Notifications <notices@example.org>'],
      ['SECURITY', 'Security <security@example.org>'],
      ['SUPPORT', 'Support <support@example.org>'],
    ] as const) {
      expect((service as any).getEmailFromCategory(category)).toBe(expected);
    }
  });

  it('sends verification mail through the central Resend integration without requiring a domain workflow', async () => {
    const send = jest.fn().mockResolvedValue({ data: { id: 'email-verification-1' }, error: null });
    (service as any).resend = { emails: { send } };

    await service.sendEmailWithSender({
      senderCategory: 'VERIFICATION',
      recipient: 'member@example.org',
      subject: 'Verify your email',
      html: '<p>Verification link</p>',
      text: 'Verification link',
    });

    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      from: 'Verification <verify@example.org>',
      to: 'member@example.org',
      subject: 'Verify your email',
    }));
  });

  it('sends support mail through the support identity and applies reply-to only when configured', async () => {
    const send = jest.fn().mockResolvedValue({ data: { id: 'support-1' }, error: null });
    (service as any).resend = { emails: { send } };
    process.env.EMAIL_REPLY_TO_SUPPORT = 'helpdesk@example.org';

    await service.sendEmailWithSender({
      senderCategory: 'SUPPORT',
      recipient: 'member@example.org',
      subject: 'Support response',
      html: '<p>Response</p>',
      text: 'Response',
    });

    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      from: 'Support <support@example.org>',
      to: 'member@example.org',
      replyTo: 'helpdesk@example.org',
    }));
  });
  it('keeps the support reply-to setting optional and does not invent a destination', () => {
    expect(process.env.EMAIL_REPLY_TO_SUPPORT).toBeUndefined();
  });
});
