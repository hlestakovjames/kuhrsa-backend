import { IsEnum, IsString, MaxLength, MinLength } from 'class-validator';
import { SupportCaseCategory } from '../../../generated/prisma/client';

export class CreateSupportCaseDto {
  @IsString()
  @MinLength(3)
  @MaxLength(180)
  subject!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(10000)
  description!: string;

  @IsEnum(SupportCaseCategory)
  category!: SupportCaseCategory;
}
