import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { SecretariatCorrespondenceStatus } from '../../../generated/prisma/client';

export class UpdateCorrespondenceStatusDto {
  @IsEnum(SecretariatCorrespondenceStatus)
  status!: SecretariatCorrespondenceStatus;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}
