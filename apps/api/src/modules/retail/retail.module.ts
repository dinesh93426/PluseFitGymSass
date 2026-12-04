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
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from '@fitledger/shared';
import { StockMovementType } from '@fitledger/db';
import { Auth, CurrentAuth, assertBranchAccess, type AuthPrincipal } from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';

const CreateProductSchema = z.object({
  name: z.string().min(2).max(120),
  category: z.string().optional(),
  sku: z.string().min(2).max(60),
  barcode: z.string().optional(),
  label: z.string().default('Default'),
  priceMinor: z.number().int().min(0),
  costMinor: z.number().int().min(0).default(0),
  stockQty: z.number().int().min(0).default(0),
  lowStockAlert: z.number().int().min(0).default(5),
});

const PosSaleSchema = z.object({
  branchId: z.string().min(1),
  memberId: z.string().optional(),
  items: z
    .array(z.object({ variantId: z.string().min(1), qty: z.number().int().positive() }))
    .min(1),
});

const CreateLockerSchema = z.object({
  branchId: z.string().min(1),
  code: z.string().min(1).max(30),
  zone: z.string().optional(),
});

const AssignLockerSchema = z.object({
  memberId: z.string().min(1),
  depositMinor: z.number().int().min(0).default(0),
  expiresAt: z.string().datetime().optional(),
});

const CreateEquipmentSchema = z.object({
  branchId: z.string().min(1),
  name: z.string().min(2).max(120),
  brand: z.string().optional(),
  serialNumber: z.string().optional(),
  nextServiceAt: z.string().datetime().optional(),
});

@Injectable()
export class RetailService {
  constructor(private readonly prisma: PrismaService) {}

