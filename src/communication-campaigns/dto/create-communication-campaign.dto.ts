import { ArrayUnique, IsArray, IsEnum, IsOptional, IsString, Length } from 'class-validator';
import { MemberCategory } from '../../../generated/prisma/client';

export class CreateCommunicationCampaignDto {
  @IsString()
  @Length(2, 160)
  title!: string;

  @IsString()
  templateId!: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsEnum(MemberCategory, { each: true })
  categories?: MemberCategory[];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsEnum(['IN_APP', 'EMAIL'], { each: true })
  channels?: ('IN_APP' | 'EMAIL')[];
}
