import { CanActivate, ExecutionContext, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'crypto';
import { Request } from 'express';

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Only the Next.js server knows INTERNAL_API_SECRET, so routes behind this guard
 * can't be called directly from the internet.
 */
@Injectable()
export class InternalSecretGuard implements CanActivate {
  private readonly logger = new Logger(InternalSecretGuard.name);

  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const expected = this.config.get<string>('internalApiSecret');
    if (!expected) {
      this.logger.error('INTERNAL_API_SECRET is not set, so Google and GitHub sign-in are disabled.');
      throw new ForbiddenException('Social sign-in is not configured.');
    }

    const request = context.switchToHttp().getRequest<Request>();
    const provided = request.headers['x-internal-secret'];
    if (typeof provided !== 'string' || !safeEqual(provided, expected)) {
      throw new ForbiddenException();
    }
    return true;
  }
}
