import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Module,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  PasswordLoginSchema,
  RefreshTokenSchema,
  RequestOtpSchema,
  SignupAccountSchema,
  VerifyOtpSchema,
  type PasswordLoginInput,
  type RequestOtpInput,
  type SignupAccountInput,
  type VerifyOtpInput,
} from '@fitledger/shared';
import {
  Auth,
  CurrentAuth,
  RateLimit,
  RateLimitGuard,
  type AuthPrincipal,
} from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { extractRequestMeta } from '../audit/audit.module';
import { AuthService } from './auth.service';

@ApiTags('Auth')
@Controller('auth')
@UseGuards(RateLimitGuard)
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('otp/request')
  @HttpCode(HttpStatus.OK)
  @RateLimit(5, 60_000)
  @ApiOperation({ summary: 'Request a 6-digit phone OTP (rate limited)' })
  requestOtp(
    @Body(new ZodValidationPipe(RequestOtpSchema)) body: RequestOtpInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.authService.requestOtp(body, extractRequestMeta(req));
  }

  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  @RateLimit(10, 60_000)
  @ApiOperation({ summary: 'Verify phone OTP and issue JWT access + rotating refresh token' })
  verifyOtp(
    @Body(new ZodValidationPipe(VerifyOtpSchema)) body: VerifyOtpInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.authService.verifyOtpLogin(body, extractRequestMeta(req));
  }

  @Post('login/password')
  @HttpCode(HttpStatus.OK)
  @RateLimit(10, 60_000)
  @ApiOperation({ summary: 'Optional phone/email + password login' })
  passwordLogin(
    @Body(new ZodValidationPipe(PasswordLoginSchema)) body: PasswordLoginInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.authService.passwordLogin(body, extractRequestMeta(req));
  }

  @Post('signup')
  @RateLimit(5, 60_000)
  @ApiOperation({ summary: 'Self-serve gym account signup with 15-day free trial' })
  signup(
    @Body(new ZodValidationPipe(SignupAccountSchema)) body: SignupAccountInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.authService.signup(body, extractRequestMeta(req));
  }

  @Post('token/refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate refresh token and issue new access token' })
  refresh(
    @Body(new ZodValidationPipe(RefreshTokenSchema)) body: { refreshToken: string },
    @Req() req: Request & { requestId?: string },
  ) {
    return this.authService.refreshToken(body.refreshToken, extractRequestMeta(req));
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @Auth()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke current session' })
  logout(
    @CurrentAuth() auth: AuthPrincipal,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.authService.logout(auth, extractRequestMeta(req));
  }

  @Get('sessions')
  @Auth()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List active device sessions for the current user' })
  sessions(@CurrentAuth() auth: AuthPrincipal) {
    return this.authService.listSessions(auth.userId);
  }

  @Delete('sessions/:id')
  @Auth()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke a specific device session' })
  revokeSession(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.authService.revokeSession(auth, id, extractRequestMeta(req));
  }

  @Get('me')
  @Auth()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current authenticated user, account, branches, and permissions' })
  me(@CurrentAuth() auth: AuthPrincipal) {
    return this.authService.getMe(auth);
  }
}

@Module({
  controllers: [AuthController],
  providers: [AuthService, RateLimitGuard],
  exports: [AuthService],
})
export class AuthModule {}

export { AuthService };

