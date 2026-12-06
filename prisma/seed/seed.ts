import { allSeedPermissions } from "./permissions";
import 'dotenv/config';
import bcrypt from 'bcrypt';
import { PrismaClient } from '../../generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL must be defined in .env');
}

const adapter = new PrismaPg({
  connectionString,
});

const prisma = new PrismaClient({
  adapter,
});

const permissions = allSeedPermissions.map((item) => [item.code, item.description] as const);

const roles = [
  {
    code: 'SUPER_ADMINISTRATOR',
    name: 'Super Administrator',
    description:
      'Highest administrative role below protected system ownership.',
  },
  {
    code: 'ADMINISTRATOR',
    name: 'Administrator',
    description: 'General system administration role.',
  },
  {
    code: 'EXECUTIVE',
    name: 'Executive',
    description: 'Executive-level organizational role.',
  },
  {
    code: 'MEMBER',
    name: 'Member',
    description: 'Standard KUHRSA member account.',
  },
  {
    code: 'GENERAL_ASSEMBLY_DECISION_AUTHORITY',
    name: 'General Assembly Decision Authority',
    description: 'Narrow authority to record approved General Assembly appointment decisions; assigned only to an explicitly authorized recorder.',
  },
  {
    code: 'GA_IEC_APPROVAL_AUTHORITY',
    name: 'GA IEC Approval Authority',
    description: 'Narrow authority to record General Assembly approval of an IEC; assigned only to an explicitly authorized decision recorder.',
  },
];

const memberCategories = [
  'STUDENT',
  'ALUMNI',
  'LECTURER',
] as const;

const governancePositions = [
  { code: 'CHAIRPERSON', name: 'Chairperson', description: 'Head of the KUHRSA Executive Board.' },
  { code: 'VICE_CHAIRPERSON', name: 'Vice Chairperson', description: 'Elected jointly with the Chairperson as one ticket.' },
  { code: 'SECRETARY_GENERAL', name: 'Secretary General', description: 'Leads official administration, records and executive correspondence.' },
  { code: 'TREASURER', name: 'Finance Director', description: 'Leads KUHRSA financial administration and reporting.' },
  { code: 'PUBLICITY_SECRETARY', name: 'Public Relations Officer', description: 'Leads KUHRSA publicity, communication and public information.' },
  { code: 'LEGAL_AFFAIRS_OFFICER', name: 'Legal Affairs Secretary', description: 'Oversees KUHRSA legal affairs and provides organizational legal guidance.' },
  { code: 'MEMBERSHIP_WELFARE_DIRECTOR', name: 'Membership and Welfare Director', description: 'Leads member welfare and membership support.' },
  { code: 'ACADEMIC_RESEARCH_DIRECTOR', name: 'Academic and Research Director', description: 'Constitutionally listed elective office; not currently enabled for operational workflows.' },
  { code: 'SPORTS_CULTURE_TALENT_DIRECTOR', name: 'Sports, Culture and Talent Director', description: 'Constitutionally listed elective office; not currently enabled for operational workflows.' },
  { code: 'LEGAL_REPRESENTATIVE_YEAR_1', name: 'Legal Representative Year 1', description: 'Appointed Legal Representative for Year 1. Executive Board recommends; General Assembly approves by recorded resolution; an authorised Administrator formalises after acceptance and oath.' },
  { code: 'LEGAL_REPRESENTATIVE_YEAR_2', name: 'Legal Representative Year 2', description: 'Appointed Legal Representative for Year 2. Executive Board recommends; General Assembly approves by recorded resolution; an authorised Administrator formalises after acceptance and oath.' },
  { code: 'LEGAL_REPRESENTATIVE_YEAR_3', name: 'Legal Representative Year 3', description: 'Appointed Legal Representative for Year 3. Executive Board recommends; General Assembly approves by recorded resolution; an authorised Administrator formalises after acceptance and oath.' },
  { code: 'LEGAL_REPRESENTATIVE_YEAR_4', name: 'Legal Representative Year 4', description: 'Appointed Legal Representative for Year 4. Executive Board recommends; General Assembly approves by recorded resolution; an authorised Administrator formalises after acceptance and oath.' },
  { code: 'ICT_MANAGER', name: 'ICT Manager', description: 'Leads KUHRSA information technology and technical operations; Executive Board recommends, General Assembly approves by recorded resolution, and an authorised Administrator formalises after acceptance and oath.' },
] as const;

