import { IsEnum, IsOptional } from 'class-validator';
import { SupportCasePriority, SupportCaseStatus } from '../../../generated/prisma/client';

export class UpdateSupportCaseDto {
  @IsOptional()
  @IsEnum(SupportCaseStatus)
  status?: SupportCaseStatus;

  @IsOptional()
  @IsEnum(SupportCasePriority)
  priority?: SupportCasePriority;
}
