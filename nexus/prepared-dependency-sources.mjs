// SPDX-License-Identifier: MIT
import fs from 'node:fs/promises';
import path from 'node:path';
import {run,sha256} from './inputs.mjs';
import {verifyPreparedFex} from './fex-source.mjs';
import {verifyPreparedDxvkCoreWindow} from './dxvk-corewindow-source.mjs';
import {verifyPreparedVkd3dProton} from './vkd3d-proton-source.mjs';

async function verifyPreparedShader(directory,expectedSources){
  const changed=run('git',['diff','--name-only','-z','HEAD'],directory,{capture:true}).split('\0').filter(Boolean).sort();
  if(JSON.stringify(changed)!==JSON.stringify(Object.keys(expectedSources).sort())||
     run('git',['ls-files','--others','--exclude-standard'],directory,{capture:true}).trim())throw Error('Unexpected shader changes');
  for(const [file,expected]of Object.entries(expectedSources))
    if(sha256(await fs.readFile(path.join(directory,file)))!==expected)throw Error('Prepared shader source changed: '+file);
}

export function preparedDependencySources(inputs){
  return new Map([
    ['vkd3d',{
      verify:directory=>verifyPreparedShader(directory,inputs.shader.expectedSources),
    }],
    ['FEX',{
      verify:directory=>verifyPreparedFex(directory,inputs.fex),
    }],
    ['dxvk',{
      verify:directory=>verifyPreparedDxvkCoreWindow(directory,inputs.dxvkCoreWindow,inputs.modules.dxvk),
    }],
    ['vkd3d-proton',{
      verify:directory=>verifyPreparedVkd3dProton(directory,inputs),
    }],
  ]);
}
