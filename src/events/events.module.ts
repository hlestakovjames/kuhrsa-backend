import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { EventsController } from './events.controller';
import { PublicEventsController } from './public-events.controller';
import { PublicEventCertificatesController } from './public-event-certificates.controller';
import { EventsService } from './events.service';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [PrismaModule, NotificationsModule],
  controllers: [EventsController, PublicEventsController, PublicEventCertificatesController],
  providers: [EventsService],
  exports: [EventsService],
})
export class EventsModule {}
