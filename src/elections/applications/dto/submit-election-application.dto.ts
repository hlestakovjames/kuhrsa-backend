import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class SubmitElectionApplicationDto {
  @IsString()
  @IsNotEmpty()
  positionId!: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  runningMateMemberId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  statement?: string;
}
