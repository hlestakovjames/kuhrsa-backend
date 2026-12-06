import { AttendanceExcuseStatus, AttendanceSessionStatus, AttendanceStatus } from '../../generated/prisma/client';
import { AttendanceService } from './attendance.service';

describe('AttendanceService', () => {
  const prisma: any = {
    attendanceSession: { create: jest.fn(), findMany: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
    attendanceRecord: { findUnique: jest.fn(), upsert: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
    member: { findFirst: jest.fn() },
    auditLog: { create: jest.fn() },
    $transaction: jest.fn(),
  };
  let service: AttendanceService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation((callback: any) => callback(prisma));
    prisma.auditLog.create.mockResolvedValue({});
    service = new AttendanceService(prisma);
  });

  it('rejects invalid session time ranges', async () => {
    await expect(service.createSession('org-1', 'user-1', {
      sourceType: 'EVENT' as any, sourceId: 'event-1', title: 'Annual meeting',
      startsAt: '2026-12-07T12:00:00Z', endsAt: '2026-12-07T11:00:00Z',
    })).rejects.toMatchObject({ response: { code: 'ATTENDANCE_SESSION_DATES_INVALID' } });
    expect(prisma.attendanceSession.create).not.toHaveBeenCalled();
  });

  it('creates a session as draft and records an audit event', async () => {
    const session = { id: 'session-1', status: AttendanceSessionStatus.DRAFT };
    prisma.attendanceSession.create.mockResolvedValue(session);
    await expect(service.createSession('org-1', 'user-1', {
      sourceType: 'ACTIVITY' as any, sourceId: 'activity-1', title: 'Career workshop',
      startsAt: '2026-12-07T09:00:00Z', endsAt: '2026-12-07T11:00:00Z',
    })).resolves.toBe(session);
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it('does not record attendance against a session that is not open', async () => {
    prisma.attendanceSession.findFirst.mockResolvedValue({
      id: 'session-1', status: AttendanceSessionStatus.DRAFT, records: [],
    });
    await expect(service.record('org-1', 'user-1', 'session-1', {
      memberId: 'member-1', status: AttendanceStatus.PRESENT,
    })).rejects.toMatchObject({ response: { code: 'ATTENDANCE_SESSION_NOT_OPEN' } });
  });

  it('requires an absent record before an excuse can be submitted', async () => {
    prisma.attendanceRecord.findFirst.mockResolvedValue({
      id: 'record-1', status: AttendanceStatus.PRESENT,
      excuseStatus: AttendanceExcuseStatus.NOT_REQUIRED,
    });
    await expect(service.submitExcuse('org-1', 'user-1', 'record-1', {
      reason: 'Medical emergency', evidenceReference: 'file-ref-1',
    })).rejects.toMatchObject({ response: { code: 'EXCUSE_ONLY_APPLIES_TO_ABSENCE' } });
  });

  it('only approves a pending absence excuse', async () => {
    prisma.attendanceRecord.findFirst.mockResolvedValue({
      id: 'record-1', status: AttendanceStatus.ABSENT,
      excuseStatus: AttendanceExcuseStatus.PENDING,
    });
    prisma.attendanceRecord.update.mockResolvedValue({
      id: 'record-1', excuseStatus: AttendanceExcuseStatus.APPROVED,
    });
    await service.reviewExcuse('org-1', 'reviewer-1', 'record-1', 'APPROVED');
    expect(prisma.attendanceRecord.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ excuseStatus: AttendanceExcuseStatus.APPROVED,
        excuseReviewedBy: 'reviewer-1' }),
    }));
  });
});
