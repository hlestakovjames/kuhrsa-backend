import { ArrayUnique, IsArray, IsEnum, IsOptional, IsString, Length } from 'class-validator';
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
}
