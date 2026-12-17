import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { RolesModule } from './roles/roles.module';
import { PermissionsModule } from './permissions/permissions.module';
import { MembersModule } from './members/members.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { HealthModule } from './health/health.module';
import { MigrationsModule } from './migrations/migrations.module';
import { ReportsModule } from './reports/reports.module';
import { NotificationsModule } from './notifications/notifications.module';
import { MessagesModule } from './messages/messages.module';
import { SupportModule } from './support/support.module';
import { FeedbackModule } from './feedback/feedback.module';
import { GovernanceModule } from './governance/governance.module';
import { FinanceModule } from './finance/finance.module';
import { ElectionCyclesModule } from './elections/election-cycles.module';
import { ElectionPublicationsModule } from './elections/election-publications.module';
import { IecEstablishmentModule } from './elections/iec/iec-establishment.module';
import { ElectionApplicationsModule } from './elections/applications/election-applications.module';
import { AttendanceModule } from './attendance/attendance.module';
import { CommunicationCampaignsModule } from './communication-campaigns/communication-campaigns.module';
import { ElectionVoterRollModule } from './elections/voters/election-voter-roll.module';
import { CmsModule } from './cms/cms.module';
import { CmsMediaModule } from './cms-media/cms-media.module';
import { PlatformFilesModule } from './platform-files/platform-files.module';

@Module({
  imports: [
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 100,
      },
    ]),

    PrismaModule,
    AuthModule,
    UsersModule,
    RolesModule,
    PermissionsModule,
    MembersModule,
    DashboardModule,
    HealthModule,
    MigrationsModule,
    ReportsModule,
    NotificationsModule,
    MessagesModule,
    SupportModule,
    FeedbackModule,
    GovernanceModule,
    FinanceModule,
    ElectionCyclesModule,
    ElectionPublicationsModule,
    IecEstablishmentModule,
    ElectionApplicationsModule,
    AttendanceModule,
    CommunicationCampaignsModule,
    ElectionVoterRollModule,
    CmsModule,
    CmsMediaModule,
    PlatformFilesModule,
  ],

  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
