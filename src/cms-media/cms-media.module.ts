import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CmsMediaController } from './cms-media.controller';
import { CmsMediaService } from './cms-media.service';
import { CmsMediaStorageService } from './cms-media-storage.service';
import { CmsMediaGovernanceService } from './cms-media-governance.service';

@Module({
  imports: [PrismaModule],
  controllers: [CmsMediaController],
  providers: [CmsMediaService, CmsMediaStorageService, CmsMediaGovernanceService],
  exports: [CmsMediaService, CmsMediaStorageService, CmsMediaGovernanceService],
})
export class CmsMediaModule {}
