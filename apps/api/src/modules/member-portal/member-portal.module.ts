import { randomBytes } from 'node:crypto';
import {
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth, CurrentAuth, type AuthPrincipal } from '../../common/guards/auth.guards';
import { PrismaService } from '../../common/prisma/prisma.service';
import { generateRotatingMemberQrToken } from '../attendance/access-rules.util';

@Injectable()
export class MemberPortalService {
  constructor(private readonly prisma: PrismaService) {}

  async getPortalHome(auth: AuthPrincipal) {
    const user = await this.prisma.raw.user.findUnique({ where: { id: auth.userId } });
    if (!user) throw new NotFoundException('User not found');

    const member = await this.prisma.raw.member.findFirst({
      where: {
        deletedAt: null,
        OR: [{ userId: auth.userId }, { accountId: auth.accountId ?? undefined, phone: user.phone }],
      },
      include: {
        homeBranch: { select: { id: true, name: true, timezone: true } },
        memberships: {
          where: { deletedAt: null },
          include: { plan: { select: { id: true, name: true, planType: true } } },
          orderBy: { endDate: 'desc' },
          take: 5,
        },
        invoices: {
          where: { deletedAt: null },
          orderBy: { issuedAt: 'desc' },
          take: 10,
        },
        referralLinks: true,
        workoutAssignments: {
          where: { isActive: true },
          include: { program: true },
        },
        dietAssignments: {
          where: { isActive: true },
          include: { template: true },
        },
      },
    });

    if (!member) {
      return { linked: false, gyms: [] };
    }

    // Multi-gym lookup by phone across accounts
    const allMembershipsByPhone = await this.prisma.raw.member.findMany({
      where: { phone: member.phone, deletedAt: null },
      include: { account: { select: { id: true, businessName: true, slug: true } } },
    });

    const qrToken = member.qrSecret
      ? generateRotatingMemberQrToken(member.id, member.qrSecret)
      : null;

    return {
      linked: true,
      member: {
        id: member.id,
        fullName: member.fullName,
        memberCode: member.memberCode,
        status: member.status,
        creditBalanceMinor: member.creditBalanceMinor,
        homeBranch: member.homeBranch,
      },
      qrToken,
      memberships: member.memberships,
      invoices: member.invoices,
      referralLinks: member.referralLinks,
      workoutAssignments: member.workoutAssignments,
      dietAssignments: member.dietAssignments,
      gyms: allMembershipsByPhone.map((m) => ({
        memberId: m.id,
        accountId: m.account.id,
        businessName: m.account.businessName,
      })),
    };
  }

  async createOrGetReferralLink(auth: AuthPrincipal) {
    const portal = await this.getPortalHome(auth);
    if (!portal.linked || !portal.member) {
      throw new NotFoundException('Member profile not found for current user');
    }
    if (portal.referralLinks && portal.referralLinks.length > 0) {
      return portal.referralLinks[0];
    }

    return this.prisma.raw.referralLink.create({
      data: {
        accountId: auth.accountId!,
        memberId: portal.member.id,
        code: `REF-${randomBytes(3).toString('hex').toUpperCase()}`,
      },
    });
  }
}

@ApiTags('Member Portal')
@ApiBearerAuth()
@Controller('portal')
export class MemberPortalController {
  constructor(private readonly portalService: MemberPortalService) {}

  @Get('me')
  @Auth()
  @ApiOperation({ summary: 'Get member portal home (plan status, QR token, invoices, workouts, multi-gym list)' })
  me(@CurrentAuth() auth: AuthPrincipal) {
    return this.portalService.getPortalHome(auth);
  }

  @Post('referral-link')
  @Auth()
  @ApiOperation({ summary: 'Generate or retrieve member referral link' })
  referral(@CurrentAuth() auth: AuthPrincipal) {
    return this.portalService.createOrGetReferralLink(auth);
  }
}

@Module({
  controllers: [MemberPortalController],
  providers: [MemberPortalService],
  exports: [MemberPortalService],
})
export class MemberPortalModule {}

