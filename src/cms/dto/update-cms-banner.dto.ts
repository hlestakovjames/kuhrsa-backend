import { IsDateString, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { CmsBannerPlacement } from '../../../generated/prisma/client';

export class UpdateCmsBannerDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(160)
  title?: string;

  @IsOptional() @IsString() @MaxLength(80)
  eyebrow?: string | null;

  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(1200)
  message?: string;

  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(64)
  mediaAssetId?: string;

  @IsOptional() @IsEnum(CmsBannerPlacement)
  placement?: CmsBannerPlacement;

  @IsOptional() @IsString() @MaxLength(80)
  ctaLabel?: string | null;

  @IsOptional() @IsString() @MaxLength(500)
  ctaUrl?: string | null;

  @IsOptional() @IsInt() @Min(0)
  priority?: number;

  @IsOptional() @IsDateString()
  startAt?: string | null;

  @IsOptional() @IsDateString()
  endAt?: string | null;

  @IsOptional() @IsString() @MaxLength(500)
  changeNote?: string;
}
