import { IsISO8601, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateAppointmentRecommendationDto {
  @IsUUID() memberId!: string;
  @IsUUID() positionId!: string;
  @IsUUID() termId!: string;
  @IsISO8601() startsAt!: string;
  @IsISO8601() endsAt!: string;
  @IsString() @IsNotEmpty() @MaxLength(300) executiveBoardResolutionReference!: string;
  @IsOptional() @IsString() @MaxLength(300) competenceEvidenceReference?: string;
  @IsOptional() @IsString() @MaxLength(1000) diversityConsiderationNote?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}
