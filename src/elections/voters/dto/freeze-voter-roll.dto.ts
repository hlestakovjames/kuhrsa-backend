import { IsDateString, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class FreezeVoterRollDto {
  @IsDateString()
  cutoffAt!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(180)
  approvalReference!: string;
}
