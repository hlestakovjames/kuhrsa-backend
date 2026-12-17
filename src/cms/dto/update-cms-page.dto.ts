import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class UpdateCmsPageDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  introduction?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  sections?: Record<string, unknown>[];

  @IsOptional()
  @IsString()
  @MaxLength(200)
  seoTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  seoDescription?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  heroImageUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  heroImageAlt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  changeNote?: string;
}
