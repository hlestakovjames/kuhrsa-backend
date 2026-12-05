import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class FormalizeAppointmentDto {
  @IsString() @IsNotEmpty() @MaxLength(300) appointmentLetterReference!: string;
  @IsString() @IsNotEmpty() @MaxLength(300) constitutionalAuthorityReference!: string;
}
