// SPDX-License-Identifier: MIT
import fs from 'node:fs/promises';
import path from 'node:path';
import {project,run,sha256} from './inputs.mjs';
export async function prepareDxvkCoreWindow(directory,pin,commit){
  for(const [file,expected]of Object.entries(pin.originalSources))
    if(sha256(await fs.readFile(path.join(directory,file)))!==expected)throw Error('Original DXVK CoreWindow source mismatch: '+file);
  run('git',['apply','--check',path.join(project,pin.file)],directory);
  run('git',['apply',path.join(project,pin.file)],directory);
  await verifyPreparedDxvkCoreWindow(directory,pin,commit);
}
export async function verifyPreparedDxvkCoreWindow(directory,pin,commit){
  if(run('git',['rev-parse','HEAD'],directory,{capture:true}).trim()!==commit)throw Error('Prepared DXVK checkout changed');
  const changed=run('git',['diff','--name-only','HEAD'],directory,{capture:true}).trim().split('\n').filter(Boolean).sort();
  if(changed.join(',')!==Object.keys(pin.expectedSources).sort().join(',')||run('git',['ls-files','--others','--exclude-standard'],directory,{capture:true}).trim())throw Error('Unexpected DXVK source changes');
  for(const [file,expected]of Object.entries(pin.expectedSources))
    if(sha256(await fs.readFile(path.join(directory,file)))!==expected)throw Error('Prepared DXVK CoreWindow source mismatch: '+file);
}
