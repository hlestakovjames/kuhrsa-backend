import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AttachmentsController } from './attachments.controller';
import { MemberAttachmentsController } from './member-attachments.controller';
import { AttachmentsService } from './attachments.service';
import { AttachmentScannerService } from './attachment-scanner.service';
import { ObjectStorageService } from './object-storage.service';

@Module({
  imports: [PrismaModule],
  controllers: [AttachmentsController, MemberAttachmentsController],
  providers: [AttachmentsService, AttachmentScannerService, ObjectStorageService],
  exports: [AttachmentsService, ObjectStorageService],
})
export class AttachmentsModule {}
