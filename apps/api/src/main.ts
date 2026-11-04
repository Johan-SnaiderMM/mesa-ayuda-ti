import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app, { swagger: true });
  const puerto = app.get(ConfigService).getOrThrow<number>('PORT');
  await app.listen(puerto);
  console.log(`API lista en http://localhost:${puerto}/api  ·  documentación en http://localhost:${puerto}/api/docs`);
}
// Sin `await` a nivel de módulo: en Vercel el cargador espera a que el módulo termine de evaluarse antes de enviarle peticiones,
// y el módulo no termina hasta que el servidor está escuchando (un bloqueo mutuo). Así funciona igual en local y en Vercel.
bootstrap().catch((error: unknown) => {
  console.error('No se pudo iniciar la API:', error);
  process.exit(1);
});
