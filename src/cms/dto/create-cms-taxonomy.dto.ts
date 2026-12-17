import { IsEnum, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { CmsTaxonomyType } from '../../../generated/prisma/client';

export class CreateCmsTaxonomyDto {
  @IsEnum(CmsTaxonomyType) type!: CmsTaxonomyType;
  @IsString() @MaxLength(100) name!: string;
  @IsString() @MaxLength(120) @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) slug!: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
}
