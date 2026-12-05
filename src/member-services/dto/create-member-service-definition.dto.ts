import { IsBoolean, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';
import { ServiceAccessClassification } from '../../../generated/prisma/client';

export class CreateMemberServiceDefinitionDto {
  @IsString() @IsNotEmpty() @MinLength(2) @MaxLength(100)
  code!: string;

  @IsString() @IsNotEmpty() @MinLength(2) @MaxLength(160)
  title!: string;

  @IsString() @IsNotEmpty() @MinLength(5) @MaxLength(2000)
  description!: string;

  @IsString() @IsNotEmpty() @MaxLength(100)
  category!: string;

  @IsEnum(ServiceAccessClassification)
  accessClassification!: ServiceAccessClassification;

  @IsOptional() @IsBoolean()
  enabled?: boolean;

  @IsOptional() @IsInt() @Min(0)
  sortOrder?: number;
}
