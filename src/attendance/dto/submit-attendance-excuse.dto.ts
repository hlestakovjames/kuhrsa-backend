import { IsString, MaxLength } from 'class-validator';

export class SubmitAttendanceExcuseDto {
  @IsString()
  @MaxLength(2000)
  reason!: string;

  @IsString()
  @MaxLength(500)
  evidenceReference!: string;
}
