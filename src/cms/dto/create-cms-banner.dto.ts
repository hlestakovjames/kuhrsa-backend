import { IsDateString, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { CmsBannerPlacement } from '../../../generated/prisma/client';

export class CreateCmsBannerDto {
  @IsString() @IsNotEmpty() @MaxLength(160)
  title!: string;

  @IsOptional() @IsString() @MaxLength(80)
  eyebrow?: string;

  @IsString() @IsNotEmpty() @MaxLength(1200)
  message!: string;

  @IsString() @IsNotEmpty() @MaxLength(64)
  mediaAssetId!: string;

  @IsEnum(CmsBannerPlacement)
  placement!: CmsBannerPlacement;

  @IsOptional() @IsString() @MaxLength(80)
  ctaLabel?: string;

  @IsOptional() @IsString() @MaxLength(500)
  ctaUrl?: string;

  @IsOptional() @IsInt() @Min(0)
  priority?: number;

  @IsOptional() @IsDateString()
  startAt?: string | null;

  @IsOptional() @IsDateString()
  endAt?: string | null;

  @IsOptional() @IsString() @MaxLength(500)
  changeNote?: string;
}
