import { Global, Injectable, Module, type OnModuleDestroy } from '@nestjs/common';
import {
  type Prisma,
  PrismaClient,
  type TenantContext,
  type TenantPrismaClient,
  createTenantScopedPrisma,
  runWithTenantRlsTransaction,
} from '@fitledger/db';

@Injectable()
export class PrismaService implements OnModuleDestroy {
  readonly raw: PrismaClient;
  readonly db: TenantPrismaClient;

  constructor() {
    this.raw = new PrismaClient({
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    });
    this.db = createTenantScopedPrisma(this.raw);
  }

  async withTenantRls<T>(
    ctx: TenantContext,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return runWithTenantRlsTransaction(this.raw, ctx, fn);
  }

  async onModuleDestroy(): Promise<void> {
    await this.raw.$disconnect();
  }
}

@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}

