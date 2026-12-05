import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class RecordAppointmentOathDto {
  @IsString() @IsNotEmpty() @MaxLength(300) oathEvidenceReference!: string;
  @IsString() @IsNotEmpty() @MaxLength(300) declarationEvidenceReference!: string;
}
