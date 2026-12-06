import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { IecEstablishmentModule } from '../iec/iec-establishment.module';
import { ElectionApplicationsController } from './election-applications.controller';
import { ElectionApplicationsService } from './election-applications.service';

@Module({
  imports: [PrismaModule, IecEstablishmentModule],
  controllers: [ElectionApplicationsController],
  providers: [ElectionApplicationsService],
  exports: [ElectionApplicationsService],
})
export class ElectionApplicationsModule {}
