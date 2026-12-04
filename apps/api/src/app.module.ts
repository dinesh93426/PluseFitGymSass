import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { TenantContextInterceptor } from './common/guards/auth.guards';
import { PrismaModule } from './common/prisma/prisma.service';
import { HealthController } from './health/health.controller';
import { AccountsModule } from './modules/accounts/accounts.module';
import { AiModule } from './modules/ai/ai.module';
import { AttendanceModule } from './modules/attendance/attendance.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { BillingModule } from './modules/billing/billing.module';
import { BranchesModule } from './modules/branches/branches.module';
import { CommsModule } from './modules/comms/comms.module';
import { CrmModule } from './modules/crm/crm.module';
import { ImportsModule } from './modules/imports/imports.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { MemberPortalModule } from './modules/member-portal/member-portal.module';
import { MembersModule } from './modules/members/members.module';
import { MembershipsModule } from './modules/memberships/memberships.module';
import { PaymentsGatewayModule } from './modules/payments-gateway/payments-gateway.module';
import { PayrollModule } from './modules/payroll/payroll.module';
import { PlansModule } from './modules/plans/plans.module';
import { PlatformModule } from './modules/platform/platform.module';
import { PublicApiModule } from './modules/public-api/public-api.module';
import { ReportsModule } from './modules/reports/reports.module';
import { RetailModule } from './modules/retail/retail.module';
import { RolesModule } from './modules/roles/roles.module';
import { SchedulingModule } from './modules/scheduling/scheduling.module';
import { SettingsModule } from './modules/settings/settings.module';
import { TrainingModule } from './modules/training/training.module';

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    AuthModule,
    AccountsModule,
    BranchesModule,
    RolesModule,
    SettingsModule,
    MembersModule,
    PlansModule,
    MembershipsModule,
    ImportsModule,
    BillingModule,
    AttendanceModule,
    CommsModule,
    CrmModule,
    SchedulingModule,
    ReportsModule,
    PaymentsGatewayModule,
    MemberPortalModule,
    TrainingModule,
    RetailModule,
    PayrollModule,
    AiModule,
    PlatformModule,
    PublicApiModule,
    JobsModule,
  ],
  controllers: [HealthController],
  providers: [
    {
      provide: APP_INTERCEPTOR,
      useClass: TenantContextInterceptor,
    },
  ],
})
export class AppModule {}
