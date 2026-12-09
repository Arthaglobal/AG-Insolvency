import { BadRequestException } from '@nestjs/common';
import { z, ZodTypeAny } from 'zod';

/** Parses a request body with a zod schema; field-level messages in the shape the web app expects (as AGCSCM). */
export function parse<S extends ZodTypeAny>(schema: S, input: unknown): z.infer<S> {
  const r = schema.safeParse(input);
  if (r.success) return r.data;
  throw new BadRequestException({
    code: 'INVALID_INPUT',
    message: 'Some entries need attention.',
    issues: r.error.issues.map((i) => ({ field: i.path.join('.') || '_', message: i.message })),
  });
}

/** Refuses with plain-language problems from a rules module, if there are any. */
export function refuseIf(problems: string[], code = 'RULE_CHECK_FAILED') {
  if (problems.length) throw new BadRequestException({ code, message: problems.join(' '), issues: problems.map((m) => ({ field: '_', message: m })) });
}

export const Uuid = z.string().uuid();
export const DateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.');
