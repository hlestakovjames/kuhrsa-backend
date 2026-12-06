import { Module } from '@nestjs/common';
import { ElectionsController } from './elections.controller';
import { ElectionsService } from './elections.service';
import { IecAuthorityGuard } from './guards/iec-authority.guard';

@Module({
  controllers: [ElectionsController],
  providers: [ElectionsService, IecAuthorityGuard],
  exports: [ElectionsService],
})
export class ElectionsModule {}
