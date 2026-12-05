import { IsDateString, IsEnum, IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { EventTaskStatus, EventDocumentVisibility } from '../../../generated/prisma/client';

export class CreateEventTaskDto {
  @IsString() @MaxLength(180) title: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsString() assignedTo?: string;
  @IsOptional() @IsDateString() dueAt?: string;
}

export class UpdateEventTaskDto {
  @IsOptional() @IsString() @MaxLength(180) title?: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsString() assignedTo?: string | null;
  @IsOptional() @IsDateString() dueAt?: string | null;
  @IsOptional() @IsEnum(EventTaskStatus) status?: EventTaskStatus;
}

export class CreateEventLogisticsDto {
  @IsString() @MaxLength(100) category: string;
  @IsString() @MaxLength(180) title: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsInt() @Min(1) quantity?: number;
  @IsOptional() @IsString() owner?: string;
  @IsOptional() @IsIn(['PENDING', 'IN_PROGRESS', 'READY', 'COMPLETED', 'CANCELLED']) status?: string;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
}

export class UpdateEventLogisticsDto {
  @IsOptional() @IsString() @MaxLength(100) category?: string;
  @IsOptional() @IsString() @MaxLength(180) title?: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsInt() @Min(1) quantity?: number | null;
  @IsOptional() @IsString() owner?: string | null;
  @IsOptional() @IsIn(['PENDING', 'IN_PROGRESS', 'READY', 'COMPLETED', 'CANCELLED']) status?: string;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string | null;
}

export class CreateEventDocumentDto {
  @IsString() @MaxLength(180) name: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @IsString() @MaxLength(500) storageKey: string;
  @IsString() @MaxLength(40) storageProvider: string;
  @IsString() @MaxLength(120) mimeType: string;
  @IsInt() @Min(1) sizeBytes: number;
  @IsOptional() @IsEnum(EventDocumentVisibility) visibility?: EventDocumentVisibility;
}

export class IssueCertificateDto {
  @IsString() memberId: string;
  @IsOptional() @IsString() @MaxLength(180) recipientName?: string;
}

export class RevokeCertificateDto {
  @IsString() @MaxLength(500) reason: string;
}
