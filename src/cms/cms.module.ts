import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CmsController } from './cms.controller';
import { CmsService } from './cms.service';
import { CmsPublicController } from './cms-public.controller';
import { CmsArticlesController, CmsArticlesPublicController } from './cms-articles.controller';
import { CmsArticlesService } from './cms-articles.service';
import { CmsPreviewService } from './cms-preview.service';

@Module({
  imports: [PrismaModule],
  controllers: [CmsController, CmsPublicController, CmsArticlesController, CmsArticlesPublicController],
  providers: [CmsService, CmsArticlesService, CmsPreviewService],
  exports: [CmsService, CmsArticlesService, CmsPreviewService],
})
export class CmsModule {}
