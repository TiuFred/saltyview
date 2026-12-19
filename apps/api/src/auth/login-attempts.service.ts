import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export const MAX_ATTEMPTS = 15;
export const WINDOW_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class LoginAttemptsService {
  constructor(private readonly prisma: PrismaService) {}

  // Conta a tentativa ANTES de conferir a senha/PIN, com incremento atômico, para que
  // requisições em paralelo não passem do limite. Um login correto zera o contador.
  async consume(key: string): Promise<void> {
    await this.prisma.loginAttempt.deleteMany({
      where: { key, windowStart: { lt: new Date(Date.now() - WINDOW_MS) } },
    });
    const { count } = await this.prisma.loginAttempt.upsert({
      where: { key },
      create: { key },
      update: { count: { increment: 1 } },
    });

    if (count > MAX_ATTEMPTS) {
      throw new HttpException(
        'Muitas tentativas. Tente novamente em até 24 horas.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async reset(key: string): Promise<void> {
    await this.prisma.loginAttempt.deleteMany({ where: { key } });
  }
}
