import { Module } from '@nestjs/common';
import { DirectorComplianceController } from './compliance';
import { DirectorMarketingController } from './marketing';
import { DirectorNcltController } from './nclt';
import { DirectorNoticesController } from './notices';
import { DirectorRecordController } from './record';

/**
 * The suspended director's view (case study VRC, section 6.1; plan item pm-director-view): notices and
 * papers, NCLT listing and IAs, process compliance, marketing milestones and the director's own record.
 * Kept inside the insolvency case module so it moves to AGCSCM with it.
 */
@Module({ controllers: [DirectorNoticesController, DirectorNcltController, DirectorComplianceController, DirectorMarketingController, DirectorRecordController] })
export class DirectorsModule {}
