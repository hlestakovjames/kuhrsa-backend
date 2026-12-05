import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { MemberServiceRequestStatus } from '../../../generated/prisma/client';

export class UpdateMemberServiceRequestStatusDto {
  @IsEnum(MemberServiceRequestStatus)
  status!: MemberServiceRequestStatus;

  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  memberVisibleResponse?: string;
}
