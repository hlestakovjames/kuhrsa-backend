import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CmsMediaModule } from '../cms-media/cms-media.module';
import { PlatformFilesController } from './platform-files.controller';
import { PlatformFilesService } from './platform-files.service';

@Module({
  imports: [PrismaModule, CmsMediaModule],
  controllers: [PlatformFilesController],
  providers: [PlatformFilesService],
  exports: [PlatformFilesService],
})
export class PlatformFilesModule {}
