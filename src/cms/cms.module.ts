import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CmsController } from './cms.controller';
import { CmsService } from './cms.service';
import { CmsPublicController } from './cms-public.controller';
import { CmsArticlesController, CmsArticlesPublicController } from './cms-articles.controller';
import { CmsArticlesService } from './cms-articles.service';
import { CmsPreviewService } from './cms-preview.service';
import { CmsGalleryController, CmsGalleryPublicController } from './cms-gallery.controller';
import { CmsGalleryService } from './cms-gallery.service';

@Module({
  imports: [PrismaModule],
  controllers: [CmsController, CmsPublicController, CmsArticlesController, CmsArticlesPublicController, CmsGalleryController, CmsGalleryPublicController],
  providers: [CmsService, CmsArticlesService, CmsPreviewService, CmsGalleryService],
  exports: [CmsService, CmsArticlesService, CmsPreviewService, CmsGalleryService],
})
export class CmsModule {}
