// SPDX-License-Identifier: MIT
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
test('native save dialog keeps progress and requires explicit replacement consent', () => {
  const run=spawnSync('python3',[fileURLToPath(new URL('./test_cloud_save_ui.py',import.meta.url))],{encoding:'utf8'});
  assert.equal(run.status,0,run.stdout+run.stderr);
});