  listProducts() {
    return this.prisma.db.product.findMany({
      where: { deletedAt: null },
      include: { variants: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createProduct(auth: AuthPrincipal, input: z.infer<typeof CreateProductSchema>) {
    const accountId = auth.accountId!;
    return this.prisma.db.product.create({
      data: {
        accountId,
        name: input.name,
        category: input.category,
        variants: {
          create: {
            accountId,
            sku: input.sku,
            barcode: input.barcode,
            label: input.label,
            priceMinor: input.priceMinor,
            costMinor: input.costMinor,
            stockQty: input.stockQty,
            lowStockAlert: input.lowStockAlert,
          },
        },
      },
      include: { variants: true },
    });
  }

  async recordPosSale(auth: AuthPrincipal, input: z.infer<typeof PosSaleSchema>) {
    assertBranchAccess(auth, input.branchId);
    const accountId = auth.accountId!;

    return this.prisma.raw.$transaction(async (tx) => {
      let totalMinor = 0;
      const saleItemsData = [];

      for (const item of input.items) {
        const variant = await tx.productVariant.findFirst({
          where: { id: item.variantId, accountId },
        });
        if (!variant) throw new NotFoundException(`Variant ${item.variantId} not found`);
        if (variant.stockQty < item.qty) {
          throw new BadRequestException(`Insufficient stock for SKU ${variant.sku}`);
        }

        await tx.productVariant.update({
          where: { id: variant.id },
          data: { stockQty: { decrement: item.qty } },
        });
        await tx.stockMovement.create({
          data: {
            accountId,
            branchId: input.branchId,
            variantId: variant.id,
            type: StockMovementType.SALE_OUT,
            qtyDelta: -item.qty,
            createdBy: auth.userId,
          },
        });

        const lineTotal = variant.priceMinor * item.qty;
        totalMinor += lineTotal;
        saleItemsData.push({
          accountId,
          variantId: variant.id,
          qty: item.qty,
          unitMinor: variant.priceMinor,
          totalMinor: lineTotal,
        });
      }

      return tx.sale.create({
        data: {
          accountId,
          branchId: input.branchId,
          memberId: input.memberId,
          totalMinor,
          createdBy: auth.userId,
          items: { create: saleItemsData },
        },
        include: { items: true },
      });
    });
  }

  createLocker(auth: AuthPrincipal, input: z.infer<typeof CreateLockerSchema>) {
    assertBranchAccess(auth, input.branchId);
    return this.prisma.db.locker.create({
      data: {
        accountId: auth.accountId!,
        branchId: input.branchId,
        code: input.code,
        zone: input.zone,
      },
    });
  }

  async assignLocker(
    auth: AuthPrincipal,
    lockerId: string,
    input: z.infer<typeof AssignLockerSchema>,
  ) {
    const locker = await this.prisma.db.locker.findFirst({ where: { id: lockerId } });
    if (!locker) throw new NotFoundException('Locker not found');
    assertBranchAccess(auth, locker.branchId);
    if (locker.status === 'ASSIGNED') throw new BadRequestException('Locker is already assigned');

    await this.prisma.db.locker.update({ where: { id: lockerId }, data: { status: 'ASSIGNED' } });
    return this.prisma.db.lockerAssignment.create({
      data: {
        accountId: auth.accountId!,
        lockerId,
        memberId: input.memberId,
        depositMinor: input.depositMinor,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : undefined,
      },
    });
  }

  createEquipment(auth: AuthPrincipal, input: z.infer<typeof CreateEquipmentSchema>) {
    assertBranchAccess(auth, input.branchId);
    return this.prisma.db.equipment.create({
      data: {
        accountId: auth.accountId!,
        branchId: input.branchId,
        name: input.name,
        brand: input.brand,
        serialNumber: input.serialNumber,
        nextServiceAt: input.nextServiceAt ? new Date(input.nextServiceAt) : undefined,
      },
    });
  }

  listEquipment(auth: AuthPrincipal, branchId?: string) {
    if (branchId) assertBranchAccess(auth, branchId);
    return this.prisma.db.equipment.findMany({
      where: {
        ...(auth.allBranches || auth.isPlatformAdmin ? {} : { branchId: { in: auth.branchIds } }),
        ...(branchId ? { branchId } : {}),
      },
      orderBy: { nextServiceAt: 'asc' },
    });
  }
}

@ApiTags('Retail POS, Lockers & Equipment')
@ApiBearerAuth()
@Controller('retail')
export class RetailController {
  constructor(private readonly service: RetailService) {}

  @Get('products')
  @Auth('retail.pos.sell')
  products() {
    return this.service.listProducts();
  }

  @Post('products')
  @Auth('retail.inventory.manage')
  createProduct(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateProductSchema)) body: z.infer<typeof CreateProductSchema>,
  ) {
    return this.service.createProduct(auth, body);
  }

  @Post('sales')
  @Auth('retail.pos.sell')
  @ApiOperation({ summary: 'Record POS sale and deduct stock atomically' })
  sale(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(PosSaleSchema)) body: z.infer<typeof PosSaleSchema>,
  ) {
    return this.service.recordPosSale(auth, body);
  }

  @Post('lockers')
  @Auth('retail.inventory.manage')
  createLocker(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateLockerSchema)) body: z.infer<typeof CreateLockerSchema>,
  ) {
    return this.service.createLocker(auth, body);
  }

  @Post('lockers/:id/assign')
  @Auth('retail.pos.sell')
  assignLocker(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(AssignLockerSchema)) body: z.infer<typeof AssignLockerSchema>,
  ) {
    return this.service.assignLocker(auth, id, body);
  }

  @Get('equipment')
  @Auth('branch.view')
  listEquipment(@CurrentAuth() auth: AuthPrincipal, @Query('branchId') branchId?: string) {
    return this.service.listEquipment(auth, branchId);
  }

  @Post('equipment')
  @Auth('retail.inventory.manage')
  createEquipment(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateEquipmentSchema)) body: z.infer<typeof CreateEquipmentSchema>,
  ) {
    return this.service.createEquipment(auth, body);
  }
}

@Module({
  controllers: [RetailController],
  providers: [RetailService],
  exports: [RetailService],
})
export class RetailModule {}

