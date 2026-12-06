import { IsDateString, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreateIecDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  invitationReference!: string;

  @IsDateString()
  invitationDate!: string;
}
