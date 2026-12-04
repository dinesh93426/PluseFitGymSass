import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { BRAND } from '@fitledger/shared';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  @Get()
  @ApiOperation({ summary: 'Service liveness & readiness probe' })
  check() {
    return {
      status: 'ok',
      service: BRAND.productName,
      timestamp: new Date().toISOString(),
    };
  }
}

