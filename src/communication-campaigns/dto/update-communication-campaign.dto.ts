import { ArrayUnique, IsArray, IsEnum, IsIn, IsOptional, IsString, Length } from 'class-validator';
import { MemberCategory } from '../../../generated/prisma/client';

export class UpdateCommunicationCampaignDto {
  @IsOptional()
  @IsString()
  @Length(2, 160)
  title?: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsEnum(MemberCategory, { each: true })
  categories?: MemberCategory[];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(['IN_APP', 'EMAIL'], { each: true })
  channels?: ('IN_APP' | 'EMAIL')[];
}
