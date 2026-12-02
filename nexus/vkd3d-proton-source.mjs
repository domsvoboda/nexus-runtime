// SPDX-License-Identifier: MIT
import fs from 'node:fs/promises';
import path from 'node:path';
import {project,run,sha256} from './inputs.mjs';

const sources = {
  vkd3dOpticalFlowRetry: 'libs/vkd3d/device.c',
  vkd3dSwapchain: 'libs/vkd3d/swapchain.c',
  vkd3dSwapchainNtdll: 'meson.build',
};
const vkd3dProtonSources = Object.values(sources);

export async function prepareVkd3dProton(directory, inputs) {
  for (const [name, file] of Object.entries(sources)) {
    const pin = inputs[name];
    if (sha256(await fs.readFile(path.join(directory, file))) !== pin.originalSha256)
      throw Error('Original VKD3D-Proton source mismatch: ' + file);
    const patch = path.join(project, pin.file);
    run('git', ['apply', '--check', patch], directory);
    run('git', ['apply', patch], directory);
  }
}

export async function verifyPreparedVkd3dProton(directory, inputs) {
  const changed = run('git', ['diff', '--name-only', '--ignore-submodules=all', 'HEAD'], directory, {capture: true}).trim().split('\n').sort();
  if (JSON.stringify(changed) !== JSON.stringify([...vkd3dProtonSources].sort()) ||
      run('git', ['ls-files', '--others', '--exclude-standard'], directory, {capture: true}).trim())
    throw Error('Unexpected VKD3D-Proton source changes');
  for (const [name, file] of Object.entries(sources))
    if (sha256(await fs.readFile(path.join(directory, file))) !== inputs[name].resultSha256)
      throw Error('Prepared VKD3D-Proton source mismatch: ' + file);
}
