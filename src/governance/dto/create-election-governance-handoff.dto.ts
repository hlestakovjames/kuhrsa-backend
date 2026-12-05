import { ArrayMinSize, IsArray, IsISO8601, IsNotEmpty, IsString, IsUUID } from 'class-validator';

export class CreateElectionGovernanceHandoffDto {
  @IsUUID()
  @IsNotEmpty()
  electionCycleId!: string;

  @IsUUID()
  @IsNotEmpty()
  termId!: string;

  @IsISO8601()
  startsAt!: string;

  @IsISO8601()
  endsAt!: string;

  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  winningApplicationIds!: string[];
}
