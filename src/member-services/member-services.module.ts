import { Module } from '@nestjs/common';
import { MemberServicesController } from './member-services.controller';
import { MemberServicesService } from './member-services.service';

@Module({
  controllers: [MemberServicesController],
  providers: [MemberServicesService],
  exports: [MemberServicesService],
})
export class MemberServicesModule {}
