import { Module } from '@nestjs/common';
import { IecEstablishmentController } from './iec-establishment.controller';
import { GaDecisionAuthorityGuard } from './ga-decision-authority.guard';
import { IecEstablishmentService } from './iec-establishment.service';
import { IecCommissionerGuard } from './iec-commissioner.guard';

@Module({
  controllers: [IecEstablishmentController],
  providers: [IecEstablishmentService, GaDecisionAuthorityGuard, IecCommissionerGuard],
  exports: [IecEstablishmentService, IecCommissionerGuard],
})
export class IecEstablishmentModule {}
