import { IsEnum, IsString, MaxLength } from 'class-validator';
import { AttendanceStatus } from '../../../generated/prisma/client';

export class RecordAttendanceDto {
  @IsString()
  memberId!: string;

  @IsEnum(AttendanceStatus)
  status!: AttendanceStatus;
}
