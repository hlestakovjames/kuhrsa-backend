import { ArrayMaxSize, IsArray, IsBoolean, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class UpdateCmsArticleDto {
  @IsOptional() @IsString() @MaxLength(160) @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) slug?: string;
  @IsOptional() @IsString() @MaxLength(200) title?: string;
  @IsOptional() @IsString() @MaxLength(240) subtitle?: string;
  @IsOptional() @IsString() @MaxLength(1000) excerpt?: string;
  @IsOptional() @IsString() @MaxLength(3000) introduction?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(200) body?: Record<string, unknown>[];
  @IsOptional() @IsString() @MaxLength(2048) coverImageUrl?: string;
  @IsOptional() @IsString() @MaxLength(200) coverImageAlt?: string;
  @IsOptional() @IsString() @MaxLength(160) authorName?: string;
  @IsOptional() @IsString() @MaxLength(40) readingTime?: string;
  @IsOptional() @IsBoolean() featured?: boolean;
  @IsOptional() @IsBoolean() editorPick?: boolean;
  @IsOptional() @IsString() @MaxLength(200) seoTitle?: string;
  @IsOptional() @IsString() @MaxLength(500) seoDescription?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) taxonomyIds?: string[];
  @IsOptional() @IsString() @MaxLength(500) changeNote?: string;
}
