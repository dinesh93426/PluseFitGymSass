import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from '@fitledger/shared';
import { BookingStatus } from '@fitledger/db';
import {
  Auth,
  CurrentAuth,
  assertBranchAccess,
  type AuthPrincipal,
} from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';

const CreateClassSessionSchema = z.object({
  branchId: z.string().min(1),
  className: z.string().min(2).max(100),
  durationMin: z.number().int().min(15).max(240).default(60),
  startsAt: z.string().datetime(),
  capacity: z.number().int().positive(),
  instructorId: z.string().optional(),
  roomName: z.string().optional(),
});

const BookSessionSchema = z.object({
  memberId: z.string().min(1),
});

const CreatePTSessionSchema = z.object({
  branchId: z.string().min(1),
  memberId: z.string().min(1),
  trainerId: z.string().min(1),
  membershipId: z.string().optional(),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  notes: z.string().max(400).optional(),
});

@Injectable()
export class SchedulingService {
  constructor(private readonly prisma: PrismaService) {}

  async listSessions(auth: AuthPrincipal, branchId?: string) {
    if (branchId) assertBranchAccess(auth, branchId);
    return this.prisma.db.classSession.findMany({
      where: {
        ...(auth.allBranches || auth.isPlatformAdmin ? {} : { branchId: { in: auth.branchIds } }),
        ...(branchId ? { branchId } : {}),
      },
      include: {
        schedule: { include: { classType: true, room: true } },
        bookings: {
          where: { status: BookingStatus.CONFIRMED },
          include: { member: { select: { id: true, fullName: true } } },
        },
        waitlist: { orderBy: { position: 'asc' } },
      },
      orderBy: { startsAt: 'asc' },
      take: 100,
    });
  }

  async createQuickSession(auth: AuthPrincipal, input: z.infer<typeof CreateClassSessionSchema>) {
    assertBranchAccess(auth, input.branchId);
    const accountId = auth.accountId!;
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(startsAt.getTime() + input.durationMin * 60_000);

    const classType = await this.prisma.db.classType.upsert({
      where: { accountId_name: { accountId, name: input.className } },
      update: {},
      create: { accountId, name: input.className, durationMin: input.durationMin },
    });

    let roomId: string | undefined;
    if (input.roomName) {
      const room = await this.prisma.db.room.upsert({
        where: { branchId_name: { branchId: input.branchId, name: input.roomName } },
        update: {},
        create: {
          accountId,
          branchId: input.branchId,
          name: input.roomName,
          capacity: input.capacity,
        },
      });
      roomId = room.id;
    }

    const schedule = await this.prisma.db.classSchedule.create({
      data: {
        accountId,
        branchId: input.branchId,
        classTypeId: classType.id,
        roomId,
        instructorId: input.instructorId,
        dayOfWeek: startsAt.getUTCDay(),
        startTime: `${String(startsAt.getUTCHours()).padStart(2, '0')}:${String(startsAt.getUTCMinutes()).padStart(2, '0')}`,
        capacity: input.capacity,
      },
    });

    return this.prisma.db.classSession.create({
      data: {
        accountId,
        branchId: input.branchId,
        scheduleId: schedule.id,
        instructorId: input.instructorId,
        startsAt,
        endsAt,
        capacity: input.capacity,
      },
      include: { schedule: { include: { classType: true, room: true } } },
    });
  }

  async bookSession(auth: AuthPrincipal, sessionId: string, memberId: string) {
    const accountId = auth.accountId!;
    const session = await this.prisma.db.classSession.findFirst({
      where: { id: sessionId },
      include: {
        bookings: { where: { status: BookingStatus.CONFIRMED } },
        waitlist: true,
      },
    });
    if (!session) throw new NotFoundException('Class session not found');
    assertBranchAccess(auth, session.branchId);

    const confirmedCount = session.bookings.length;
    if (confirmedCount < session.capacity) {
      const booking = await this.prisma.db.booking.create({
        data: {
          accountId,
          branchId: session.branchId,
          classSessionId: session.id,
          memberId,
          status: BookingStatus.CONFIRMED,
          createdBy: auth.userId,
        },
      });
      return { status: 'CONFIRMED', booking };
    }

    const nextPos = session.waitlist.length + 1;
    const waitlistEntry = await this.prisma.db.waitlist.create({
      data: {
        accountId,
        classSessionId: session.id,
        memberId,
        position: nextPos,
      },
    });
    return { status: 'WAITLISTED', waitlist: waitlistEntry };
  }

