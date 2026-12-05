import { Controller, Get, Param } from '@nestjs/common';
import { EventsService } from './events.service';

@Controller('public/event-certificates')
export class PublicEventCertificatesController {
  constructor(private readonly eventsService: EventsService) {}

  @Get(':code/verify')
  verify(@Param('code') code: string) {
    return this.eventsService.verifyCertificate(code);
  }
}
