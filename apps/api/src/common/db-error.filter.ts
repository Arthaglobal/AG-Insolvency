import { ArgumentsHost, Catch, ConflictException, HttpException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';

const TRIGGER_CODE = /\b((?:AUDIT_EVENT|DOCUMENT_VERSION|NOTICE|RESOLUTION|MINUTES|FILING|COST)_[A-Z_]+): ([^\n"]+)/;

/**
 * Turns the database's protection errors (append-only audit, fixed document versions) and
 * uniqueness clashes into 409 responses with a stable code, so the web app can show a clear message.
 */
export function mapDbError(err: unknown): HttpException | null {
  const message = err instanceof Error ? err.message : String(err);
  const trig = message.match(TRIGGER_CODE);
  if (trig) return new ConflictException({ code: trig[1], message: trig[2].trim() });
  const code = (err as { code?: string }).code;
  if (code === 'P2002') {
    const target = String((err as { meta?: { target?: unknown } }).meta?.target ?? '');
    if (target.includes('internal_ref')) return new ConflictException({ code: 'CASE_REF_TAKEN', message: 'Your organisation already has a case with this internal reference.' });
    if (target.includes('docket')) return new ConflictException({ code: 'PROCEEDING_EXISTS', message: 'This docket is already recorded on the case.' });
    return new ConflictException({ code: 'ALREADY_EXISTS', message: 'This has already been recorded.' });
  }
  return null;
}

@Catch()
export class DbErrorFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    if (!(exception instanceof HttpException)) {
      const mapped = mapDbError(exception);
      if (mapped) return super.catch(mapped, host);
    }
    return super.catch(exception, host);
  }
}
