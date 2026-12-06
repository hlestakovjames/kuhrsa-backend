import { Module } from '@nestjs/common';
import { IecCommissionerGuard } from '../iec/iec-commissioner.guard';
import { ElectionResultsController } from './election-results.controller';
import { ElectionResultsService } from './election-results.service';

@Module({
  controllers: [ElectionResultsController],
  providers: [ElectionResultsService, IecCommissionerGuard],
  exports: [ElectionResultsService],
})
export class ElectionResultsModule {}
