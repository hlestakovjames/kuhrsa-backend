import { IsEnum, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { AttachmentContextType } from '../../../generated/prisma/client';

export class CreateAttachmentIntentDto {
  @IsString()
  @MaxLength(180)
  @Matches(/^[^/\\\\\u0000-\u001f]+$/)
  fileName!: string;

  @IsString()
  @MaxLength(120)
  contentType!: string;

  @IsInt()
  @Min(1)
  @Max(10485760)
  sizeBytes!: number;

  @IsEnum(AttachmentContextType)
  contextType!: AttachmentContextType;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  contextId?: string;
}
