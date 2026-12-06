import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { MemberFeedbackStatus } from '../../../generated/prisma/client';

export class UpdateFeedbackDto {
  @IsOptional()
  @IsEnum(MemberFeedbackStatus)
  status?: MemberFeedbackStatus;

  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(10000)
  response?: string;
}
