import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { CmsArticleReviewDecision } from '../../../generated/prisma/client';

export class CmsArticleReviewDto {
  @IsEnum(CmsArticleReviewDecision) decision!: CmsArticleReviewDecision;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}
