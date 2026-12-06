import { Body, Controller, Get, Param, Post, Request, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Permissions } from '../auth/decorators/permissions/permissions.decorator';
import { PermissionsGuard } from '../auth/guards/permissions/permissions.guard';
import { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { AttendanceService } from './attendance.service';
import { CreateAttendanceSessionDto } from './dto/create-attendance-session.dto';
import { RecordAttendanceDto } from './dto/record-attendance.dto';
import { SubmitAttendanceExcuseDto } from './dto/submit-attendance-excuse.dto';

@Controller('attendance')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Post('sessions')
  @Permissions('events.attendance.manage')
  createSession(@Body() dto: CreateAttendanceSessionDto, @Request() req: AuthenticatedRequest) {
    return this.attendance.createSession(req.user.organizationId, req.user.id, dto);
  }

  @Get('sessions')
  @Permissions('events.attendance.view')
  listSessions(@Request() req: AuthenticatedRequest) {
    return this.attendance.listSessions(req.user.organizationId);
  }

  @Get('sessions/:id')
  @Permissions('events.attendance.view')
  getSession(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.attendance.getSession(req.user.organizationId, id);
  }

  @Post('sessions/:id/open')
  @Permissions('events.attendance.manage')
  openSession(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.attendance.openSession(req.user.organizationId, req.user.id, id);
  }

  @Post('sessions/:id/records')
  @Permissions('events.attendance.manage')
  record(@Param('id') id: string, @Body() dto: RecordAttendanceDto, @Request() req: AuthenticatedRequest) {
    return this.attendance.record(req.user.organizationId, req.user.id, id, dto);
  }

  @Post('records/:id/excuse')
  @Permissions('events.attendance.manage')
  submitExcuse(@Param('id') id: string, @Body() dto: SubmitAttendanceExcuseDto, @Request() req: AuthenticatedRequest) {
    return this.attendance.submitExcuse(req.user.organizationId, req.user.id, id, dto);
  }

  @Post('records/:id/excuse/approve')
  @Permissions('events.attendance.manage')
  reviewExcuse(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.attendance.reviewExcuse(req.user.organizationId, req.user.id, id, 'APPROVED');
  }

  @Post('records/:id/excuse/reject')
  @Permissions('events.attendance.manage')
  rejectExcuse(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.attendance.reviewExcuse(req.user.organizationId, req.user.id, id, 'REJECTED');
  }

  @Post('sessions/:id/close')
  @Permissions('events.attendance.manage')
  closeSession(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.attendance.closeSession(req.user.organizationId, req.user.id, id);
  }
}
