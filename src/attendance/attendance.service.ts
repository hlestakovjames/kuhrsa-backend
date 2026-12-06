import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditAction, AttendanceExcuseStatus, AttendanceSessionStatus, AttendanceStatus } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAttendanceSessionDto } from './dto/create-attendance-session.dto';
import { RecordAttendanceDto } from './dto/record-attendance.dto';
import { SubmitAttendanceExcuseDto } from './dto/submit-attendance-excuse.dto';

@Injectable()
export class AttendanceService {
  constructor(private readonly prisma: PrismaService) {}

  async createSession(organizationId: string, actorUserId: string, dto: CreateAttendanceSessionDto) {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(endsAt.getTime()) || endsAt <= startsAt) {
      throw new ConflictException({ code: 'ATTENDANCE_SESSION_DATES_INVALID' });
    }
    return this.prisma.$transaction(async (tx) => {
      const session = await tx.attendanceSession.create({
        data: {
          organizationId, createdBy: actorUserId, sourceType: dto.sourceType,
          sourceId: dto.sourceId.trim(), title: dto.title.trim(), startsAt, endsAt,
          requiredForCandidacy: dto.requiredForCandidacy ?? true,
        },
      });
      await tx.auditLog.create({
        data: { organizationId, actorUserId, action: 'CREATE', entityType: 'AttendanceSession',
          entityId: session.id, newValue: { sourceType: session.sourceType, sourceId: session.sourceId,
            title: session.title, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(),
            requiredForCandidacy: session.requiredForCandidacy } },
      });
      return session;
    });
  }

  async listSessions(organizationId: string) {
    return this.prisma.attendanceSession.findMany({
      where: { organizationId }, include: { _count: { select: { records: true } } },
      orderBy: [{ startsAt: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async openSession(organizationId: string, actorUserId: string, sessionId: string) {
    const session = await this.getSession(organizationId, sessionId);
    if (session.status !== AttendanceSessionStatus.DRAFT) {
      throw new ConflictException({ code: 'ATTENDANCE_SESSION_NOT_DRAFT' });
    }
    const updated = await this.prisma.attendanceSession.update({
      where: { id: sessionId }, data: { status: AttendanceSessionStatus.OPEN },
    });
    await this.audit(organizationId, actorUserId, 'UPDATE', 'AttendanceSession', sessionId,
      { status: session.status }, { status: updated.status });
    return updated;
  }

  async record(organizationId: string, actorUserId: string, sessionId: string, dto: RecordAttendanceDto) {
    const session = await this.getSession(organizationId, sessionId);
    if (session.status !== AttendanceSessionStatus.OPEN) {
      throw new ConflictException({ code: 'ATTENDANCE_SESSION_NOT_OPEN' });
    }
    const member = await this.prisma.member.findFirst({
      where: { id: dto.memberId, organizationId }, select: { id: true },
    });
    if (!member) throw new NotFoundException('Member not found in this organization.');
    const previous = await this.prisma.attendanceRecord.findUnique({
      where: { sessionId_memberId: { sessionId, memberId: dto.memberId } },
    });
    const record = await this.prisma.attendanceRecord.upsert({
      where: { sessionId_memberId: { sessionId, memberId: dto.memberId } },
      create: { organizationId, sessionId, memberId: dto.memberId, status: dto.status,
        recordedBy: actorUserId },
      update: { status: dto.status, recordedBy: actorUserId, recordedAt: new Date(),
        excuseStatus: AttendanceExcuseStatus.NOT_REQUIRED, excuseReason: null,
        excuseEvidenceReference: null, excuseReviewedBy: null, excuseReviewedAt: null },
    });
    await this.audit(organizationId, actorUserId, previous ? 'UPDATE' : 'CREATE',
      'AttendanceRecord', record.id, previous ? { status: previous.status } : null,
      { status: record.status, memberId: record.memberId, sessionId });
    return record;
  }

  async submitExcuse(organizationId: string, actorUserId: string, recordId: string, dto: SubmitAttendanceExcuseDto) {
    const record = await this.prisma.attendanceRecord.findFirst({ where: { id: recordId, organizationId } });
    if (!record) throw new NotFoundException('Attendance record not found.');
    if (record.status !== AttendanceStatus.ABSENT) {
      throw new ConflictException({ code: 'EXCUSE_ONLY_APPLIES_TO_ABSENCE' });
    }
    const updated = await this.prisma.attendanceRecord.update({
      where: { id: recordId }, data: { excuseStatus: AttendanceExcuseStatus.PENDING,
        excuseReason: dto.reason.trim(), excuseEvidenceReference: dto.evidenceReference.trim(),
        excuseReviewedBy: null, excuseReviewedAt: null },
    });
    await this.audit(organizationId, actorUserId, 'UPDATE', 'AttendanceRecord', recordId,
      { excuseStatus: record.excuseStatus }, { excuseStatus: updated.excuseStatus });
    return updated;
  }

  async reviewExcuse(organizationId: string, actorUserId: string, recordId: string, decision: 'APPROVED' | 'REJECTED') {
    const record = await this.prisma.attendanceRecord.findFirst({ where: { id: recordId, organizationId } });
    if (!record) throw new NotFoundException('Attendance record not found.');
    if (record.status !== AttendanceStatus.ABSENT || record.excuseStatus !== AttendanceExcuseStatus.PENDING) {
      throw new ConflictException({ code: 'NO_PENDING_ATTENDANCE_EXCUSE' });
    }
    const updated = await this.prisma.attendanceRecord.update({
      where: { id: recordId }, data: { excuseStatus: decision, excuseReviewedBy: actorUserId,
        excuseReviewedAt: new Date() },
    });
    await this.audit(organizationId, actorUserId, decision === 'APPROVED' ? AuditAction.APPROVE : AuditAction.REJECT, 'AttendanceRecord', recordId,
      { excuseStatus: record.excuseStatus }, { excuseStatus: updated.excuseStatus });
    return updated;
  }

  async closeSession(organizationId: string, actorUserId: string, sessionId: string) {
    const session = await this.getSession(organizationId, sessionId);
    if (session.status !== AttendanceSessionStatus.OPEN) {
      throw new ConflictException({ code: 'ATTENDANCE_SESSION_NOT_OPEN' });
    }
    const updated = await this.prisma.attendanceSession.update({
      where: { id: sessionId }, data: { status: AttendanceSessionStatus.CLOSED, closedAt: new Date() },
    });
    await this.audit(organizationId, actorUserId, 'UPDATE', 'AttendanceSession', sessionId,
      { status: session.status }, { status: updated.status });
    return updated;
  }

  async getSession(organizationId: string, sessionId: string) {
    const session = await this.prisma.attendanceSession.findFirst({
      where: { id: sessionId, organizationId },
      include: { records: { include: { member: { select: { id: true, memberNumber: true } } } } },
    });
    if (!session) throw new NotFoundException('Attendance session not found.');
    return session;
  }

  private audit(organizationId: string, actorUserId: string, action: AuditAction,
    entityType: string, entityId: string, oldValue: unknown, newValue: unknown) {
    return this.prisma.auditLog.create({ data: { organizationId, actorUserId, action,
      entityType, entityId, oldValue: oldValue as object ?? undefined,
      newValue: newValue as object ?? undefined } });
  }
}
