import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { CmsGalleryReviewDecision } from '../../../generated/prisma/client';

export class CmsGalleryReviewDto {
  @IsEnum(CmsGalleryReviewDecision)
  decision!: CmsGalleryReviewDecision;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
