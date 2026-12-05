import { IsDateString, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { SecretariatCorrespondenceDirection } from '../../../generated/prisma/client';

export class CreateCorrespondenceDto {
  @IsEnum(SecretariatCorrespondenceDirection)
  direction!: SecretariatCorrespondenceDirection;

  @IsString()
  @MinLength(3)
  @MaxLength(240)
  subject!: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  sender?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  recipient?: string;

  @IsOptional()
  @IsDateString()
  receivedAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  summary?: string;
}
