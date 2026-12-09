import { cognitoConfigured, devAuthEnabled, devQuickUsers } from '../lib/dev-auth';
import Home from './home';

export const dynamic = 'force-dynamic';

export default function Page() {
  return <Home devAuth={devAuthEnabled()} cognito={cognitoConfigured()} quick={devQuickUsers()} />;
}
