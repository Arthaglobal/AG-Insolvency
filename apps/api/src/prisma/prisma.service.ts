import { Global, Injectable, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { appDatabaseUrl } from '../config/database-url';

export type Tx = Prisma.TransactionClient;

/** Interactive-transaction limits: generous, because a developer PC under load can take seconds per query. */
const TX_OPTS = { maxWait: 20_000, timeout: 120_000 };

/**
 * Connects as the application role (agi_app), which is subject to row-level security. Every read or
 * write of case content goes through withCases(), which tells the database which cases this
 * request may touch; rows of any other case are invisible to it (prisma/sql/protect.sql).
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super({ datasourceUrl: appDatabaseUrl() });
  }

  /** Connects, retrying for up to a minute: on a developer PC Docker may open the port a little after the container is up. */
  async onModuleInit() {
    const until = Date.now() + 60_000;
    for (;;) {
      try { await this.$connect(); return; } catch (e) {
        if (Date.now() > until) throw e;
        console.warn('Database not reachable yet; retrying in 3 s…');
        await new Promise((r) => setTimeout(r, 3_000));
      }
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  /** Runs fn in one transaction scoped to the given cases. */
  withCases<T>(caseIds: string[], fn: (tx: Tx) => Promise<T>): Promise<T> {
    const ids = `{${caseIds.join(',')}}`;
    return this.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('app.case_ids', ${ids}, true)`;
      return fn(tx);
    }, TX_OPTS);
  }

  /**
   * Runs fn in one transaction scoped to the given organisations: pre-admission matters and their
   * items of any other organisation are invisible (row-level security on org_id).
   */
  withOrgs<T>(orgIds: string[], fn: (tx: Tx) => Promise<T>): Promise<T> {
    const ids = `{${orgIds.join(',')}}`;
    return this.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('app.org_ids', ${ids}, true)`;
      return fn(tx);
    }, TX_OPTS);
  }

  /** One case: the usual form. */
  withCase<T>(caseId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.withCases([caseId], fn);
  }
}

@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
