import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateSecretariatDocumentDto {
  @IsString()
  @MinLength(3)
  @MaxLength(240)
  title!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  documentType!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}
