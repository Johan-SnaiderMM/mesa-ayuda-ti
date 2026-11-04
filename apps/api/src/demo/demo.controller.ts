import { timingSafeEqual } from 'node:crypto';
import { Controller, Get, Headers, NotFoundException, Post, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { sembrarDemo } from './sembrar.js';

/**
 * Reinicia los datos de la demo pública: lo llama un cron diario de Vercel (que manda «Authorization: Bearer <CRON_SECRET>»).
 * Solo existe si DEMO_MODE está activo y hay un CRON_SECRET; en cualquier otro despliegue la ruta responde 404.
 */
@ApiExcludeController()
@Controller('demo')
export class DemoController {
  private readonly habilitada: boolean;
  private readonly secreto: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.secreto = config.get<string>('CRON_SECRET') ?? '';
    this.habilitada = config.get<boolean>('DEMO_MODE') === true && this.secreto !== '';
  }

  @Public()
  @Get('reset')
  desdeElCron(@Headers('authorization') autorizacion?: string) {
    return this.reiniciar(autorizacion);
  }

  @Public()
  @Post('reset')
  desdeUnaPeticion(@Headers('authorization') autorizacion?: string) {
    return this.reiniciar(autorizacion);
  }

  private async reiniciar(autorizacion: string | undefined) {
    if (!this.habilitada) throw new NotFoundException();
    const esperado = Buffer.from(`Bearer ${this.secreto}`);
    const recibido = Buffer.from(autorizacion ?? '');
    // Comparación en tiempo constante: no deja adivinar el secreto por cuánto tarda en responder.
    if (recibido.length !== esperado.length || !timingSafeEqual(recibido, esperado)) throw new UnauthorizedException('Secreto incorrecto');
    return sembrarDemo(this.prisma);
  }
}
