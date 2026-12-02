// SPDX-License-Identifier: MIT
// Account-free execution of the packaged UWP entry and CoreWindow renderer.
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {sourceEnvironment} from '../inputs.mjs';
import {fileHash,treeHash} from '../ci/provenance.mjs';
const [runtimeArg,workArg]=process.argv.slice(2);
if(!runtimeArg||!workArg||process.argv.length!==4)throw Error('Usage: run-uwp-corewindow.mjs RUNTIME_ROOT NEW_WORK');
const runtime=await fs.realpath(runtimeArg),work=path.resolve(workArg),source=fileURLToPath(new URL('./uwp-corewindow-probe.c',import.meta.url));
const before=await treeHash(runtime);
await fs.mkdir(work,{recursive:false,mode:0o700});
const runner=path.join(work,'prepared-runner'),compat=path.join(work,'compat'),steam=path.join(work,'steam');
await fs.mkdir(compat);await fs.mkdir(steam);

const quote=value=>"'"+value.replaceAll("'","'\\''")+"'";
await fs.writeFile(runner,'#!/bin/sh\nexec python3 '+quote(path.join(runtime,'proton'))+' run "$@"\n',{mode:0o700,flag:'wx'});
const entry=path.join(runtime,'files/share/xodus-nexus/compat/uwp-run');
const env={...sourceEnvironment(),NEXUS_UWP_RUNNER:runner,STEAM_COMPAT_DATA_PATH:compat,STEAM_COMPAT_CLIENT_INSTALL_PATH:steam,
 PYTHONDONTWRITEBYTECODE:'1',UMU_ID:'nexus-uwp-corewindow-probe',UMU_USE_STEAM:'0',SteamAppId:'0',SteamGameId:'0',WINEDEBUG:'-all',XODUS_LOG:'off',
 LD_LIBRARY_PATH:[runtime+'/files/lib/x86_64-linux-gnu',runtime+'/files/lib/i386-linux-gnu',runtime+'/files/lib'].join(':')};
const checks=[];
let processPassed=true;
for(const bits of [64,32])for(const composition of [false,true]) {
  const name=(composition?'composition':'corewindow')+'-'+bits;
  const executable=path.join(work,name+'.exe');
  execFileSync(bits===64?'x86_64-w64-mingw32-gcc':'i686-w64-mingw32-gcc',[
    '-O2','-Wall','-Wextra','-Werror',...(composition?['-DCOMPOSITION']:[]),source,'-o',executable,
    '-ld3d11','-ldxgi','-ldxguid','-luuid','-lruntimeobject']);
  let result;
  try{result=spawnSync(entry,['Z:'+executable.replaceAll('/','\\')],{env,cwd:work,encoding:'utf8',timeout:90000,maxBuffer:1024*1024});}
  finally{spawnSync(runtime+'/files/bin/wineserver',['-k'],{env:{...env,WINEPREFIX:compat+'/pfx'},timeout:10000,stdio:'ignore'});}
  const output=(result.stdout??'')+(result.stderr??'');
  await fs.writeFile(path.join(work,name+'.log'),output,{flag:'wx'});
  const markers=output.split(/\r?\n/).filter(line=>/^(COREWINDOW|COMPOSITION)_/.test(line));
  const passed=result.status===0&&!result.error&&markers.includes((composition?'COMPOSITION':'COREWINDOW')+'_RESULT PASS');
  checks.push({name,passed,exeSha256:await fileHash(executable),checks:markers});
  processPassed&&=passed;
}
const runtimeUnchanged=await treeHash(runtime)===before;
const passed=runtimeUnchanged&&processPassed;
await fs.writeFile(work+'/results.json',JSON.stringify({schema:1,passed,runtimeUnchanged,treeSha256:before,entrySha256:await fileHash(entry),sourceSha256:await fileHash(source),checks},null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({passed,runtimeUnchanged,checks}));
if(!passed)process.exitCode=1;
