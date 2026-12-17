import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { CmsBannerReviewDecision } from '../../../generated/prisma/client';

export class CmsBannerReviewDto {
  @IsEnum(CmsBannerReviewDecision)
  decision!: CmsBannerReviewDecision;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;
}
