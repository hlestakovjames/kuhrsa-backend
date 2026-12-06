import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CommunicationCampaignsController } from './communication-campaigns.controller';
import { CommunicationCampaignsService } from './communication-campaigns.service';

@Module({
  imports: [PrismaModule],
  controllers: [CommunicationCampaignsController],
  providers: [CommunicationCampaignsService],
})
export class CommunicationCampaignsModule {}
