// SPDX-License-Identifier: MIT
import fs from 'node:fs/promises';
import path from 'node:path';
/** Host-side bridge entry, inventoried with the assembled native payload. */
export async function stageUwpLaunch(compatibilityDirectory,target) {
  if(target!=='x86_64')return;
  const entry=path.join(compatibilityDirectory,'uwp-run');
  await fs.copyFile(new URL('./uwp-run',import.meta.url),entry,fs.constants.COPYFILE_EXCL);
  await fs.chmod(entry,0o755);
}
