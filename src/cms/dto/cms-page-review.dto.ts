import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class CmsPageReviewDto {
  @IsIn(['APPROVED', 'CHANGES_REQUESTED'])
  decision!: 'APPROVED' | 'CHANGES_REQUESTED';

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
