import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class ReviewElectionApplicationDto {
  @IsIn(['UNDER_REVIEW', 'CLARIFICATION_REQUIRED', 'APPROVED', 'REJECTED'])
  status!: 'UNDER_REVIEW' | 'CLARIFICATION_REQUIRED' | 'APPROVED' | 'REJECTED';

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  reason?: string;
}
