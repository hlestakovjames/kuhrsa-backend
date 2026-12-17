import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class UpdateCmsTaxonomyDto {
  @IsOptional() @IsString() @MaxLength(100) name?: string;
  @IsOptional() @IsString() @MaxLength(120) @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) slug?: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
}
