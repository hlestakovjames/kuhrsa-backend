import { IsString, MaxLength } from 'class-validator';

export class ManageEventParticipantDto {
  @IsString()
  @MaxLength(80)
  memberNumber: string;
}
