import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  CreateRoleSchema,
  InviteStaffUserSchema,
  PERMISSIONS,
  UpdateRolePermissionsSchema,
  UpdateUserAssignmentSchema,
  type CreateRoleInput,
  type InviteStaffUserInput,
  type UpdateRolePermissionsInput,
  type UpdateUserAssignmentInput,
} from '@fitledger/shared';
import { SystemRoleType } from '@fitledger/db';
import { Auth, CurrentAuth, type AuthPrincipal } from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService, extractRequestMeta } from '../audit/audit.module';

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  listSystemPermissions() {
    return PERMISSIONS.map((code) => ({
      code,
      module: code.split('.')[0] ?? 'core',
    }));
  }

  async listRoles() {
    const roles = await this.prisma.db.role.findMany({
      where: { deletedAt: null },
      include: {
        rolePermissions: {
          include: { permission: true },
        },
      },
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    });

    return roles.map((role) => ({
      id: role.id,
      name: role.name,
      systemRole: role.systemRole,
      description: role.description,
      isSystem: role.isSystem,
      permissions: role.rolePermissions.map((rp) => rp.permission.code),
    }));
  }

  async createRole(
    auth: AuthPrincipal,
    input: CreateRoleInput,
    meta: ReturnType<typeof extractRequestMeta>,
  ) {
    const existing = await this.prisma.db.role.findFirst({
      where: { name: input.name, deletedAt: null },
    });
    if (existing) {
      throw new ConflictException(`Role "${input.name}" already exists.`);
    }

    const validCodes = input.permissionCodes.filter((c) =>
      (PERMISSIONS as readonly string[]).includes(c),
    );

    const role = await this.prisma.db.role.create({
      data: {
        accountId: auth.accountId!,
        name: input.name,
        systemRole: input.systemRole as SystemRoleType,
        description: input.description,
        isSystem: false,
        createdBy: auth.userId,
      },
    });

    if (validCodes.length > 0) {
      const perms = await this.prisma.raw.permission.findMany({
        where: { code: { in: validCodes } },
      });
      await this.prisma.db.rolePermission.createMany({
        data: perms.map((p) => ({
          accountId: auth.accountId!,
          roleId: role.id,
          permissionId: p.id,
          createdBy: auth.userId,
        })),
      });
    }

    await this.auditService.log({
      accountId: auth.accountId,
      actorUserId: auth.userId,
      action: 'role.created',
      entityType: 'Role',
      entityId: role.id,
      afterJson: { name: role.name, permissions: validCodes },
      ...meta,
    });

    return {
      ...role,
      permissions: validCodes,
    };
  }

  async updateRolePermissions(
    auth: AuthPrincipal,
    roleId: string,
    input: UpdateRolePermissionsInput,
    meta: ReturnType<typeof extractRequestMeta>,
  ) {
    const role = await this.prisma.db.role.findFirst({
      where: { id: roleId, deletedAt: null },
      include: {
        rolePermissions: { include: { permission: true } },
      },
    });
    if (!role) {
      throw new NotFoundException('Role not found');
    }

    if (role.systemRole === SystemRoleType.OWNER && role.isSystem) {
      throw new BadRequestException('System OWNER role retains full permissions and cannot be restricted.');
    }

    const validCodes = Array.from(
      new Set(
        input.permissionCodes.filter((c) => (PERMISSIONS as readonly string[]).includes(c)),
      ),
    );
    const beforeCodes = role.rolePermissions.map((rp) => rp.permission.code);

    const perms = await this.prisma.raw.permission.findMany({
      where: { code: { in: validCodes } },
    });

    await this.prisma.db.rolePermission.deleteMany({
      where: { roleId },
    });

    if (perms.length > 0) {
      await this.prisma.db.rolePermission.createMany({
        data: perms.map((p) => ({
          accountId: auth.accountId!,
          roleId,
          permissionId: p.id,
          createdBy: auth.userId,
        })),
      });
    }

    await this.auditService.log({
      accountId: auth.accountId,
      actorUserId: auth.userId,
      action: 'role.permissions.updated',
      entityType: 'Role',
      entityId: roleId,
      beforeJson: { name: role.name, permissions: beforeCodes },
      afterJson: { name: role.name, permissions: validCodes },
      ...meta,
    });

    return {
      id: role.id,
      name: role.name,
      permissions: validCodes,
    };
  }

  async listAccountUsers(accountId: string) {
    return this.prisma.raw.user.findMany({
      where: { accountId, deletedAt: null },
      select: {
        id: true,
        fullName: true,
        phone: true,
        email: true,
        isActive: true,
        lastLoginAt: true,
        userBranches: {
          include: {
            branch: { select: { id: true, code: true, name: true } },
            role: { select: { id: true, name: true, systemRole: true } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async inviteStaffUser(
    auth: AuthPrincipal,
    input: InviteStaffUserInput,
    meta: ReturnType<typeof extractRequestMeta>,
  ) {
    const accountId = auth.accountId!;
    const role = await this.prisma.db.role.findFirst({
      where: { id: input.roleId, deletedAt: null },
    });
    if (!role) throw new NotFoundException('Role not found in this account');

    const branches = await this.prisma.db.branch.findMany({
      where: { id: { in: input.branchIds }, deletedAt: null },
    });
    if (branches.length !== input.branchIds.length) {
      throw new BadRequestException('One or more branchIds do not belong to this account');
    }

    const existing = await this.prisma.raw.user.findFirst({
      where: { accountId, phone: input.phone, deletedAt: null },
    });
    if (existing) {
      throw new ConflictException('A user with this phone already exists in this account');
    }

    const user = await this.prisma.raw.user.create({
      data: {
        accountId,
        fullName: input.fullName,
        phone: input.phone,
        email: input.email?.toLowerCase(),
        createdBy: auth.userId,
      },
    });

    await this.prisma.db.userBranch.createMany({
      data: input.branchIds.map((branchId) => ({
        accountId,
        userId: user.id,
        branchId,
        roleId: role.id,
        allBranches: input.allBranches,
        createdBy: auth.userId,
      })),
    });

    await this.auditService.log({
      accountId,
      actorUserId: auth.userId,
      action: 'staff.user.invited',
      entityType: 'User',
      entityId: user.id,
      afterJson: {
        phone: user.phone,
        roleId: role.id,
        branchIds: input.branchIds,
        allBranches: input.allBranches,
      },
      ...meta,
    });

    return {
      id: user.id,
      fullName: user.fullName,
      phone: user.phone,
      email: user.email,
      roleId: role.id,
      branchIds: input.branchIds,
    };
  }

  async updateUserAssignment(
    auth: AuthPrincipal,
    targetUserId: string,
    input: UpdateUserAssignmentInput,
    meta: ReturnType<typeof extractRequestMeta>,
  ) {
    const accountId = auth.accountId!;
    const targetUser = await this.prisma.raw.user.findFirst({
      where: { id: targetUserId, accountId, deletedAt: null },
      include: { userBranches: true },
    });
    if (!targetUser) throw new NotFoundException('User not found in this account');

    const role = await this.prisma.db.role.findFirst({
      where: { id: input.roleId, deletedAt: null },
    });
    if (!role) throw new NotFoundException('Role not found in this account');

    const branches = await this.prisma.db.branch.findMany({
      where: { id: { in: input.branchIds }, deletedAt: null },
    });
    if (branches.length !== input.branchIds.length) {
      throw new BadRequestException('One or more branchIds do not belong to this account');
    }

    await this.prisma.db.userBranch.deleteMany({
      where: { userId: targetUserId },
    });

    await this.prisma.db.userBranch.createMany({
      data: input.branchIds.map((branchId) => ({
        accountId,
        userId: targetUserId,
        branchId,
        roleId: role.id,
        allBranches: input.allBranches,
        createdBy: auth.userId,
      })),
    });

    if (input.isActive !== undefined) {
      await this.prisma.raw.user.update({
        where: { id: targetUserId },
        data: { isActive: input.isActive },
      });
    }

    await this.auditService.log({
      accountId,
      actorUserId: auth.userId,
      action: 'staff.user.assignment_updated',
      entityType: 'User',
      entityId: targetUserId,
      beforeJson: { userBranches: targetUser.userBranches, isActive: targetUser.isActive },
      afterJson: input,
      ...meta,
    });

    return { updated: true, userId: targetUserId };
  }
}

@ApiTags('Roles & Permissions')
@ApiBearerAuth()
@Controller('roles')
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get('permissions')
  @Auth('role.manage')
  @ApiOperation({ summary: 'List all granular system permission codes' })
  listPermissions() {
    return this.rolesService.listSystemPermissions();
  }

  @Get()
  @Auth('role.manage')
  @ApiOperation({ summary: 'List account roles and their customized permissions' })
  listRoles() {
    return this.rolesService.listRoles();
  }

  @Post()
  @Auth('role.manage')
  @ApiOperation({ summary: 'Create a custom role for this gym account (audited)' })
  createRole(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateRoleSchema)) body: CreateRoleInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.rolesService.createRole(auth, body, extractRequestMeta(req));
  }

  @Patch(':id/permissions')
  @Auth('role.manage')
  @ApiOperation({ summary: 'Update role permissions for this gym account (audited)' })
  updatePermissions(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateRolePermissionsSchema)) body: UpdateRolePermissionsInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.rolesService.updateRolePermissions(auth, id, body, extractRequestMeta(req));
  }

  @Get('users')
  @Auth('role.manage')
  @ApiOperation({ summary: 'List staff/owner users and their branch/role assignments' })
  listUsers(@CurrentAuth() auth: AuthPrincipal) {
    return this.rolesService.listAccountUsers(auth.accountId!);
  }

  @Post('users/invite')
  @Auth('role.manage')
  @ApiOperation({ summary: 'Invite a staff user and assign branch(es) and role' })
  inviteUser(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(InviteStaffUserSchema)) body: InviteStaffUserInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.rolesService.inviteStaffUser(auth, body, extractRequestMeta(req));
  }

  @Patch('users/:userId/assignment')
  @Auth('role.manage')
  @ApiOperation({ summary: 'Update user role and branch assignments (audited)' })
  updateAssignment(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('userId') userId: string,
    @Body(new ZodValidationPipe(UpdateUserAssignmentSchema)) body: UpdateUserAssignmentInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.rolesService.updateUserAssignment(auth, userId, body, extractRequestMeta(req));
  }
}

@Module({
  controllers: [RolesController],
  providers: [RolesService],
  exports: [RolesService],
})
export class RolesModule {}
