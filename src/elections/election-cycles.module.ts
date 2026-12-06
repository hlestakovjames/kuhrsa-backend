import { Module } from '@nestjs/common';
import { ElectionCyclesController } from './election-cycles.controller';
import { ElectionCyclesService } from './election-cycles.service';

@Module({
  controllers: [ElectionCyclesController],
  providers: [ElectionCyclesService],
  exports: [ElectionCyclesService],
})
export class ElectionCyclesModule {}
