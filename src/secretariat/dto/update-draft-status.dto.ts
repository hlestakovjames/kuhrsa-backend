import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { SecretariatDraftStatus } from '../../../generated/prisma/client';

export class UpdateDraftStatusDto {
  @IsEnum(SecretariatDraftStatus)
  status!: SecretariatDraftStatus;

  @IsOptional() @IsString() @MaxLength(2000)
  note?: string;
}
