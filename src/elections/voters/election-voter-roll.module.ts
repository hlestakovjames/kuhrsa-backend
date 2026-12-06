import { Module } from '@nestjs/common';
import { IecEstablishmentModule } from '../iec/iec-establishment.module';
import { ElectionVoterRollController } from './election-voter-roll.controller';
import { ElectionVoterRollService } from './election-voter-roll.service';

@Module({
  imports: [IecEstablishmentModule],
  controllers: [ElectionVoterRollController],
  providers: [ElectionVoterRollService],
  exports: [ElectionVoterRollService],
})
export class ElectionVoterRollModule {}
