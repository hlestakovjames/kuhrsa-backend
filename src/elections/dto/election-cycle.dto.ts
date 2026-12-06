import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class ElectionCycleDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  code!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsDateString()
  nominationsOpenAt!: string;

  @IsDateString()
  nominationsCloseAt!: string;

  @IsDateString()
  campaignStartsAt!: string;

  @IsDateString()
  campaignEndsAt!: string;

  @IsDateString()
  votingStartsAt!: string;

  @IsDateString()
  votingEndsAt!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  organisationalApprovalReference!: string;

  @IsDateString()
  organisationalDecisionAt!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  universityApprovalReference!: string;

  @IsDateString()
  universityApprovalAt!: string;
}
