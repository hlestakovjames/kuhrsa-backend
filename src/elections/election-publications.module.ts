import { Module } from '@nestjs/common';
import { ElectionPublicationsController } from './election-publications.controller';
import { ElectionPublicationsService } from './election-publications.service';

@Module({
  controllers: [ElectionPublicationsController],
  providers: [ElectionPublicationsService],
  exports: [ElectionPublicationsService],
})
export class ElectionPublicationsModule {}
