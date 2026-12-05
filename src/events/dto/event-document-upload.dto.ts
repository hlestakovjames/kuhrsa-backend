import { IsString, IsInt, MaxLength, Min } from 'class-validator';

export class CreateEventDocumentUploadDto {
  @IsString() @MaxLength(180) fileName: string;
  @IsString() @MaxLength(120) contentType: string;
  @IsInt() @Min(1) sizeBytes: number;
}
