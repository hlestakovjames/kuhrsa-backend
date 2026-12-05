import { ArrayUnique, IsArray, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class FormalizeAppointmentDto {
  @IsString() @IsNotEmpty() @MaxLength(300) appointmentLetterReference!: string;
  @IsString() @IsNotEmpty() @MaxLength(300) constitutionalAuthorityReference!: string;
  @IsOptional() @IsArray() @ArrayUnique() @IsUUID('4', { each: true }) roleIds?: string[];
}
