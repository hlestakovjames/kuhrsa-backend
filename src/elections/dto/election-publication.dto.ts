import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class ElectionPublicationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(180)
  headline!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(1200)
  summary!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(12000)
  details!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(6000)
  timetable!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(6000)
  nominationGuidance!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(6000)
  candidateInformation!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(3000)
  helpContact!: string;

  @IsDateString()
  visibleFrom!: string;
}

export class PublishElectionPublicationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(180)
  publicationApprovalReference!: string;

  @IsDateString()
  publicationApprovedAt!: string;
}

export class WithdrawElectionPublicationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason!: string;
}
