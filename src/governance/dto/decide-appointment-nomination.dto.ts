import { IsBoolean, IsISO8601, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class DecideAppointmentNominationDto {
  @IsBoolean() approved!: boolean;
  @IsString() @IsNotEmpty() @MaxLength(300) resolutionReference!: string;
  @IsISO8601() resolutionDate!: string;
  @IsOptional() @IsString() @MaxLength(1000) rejectionReason?: string;
}
