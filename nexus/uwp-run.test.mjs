// SPDX-License-Identifier: MIT
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {stageUwpLaunch} from './uwp-launch.mjs';
test('packaged UWP entry forwards runner arguments and persistent state with its supported CoreWindow renderer',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'uwp-run-'));
 try {
  const runner=path.join(root,'runner');
  fs.writeFileSync(runner,`#!/bin/sh
printf '%s\\n' "$1" "$STEAM_COMPAT_DATA_PATH" "$XODUS_BRIDGE_PORT" "$WINEDLLOVERRIDES" "$PROTON_USE_WINED3D" "$DXVK_CONFIG"
`,{mode:0o700});
  const env={...process.env,NEXUS_UWP_RUNNER:runner,STEAM_COMPAT_DATA_PATH:path.join(root,'persistent'),XODUS_BRIDGE_PORT:'1234',WINEDLLOVERRIDES:'example=n'};
  delete env.PROTON_USE_WINED3D; delete env.DXVK_CONFIG;
  const result=execFileSync('/bin/sh',[new URL('./uwp-run',import.meta.url).pathname,'Z:\\game.exe'],{env,encoding:'utf8'}).trim().split('\n');
  assert.equal(result[0],'Z:\\game.exe');assert.equal(result[1],env.STEAM_COMPAT_DATA_PATH);assert.equal(result[2],'1234');
  assert.equal(result[3],'xgameruntime=b;winhttp=b;libnghttp2=n;example=n');
  assert.equal(result[4],'0');
  assert.equal(result[5],'dxvk.enableDescriptorBuffer = False');
  env.PROTON_USE_WINED3D='1';
  env.DXVK_CONFIG='dxvk.enableDescriptorBuffer = True; dxvk.hud = fps';
  const explicit=execFileSync('/bin/sh',[new URL('./uwp-run',import.meta.url).pathname,'Z:\\game.exe'],{env,encoding:'utf8'}).trim().split('\n');
  assert.equal(explicit[4],'1');
  assert.equal(explicit[5],env.DXVK_CONFIG);
  assert.ok(!fs.existsSync(env.STEAM_COMPAT_DATA_PATH));
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('assembly stages the actual executable only for x86_64',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'uwp-stage-'));
 try {
  await stageUwpLaunch(root,'arm64');assert.deepEqual(fs.readdirSync(root),[]);
  await stageUwpLaunch(root,'x86_64');
  assert.equal(fs.readFileSync(path.join(root,'uwp-run'),'utf8'),fs.readFileSync(new URL('./uwp-run',import.meta.url),'utf8'));
  assert.equal(fs.statSync(path.join(root,'uwp-run')).mode & 0o111,0o111);
  await assert.rejects(stageUwpLaunch(root,'x86_64'));
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
