import { IsBoolean, IsISO8601, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class DecideAppointmentNominationDto {
  @IsBoolean() approved!: boolean;
  @IsString() @IsNotEmpty() @MaxLength(300) resolutionReference!: string;
  @IsISO8601() resolutionDate!: string;
  // Explicitly records whether this same GA resolution also establishes the office.
  @IsOptional() @IsBoolean() establishesOffice?: boolean;
  @IsOptional() @IsString() @MaxLength(1000) rejectionReason?: string;
}
