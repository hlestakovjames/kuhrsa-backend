import { IsDateString, IsIn, IsInt, IsNotEmpty, IsString, Max, MaxLength, Min } from 'class-validator';

export class ElectInternalOfficeDto {
  @IsString()
  @IsNotEmpty()
  commissionerId!: string;

  @IsIn(['CHAIRPERSON', 'VICE_CHAIRPERSON', 'SECRETARY'])
  office!: 'CHAIRPERSON' | 'VICE_CHAIRPERSON' | 'SECRETARY';

  @IsDateString()
  electionDate!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  resolutionReference!: string;

  @IsInt()
  @Min(1)
  @Max(7)
  votersPresent!: number;

  @IsInt()
  @Min(1)
  @Max(7)
  votesFor!: number;

  @IsInt()
  @Min(0)
  @Max(7)
  votesAgainst!: number;

  @IsInt()
  @Min(0)
  @Max(7)
  abstentions!: number;
}
