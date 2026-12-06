import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class VerifyStudentEntitlementDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  evidenceReference!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  verificationNotes?: string;
}
