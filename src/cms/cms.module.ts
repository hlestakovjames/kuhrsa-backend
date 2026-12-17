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
import { CmsBannerController, CmsBannerPublicController } from './cms-banner.controller';
import { CmsBannerService } from './cms-banner.service';

@Module({
  imports: [PrismaModule],
  controllers: [CmsController, CmsPublicController, CmsArticlesController, CmsArticlesPublicController, CmsGalleryController, CmsGalleryPublicController, CmsBannerController, CmsBannerPublicController],
  providers: [CmsService, CmsArticlesService, CmsPreviewService, CmsGalleryService, CmsBannerService],
  exports: [CmsService, CmsArticlesService, CmsPreviewService, CmsGalleryService, CmsBannerService],
})
export class CmsModule {}
