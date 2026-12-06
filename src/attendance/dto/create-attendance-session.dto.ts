import { IsBoolean, IsDateString, IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { AttendanceSourceType } from '../../../generated/prisma/client';

export class CreateAttendanceSessionDto {
  @IsEnum(AttendanceSourceType)
  sourceType!: AttendanceSourceType;

  @IsString()
  @MaxLength(160)
  sourceId!: string;

  @IsString()
  @MaxLength(200)
  title!: string;

  @IsDateString()
  startsAt!: string;

  @IsDateString()
  endsAt!: string;

  @IsOptional()
  @IsBoolean()
  requiredForCandidacy?: boolean;
}
