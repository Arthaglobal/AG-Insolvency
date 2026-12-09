import { ChildProcess, spawn } from 'node:child_process';

/**
 * Keeps a Windows PC from going to sleep while a long job runs (the screen may still turn off),
 * the way a media player does: a hidden PowerShell asks Windows for "system required" until the job
 * ends or this API process exits. Changes no setting; closing the lid can still sleep a laptop.
 * Off with KEEP_AWAKE=off. Does nothing on other systems.
 */
export function keepAwake(reason: string): () => void {
  if (process.platform !== 'win32' || process.env.KEEP_AWAKE === 'off') return () => undefined;
  const script = [
    "$sig = '[DllImport(\"kernel32.dll\")] public static extern uint SetThreadExecutionState(uint esFlags);'",
    "$k = Add-Type -MemberDefinition $sig -Name Power -Namespace AgiKeepAwake -PassThru",
    `$parent = ${process.pid}`,
    // ES_CONTINUOUS | ES_SYSTEM_REQUIRED; re-asserted every 30 s; ends when the API process is gone.
    'while (Get-Process -Id $parent -ErrorAction SilentlyContinue) { [void]$k::SetThreadExecutionState([uint32]2147483649); Start-Sleep -Seconds 30 }',
  ].join('; ');
  let child: ChildProcess | null = null;
  try {
    child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script], { stdio: 'ignore', windowsHide: true });
    child.on('error', () => { child = null; });
    child.unref();
  } catch { child = null; }
  void reason;
  return () => { try { child?.kill(); } catch { /* already gone */ } child = null; };
}
