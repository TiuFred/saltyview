import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import type { AuthTokensDto, AuthenticatedUserDto } from '@casa/shared-types';
import { UsersService } from '../users/users.service';
import { LoginAttemptsService } from './login-attempts.service';

export interface JwtPayload {
  sub: string;
  email: string;
  name: string;
}

function normalizePin(value: string | undefined): string {
  return (value ?? '').trim().replace(/^['"]|['"]$/g, '');
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly attempts: LoginAttemptsService,
  ) {}

  async validateCredentials(
    email: string,
    password: string,
  ): Promise<AuthenticatedUserDto> {
    const attemptKey = `email:${email.trim().toLowerCase()}`;
    const user = await this.usersService.findByEmail(email);
    if (user) {
      await this.attempts.consume(attemptKey);
    }
    if (!user) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    await this.attempts.reset(attemptKey);
    return this.usersService.toAuthenticatedUser(user);
  }

  async validatePinCredentials(
    name: string,
    pin: string,
  ): Promise<AuthenticatedUserDto> {
    const isAdmin = this.usersService.isAdminAlias(name);
    // Todos os apelidos do admin dividem o mesmo contador.
    const attemptKey = isAdmin ? 'pin:admin' : `pin:${name}`;
    await this.attempts.consume(attemptKey);

    if (isAdmin) {
      const configuredPin = normalizePin(this.config.get<string>('SEED_ADMIN_PIN'));
      const providedPin = normalizePin(pin);

      if (configuredPin && providedPin === configuredPin) {
        const adminUser = await this.usersService.ensureConfiguredAdminAccount(providedPin);
        await this.attempts.reset(attemptKey);
        return this.usersService.toAuthenticatedUser(adminUser);
      }
    }

    const user = isAdmin
      ? await this.usersService.findAdminUser()
      : await this.usersService.findByName(name);
    if (!user?.pinHash) {
      throw new UnauthorizedException('PIN inválido');
    }

    const pinMatches = await bcrypt.compare(pin, user.pinHash);
    if (!pinMatches) {
      throw new UnauthorizedException('PIN inválido');
    }

    await this.attempts.reset(attemptKey);
    return this.usersService.toAuthenticatedUser(user);
  }

  async openAccess(): Promise<AuthTokensDto> {
    if (this.config.get<string>('OPEN_ACCESS') !== 'true') {
      throw new ForbiddenException('Acesso sem PIN desativado');
    }

    // Quem entra sem PIN é sempre visitante: controla os aparelhos, mas não administra.
    const guest = await this.usersService.ensureGuestAccount();
    return this.issueTokens(this.usersService.toAuthenticatedUser(guest));
  }

  issueTokens(user: AuthenticatedUserDto): AuthTokensDto {
    const payload: JwtPayload = { sub: user.id, email: user.email, name: user.name };

    const accessToken = this.jwtService.sign(payload, {
      secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn: this.config.get<string>(
        'JWT_ACCESS_EXPIRES_IN',
        '15m',
      ) as JwtSignOptions['expiresIn'],
    });

    const refreshToken = this.jwtService.sign(payload, {
      secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      expiresIn: this.config.get<string>(
        'JWT_REFRESH_EXPIRES_IN',
        '7d',
      ) as JwtSignOptions['expiresIn'],
    });

    return { accessToken, refreshToken };
  }

  async refresh(refreshToken: string): Promise<AuthTokensDto> {
    let payload: JwtPayload;
    try {
      payload = this.jwtService.verify<JwtPayload>(refreshToken, {
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Refresh token inválido ou expirado');
    }

    const user = await this.usersService.findById(payload.sub);
    if (!user) {
      throw new UnauthorizedException('Usuário não encontrado');
    }

    return this.issueTokens(this.usersService.toAuthenticatedUser(user));
  }
}
