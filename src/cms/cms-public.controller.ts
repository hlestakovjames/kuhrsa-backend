import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { CmsService } from './cms.service';
import { CmsPreviewService } from './cms-preview.service';

@Controller('cms/public')
export class CmsPublicController {
  constructor(private readonly cms: CmsService, private readonly previews: CmsPreviewService) {}

  @Get('preview/:token')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('Pragma', 'no-cache')
  @Header('X-Robots-Tag', 'noindex, nofollow, noarchive')
  preview(@Param('token') token: string) {
    return this.previews.getPreviewByToken(token);
  }

  @Get('pages/:organizationCode/:slug')
  @Header('Cache-Control', 'public, max-age=60, s-maxage=60, stale-while-revalidate=30')
  @Header('X-Robots-Tag', 'index, follow')
  published(@Param('organizationCode') organizationCode: string, @Param('slug') slug: string) {
    return this.cms.getPublishedPage(organizationCode, slug);
  }
}
