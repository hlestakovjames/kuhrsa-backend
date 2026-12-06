import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class ConfigureBallotMethodDto {
  @IsIn(['PHYSICAL', 'ELECTRONIC'])
  method!: 'PHYSICAL' | 'ELECTRONIC';

  @IsString()
  @MinLength(1)
  iecResolutionReference!: string;

  @IsString()
  @MinLength(1)
  universityApprovalReference!: string;

  @IsString()
  @MinLength(1)
  universityApprovedAt!: string;
}

export class TallyCandidateDto {
  @IsString()
  @MinLength(1)
  applicationId!: string;

  @IsInt()
  @Min(0)
  votes!: number;
}

export class TallyPositionDto {
  @IsString()
  @MinLength(1)
  positionId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => TallyCandidateDto)
  candidates!: TallyCandidateDto[];

  @IsOptional()
  @IsInt()
  @Min(0)
  validVotes?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  invalidVotes?: number;
}

export class RecordElectionTallyDto {
  @IsString()
  @MinLength(1)
  evidenceReference!: string;

  @IsString()
  @MinLength(1)
  iecResolutionReference!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => TallyPositionDto)
  results!: TallyPositionDto[];
}

export class FileElectionPetitionDto {
  @IsString()
  @MinLength(10)
  grounds!: string;

  @IsString()
  @MinLength(1)
  evidenceReference!: string;
}

export class DeclarePetitionConflictDto {
  @IsIn(['NO_CONFLICT', 'RECUSED'])
  declaration!: 'NO_CONFLICT' | 'RECUSED';

  @IsOptional()
  @IsString()
  reason?: string;
}

export class DetermineElectionPetitionDto {
  @IsString()
  @MinLength(1)
  decisionText!: string;

  @IsString()
  @MinLength(1)
  resolutionReference!: string;
}

export class FinalizeElectionResultsDto {
  @IsString()
  @MinLength(1)
  resolutionReference!: string;
}