  async cancelBookingAndPromote(auth: AuthPrincipal, bookingId: string, reason?: string) {
    const booking = await this.prisma.db.booking.findFirst({
      where: { id: bookingId },
    });
    if (!booking) throw new NotFoundException('Booking not found');
    assertBranchAccess(auth, booking.branchId);

    await this.prisma.db.booking.update({
      where: { id: bookingId },
      data: { status: BookingStatus.CANCELLED, cancelledAt: new Date(), cancelReason: reason },
    });

    const nextWaitlisted = await this.prisma.db.waitlist.findFirst({
      where: { classSessionId: booking.classSessionId, promotedAt: null },
      orderBy: { position: 'asc' },
    });

    let promotedBooking = null;
    if (nextWaitlisted) {
      await this.prisma.db.waitlist.update({
        where: { id: nextWaitlisted.id },
        data: { promotedAt: new Date() },
      });
      promotedBooking = await this.prisma.db.booking.create({
        data: {
          accountId: auth.accountId!,
          branchId: booking.branchId,
          classSessionId: booking.classSessionId,
          memberId: nextWaitlisted.memberId,
          status: BookingStatus.CONFIRMED,
        },
      });
    }

    return { cancelled: true, promotedMemberId: promotedBooking?.memberId ?? null };
  }

  async bookPtSession(auth: AuthPrincipal, input: z.infer<typeof CreatePTSessionSchema>) {
    assertBranchAccess(auth, input.branchId);
    const accountId = auth.accountId!;

    if (input.membershipId) {
      const m = await this.prisma.db.membership.findFirst({
        where: { id: input.membershipId, memberId: input.memberId },
      });
      if (!m) throw new NotFoundException('PT membership not found');
      if (m.remainingSessions !== null && m.remainingSessions <= 0) {
        throw new BadRequestException('No remaining PT sessions in this pack.');
      }
      if (m.remainingSessions !== null) {
        await this.prisma.db.membership.update({
          where: { id: m.id },
          data: { remainingSessions: { decrement: 1 } },
        });
      }
    }

    return this.prisma.db.pTSession.create({
      data: {
        accountId,
        branchId: input.branchId,
        memberId: input.memberId,
        trainerId: input.trainerId,
        membershipId: input.membershipId,
        startsAt: new Date(input.startsAt),
        endsAt: new Date(input.endsAt),
        notes: input.notes,
        deducted: Boolean(input.membershipId),
        createdBy: auth.userId,
      },
    });
  }

  async listPtSessions(auth: AuthPrincipal, branchId?: string) {
    if (branchId) assertBranchAccess(auth, branchId);
    return this.prisma.db.pTSession.findMany({
      where: {
        ...(auth.allBranches || auth.isPlatformAdmin ? {} : { branchId: { in: auth.branchIds } }),
        ...(branchId ? { branchId } : {}),
      },
      include: {
        member: { select: { id: true, fullName: true, phone: true } },
        trainer: { include: { user: { select: { fullName: true } } } },
      },
      orderBy: { startsAt: 'asc' },
      take: 100,
    });
  }
}

@ApiTags('Scheduling (Classes & PT)')
@ApiBearerAuth()
@Controller('scheduling')
export class SchedulingController {
  constructor(private readonly schedulingService: SchedulingService) {}

  @Get('sessions')
  @Auth('booking.manage')
  listSessions(@CurrentAuth() auth: AuthPrincipal, @Query('branchId') branchId?: string) {
    return this.schedulingService.listSessions(auth, branchId);
  }

  @Post('sessions')
  @Auth('class.manage')
  createSession(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateClassSessionSchema))
    body: z.infer<typeof CreateClassSessionSchema>,
  ) {
    return this.schedulingService.createQuickSession(auth, body);
  }

  @Post('sessions/:id/book')
  @Auth('booking.manage')
  book(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(BookSessionSchema)) body: { memberId: string },
  ) {
    return this.schedulingService.bookSession(auth, id, body.memberId);
  }

  @Post('bookings/:id/cancel')
  @Auth('booking.manage')
  cancel(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body() body: { reason?: string },
  ) {
    return this.schedulingService.cancelBookingAndPromote(auth, id, body.reason);
  }

  @Get('pt-sessions')
  @Auth('pt.manage')
  listPt(@CurrentAuth() auth: AuthPrincipal, @Query('branchId') branchId?: string) {
    return this.schedulingService.listPtSessions(auth, branchId);
  }

  @Post('pt-sessions')
  @Auth('pt.manage')
  bookPt(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreatePTSessionSchema))
    body: z.infer<typeof CreatePTSessionSchema>,
  ) {
    return this.schedulingService.bookPtSession(auth, body);
  }
}

@Module({
  controllers: [SchedulingController],
  providers: [SchedulingService],
  exports: [SchedulingService],
})
export class SchedulingModule {}

