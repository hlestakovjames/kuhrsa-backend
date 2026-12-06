import { IsOptional, IsString, Length, MaxLength } from 'class-validator';

export class UpdateCommunicationTemplateDto {
  @IsOptional()
  @IsString()
  @Length(2, 120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsString()
  @Length(2, 180)
  subject?: string;

  @IsOptional()
  @IsString()
  @Length(1, 10000)
  bodyText?: string;
}
