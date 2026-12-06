import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AttachmentsController } from './attachments.controller';
import { MemberAttachmentsController } from './member-attachments.controller';
import { AttachmentsService } from './attachments.service';
import { AttachmentScannerService } from './attachment-scanner.service';
import { R2StorageService } from './r2-storage.service';

@Module({
  imports: [PrismaModule],
  controllers: [AttachmentsController, MemberAttachmentsController],
  providers: [AttachmentsService, AttachmentScannerService, R2StorageService],
  exports: [AttachmentsService, R2StorageService],
})
export class AttachmentsModule {}
