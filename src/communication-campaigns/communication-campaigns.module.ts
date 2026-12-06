import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CampaignDispatchService } from './campaign-dispatch.service';
import { CommunicationCampaignsController } from './communication-campaigns.controller';
import { CommunicationCampaignsService } from './communication-campaigns.service';

@Module({
  imports: [PrismaModule, NotificationsModule],
  controllers: [CommunicationCampaignsController],
  providers: [CommunicationCampaignsService, CampaignDispatchService],
})
export class CommunicationCampaignsModule {}
