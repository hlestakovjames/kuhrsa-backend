import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CmsGalleryItemDto {
  @IsString()
  @MaxLength(64)
  mediaAssetId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  caption?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  altText?: string;
}
