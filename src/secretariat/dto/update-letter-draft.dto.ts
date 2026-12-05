import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateLetterDraftDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(240)
  subject?: string;

  @IsOptional() @IsString() @MaxLength(240)
  recipient?: string;

  @IsOptional() @IsString() @MinLength(1) @MaxLength(20000)
  body?: string;
}
