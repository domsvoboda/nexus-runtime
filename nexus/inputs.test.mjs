// SPDX-License-Identifier: MIT
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateInputs,verifyInputs,sourceEnvironment} from './inputs.mjs';
const {inputs}=await verifyInputs();
test('all SDK, auxiliary and shader inputs are immutable development sources',()=>{
    validateInputs(inputs);
    for(const mutate of [x=>x.status='release',x=>x.sdk=x.sdk.split('@')[0]+':latest',x=>x.sdkArm64=x.sdkArm64.split('@')[0]+':latest',x=>x.sdkArm64=x.sdk,x=>x.upstream.wine='latest',x=>delete x.modules.dxvk,x=>x.nghttp2.commit='main',x=>x.shader.file='../private.patch',x=>x.fex.commit='main',x=>x.fex.file='../private.patch',x=>x.fex.resultSha256='invalid',x=>x.compatibilitySources['../private.c']='0'.repeat(64)]){
        const copy=structuredClone(inputs);mutate(copy);assert.throws(()=>validateInputs(copy));
    }
});
test('source tools never inherit account, prefix or title configuration',()=>{
    const env=sourceEnvironment({PATH:'/usr/bin',CCACHE_DIR:'/cache',WINEPREFIX:'/real',WINEDLLPATH:'/old',XUSER_ACCOUNT:'private',XGAMERUNTIME_ACCOUNT:'private',XODUS_TOKEN:'private',NEXUS_PROFILE:'private',STEAM_COMPAT_DATA_PATH:'/real',SteamAppId:'123',LD_PRELOAD:'/foreign'});
    assert.deepEqual(env,{PATH:'/usr/bin',CCACHE_DIR:'/cache',GIT_TERMINAL_PROMPT:'0'});
});
test('allocator compatibility patch is bound to the exact graphics pin and files',()=>{
    for(const mutate of [x=>delete x.vkd3dAllocator,x=>x.vkd3dAllocator.commit='0'.repeat(40),x=>x.vkd3dAllocator.file='../private.patch',x=>delete x.vkd3dAllocator.originalSources['libs/vkd3d/command.c'],x=>x.vkd3dAllocator.expectedSources['extra.c']='0'.repeat(64)]){
        const copy=structuredClone(inputs);mutate(copy);assert.throws(()=>validateInputs(copy),/vkd3d-proton allocator/);
    }
});
test('occluded-present backport requires the exact source pin and swapchain checksums',()=>{
    for(const mutate of [x=>delete x.vkd3dOcclusion,x=>x.vkd3dOcclusion.commit=x.modules.dxvk,x=>x.vkd3dOcclusion.file=x.vkd3dAllocator.file,x=>delete x.vkd3dOcclusion.originalSources['libs/vkd3d/swapchain.c'],x=>x.vkd3dOcclusion.expectedSources['extra.c']='0'.repeat(64)]){
        const copy=structuredClone(inputs);mutate(copy);assert.throws(()=>validateInputs(copy),/vkd3d-proton occlusion/);
    }
});
