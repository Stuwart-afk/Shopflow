import {identity,displayName} from '../profile-fields.js';
import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { MailService } from '../notification/mail.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { Role } from './enums/role.enum.js';
import {
  RequestPasswordResetDto,
  ResetPasswordDto,
} from './dto/password-reset.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { createHash, randomBytes } from 'node:crypto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    @Optional() private readonly mailService?: MailService,
  ) {}

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase().trim();
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new ConflictException('Email already registered');
    }

    const saltRounds = 10;
    const password_hash = await bcrypt.hash(dto.password, saltRounds);

    const user = await this.prisma.user.create({
      data: {
        name: displayName(dto)!,
        email,
        password_hash,
        role: Role.CUSTOMER,
        customer: {
          create: {...identity(dto),phone:dto.phone},
        },
      },
    });

    const { password_hash: _, ...result } = user;
    return result;
  }

  async login(dto: LoginDto) {
    const email = dto.email.toLowerCase().trim();
    const user = await this.prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!user.is_active) {
      throw new UnauthorizedException('Account is deactivated');
    }

    const isPasswordValid = await bcrypt.compare(
      dto.password,
      user.password_hash,
    );

    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.role === Role.CUSTOMER && this.prisma.customer) {
      await this.prisma.customer.upsert({
        where: { user_id: user.id },
        update: {},
        create: { user_id: user.id },
      });
    }

    if (user.role !== Role.CUSTOMER) {
      await this.prisma.staffProfile.updateMany({
        where: { user_id: user.id },
        data: { last_login_at: new Date() },
      });
    }
    const payload = { sub: user.id, email: user.email, role: user.role };
    const access_token = this.jwtService.sign(payload);

    return {
      access_token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    };
  }

  async requestPasswordReset(dto: RequestPasswordResetDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase().trim() },
    });
    const response: { message: string; reset_token?: string } = {
      message:
        'If the email is registered, check your inbox for a code. It expires in 30 minutes.',
    };
    if (!user || !user.is_active) return response;

    await this.prisma.passwordResetToken.deleteMany({
      where: { user_id: user.id },
    });
    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    await this.prisma.passwordResetToken.create({
      data: {
        user_id: user.id,
        token_hash: tokenHash,
        expires_at: new Date(Date.now() + 30 * 60 * 1000),
      },
    });

    const mailSent = this.mailService?.isConfigured()
      ? await this.mailService.sendMail({
          to: user.email,
          subject: 'ShopFlow Password Reset Code',
          text: `Hello ${user.name},\n\nUse this password reset token within 30 minutes:\n\n${rawToken}\n\nIf you did not request this, you can safely ignore this email.`,
        })
      : false;

    if (!mailSent)
      await this.prisma.passwordResetToken.deleteMany({
        where: { token_hash: tokenHash },
      });
    return response;
  }

  async sendActivation(email: string) {
    if (!this.mailService?.isConfigured()) return false;
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { customer: true },
    });
    if (
      !user?.customer?.activation_pending ||
      !user.is_active ||
      user.customer.archived_at
    )
      return false;
    const token = randomBytes(32).toString('hex');
    const token_hash = createHash('sha256').update(token).digest('hex');
    await this.prisma.$transaction([
      this.prisma.passwordResetToken.deleteMany({
        where: { user_id: user.id },
      }),
      this.prisma.passwordResetToken.create({
        data: {
          user_id: user.id,
          token_hash,
          expires_at: new Date(Date.now() + 1800000),
        },
      }),
    ]);
    const sent = await this.mailService
      .sendMail({
        to: email,
        subject: 'Activate your ShopFlow account',
        text:
          'Your service advisor registered your visit. Open ShopFlow, choose Activate walk-in account, and enter this code within 30 minutes to set your password.\n\n' +
          token +
          '\n\nIf you did not request this, ignore this email.',
      })
      .catch(() => false);
    if (!sent)
      await this.prisma.passwordResetToken.deleteMany({
        where: { token_hash },
      });
    return sent;
  }

  async resetPassword(dto: ResetPasswordDto) {
    const tokenHash = createHash('sha256')
      .update(dto.token.trim())
      .digest('hex');
    const token = await this.prisma.passwordResetToken.findUnique({
      where: { token_hash: tokenHash },
    });
    if (!token || token.expires_at <= new Date()) {
      throw new UnauthorizedException('Reset token is invalid or expired');
    }

    const password_hash = await bcrypt.hash(dto.password, 10);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: token.user_id },
        data: { password_hash },
      }),
      this.prisma.passwordResetToken.delete({ where: { id: token.id } }),
      this.prisma.passwordResetToken.deleteMany({
        where: { user_id: token.user_id },
      }),
      this.prisma.customer.updateMany({
        where: { user_id: token.user_id, activation_pending: true },
        data: { activation_pending: false },
      }),
    ]);
    return { message: 'Password reset successfully. You can now sign in.' };
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.is_active) {
      throw new UnauthorizedException('User account not found');
    }
    const matches = await bcrypt.compare(
      dto.current_password,
      user.password_hash,
    );
    if (!matches) {
      throw new UnauthorizedException('Current password is incorrect');
    }
    const password_hash = await bcrypt.hash(dto.new_password, 10);
    await this.prisma.user.update({
      where: { id: userId },
      data: { password_hash },
    });
    return { message: 'Password updated successfully.' };
  }
}
