import { Controller, Get, Param } from '@nestjs/common';
import { EventsService } from './events.service';

/**
 * Read-only public projection of published KUHRSA events.
 * This controller intentionally has no JWT guard. It exposes only explicitly
 * published fields and never returns registrations, attendance, or operations data.
 */
@Controller('public/events')
export class PublicEventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Get()
  list() {
    return this.eventsService.findPublicEvents();
  }

  @Get('archive')
  archive() {
    return this.eventsService.findPublicEventArchive();
  }

  @Get(':slug/documents')
  documents(@Param('slug') slug: string) {
    return this.eventsService.listPublicDocuments(slug);
  }

  @Get(':slug')
  detail(@Param('slug') slug: string) {
    return this.eventsService.findPublicEvent(slug);
  }
}
