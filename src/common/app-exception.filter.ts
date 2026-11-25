import { ArgumentsHost, BadRequestException, Catch, ConflictException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';

/**
 * Turns common database errors into clear responses instead of 500s:
 * - a malformed id in a URL or body becomes 400
 * - a duplicate value on a unique field becomes 409
 * Everything else is handled by Nest as usual.
 */
@Catch()
export class AppExceptionFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    if (exception instanceof Error) {
      if (exception.name === 'BSONError' || exception.name === 'CastError') {
        return super.catch(new BadRequestException('That id is not valid.'), host);
      }
      if ((exception as { code?: number }).code === 11000) {
        return super.catch(new ConflictException('That name or value is already in use.'), host);
      }
    }
    return super.catch(exception, host);
  }
}
