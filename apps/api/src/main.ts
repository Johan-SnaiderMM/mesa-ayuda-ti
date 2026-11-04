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
await bootstrap();
