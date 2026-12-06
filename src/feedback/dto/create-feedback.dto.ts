import { IsEnum, IsString, MaxLength, MinLength } from 'class-validator';
import { MemberFeedbackCategory } from '../../../generated/prisma/client';

export class CreateFeedbackDto {
  @IsString()
  @MinLength(3)
  @MaxLength(180)
  subject!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(10000)
  message!: string;

  @IsEnum(MemberFeedbackCategory)
  category!: MemberFeedbackCategory;
}