async function main() {
  console.log('Starting KUHRSA database bootstrap...');

  const ownerEmail = process.env.SYSTEM_OWNER_EMAIL;
  const ownerPassword = process.env.SYSTEM_OWNER_PASSWORD;

  if (!ownerEmail || !ownerPassword) {
    throw new Error(
      'SYSTEM_OWNER_EMAIL and SYSTEM_OWNER_PASSWORD must be defined in .env',
    );
  }

  // 1. Organization
  const organization = await prisma.organization.upsert({
    where: {
      code: 'KUHRSA',
    },
    update: {
      name: 'KUHRSA',
    },
    create: {
      name: 'KUHRSA',
      code: 'KUHRSA',
    },
  });

  console.log(`Organization ready: ${organization.name}`);

  // 2. Member number sequences
  for (const category of memberCategories) {
    await prisma.memberNumberSequence.upsert({
      where: {
        category,
      },
      update: {},
      create: {
        category,
        currentNumber: 0,
      },
    });
  }

  console.log('Member number sequences ready.');

  // 3. Permissions
  const permissionRecords = new Map<
    string,
    { id: string; code: string }
  >();

  for (const [code, description] of permissions) {
    const permission = await prisma.permission.upsert({
      where: {
        code,
      },
      update: {
        description,
      },
      create: {
        code,
        name: code
          .split('.')
          .map(
            (part) => part.charAt(0).toUpperCase() + part.slice(1),
          )
          .join(' '),
        description,
      },
    });

    permissionRecords.set(code, permission);
  }

  console.log(`Permissions ready: ${permissionRecords.size}`);

  // 4. System Roles
  const roleRecords = new Map<
    string,
    { id: string; code: string }
  >();

  for (const roleData of roles) {
    const role = await prisma.role.upsert({
      where: {
        organizationId_code: {
          organizationId: organization.id,
          code: roleData.code,
        },
      },
      update: {
        name: roleData.name,
        description: roleData.description,
        isSystemRole: true,
      },
      create: {
        organizationId: organization.id,
        code: roleData.code,
        name: roleData.name,
        description: roleData.description,
        isSystemRole: true,
      },
    });

    roleRecords.set(roleData.code, role);
  }

  const gaDecisionAuthority = roleRecords.get('GENERAL_ASSEMBLY_DECISION_AUTHORITY');
  const gaAppointmentPermission = permissionRecords.get('governance.appointments.ga_approve');
  if (!gaDecisionAuthority || !gaAppointmentPermission) {
    throw new Error('General Assembly appointment decision authority could not be initialized.');
  }
  await prisma.rolePermission.upsert({
    where: { roleId_permissionId: { roleId: gaDecisionAuthority.id, permissionId: gaAppointmentPermission.id } },
    update: {},
    create: { roleId: gaDecisionAuthority.id, permissionId: gaAppointmentPermission.id },
  });

  for (const code of ['governance.appointments.view', 'governance.positions.view', 'governance.terms.view']) {
    const permission = permissionRecords.get(code);
    if (!permission) throw new Error('Missing General Assembly appointment permission: ' + code);
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: gaDecisionAuthority.id, permissionId: permission.id } },
      update: {},
      create: { roleId: gaDecisionAuthority.id, permissionId: permission.id },
    });
  }
  const gaIecApprovalAuthority = roleRecords.get('GA_IEC_APPROVAL_AUTHORITY');
  if (!gaIecApprovalAuthority) {
    throw new Error('GA IEC approval authority role could not be initialized.');
  }
  for (const code of ['elections.iec.approval.record', 'elections.elections.view']) {
    const permission = permissionRecords.get(code);
    if (!permission) {
      throw new Error('Missing GA IEC approval permission: ' + code);
    }
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: gaIecApprovalAuthority.id,
          permissionId: permission.id,
        },
      },
      update: {},
      create: {
        roleId: gaIecApprovalAuthority.id,
        permissionId: permission.id,
      },
    });
  }

  console.log('GA IEC approval authority permissions assigned (no users auto-assigned).');

  console.log('System roles ready: ' + roleRecords.size);

  // 5. Super Administrator receives broad platform permissions, but IEC
  // decision authority is separate from technical workspace setup.
  const superAdmin = roleRecords.get('SUPER_ADMINISTRATOR');

  if (!superAdmin) {
    throw new Error('Super Administrator role was not created.');
  }

  const protectedElectionDecisionPermissionCodes = new Set([
    'elections.candidates.review',
    'elections.candidates.approve',
    'elections.eligibility.manage',
    'elections.voters.manage',
    'elections.voting.manage',
    'elections.results.finalize',
    'governance.appointments.recommend',
    'governance.appointments.ga_approve',
  ]);

  const restrictedElectionDecisionPermissionIds = [...permissionRecords.values()]
    .filter((permission) =>
      (permission.code.startsWith('elections.iec.') && permission.code !== 'elections.iec.setup') ||
      permission.code === 'elections.voters.roll.freeze' ||
      protectedElectionDecisionPermissionCodes.has(permission.code),
    )
    .map((permission) => permission.id);

  // Remove any previously seeded grants as well as preventing new grants.
  if (restrictedElectionDecisionPermissionIds.length > 0) {
    await prisma.rolePermission.deleteMany({
      where: {
        roleId: superAdmin.id,
        permissionId: { in: restrictedElectionDecisionPermissionIds },
      },
    });
  }

  const iecSetupPermission = permissionRecords.get('elections.iec.setup');
  if (!iecSetupPermission) throw new Error('IEC setup permission is missing.');
  await prisma.rolePermission.upsert({
    where: { roleId_permissionId: { roleId: superAdmin.id, permissionId: iecSetupPermission.id } },
    update: {},
    create: { roleId: superAdmin.id, permissionId: iecSetupPermission.id },
  });

  for (const permission of permissionRecords.values()) {
    if (
      permission.code.startsWith('elections.iec.') ||
      permission.code === 'elections.voters.roll.freeze' ||
      protectedElectionDecisionPermissionCodes.has(permission.code)
    ) {
      continue;
    }
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: superAdmin.id,
          permissionId: permission.id,
        },
      },
      update: {},
      create: {
        roleId: superAdmin.id,
        permissionId: permission.id,
      },
    });
  }

  console.log('Super Administrator permissions assigned.');

  // 6. Administrator permissions
  const administrator = roleRecords.get('ADMINISTRATOR');

  if (!administrator) {
    throw new Error('Administrator role was not created.');
  }

  /*
   * Administrators may perform technical IEC workspace setup, but may not
   * exercise constitutional Commission or General Assembly decision authority.
   * IEC setup is protected from delegation to ordinary custom roles.
   */
  const administratorPermissions = [
    // Membership
    'membership.members.view',
    'membership.members.create',
    'membership.members.update',
    'membership.pending.view',
    'membership.pending.review',
    'membership.pending.approve',
    'membership.activation.view',
    'membership.activation.process',
    'membership.renewal.view',
    'membership.renewal.process',
    'membership.migration.view',
    'membership.migration.import',
    'membership.migration.review',
    'membership.cards.view',
    'membership.cards.issue',
    'membership.verification.view',
    'membership.verification.verify',
    'membership.documents.view',
    'membership.documents.manage',
    'membership.requests.view',
    'membership.requests.manage',
    'membership.history.view',

    // Governance
    'governance.positions.view',
    'governance.positions.manage',
    'governance.terms.view',
    'governance.terms.manage',
    'governance.office_bearers.view',
    'governance.office_bearers.manage',
    'governance.executive.view',
    'governance.committees.view',
    'governance.committees.manage',
    'governance.meetings.view',
    'governance.meetings.create',
    'governance.meetings.update',
    'governance.meetings.cancel',
    'governance.agendas.view',
    'governance.agendas.manage',
    'governance.attendance.view',
    'governance.attendance.manage',
    'governance.minutes.view',
    'governance.minutes.manage',
    'governance.resolutions.view',
    'governance.resolutions.manage',
    'governance.actions.view',
    'governance.actions.manage',
    'governance.records.view',
    'governance.assignments.view',
    'governance.assignments.create',
    'governance.assignments.update',
    'governance.assignments.activate',
    'governance.assignments.end',
    'governance.assignments.revoke',
    'governance.appointments.view',
    'governance.appointments.formalize',
    'governance.appointments.oath_record',

    // Secretariat
    'secretariat.correspondence.view',
    'secretariat.correspondence.manage',
    'secretariat.incoming.view',
    'secretariat.incoming.manage',
    'secretariat.outgoing.view',
    'secretariat.outgoing.manage',
    'secretariat.letters.view',
    'secretariat.letters.create',
    'secretariat.letters.update',
    'secretariat.letters.issue',
    'secretariat.notices.view',
    'secretariat.notices.manage',
    'secretariat.requests.view',
    'secretariat.requests.manage',
    'secretariat.documents.view',
    'secretariat.documents.manage',
    'secretariat.reports.view',

    // Events
    'events.events.view',
    'events.events.create',
    'events.events.update',
    'events.events.delete',
    'events.registration.view',
    'events.registration.manage',
    'events.participants.view',
    'events.participants.manage',
    'events.attendance.view',
    'events.attendance.manage',
    'events.qr_checkin.view',
    'events.qr_checkin.scan',
    'events.venues.view',
    'events.venues.manage',
    'events.logistics.view',
    'events.logistics.manage',
    'events.tasks.view',
    'events.tasks.manage',
    'events.documents.view',
    'events.documents.manage',
    'events.reports.view',

    // Activities
    'activities.activities.view',
    'activities.activities.create',
    'activities.activities.update',
    'activities.activities.delete',
    'activities.registration.view',
    'activities.registration.manage',

    // Finance
    'finance.fees.view',
    'finance.fees.manage',
    'finance.payments.view',
    'finance.payments.manage',
    'finance.history.view',
    'finance.mpesa.view',
    'finance.mpesa.manage',
    'finance.reconciliation.view',
    'finance.reconciliation.reconcile',
    'finance.receipts.view',
    'finance.receipts.issue',
    'finance.receipts.manage',
    'finance.refunds.view',
    'finance.refunds.review',
    'finance.refunds.approve',
    'finance.refunds.process',
    'finance.expenses.view',
    'finance.expenses.create',
    'finance.expenses.update',
    'finance.expenses.approve',
    'finance.budgets.view',
    'finance.budgets.manage',
    'finance.ledger.view',
    'finance.reports.view',

    // Elections — administrators may prepare the technical IEC workspace;
    // constitutional Commission decisions remain separately protected.
    'elections.iec.setup',
    'elections.elections.view',
    'elections.elections.create',
    'elections.elections.update',
    'elections.elections.manage',
    'elections.positions.view',
    'elections.positions.manage',
    'elections.candidates.view',
    'elections.eligibility.view',
    'elections.voters.view',
    'elections.voting.view',
    'elections.results.view',
    'elections.reports.view',
    'elections.audit.view',

    // Content
    'content.pages.view',
    'content.pages.manage',
    'content.publishing.view',
    'content.publishing.review',
    'content.publishing.schedule',
    'content.publishing.publish',
    'content.publishing.unpublish',
    'content.news.view',
    'content.news.create',
    'content.news.update',
    'content.news.delete',
    'content.announcements.view',
    'content.announcements.create',
    'content.announcements.update',
    'content.announcements.publish',
    'content.articles.view',
    'content.articles.manage',
    'content.activities.view',
    'content.activities.manage',
    'content.events.view',
    'content.events.manage',
    'content.media.view',
    'content.media.manage',
    'content.gallery.view',
    'content.gallery.manage',
    'content.banners.view',
    'content.banners.manage',
    'content.social.view',
    'content.social.manage',
    'content.homepage.view',
    'content.homepage.manage',

    // Communication
    'communication.notifications.view',
    'communication.notifications.manage',
    'communication.messages.view',
    'communication.messages.manage',
    'communication.member_communications.view',
    'communication.member_communications.manage',
    'communication.email.view',
    'communication.email.send',
    'communication.sms.view',
    'communication.sms.send',
    'communication.templates.view',
    'communication.templates.manage',
    'communication.campaigns.view',
    'communication.campaigns.manage',
    'communication.campaigns.send',
    'communication.history.view',

    // Resources
    'resources.documents.view',
    'resources.documents.manage',
    'resources.downloads.view',
    'resources.certificates.view',
    'resources.certificates.issue',
    'resources.certificates.manage',
    'resources.certificate_verification.view',
    'resources.certificate_verification.verify',
    'resources.member_documents.view',
    'resources.member_documents.review',
    'resources.member_documents.manage',
    'resources.templates.view',
    'resources.templates.manage',
    'resources.categories.view',
    'resources.categories.manage',

    // Reports
    'reports.membership.view',
    'reports.membership.generate',
    'reports.finance.view',
    'reports.finance.generate',
    'reports.payments.view',
    'reports.payments.generate',
    'reports.events.view',
    'reports.events.generate',
    'reports.activities.view',
    'reports.activities.generate',
    'reports.elections.view',
    'reports.elections.generate',
    'reports.communication.view',
    'reports.communication.generate',
    'reports.analytics.view',
    'reports.custom.view',
    'reports.custom.create',
    'reports.custom.generate',

    // User & Access
    'users.users.view',
    'users.users.create',
    'users.users.update',
    'users.users.suspend',
    'users.users.restore',
    'users.roles.view',
    'users.roles.create',
    'users.roles.update',
    'users.roles.delete',
    'users.roles.assign',
    'users.permissions.view',
    'users.permissions.manage',
    'users.access_rules.view',
    'users.access_rules.manage',
    'users.delegation.view',
    'users.delegation.create',
    'users.delegation.revoke',
    'users.access_reviews.view',
    'users.access_reviews.review',
    'users.access_reviews.approve',
    'users.access_logs.view',

    // ICT
    'ict.website.view',
    'ict.website.manage',
    'ict.support.view',
    'ict.support.manage',
    'ict.support.resolve',
    'ict.scanning.view',
    'ict.scanning.manage',
    'ict.scanning.scan',
    'ict.qr.view',
    'ict.qr.manage',
    'ict.qr_verification.view',
    'ict.qr_verification.verify',
    'ict.integrations.view',
    'ict.integrations.manage',
    'ict.health.view',
    'ict.backups.view',
    'ict.backups.manage',
    'ict.logs.view',

    // System — ordinary administrators do not receive
    // Super Administrator management capabilities.
    'system.configuration.view',
    'system.security.view',
    'system.database.view',
    'system.maintenance.view',
    'system.audit.view',
    'system.settings.view',
    'system.health.view',
  ];

  // Remove legacy system-administration and election-decision grants from
  // the Administrator role; constitutional election authority is IEC-scoped.
  const restrictedAdministratorPermissionCodes = [
    'system.configuration.manage',
    'system.security.manage',
    'system.database.manage',
    'system.maintenance.manage',
    'system.settings.manage',
    // Constitutional election decisions are not Administrator authority.
    'elections.candidates.review',
    'elections.candidates.approve',
    'elections.eligibility.manage',
    'elections.voters.manage',
    'elections.voting.manage',
    'elections.results.finalize',
    'elections.voters.roll.freeze',
    'elections.iec.commissioner',
    'elections.iec.approval.record',
    'elections.iec.close',
    ...[...permissionRecords.keys()].filter((code) =>
      code.startsWith('elections.iec.') && code !== 'elections.iec.setup',
    ),
  ];

  await prisma.rolePermission.deleteMany({
    where: {
      roleId: administrator.id,
      permission: {
        code: {
          in: restrictedAdministratorPermissionCodes,
        },
      },
    },
  });

  for (const code of administratorPermissions) {
    const permission = permissionRecords.get(code);

    if (!permission) {
      throw new Error(
        `Administrator seed permission not found: ${code}`,
      );
    }

    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: administrator.id,
          permissionId: permission.id,
        },
      },
      update: {},
      create: {
        roleId: administrator.id,
        permissionId: permission.id,
      },
    });
  }

  console.log(
    `Administrator permissions assigned: ${administratorPermissions.length}`,
  );

  // 6b. Executive baseline permissions
  //
  // Executive access is intentionally limited to common organizational
  // capabilities. Position-specific management authority will be assigned
  // through PositionAssignmentRole as executive offices are configured.
  const executive = roleRecords.get('EXECUTIVE');

  if (!executive) {
    throw new Error('Executive role was not created.');
  }

  const executivePermissions = [
    'membership.members.view',
    'membership.verification.view',
    'membership.history.view',

    'governance.executive.view',
    'governance.office_bearers.view',
    'governance.positions.view',
    'governance.terms.view',
    'governance.committees.view',
    'governance.meetings.view',
    'governance.agendas.view',
    'governance.attendance.view',
    'governance.minutes.view',
    'governance.resolutions.view',
    'governance.actions.view',
    'governance.records.view',
    'governance.assignments.view',
    'governance.appointments.view',
    'governance.appointments.recommend',

    'events.events.view',
    'events.registration.view',
    'events.participants.view',
    'events.attendance.view',
    'events.qr_checkin.view',
    'events.venues.view',
    'events.logistics.view',
    'events.tasks.view',
    'events.documents.view',
    'events.reports.view',

    'activities.activities.view',
    'activities.registration.view',

    'communication.notifications.view',
    'communication.messages.view',
    'communication.member_communications.view',
    'communication.history.view',

    'content.pages.view',
    'content.news.view',
    'content.announcements.view',
    'content.articles.view',
    'content.activities.view',
    'content.events.view',
    'content.media.view',
    'content.gallery.view',

    'resources.documents.view',
    'resources.downloads.view',
    'resources.certificates.view',
    'resources.certificate_verification.view',
    'resources.member_documents.view',
    'resources.templates.view',
    'resources.categories.view',

    'reports.membership.view',
    'reports.finance.view',
    'reports.payments.view',
    'reports.events.view',
    'reports.activities.view',
    'reports.elections.view',
    'reports.communication.view',
    'reports.analytics.view',
  ];

  for (const code of executivePermissions) {
    const permission = permissionRecords.get(code);

    if (!permission) {
      throw new Error(
        `Executive seed permission not found: ${code}`,
      );
    }

    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: executive.id,
          permissionId: permission.id,
        },
      },
      update: {},
      create: {
        roleId: executive.id,
        permissionId: permission.id,
      },
    });
  }

  console.log(
    `Executive baseline permissions assigned: ${executivePermissions.length}`,
  );

  // 7. Official KUHRSA governance positions
  for (const positionData of governancePositions) {
    await prisma.position.upsert({
      where: {
        organizationId_code: {
          organizationId: organization.id,
          code: positionData.code,
        },
      },
      update: {
        name: positionData.name,
        description: positionData.description,
        isExecutive: true,
        selectionMethod: ['CHAIRPERSON','VICE_CHAIRPERSON','SECRETARY_GENERAL','TREASURER','PUBLICITY_SECRETARY','LEGAL_AFFAIRS_OFFICER','MEMBERSHIP_WELFARE_DIRECTOR','ACADEMIC_RESEARCH_DIRECTOR','SPORTS_CULTURE_TALENT_DIRECTOR'].includes(positionData.code) ? 'ELECTIVE' : 'APPOINTED',
        constitutionalBasis: ['ACADEMIC_RESEARCH_DIRECTOR','SPORTS_CULTURE_TALENT_DIRECTOR','CHAIRPERSON','VICE_CHAIRPERSON','SECRETARY_GENERAL','TREASURER','PUBLICITY_SECRETARY','LEGAL_AFFAIRS_OFFICER','MEMBERSHIP_WELFARE_DIRECTOR'].includes(positionData.code) ? 'CONSTITUTIONALLY_LISTED' : 'GA_ESTABLISHMENT_REQUIRED',
        constitutionalReference: ['ACADEMIC_RESEARCH_DIRECTOR','SPORTS_CULTURE_TALENT_DIRECTOR','CHAIRPERSON','VICE_CHAIRPERSON','SECRETARY_GENERAL','TREASURER','PUBLICITY_SECRETARY','LEGAL_AFFAIRS_OFFICER','MEMBERSHIP_WELFARE_DIRECTOR'].includes(positionData.code) ? 'KUHRSA Constitution, Article VII 7.2 and Article VIII 8.1' : null,
        operationallyEnabled: !['ACADEMIC_RESEARCH_DIRECTOR','SPORTS_CULTURE_TALENT_DIRECTOR'].includes(positionData.code),
      },
      create: {
        organizationId: organization.id,
        name: positionData.name,
        code: positionData.code,
        description: positionData.description,
        status: ['ACADEMIC_RESEARCH_DIRECTOR','SPORTS_CULTURE_TALENT_DIRECTOR'].includes(positionData.code) ? 'INACTIVE' : 'ACTIVE',
        isExecutive: true,
        selectionMethod: ['CHAIRPERSON','VICE_CHAIRPERSON','SECRETARY_GENERAL','TREASURER','PUBLICITY_SECRETARY','LEGAL_AFFAIRS_OFFICER','MEMBERSHIP_WELFARE_DIRECTOR','ACADEMIC_RESEARCH_DIRECTOR','SPORTS_CULTURE_TALENT_DIRECTOR'].includes(positionData.code) ? 'ELECTIVE' : 'APPOINTED',
        constitutionalBasis: ['ACADEMIC_RESEARCH_DIRECTOR','SPORTS_CULTURE_TALENT_DIRECTOR','CHAIRPERSON','VICE_CHAIRPERSON','SECRETARY_GENERAL','TREASURER','PUBLICITY_SECRETARY','LEGAL_AFFAIRS_OFFICER','MEMBERSHIP_WELFARE_DIRECTOR'].includes(positionData.code) ? 'CONSTITUTIONALLY_LISTED' : 'GA_ESTABLISHMENT_REQUIRED',
        constitutionalReference: ['ACADEMIC_RESEARCH_DIRECTOR','SPORTS_CULTURE_TALENT_DIRECTOR','CHAIRPERSON','VICE_CHAIRPERSON','SECRETARY_GENERAL','TREASURER','PUBLICITY_SECRETARY','LEGAL_AFFAIRS_OFFICER','MEMBERSHIP_WELFARE_DIRECTOR'].includes(positionData.code) ? 'KUHRSA Constitution, Article VII 7.2 and Article VIII 8.1' : null,
        operationallyEnabled: !['ACADEMIC_RESEARCH_DIRECTOR','SPORTS_CULTURE_TALENT_DIRECTOR'].includes(positionData.code),
      },
    });
  }

  // Preserve constitutional recognition separately from current operational use.
  // These two constitutionally listed elective offices remain disabled in the system.
  await prisma.position.updateMany({
    where: { organizationId: organization.id, code: { in: ['ACADEMIC_RESEARCH_DIRECTOR', 'SPORTS_CULTURE_TALENT_DIRECTOR'] } },
    data: { status: 'INACTIVE', operationallyEnabled: false, selectionMethod: 'ELECTIVE', constitutionalBasis: 'CONSTITUTIONALLY_LISTED', constitutionalReference: 'KUHRSA Constitution, Article VII 7.2 and Article VIII 8.1' },
  });
  // The legacy Organizing Secretary is not part of the confirmed current catalogue.
  await prisma.position.updateMany({
    where: { organizationId: organization.id, code: 'ORGANIZING_SECRETARY' },
    data: { status: 'INACTIVE', operationallyEnabled: false },
  });

  console.log(
    `Governance positions ready: ${governancePositions.length}`,
  );

  // 8. Create or update protected System Owner
  const passwordHash = await bcrypt.hash(ownerPassword, 12);

  const owner = await prisma.user.upsert({
    where: {
      email: ownerEmail.toLowerCase().trim(),
    },
    update: {
      organizationId: organization.id,
      isSystemOwner: true,
      status: 'ACTIVE',
      passwordHash,
    },
    create: {
      organizationId: organization.id,
      email: ownerEmail.toLowerCase().trim(),
      passwordHash,
      status: 'ACTIVE',
      isSystemOwner: true,
    },
  });

  console.log(`System Owner ready: ${owner.email}`);

  // 9. Assign Super Administrator role to System Owner
  await prisma.userRole.upsert({
    where: {
      userId_roleId: {
        userId: owner.id,
        roleId: superAdmin.id,
      },
    },
    update: {},
    create: {
      userId: owner.id,
      roleId: superAdmin.id,
    },
  });

  console.log('System Owner Super Administrator role assigned.');

  console.log('KUHRSA database bootstrap completed successfully.');
}

main()
  .catch((error) => {
    console.error('KUHRSA bootstrap failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
