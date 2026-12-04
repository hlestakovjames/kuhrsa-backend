import { MemberCategory, MigrationRowStatus } from '../../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { MemberNumberService } from '../members/member-number.service';
import { MigrationsService } from './migrations.service';
import { CsvParser } from './parsers/csv.parser';
import { ExcelParser } from './parsers/excel.parser';

describe('MigrationsService mandatory member email validation', () => {
  let service: MigrationsService;

  beforeEach(() => {
    service = new MigrationsService(
      {} as PrismaService,
      {} as ExcelParser,
      {} as CsvParser,
      {} as MemberNumberService,
      {} as NotificationsService,
    );
  });

  const duplicateTracker = () => ({
    registrationNumbers: new Map<string, number>(),
    nationalIds: new Map<string, number>(),
    staffNumbers: new Map<string, number>(),
    emails: new Map<string, number>(),
    phones: new Map<string, number>(),
  });

  it('rejects a migration row with no email address', async () => {
    const result = await (service as any).validateRow(
      {
        category: MemberCategory.STUDENT,
        first_name: 'Test',
        last_name: 'Member',
        email: null,
      },
      2,
      'organization-1',
      duplicateTracker(),
    );

    expect(result.status).toBe(MigrationRowStatus.INVALID);
    expect(result.errorCode).toBe('EMAIL_REQUIRED');
  });

  it('rejects a migration row with a malformed email address', async () => {
    const result = await (service as any).validateRow(
      {
        category: MemberCategory.STUDENT,
        first_name: 'Test',
        last_name: 'Member',
        email: 'not-an-email',
      },
      2,
      'organization-1',
      duplicateTracker(),
    );

    expect(result.status).toBe(MigrationRowStatus.INVALID);
    expect(result.errorCode).toBe('INVALID_EMAIL');
  });
});
