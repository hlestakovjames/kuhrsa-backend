import { Module } from '@nestjs/common';
import { IecEstablishmentController } from './iec-establishment.controller';
import { GaDecisionAuthorityGuard } from './ga-decision-authority.guard';
import { IecEstablishmentService } from './iec-establishment.service';

@Module({
  controllers: [IecEstablishmentController],
  providers: [IecEstablishmentService, GaDecisionAuthorityGuard],
  exports: [IecEstablishmentService],
})
export class IecEstablishmentModule {}
