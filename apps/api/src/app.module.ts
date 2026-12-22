import { Controller, Get, Module } from '@nestjs/common';
import { AccessModule } from './access/access';
import { TeamModule } from './access/team';
import { LifecycleModule } from './cases/lifecycle';
import { AccountsModule } from './accounts/costs';
import { ProcessModule } from './process/process';
import { MailModule } from './mail/mail.module';
import { CorporateModule } from './corporate/corporate';
import { OperationsModule } from './operations/operations';
import { CaseLawModule } from './caselaw/caselaw';
import { PetitionsModule } from './petitions/petitions';
import { DirectorModule } from './advice/director';
import { DirectorsModule } from './directors/directors.module';
import { ApplicantModule } from './applicant/applicant';
import { ProjectModule } from './project/project';
import { AuditModule } from './audit/audit.controller';
import { AuthModule } from './auth/auth.guard';
import { MeController } from './auth/me.controller';
import { CalendarModule } from './calendar/calendar';
import { CasesModule } from './cases/cases';
import { CocModule } from './coc/voting';
import { DocumentsModule } from './documents/documents';
import { IbbiModule } from './ibbi/ibbi';
import { LawModule } from './law/law';
import { PrismaModule } from './prisma/prisma.service';

@Controller('health')
class HealthController {
  @Get()
  health() {
    return { status: 'ok', product: 'AG Insolvency' };
  }
}

/**
 * Package 01: M1 (case slice) and M2 (CoC register, meetings, notice, attendance, quorum, voting).
 * Next: M3 minutes, actions and hearing follow-up — see docs/reuse-map.md.
 */
@Module({
  imports: [PrismaModule, AuthModule, MailModule, CasesModule, AccessModule, TeamModule, LifecycleModule, AccountsModule, ProcessModule, CorporateModule, OperationsModule, CaseLawModule, PetitionsModule, DirectorModule, DirectorsModule, ApplicantModule, ProjectModule, CalendarModule, DocumentsModule, IbbiModule, AuditModule, CocModule, LawModule],
  controllers: [HealthController, MeController],
})
export class AppModule {}
