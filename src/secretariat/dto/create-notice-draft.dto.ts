import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateNoticeDraftDto {
  @IsString() @MinLength(3) @MaxLength(240)
  title!: string;

  @IsString() @MinLength(1) @MaxLength(20000)
  body!: string;

  @IsOptional() @IsString() @MaxLength(240)
  intendedAudience?: string;
}
