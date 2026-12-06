import { IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';

export class CreateCommunicationTemplateDto {
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  @MaxLength(80)
  key!: string;

  @IsString()
  @Length(2, 120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsString()
  @Length(2, 180)
  subject!: string;

  @IsString()
  @Length(1, 10000)
  bodyText!: string;
}
