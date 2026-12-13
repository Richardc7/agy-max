import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, utimesSync, symlinkSync, accessSync, constants, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { EventEmitter } from 'node:events';
import { pathToFileURL } from 'node:url';
import { readLaunchContributions, removeLaunchContribution, writeLaunchContribution } from '../lib/launch-env.mjs';
import vm from 'node:vm';
import {
  injectDebugArg,
  removeDebugArg,
  patchDesktopEntry,
  unpatchDesktopEntry,
  buildWindowsPrelaunchArgs,
  renderWindowsPrelaunchScript,
  readWindowsAppUserModelId,
  configureLaunchers,
  restoreLaunchers,
  resolveAntigravityExecutable,
  manualLaunchCommand,
  clearAutoRelaunchAttempt,
  hasCustomLauncher,
  maybePromptPostUpdateRelaunch,
  readPostUpdateMode,
  shouldPromptPostUpdate,
  scheduleRelaunchWithDebugPort,
  isRemoteSshEnvironment,
  resolveLocalFilePath,
  resolveVerifiedLocalFilePath,
  isWindowsRunnableFile,
  openLocalFile,
  copyLocalFile,
  readLocalFileForAttach,
  parseFileUriAnchor,
  resolveExternalEditor,
  openInExternalEditor
} from '../lib/launcher.mjs';
import { startSidecarWebUi, renderAuxPaneHtml } from '../lib/sidecar-ui.mjs';

test('injectDebugArg and removeDebugArg preserve user arguments and avoid duplicates', () => {
  assert.equal(injectDebugArg(''), '--remote-debugging-port=0');
  assert.equal(injectDebugArg('--wsl-distro=Ubuntu'), '--wsl-distro=Ubuntu --remote-debugging-port=0');
  assert.equal(injectDebugArg('--remote-debugging-port=9222'), '--remote-debugging-port=9222');
  assert.equal(removeDebugArg('--remote-debugging-port=0'), '');
  assert.equal(removeDebugArg('--wsl-distro=Ubuntu --remote-debugging-port=0 --flag'), '--wsl-distro=Ubuntu --flag');
  assert.equal(removeDebugArg('--remote-debugging-port=9222'), '--remote-debugging-port=9222');
});

test('Linux desktop launcher override patches and restores cleanly in sandbox', () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-launcher-linux-'));
  try {
    const home = join(root, 'home'), dataDir = join(root, 'data'), sysApps = join(root, 'sys-apps');
    mkdirSync(sysApps, { recursive: true });
    writeFileSync(join(sysApps, 'antigravity.desktop'), '[Desktop Entry]\nName=Antigravity\nExec=/opt/Antigravity/antigravity %U\nType=Application\n');
    const created = configureLaunchers({ home, dataDir, platform: 'linux', sandbox: true, systemApplicationsDir: sysApps });
    const userFile = join(home, '.local', 'share', 'applications', 'antigravity.desktop');
    assert.equal(created.updated.length, 1);
    assert.equal(created.macApp, undefined);
    assert.equal(created.iconConfigured, undefined);
    assert.equal(existsSync(join(home, 'Applications', 'Antigravity (Max).app')), false);
    assert.match(readFileSync(userFile, 'utf8'), /Exec=\/opt\/Antigravity\/antigravity --remote-debugging-port=0 %U/);

    const restored = restoreLaunchers({ home, dataDir, platform: 'linux', sandbox: true });
    assert.equal(restored.restored.length, 1);
    assert.equal(existsSync(userFile), false);

    mkdirSync(join(home, '.local', 'share', 'applications'), { recursive: true });
    writeFileSync(userFile, '[Desktop Entry]\nExec="/opt/Antigravity App/antigravity" --ozone-platform=wayland %U\n');
    configureLaunchers({ home, dataDir, platform: 'linux', sandbox: true });
    assert.match(readFileSync(userFile, 'utf8'), /Exec="\/opt\/Antigravity App\/antigravity" --remote-debugging-port=0 --ozone-platform=wayland %U/);
    restoreLaunchers({ home, dataDir, platform: 'linux', sandbox: true });
    assert.equal(readFileSync(userFile, 'utf8'), '[Desktop Entry]\nExec="/opt/Antigravity App/antigravity" --ozone-platform=wayland %U\n');
    assert.equal(patchDesktopEntry('[Desktop Entry]\nExec=/usr/bin/firefox %u\n').changed, false);
    assert.equal(unpatchDesktopEntry('[Desktop Entry]\nExec=/usr/bin/firefox %u\n').changed, false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('macOS configureLaunchers creates no duplicate Antigravity (Max).app icon and cleans up legacy wrapper apps safely', () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-launcher-mac-pure-'));
  try {
    const home = join(root, 'home'), dataDir = join(root, 'data');
    const appDir = join(home, 'Applications', 'Antigravity (Max).app');
    const stockApp = join(home, 'Applications', 'Antigravity.app');
    mkdirSync(join(stockApp, 'Contents', 'MacOS'), { recursive: true });

    const fresh = configureLaunchers({ home, dataDir, platform: 'darwin', sandbox: true });
    assert.deepEqual(fresh, { updated: [], macApp: null, iconConfigured: false });
    assert.equal(existsSync(appDir), false);
    assert.equal(existsSync(stockApp), true);

    // Legacy installation with ~/Applications/Antigravity (Max).app and launcher-state.json is cleaned up on upgrade
    mkdirSync(join(appDir, 'Contents', 'MacOS'), { recursive: true });
    writeFileSync(join(appDir, 'Contents', 'MacOS', 'launcher'), '#!/bin/sh\n');
    mkdirSync(dataDir, { recursive: true });
    writeFileSync(join(dataDir, 'launcher-state.json'), JSON.stringify({ shortcuts: [], desktopEntries: [], macApps: [appDir] }));

    const upgraded = configureLaunchers({ home, dataDir, platform: 'darwin', sandbox: true });
    assert.deepEqual(upgraded, { updated: [], macApp: null, iconConfigured: false });
    assert.equal(existsSync(appDir), false, 'legacy second icon bundle must be removed automatically');
    assert.equal(existsSync(stockApp), true, 'stock Antigravity.app must remain untouched');
    assert.equal(existsSync(join(dataDir, 'launcher-state.json')), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('Windows .lnk shortcuts targeting Antigravity.exe are updated and restored without touching unrelated shortcuts', { skip: process.platform !== 'win32' }, () => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'agy-launcher-win-')));
  try {
    const home = join(root, 'home'), dataDir = join(root, 'data');
    const desktop = join(home, 'Desktop');
    mkdirSync(desktop, { recursive: true });
    mkdirSync(join(root, 'resources', 'app'), { recursive: true });
    writeFileSync(join(root, 'resources', 'app', 'product.json'), JSON.stringify({ win32AppUserModelId: 'com.google.antigravity' }));
    const fakeAgy = join(root, 'Antigravity.exe'), fakeOther = join(root, 'Other.exe');
    writeFileSync(fakeAgy, ''); writeFileSync(fakeOther, '');
    const agyLnk = join(desktop, 'Antigravity.lnk'), otherLnk = join(desktop, 'Other.lnk');
    spawnSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      `$ws = New-Object -ComObject WScript.Shell; $s1 = $ws.CreateShortcut($env:L1); $s1.TargetPath = $env:T1; $s1.Arguments = '--wsl-distro=Ubuntu'; $s1.Save(); $s2 = $ws.CreateShortcut($env:L2); $s2.TargetPath = $env:T2; $s2.Save()`
    ], { env: { ...process.env, L1: agyLnk, T1: fakeAgy, L2: otherLnk, T2: fakeOther }, windowsHide: true });

    const configured = configureLaunchers({ home, dataDir, platform: 'win32', sandbox: true });
    assert.deepEqual(configured.updated, [agyLnk]);
    const prelaunchJs = join(dataDir, 'win-prelaunch.js');
    assert.equal(existsSync(prelaunchJs), true);
    const readLnk = lnk => JSON.parse(spawnSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      `$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:L); ConvertTo-Json -Compress @{ target = [string]$s.TargetPath; args = [string]$s.Arguments; icon = [string]$s.IconLocation }`
    ], { env: { ...process.env, L: lnk }, encoding: 'utf8', windowsHide: true }).stdout.trim());
    const agyAfter = readLnk(agyLnk);
    assert.match(agyAfter.target, /\\wscript\.exe$/i);
    assert.equal(agyAfter.args, buildWindowsPrelaunchArgs(prelaunchJs, fakeAgy, '--wsl-distro=Ubuntu --remote-debugging-port=0'));
    assert.equal(agyAfter.icon, `${fakeAgy},0`);
    assert.equal(readLnk(otherLnk).args, '');

    const second = configureLaunchers({ home, dataDir, platform: 'win32', sandbox: true });
    assert.deepEqual(second.updated, []);

    const restored = restoreLaunchers({ home, dataDir, platform: 'win32', sandbox: true });
    assert.deepEqual(restored.restored, [agyLnk]);
    const agyRestored = readLnk(agyLnk);
    assert.equal(agyRestored.target.toLowerCase(), fakeAgy.toLowerCase());
    assert.equal(agyRestored.args, '--wsl-distro=Ubuntu');
    assert.equal(existsSync(prelaunchJs), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('executable discovery, post-update prompt guards, and relaunch scheduling prevent loops', () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-relaunch-'));
  try {
    const appRoot = join(root, 'Programs', 'antigravity');
    const binDir = join(appRoot, 'resources', 'bin');
    mkdirSync(binDir, { recursive: true });
    const exe = join(appRoot, 'Antigravity.exe'), lsExe = join(binDir, 'language_server.exe');
    writeFileSync(exe, ''); writeFileSync(lsExe, '');
    assert.equal(resolveAntigravityExecutable({ platform: 'win32', env: { ANTIGRAVITY_AGENTAPI_EXE: lsExe }, home: root, execPath: '' }), exe);
    assert.equal(resolveAntigravityExecutable({ platform: 'win32', env: {}, home: root, execPath: exe }), exe);
    assert.equal(manualLaunchCommand({ platform: 'win32', env: {}, home: root, dataDir: join(root, 'data'), execPath: exe }), `& '${exe.replace(/'/g, "''")}' --remote-debugging-port=0`);

    const installDir = join(root, 'installed'), dataDir = join(root, 'data');
    mkdirSync(installDir, { recursive: true }); mkdirSync(dataDir, { recursive: true });
    const receipt = join(installDir, '.agy-install.json');
    writeFileSync(receipt, '{}');
    const now = Date.now();
    assert.equal(shouldPromptPostUpdate({ dataDir, installDir, env: {}, now }).reason, 'non-interactive');
    assert.equal(shouldPromptPostUpdate({ dataDir, installDir, env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:5000', ELECTRON_OZONE_PLATFORM_HINT: 'headless' }, now }).reason, 'non-interactive');
    assert.equal(shouldPromptPostUpdate({ dataDir, installDir, env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:5000' }, now }).reason, 'fresh-install');

    const oldDate = new Date(now - 5 * 60 * 1000);
    utimesSync(receipt, oldDate, oldDate);
    assert.equal(shouldPromptPostUpdate({ dataDir, installDir, env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:5000' }, now }).prompt, true);

    const spawned = [];
    const res = scheduleRelaunchWithDebugPort({
      dataDir,
      home: root,
      platform: 'win32',
      env: { ANTIGRAVITY_AGENTAPI_EXE: lsExe, ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:5000', ELECTRON_RUN_AS_NODE: '1' },
      spawnProcess(cmd, args, opts) { spawned.push({ cmd, args, opts }); return { unref() {} }; }
    });
    assert.equal(res.scheduled, true);
    assert.equal(spawned.length, 1);
    assert.equal(spawned[0].opts.env.ELECTRON_RUN_AS_NODE, undefined);
    assert.equal(spawned[0].opts.env.AGY_RELAUNCH_TARGET, exe);
    assert.match(spawned[0].opts.env.AGY_RELAUNCH_SCRIPT, /relaunch-antigravity-[a-f0-9-]+\.ps1$/i);
    assert.ok(existsSync(spawned[0].opts.env.AGY_RELAUNCH_SCRIPT));
    assert.equal(spawned[0].opts.detached, undefined);
    assert.ok(spawned[0].args.includes('-EncodedCommand'));
    const encodedIdx = spawned[0].args.indexOf('-EncodedCommand');
    const decodedLauncher = Buffer.from(spawned[0].args[encodedIdx + 1], 'base64').toString('utf16le');
    assert.ok(decodedLauncher.includes('FindWindowSW'));
    assert.ok(decodedLauncher.includes('ShellExecute'));
    assert.ok(decodedLauncher.includes('CreateProcessW'));
    const psBody = readFileSync(spawned[0].opts.env.AGY_RELAUNCH_SCRIPT, 'utf8');
    assert.ok(psBody.includes('Start-Sleep -Milliseconds 350'));
    assert.ok(psBody.includes('--remote-debugging-port=0'));
    assert.ok(psBody.includes('Remove-Item -LiteralPath $PSCommandPath'));
    assert.equal(shouldPromptPostUpdate({ dataDir, installDir, env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:5000' }, now: now + 1000 }).prompt, false);
    assert.equal(shouldPromptPostUpdate({ dataDir, installDir, env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:6000' }, now: now + 1000 }).reason, 'cooldown');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('PowerShell commands keep paths with curly apostrophes inside their quotes', () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-ps-quote-'));
  try {
    const appRoot = join(root, 'O\u2019Brien', 'Programs', 'antigravity');
    mkdirSync(join(appRoot, 'resources', 'bin'), { recursive: true });
    const exe = join(appRoot, 'Antigravity.exe');
    writeFileSync(exe, '');
    const command = manualLaunchCommand({ platform: 'win32', env: {}, home: root, dataDir: join(root, 'data'), execPath: exe });
    assert.equal(command, `& '${exe.replace(/\u2019/g, '\u2019\u2019')}' --remote-debugging-port=0`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('postUpdateMode supports silent suppression, zero-popup auto relaunch, and cancellable prompt dialogs', () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-post-update-mode-'));
  try {
    const appRoot = join(root, 'Programs', 'antigravity');
    const binDir = join(appRoot, 'resources', 'bin');
    mkdirSync(binDir, { recursive: true });
    const exe = join(appRoot, 'Antigravity.exe');
    const lsExe = join(binDir, 'language_server.exe');
    writeFileSync(exe, '');
    writeFileSync(lsExe, '');

    const installDir = join(root, 'installed');
    const dataDir = join(root, 'data');
    mkdirSync(installDir, { recursive: true });
    mkdirSync(dataDir, { recursive: true });
    const receipt = join(installDir, '.agy-install.json');
    writeFileSync(receipt, '{}');
    const oldDate = new Date(Date.now() - 10 * 60 * 1000);
    utimesSync(receipt, oldDate, oldDate);

    // 1. silent mode suppresses prompt completely
    writeFileSync(join(dataDir, 'launcher-config.json'), JSON.stringify({ postUpdateMode: 'silent' }));
    assert.equal(readPostUpdateMode(dataDir), 'silent');
    assert.equal(shouldPromptPostUpdate({ dataDir, installDir, env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:5001' } }).reason, 'suppressed-by-config');
    const silentRes = maybePromptPostUpdateRelaunch({
      dataDir,
      installDir,
      platform: 'win32',
      home: root,
      env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:5001', ANTIGRAVITY_AGENTAPI_EXE: lsExe }
    });
    assert.equal(silentRes.prompted, false);
    assert.equal(silentRes.reason, 'suppressed-by-config');

    // 2. auto mode triggers relaunch once per host binary signature without spawning any modal popup
    writeFileSync(join(dataDir, 'launcher-config.json'), JSON.stringify({ postUpdateMode: 'auto' }));
    let relaunchCalls = 0;
    let spawnCalls = 0;
    const autoRes = maybePromptPostUpdateRelaunch({
      dataDir,
      installDir,
      platform: 'win32',
      home: root,
      now: Date.now() + 20 * 60 * 1000,
      env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:5002', ANTIGRAVITY_AGENTAPI_EXE: lsExe },
      relaunch() { relaunchCalls++; return { scheduled: true }; },
      spawnProcess() { spawnCalls++; return { on() {}, kill() {}, unref() {} }; }
    });
    assert.equal(autoRes.prompted, false);
    assert.equal(autoRes.autoRelaunched, true);
    assert.equal(relaunchCalls, 1);
    assert.equal(spawnCalls, 0);

    // Second auto attempt after cooldown for the SAME binary signature must NOT loop
    const autoRepeat = maybePromptPostUpdateRelaunch({
      dataDir,
      installDir,
      platform: 'win32',
      home: root,
      now: Date.now() + 40 * 60 * 1000,
      env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:5002b', ANTIGRAVITY_AGENTAPI_EXE: lsExe },
      relaunch() { relaunchCalls++; return { scheduled: true }; },
      spawnProcess() { spawnCalls++; return { on() {}, kill() {}, unref() {} }; }
    });
    assert.equal(autoRepeat.autoRelaunched, false);
    assert.equal(autoRepeat.reason, 'auto-relaunch-already-attempted');
    assert.equal(relaunchCalls, 1);

    // Clearing the attempt after a healthy CDP session allows future auto relaunch
    clearAutoRelaunchAttempt(dataDir);
    const autoAfterHealthy = maybePromptPostUpdateRelaunch({
      dataDir,
      installDir,
      platform: 'win32',
      home: root,
      now: Date.now() + 60 * 60 * 1000,
      env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:5002c', ANTIGRAVITY_AGENTAPI_EXE: lsExe },
      relaunch() { relaunchCalls++; return { scheduled: true }; },
      spawnProcess() { spawnCalls++; return { on() {}, kill() {}, unref() {} }; }
    });
    assert.equal(autoAfterHealthy.autoRelaunched, true);
    assert.equal(relaunchCalls, 2);

    // WSL ignores Linux customLauncher in hasCustomLauncher()
    const linuxBin = join(root, 'custom-bin.sh');
    writeFileSync(linuxBin, '#!/bin/sh\n');
    writeFileSync(join(dataDir, 'launcher-config.json'), JSON.stringify({ customLauncher: { command: linuxBin, args: [] }, postUpdateMode: 'prompt' }));
    assert.equal(hasCustomLauncher(dataDir, { platform: 'linux', wsl: true }), false);

    // 3. default prompt mode returns a cancel() handle that kills the dialog and suppresses exit-code relaunch
    let killed = false;
    let exitHandler = null;
    const promptRes = maybePromptPostUpdateRelaunch({
      dataDir,
      installDir,
      platform: 'win32',
      home: root,
      now: Date.now() + 85 * 60 * 1000,
      env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:5003', ANTIGRAVITY_AGENTAPI_EXE: lsExe },
      relaunch() { relaunchCalls++; return { scheduled: true }; },
      spawnProcess() {
        spawnCalls++;
        return {
          on(ev, fn) { if (ev === 'exit') exitHandler = fn; },
          kill() { killed = true; },
          unref() {}
        };
      }
    });
    assert.equal(promptRes.prompted, true);
    assert.equal(typeof promptRes.cancel, 'function');
    assert.equal(spawnCalls, 1);
    promptRes.cancel();
    assert.equal(killed, true);
    exitHandler?.(10);
    assert.equal(relaunchCalls, 2, 'Canceled prompt must not relaunch on exit');

    // 4. a dialog that fails to start (e.g. no powershell.exe under WSL) must not crash the sidecar
    let dialog = null;
    const failedRes = maybePromptPostUpdateRelaunch({
      dataDir,
      installDir,
      platform: 'win32',
      home: root,
      now: Date.now() + 200 * 60 * 1000,
      env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:5004', ANTIGRAVITY_AGENTAPI_EXE: lsExe },
      relaunch() { relaunchCalls++; return { scheduled: true }; },
      spawnProcess() {
        dialog = Object.assign(new EventEmitter(), { kill() {}, unref() {} });
        return dialog;
      }
    });
    assert.equal(failedRes.prompted, true);
    assert.doesNotThrow(() => dialog.emit('error', new Error('spawn powershell.exe ENOENT')));
    dialog.emit('exit', 10);
    assert.equal(relaunchCalls, 2, 'a dialog that never opened must not relaunch');

    // 5. defaultMode: 'silent' (sidecar default) suppresses OS popups when launcher-config.json omits postUpdateMode,
    // and inspectHost prevents popping up or relaunching after Antigravity has already exited.
    rmSync(join(dataDir, 'launcher-config.json'));
    const defaultSilent = maybePromptPostUpdateRelaunch({
      dataDir,
      installDir,
      platform: 'win32',
      home: root,
      defaultMode: 'silent',
      now: Date.now() + 300 * 60 * 1000,
      env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:5005', ANTIGRAVITY_AGENTAPI_EXE: lsExe },
      spawnProcess() { spawnCalls++; return { on() {}, kill() {}, unref() {} }; }
    });
    assert.equal(defaultSilent.prompted, false);
    assert.equal(defaultSilent.reason, 'suppressed-by-config');

    writeFileSync(join(dataDir, 'launcher-config.json'), JSON.stringify({ postUpdateMode: 'prompt' }));
    const exitedHost = maybePromptPostUpdateRelaunch({
      dataDir,
      installDir,
      platform: 'win32',
      home: root,
      defaultMode: 'silent',
      inspectHost: () => null,
      now: Date.now() + 320 * 60 * 1000,
      env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:5006', ANTIGRAVITY_AGENTAPI_EXE: lsExe },
      spawnProcess() { spawnCalls++; return { on() {}, kill() {}, unref() {} }; }
    });
    assert.equal(exitedHost.prompted, false);
    assert.equal(exitedHost.reason, 'host-not-running');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('macOS relaunch script waits for ancestor Antigravity process without pgrep -f and passes debug port', () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-relaunch-mac-'));
  try {
    const appBundle = join(root, 'Antigravity.app');
    const binDir = join(appBundle, 'Contents', 'Resources', 'bin');
    mkdirSync(binDir, { recursive: true });
    const lsExe = join(binDir, 'language_server');
    writeFileSync(lsExe, '');

    const spawned = [];
    const res = scheduleRelaunchWithDebugPort({
      dataDir: join(root, 'data'),
      home: root,
      platform: 'darwin',
      env: { ANTIGRAVITY_AGENTAPI_EXE: lsExe, ELECTRON_RUN_AS_NODE: '1' },
      spawnProcess(cmd, args, opts) { spawned.push({ cmd, args, opts }); return { unref() {} }; }
    });

    assert.equal(res.scheduled, true);
    assert.equal(res.target, appBundle);
    assert.equal(spawned.length, 1);
    assert.equal(spawned[0].cmd, 'sh');
    assert.equal(spawned[0].args[0], '-c');
    assert.equal(spawned[0].opts.detached, true);
    assert.equal(spawned[0].opts.env.ELECTRON_RUN_AS_NODE, undefined);
    assert.equal(spawned[0].opts.env.AGY_RELAUNCH_TARGET, appBundle);

    const script = spawned[0].args[1];
    assert.ok(script.includes("trap '' HUP TERM"));
    assert.ok(script.includes('/bin/ps -axww -o args='));
    assert.ok(script.includes(') </dev/null >/dev/null 2>&1 &'));
    assert.ok(!script.includes('pgrep -f'));
    assert.ok(script.includes('/usr/bin/open -n -a "$target" "$@" --args'));
    assert.ok(script.includes("'--remote-debugging-port=0'"));
    assert.ok(!script.includes('--remote-debugging-port=0 >/dev/null 2>&1 &'));

    if (process.platform !== 'win32') {
      const check = spawnSync('sh', ['-n', '-c', script], { encoding: 'utf8' });
      assert.equal(check.status, 0, check.stderr);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('Linux relaunch script protects against HUP/TERM and matches executable via ps/awk without pgrep -f', () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-relaunch-linux-'));
  try {
    const exe = join(root, 'antigravity');
    writeFileSync(exe, '');
    const spawned = [];
    const res = scheduleRelaunchWithDebugPort({
      dataDir: join(root, 'data'),
      home: root,
      platform: 'linux',
      env: { APPIMAGE: exe, ELECTRON_RUN_AS_NODE: '1' },
      spawnProcess(cmd, args, opts) { spawned.push({ cmd, args, opts }); return { unref() {} }; }
    });
    assert.equal(res.scheduled, true);
    assert.equal(res.target, exe);
    const script = spawned[0].args[1];
    assert.ok(script.includes("trap '' HUP TERM"));
    assert.ok(script.includes('ps -eo args='));
    assert.ok(script.includes(') </dev/null >/dev/null 2>&1 &'));
    assert.ok(!script.includes('pgrep -f'));
    assert.ok(script.includes('--remote-debugging-port=0'));
    if (process.platform !== 'win32') {
      const check = spawnSync('sh', ['-n', '-c', script], { encoding: 'utf8' });
      assert.equal(check.status, 0, check.stderr);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('Sidecar Aux Pane Web UI serves post-update prompt copy, enforces token auth, and triggers relaunch', async () => {
  const freePort = await new Promise((resolve, reject) => {
    const s = createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
  let relaunched = 0, checked = 0, installedVer = '';
  const close = await startSidecarWebUi({
    port: freePort,
    token: 'secret-token',
    version: '2.13.0',
    getStatus: async () => ({
      healthy: false,
      compatibilityError: 'Antigravity compatibility: um (missing)',
      clientVersion: '2.34.0',
      connected: true,
      enabled: true,
      language: 'zh-CN'
    }),
    onRelaunch: async () => { relaunched++; return { scheduled: true }; },
    onCheckUpdate: async () => { checked++; return { status: 'available', version: '2.13.1', canInstall: true, releaseUrl: 'https://github.com/wangbingnan136/agy-max/releases/tag/v2.13.1' }; },
    onInstallUpdate: async ({ version }) => { installedVer = version; return { status: 'preparing', version }; },
    onUpdateStatus: async () => ({ status: installedVer ? 'installing' : 'idle', version: installedVer })
  });
  try {
    const html = renderAuxPaneHtml({ version: '2.13.0', language: 'zh-CN' });
    assert.ok(html.includes('需要重启 Antigravity 以启用 Antigravity Max 插件'));
    assert.ok(html.includes('复制启动命令'));
    assert.ok(html.includes('检查插件更新'));
    assert.ok(html.includes('复制诊断信息'));
    assert.ok(html.includes('id="toggle-enabled-btn"'));
    assert.ok(html.includes('开启总开关'));
    assert.equal(html.includes('id="mac-dock-hint"'), false);
    assert.equal(html.includes('拖入 Dock 栏替换原 Antigravity 图标'), false);
    assert.ok(html.includes('[hidden] { display: none !important; }'));
    assert.equal(html.includes('\u00b7'), false);
    const inlineScript = html.match(/<script>\s*([\s\S]*?)<\/script>/)?.[1];
    assert.ok(inlineScript);
    new Function(inlineScript);

    const unauth = await fetch(`http://127.0.0.1:${freePort}/api/status`);
    assert.equal(unauth.status, 401);

    const statusRes = await fetch(`http://127.0.0.1:${freePort}/api/status?token=secret-token`);
    assert.equal(statusRes.status, 200);
    const statusJson = await statusRes.json();
    assert.equal(statusJson.healthy, false);
    assert.equal(statusJson.version, '2.13.0');
    assert.equal(statusJson.compatibilityError, 'Antigravity compatibility: um (missing)');
    assert.equal(statusJson.clientVersion, '2.34.0');

    const badPost = await fetch(`http://127.0.0.1:${freePort}/api/relaunch`, { method: 'POST' });
    assert.equal(badPost.status, 401);
    assert.equal(relaunched, 0);

    const okPost = await fetch(`http://127.0.0.1:${freePort}/api/relaunch`, {
      method: 'POST',
      headers: { 'x-sidecar-token': 'secret-token' }
    });
    assert.equal(okPost.status, 200);
    assert.equal(relaunched, 1);

    assert.equal((await fetch(`http://127.0.0.1:${freePort}/api/update/check`, { method: 'POST' })).status, 401);
    assert.equal((await fetch(`http://127.0.0.1:${freePort}/api/update/install`, { method: 'POST' })).status, 401);
    assert.equal((await fetch(`http://127.0.0.1:${freePort}/api/update/status`)).status, 401);

    const checkRes = await fetch(`http://127.0.0.1:${freePort}/api/update/check`, {
      method: 'POST',
      headers: { 'x-sidecar-token': 'secret-token', 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(checkRes.status, 200);
    assert.equal((await checkRes.json()).version, '2.13.1');
    assert.equal(checked, 1);

    const installRes = await fetch(`http://127.0.0.1:${freePort}/api/update/install`, {
      method: 'POST',
      headers: { 'x-sidecar-token': 'secret-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: '2.13.1' })
    });
    assert.equal(installRes.status, 200);
    assert.equal(installedVer, '2.13.1');

    const updStatusRes = await fetch(`http://127.0.0.1:${freePort}/api/update/status?token=secret-token`);
    assert.equal(updStatusRes.status, 200);
    assert.equal((await updStatusRes.json()).status, 'installing');
  } finally {
    await close();
  }
});

test('resolveLocalFilePath and resolveVerifiedLocalFilePath verify non-global IPs via DNS without domain suffix hardcoding', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-file-uri-'));
  try {
    const file = join(dir, 'sample #1.md');
    writeFileSync(file, 'hello', 'utf8');
    const fileUri = `${pathToFileURL(file).href}#L10-L20`;
    assert.equal(resolveLocalFilePath(fileUri), file);
    // Unescaped '#' in directory/file names (e.g. project-C#/app.exe) must not be truncated as URL hash
    const hashDir = join(dir, 'project-C#');
    mkdirSync(hashDir);
    const hashFile = join(hashDir, 'app.exe');
    writeFileSync(hashFile, 'bin', 'utf8');
    const rawHashUri = pathToFileURL(hashFile).href.replaceAll('%23', '#');
    assert.equal(resolveLocalFilePath(rawHashUri), hashFile);
    assert.equal(resolveLocalFilePath(`${rawHashUri}#L10-L20`), hashFile);
    // Antigravity URI serializer encodes '/' and second '#' inside the fragment as %2F and %23
    const fragStart = rawHashUri.indexOf('#');
    const encodedFragUri = `${rawHashUri.slice(0, fragStart + 1)}${rawHashUri.slice(fragStart + 1).replaceAll('/', '%2F')}`;
    assert.equal(resolveLocalFilePath(encodedFragUri), hashFile);
    assert.equal(resolveLocalFilePath(`${encodedFragUri}%23L10-L20`), hashFile);
    const readmeInHashDir = join(hashDir, 'README.md');
    writeFileSync(readmeInHashDir, '# hi', 'utf8');
    const rawReadmeUri = pathToFileURL(readmeInHashDir).href.replaceAll('%23', '#');
    assert.equal(resolveLocalFilePath(`${rawReadmeUri}#installation`), readmeInHashDir);
    const readmeFragStart = rawReadmeUri.indexOf('#');
    const encodedReadmeUri = `${rawReadmeUri.slice(0, readmeFragStart + 1)}${rawReadmeUri.slice(readmeFragStart + 1).replaceAll('/', '%2F')}%23installation`;
    assert.equal(resolveLocalFilePath(encodedReadmeUri), readmeInHashDir);
    assert.throws(() => resolveLocalFilePath('https://example.com/a.md'), /仅支持本地文件链接/);
    assert.throws(() => resolveLocalFilePath('file://evil.example/share/a.md'), /仅支持本机或局域网文件路径/);
    assert.throws(() => resolveLocalFilePath('file://8.8.8.8/share/a.md', { platform: 'win32' }), /仅支持本机或局域网文件路径/);
    assert.throws(() => resolveLocalFilePath('file://192.168.1.10/share/a.md', { platform: 'darwin' }), /仅支持本机或局域网文件路径/);
    assert.equal(resolveLocalFilePath('file://192.168.1.10/share/%E4%BA%AE%E5%BA%A6%20%E5%AF%B9%E6%AF%94%E5%BA%A6.png', { platform: 'win32' }), '\\\\192.168.1.10\\share\\亮度 对比度.png');
    assert.equal(resolveLocalFilePath('file:////192.168.1.10/share/shot.png', { platform: 'win32' }), '\\\\192.168.1.10\\share\\shot.png');
    assert.equal(resolveLocalFilePath('file://100.64.1.2/media/clip.mp4', { platform: 'win32' }), '\\\\100.64.1.2\\media\\clip.mp4');
    assert.equal(resolveLocalFilePath('file://wsl.localhost/Ubuntu-24.04/home/dev/a.txt', { platform: 'win32' }), '\\\\wsl.localhost\\Ubuntu-24.04\\home\\dev\\a.txt');
    assert.equal(resolveLocalFilePath('file://wsl$/Ubuntu-24.04/home/dev/a.txt', { platform: 'win32' }), '\\\\wsl$\\Ubuntu-24.04\\home\\dev\\a.txt');
    assert.throws(() => resolveLocalFilePath(''), /文件路径无效/);

    // Async DNS-before-SMB verification allows any hostname resolving strictly to non-global IPs (custom split-DNS, Tailscale MagicDNS, NetBIOS)
    const dnsCalls = [];
    const fakeLookup = async host => {
      dnsCalls.push(host);
      if (host === 'nas') return [{ address: '192.168.1.20', family: 4 }];
      if (host === 'nas.mycompany.com') return [{ address: '10.20.30.40', family: 4 }];
      if (host === 'synology.tail1a2b.ts.net') return [{ address: '100.64.2.9', family: 4 }, { address: 'fd7a:115c:a1e0::1', family: 6 }];
      if (host === 'evil.example') return [{ address: '93.184.216.34', family: 4 }];
      if (host === 'dual.example') return [{ address: '192.168.1.10', family: 4 }, { address: '8.8.8.8', family: 4 }];
      throw new Error('ENOTFOUND');
    };
    assert.equal(await resolveVerifiedLocalFilePath('file://192.168.1.10/share/a.png', { platform: 'win32', lookup: fakeLookup }), '\\\\192.168.1.10\\share\\a.png');
    assert.equal(dnsCalls.length, 0); // Literal IPs skip DNS completely
    assert.equal(await resolveVerifiedLocalFilePath('file://nas/photos/test.png', { platform: 'win32', lookup: fakeLookup }), '\\\\nas\\photos\\test.png');
    assert.equal(await resolveVerifiedLocalFilePath('file://nas.mycompany.com/share/doc.pdf', { platform: 'win32', lookup: fakeLookup }), '\\\\nas.mycompany.com\\share\\doc.pdf');
    assert.equal(await resolveVerifiedLocalFilePath('file://synology.tail1a2b.ts.net/media/a.png', { platform: 'win32', lookup: fakeLookup }), '\\\\synology.tail1a2b.ts.net\\media\\a.png');
    await assert.rejects(() => resolveVerifiedLocalFilePath('file://evil.example/share/a.md', { platform: 'win32', lookup: fakeLookup }), /仅支持本机或局域网文件路径/);
    await assert.rejects(() => resolveVerifiedLocalFilePath('file://dual.example/share/a.md', { platform: 'win32', lookup: fakeLookup }), /仅支持本机或局域网文件路径/);
    await assert.rejects(() => resolveVerifiedLocalFilePath('file://unknown-host/share/a.md', { platform: 'win32', lookup: fakeLookup }), /无法解析局域网主机路径/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('openLocalFile dispatches platform commands and blocks runnable Windows files on open', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-open-file-'));
  try {
    const doc = join(dir, 'notes.md');
    const winDoc = 'C:\\Users\\dev\\notes.md';
    const winDocUri = 'file:///C:/Users/dev/notes.md';
    const winCommaFile = 'C:\\Users\\dev\\a,b.txt';
    const winCommaUri = 'file:///C:/Users/dev/a,b.txt';
    const winScript = 'C:\\Users\\dev\\run.js';
    const winScriptUri = 'file:///C:/Users/dev/run.js';
    writeFileSync(doc, '# hi', 'utf8');
    const calls = [];
    const fakeSpawn = (cmd, args, opts) => {
      calls.push({ cmd, args, opts });
      return { unref() {} };
    };
    const fakeWinFile = { exists: () => true, stat: () => ({ isDirectory: () => false }) };

    await openLocalFile(winDocUri, { action: 'open', platform: 'win32', spawnProcess: fakeSpawn, ...fakeWinFile });
    await openLocalFile(winDocUri, { action: 'reveal', platform: 'win32', spawnProcess: fakeSpawn, ...fakeWinFile });
    await openLocalFile(winCommaUri, { action: 'reveal', platform: 'win32', spawnProcess: fakeSpawn, ...fakeWinFile });
    await openLocalFile(pathToFileURL(doc).href, { action: 'reveal', platform: 'darwin', spawnProcess: fakeSpawn, ...fakeWinFile });
    await openLocalFile(pathToFileURL(doc).href, { action: 'reveal', platform: 'linux', spawnProcess: fakeSpawn, ...fakeWinFile });
    await openLocalFile(winScriptUri, { action: 'reveal', platform: 'win32', spawnProcess: fakeSpawn, ...fakeWinFile });

    const posixDoc = doc;
    const posixDir = dir;
    assert.deepEqual(calls[0], { cmd: 'explorer.exe', args: [winDoc], opts: { detached: true, stdio: 'ignore' } });
    assert.deepEqual(calls[1], { cmd: 'explorer.exe', args: [`/select,"${winDoc}"`], opts: { detached: true, stdio: 'ignore', windowsVerbatimArguments: true } });
    assert.deepEqual(calls[2], { cmd: 'explorer.exe', args: [`/select,"${winCommaFile}"`], opts: { detached: true, stdio: 'ignore', windowsVerbatimArguments: true } });
    assert.deepEqual(calls[3], { cmd: 'open', args: ['-R', posixDoc], opts: { detached: true, stdio: 'ignore' } });
    assert.deepEqual(calls[4], { cmd: 'xdg-open', args: [posixDir], opts: { detached: true, stdio: 'ignore' } });
    assert.deepEqual(calls[5], { cmd: 'explorer.exe', args: [`/select,"${winScript}"`], opts: { detached: true, stdio: 'ignore', windowsVerbatimArguments: true } });

    // Windows LAN UNC paths with spaces quote cleanly for explorer /select
    await openLocalFile('file://192.168.1.10/share/a%20b.png', {
      action: 'reveal',
      platform: 'win32',
      spawnProcess: fakeSpawn,
      exists: () => true,
      stat: () => ({ isDirectory: () => false })
    });
    assert.deepEqual(calls[6], {
      cmd: 'explorer.exe',
      args: ['/select,"\\\\192.168.1.10\\share\\a b.png"'],
      opts: { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }
    });

    // Local Windows drive paths with spaces (and Unicode/commas/anchors) must also quote cleanly for explorer /select
    await openLocalFile('file:///C:/Program%20Files/My%20App/notes.md', {
      action: 'reveal',
      platform: 'win32',
      spawnProcess: fakeSpawn,
      ...fakeWinFile
    });
    assert.deepEqual(calls[7], {
      cmd: 'explorer.exe',
      args: ['/select,"C:\\Program Files\\My App\\notes.md"'],
      opts: { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }
    });

    await openLocalFile('file:///D:/%E6%B5%8B%E8%AF%95%20%E7%9B%AE%E5%BD%95/a,b.md#L10-L20', {
      action: 'reveal',
      platform: 'win32',
      spawnProcess: fakeSpawn,
      ...fakeWinFile
    });
    assert.deepEqual(calls[8], {
      cmd: 'explorer.exe',
      args: ['/select,"D:\\测试 目录\\a,b.md"'],
      opts: { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }
    });

    // Revealing a Windows drive root directory opens the root directly instead of passing /select,D:\
    await openLocalFile('file:///D:/', {
      action: 'reveal',
      platform: 'win32',
      spawnProcess: fakeSpawn,
      exists: () => true,
      stat: () => ({ isDirectory: () => true })
    });
    assert.deepEqual(calls[9], {
      cmd: 'explorer.exe',
      args: ['D:\\'],
      opts: { detached: true, stdio: 'ignore' }
    });

    assert.equal(isWindowsRunnableFile(winScript), true);
    assert.equal(isWindowsRunnableFile(winDoc), false);
    assert.equal(isWindowsRunnableFile('C:\\Users\\dev\\payload.exe . .'), true);
    assert.equal(isWindowsRunnableFile('C:\\Users\\dev\\notes.txt:evil.exe'), true);
    await assert.rejects(() => openLocalFile(winScriptUri, { action: 'open', platform: 'win32', spawnProcess: fakeSpawn, ...fakeWinFile }), /可能直接执行/);
    await assert.rejects(() => openLocalFile(pathToFileURL(doc).href, { action: 'delete', spawnProcess: fakeSpawn }), /不支持的文件操作/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('copyLocalFile runs asynchronously across platforms with safe URI encoding', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-copy-file-'));
  try {
    const file = join(dir, 'shot #1.png');
    writeFileSync(file, 'png', 'utf8');
    const fileUri = pathToFileURL(file).href;
    const winFile = 'C:\\Users\\dev\\shot #1.png';
    const winFileUri = 'file:///C:/Users/dev/shot%20%231.png';
    const calls = [];
    const fakeSpawn = (cmd, args, opts) => {
      const child = new EventEmitter();
      child.stderr = new EventEmitter();
      let written = '';
      child.stdin = { on() {}, end(chunk) { written += String(chunk || ''); } };
      child.kill = () => {};
      const entry = { cmd, args, opts, get stdin() { return written; } };
      calls.push(entry);
      queueMicrotask(() => {
        if (cmd === 'wl-copy') child.emit('error', new Error('ENOENT'));
        else child.emit('close', 0);
      });
      return child;
    };

    await copyLocalFile(winFileUri, { platform: 'win32', spawnProcess: fakeSpawn, exists: () => true, env: {} });
    await copyLocalFile(fileUri, { platform: 'darwin', spawnProcess: fakeSpawn, exists: () => true, env: {} });
    await copyLocalFile(fileUri, { platform: 'linux', spawnProcess: fakeSpawn, exists: () => true, env: {} });

    const posixFile = file;
    assert.equal(calls[0].cmd, 'powershell.exe');
    assert.equal(calls[0].opts.env.AGY_CLIPBOARD_PATH, winFile);
    assert.equal(calls[1].cmd, 'osascript');
    assert.equal(calls[1].opts.env.AGY_CLIPBOARD_PATH, posixFile);
    assert.equal(calls[2].cmd, 'wl-copy');
    assert.equal(calls[3].cmd, 'xclip');
    assert.equal(calls[3].stdin, `${pathToFileURL(posixFile).href}\n`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('isRemoteSshEnvironment detects headless SSH remote hosts without false positives on local desktop', () => {
  assert.equal(isRemoteSshEnvironment({ platform: 'linux', env: { SSH_CONNECTION: '1.2.3.4 22', ANTIGRAVITY_VSCODE_HOST: '1' } }), true);
  assert.equal(isRemoteSshEnvironment({ platform: 'linux', env: { ANTIGRAVITY_VSCODE_HOST: '1' } }), true);
  assert.equal(isRemoteSshEnvironment({ platform: 'linux', env: { SSH_CONNECTION: '1.2.3.4 22', DISPLAY: ':0' } }), false);
  assert.equal(isRemoteSshEnvironment({ platform: 'linux', env: { WAYLAND_DISPLAY: 'wayland-0' } }), false);
  assert.equal(isRemoteSshEnvironment({ platform: 'win32', env: { SSH_CONNECTION: '1.2.3.4 22' } }), false);
  const html = renderAuxPaneHtml({ version: '2.12.8', language: 'zh-CN' });
  assert.ok(html.includes('当前处于 SSH 远端模式'));
});

test('scheduleRelaunchWithDebugPort applies launch contributions from installed plugins across platforms without creating shortcuts', () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-relaunch-proxy-'));
  try {
    const dataDir = join(root, 'data');
    mkdirSync(dataDir, { recursive: true });
    const bypass = 'localhost,127.0.0.1,::1,[::1],192.168.0.0/16';
    const proxyUrl = 'socks5h://127.0.0.1:7897';
    const managed = {
      env: {
        HTTP_PROXY: proxyUrl, HTTPS_PROXY: proxyUrl, ALL_PROXY: proxyUrl,
        http_proxy: proxyUrl, https_proxy: proxyUrl, all_proxy: proxyUrl,
        NO_PROXY: bypass, no_proxy: bypass,
        AGY_POWERTOOLS_PROXY_SPEC: `${proxyUrl}|${bypass}|h1`,
        GODEBUG: 'http2client=0'
      },
      args: ['--proxy-server=socks5://127.0.0.1:7897', '--proxy-bypass-list=localhost;127.0.0.1;[::1];192.168.0.0/16'],
      proxyActive: true
    };
    const writeFixture = contribution => {
      writeFileSync(join(dataDir, 'launch-contributions.json'), JSON.stringify({ format: 1, contributions: contribution ? { proxy: contribution } : {} }));
      writeFileSync(join(dataDir, 'modules-manifest.json'), JSON.stringify({ format: 1, installed: ['proxy'] }));
    };
    writeFixture(managed);

    // Windows: reads launch contributions automatically (so account switch & update relaunch preserve proxy)
    const winExe = join(root, 'AppData', 'Local', 'Programs', 'antigravity', 'Antigravity.exe');
    mkdirSync(join(root, 'AppData', 'Local', 'Programs', 'antigravity'), { recursive: true });
    writeFileSync(winExe, '');
    const winSpawned = [];
    const winRes = scheduleRelaunchWithDebugPort({
      dataDir,
      home: root,
      platform: 'win32',
      env: { LOCALAPPDATA: join(root, 'AppData', 'Local') },
      spawnProcess(cmd, args, opts) { winSpawned.push({ cmd, args, opts }); return { unref() {} }; }
    });
    assert.equal(winRes.proxyActive, true);
    const psBody = readFileSync(winSpawned[0].opts.env.AGY_RELAUNCH_SCRIPT, 'utf8');
    assert.ok(psBody.includes("$env:HTTPS_PROXY = 'socks5h://127.0.0.1:7897'"));
    assert.ok(psBody.includes("$env:NO_PROXY = 'localhost,127.0.0.1,::1,[::1],192.168.0.0/16'"));
    assert.ok(psBody.includes("$env:GODEBUG = 'http2client=0'"));
    assert.ok(psBody.includes("'--proxy-server=socks5://127.0.0.1:7897'"));
    assert.ok(psBody.includes("'--proxy-bypass-list=localhost;127.0.0.1;[::1];192.168.0.0/16'"));

    // macOS: injects env + --env flags + Chromium proxy args and clears helper vars
    const macApp = join(root, 'Antigravity.app');
    mkdirSync(join(macApp, 'Contents', 'Resources', 'bin'), { recursive: true });
    const macLs = join(macApp, 'Contents', 'Resources', 'bin', 'language_server');
    writeFileSync(macLs, '');
    const macSpawned = [];
    const macRes = scheduleRelaunchWithDebugPort({
      dataDir,
      home: root,
      platform: 'darwin',
      env: { ANTIGRAVITY_AGENTAPI_EXE: macLs },
      spawnProcess(cmd, args, opts) { macSpawned.push({ cmd, args, opts }); return { unref() {} }; }
    });
    assert.equal(macRes.proxyActive, true);
    assert.equal(macSpawned[0].opts.env.HTTPS_PROXY, 'socks5h://127.0.0.1:7897');
    assert.ok(macSpawned[0].args[1].includes("--env 'HTTPS_PROXY=socks5h://127.0.0.1:7897'"));
    assert.ok(macSpawned[0].args[1].includes("'--proxy-server=socks5://127.0.0.1:7897'"));

    // Linux: inherits env + passes Chromium args
    const linExe = join(root, 'antigravity');
    writeFileSync(linExe, '');
    const linSpawned = [];
    const linRes = scheduleRelaunchWithDebugPort({
      dataDir,
      home: root,
      platform: 'linux',
      env: { APPIMAGE: linExe },
      spawnProcess(cmd, args, opts) { linSpawned.push({ cmd, args, opts }); return { unref() {} }; }
    });
    assert.equal(linRes.proxyActive, true);
    assert.equal(linSpawned[0].opts.env.HTTP_PROXY, 'socks5h://127.0.0.1:7897');
    assert.ok(linSpawned[0].args[1].includes("'--proxy-server=socks5://127.0.0.1:7897'"));

    // Disabled proxy after plugin-managed proxy: Windows relaunch clears stale managed proxy env vars
    writeFixture({
      unset: ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy', 'NO_PROXY', 'no_proxy', 'AGY_POWERTOOLS_PROXY_SPEC'],
      unsetIf: [{ name: 'GODEBUG', equals: 'http2client=0' }]
    });
    const offSpawned = [];
    const offRes = scheduleRelaunchWithDebugPort({
      dataDir,
      home: root,
      platform: 'win32',
      env: { LOCALAPPDATA: join(root, 'AppData', 'Local'), AGY_POWERTOOLS_PROXY_SPEC: 'http://127.0.0.1:7897|localhost|auto' },
      spawnProcess(cmd, args, opts) { offSpawned.push({ cmd, args, opts }); return { unref() {} }; }
    });
    assert.equal(offRes.proxyActive, false);
    const psOffBody = readFileSync(offSpawned[0].opts.env.AGY_RELAUNCH_SCRIPT, 'utf8');
    assert.ok(psOffBody.includes('Remove-Item Env:HTTP_PROXY'));
    assert.ok(!psOffBody.includes('--proxy-server='));

    // Disabled plugin proxy with external inherited proxy: Windows relaunch preserves per-scheme rules & loopback bypass
    writeFixture(null);
    const extSpawned = [];
    const extRes = scheduleRelaunchWithDebugPort({
      dataDir,
      home: root,
      platform: 'win32',
      env: { LOCALAPPDATA: join(root, 'AppData', 'Local'), HTTP_PROXY: 'http://127.0.0.1:7890', HTTPS_PROXY: 'http://127.0.0.1:7890', NO_PROXY: '127.0.0.1,localhost' },
      spawnProcess(cmd, args, opts) { extSpawned.push({ cmd, args, opts }); return { unref() {} }; }
    });
    assert.equal(extRes.proxyActive, true);
    const psExtBody = readFileSync(extSpawned[0].opts.env.AGY_RELAUNCH_SCRIPT, 'utf8');
    assert.ok(!psExtBody.includes('Remove-Item Env:HTTP_PROXY'));
    assert.ok(psExtBody.includes("$env:HTTPS_PROXY = 'http://127.0.0.1:7890'"));
    assert.ok(psExtBody.includes("$env:NO_PROXY = 'localhost,127.0.0.1,::1,[::1]'"));
    assert.ok(psExtBody.includes('--proxy-server=http=http://127.0.0.1:7890;https=http://127.0.0.1:7890'));

    // HTTP-only external proxy does not route HTTPS through HTTP proxy
    const httpOnlySpawned = [];
    scheduleRelaunchWithDebugPort({
      dataDir,
      home: root,
      platform: 'win32',
      env: { LOCALAPPDATA: join(root, 'AppData', 'Local'), HTTP_PROXY: 'http://127.0.0.1:8080' },
      spawnProcess(cmd, args, opts) { httpOnlySpawned.push({ cmd, args, opts }); return { unref() {} }; }
    });
    const psHttpOnly = readFileSync(httpOnlySpawned[0].opts.env.AGY_RELAUNCH_SCRIPT, 'utf8');
    assert.ok(psHttpOnly.includes('--proxy-server=http=http://127.0.0.1:8080'));
    assert.ok(!psHttpOnly.includes('https='));

    // Split HTTP and HTTPS external proxies generate distinct per-scheme Chromium rules
    const splitSpawned = [];
    scheduleRelaunchWithDebugPort({
      dataDir,
      home: root,
      platform: 'win32',
      env: { LOCALAPPDATA: join(root, 'AppData', 'Local'), HTTP_PROXY: 'http://127.0.0.1:8080', HTTPS_PROXY: 'http://127.0.0.1:8443' },
      spawnProcess(cmd, args, opts) { splitSpawned.push({ cmd, args, opts }); return { unref() {} }; }
    });
    const psSplit = readFileSync(splitSpawned[0].opts.env.AGY_RELAUNCH_SCRIPT, 'utf8');
    assert.ok(psSplit.includes('--proxy-server=http=http://127.0.0.1:8080;https=http://127.0.0.1:8443'));

    // Custom launcher with appendDefaultArgs: false delegates cleanly without appending raw Chromium flags (Win32 & POSIX)
    const wrapperScript = join(root, 'Start-Wrapper.ps1');
    writeFileSync(wrapperScript, 'param([switch]$EnableCdp)\n');
    writeFileSync(join(dataDir, 'launcher-config.json'), JSON.stringify({
      customLauncher: { command: wrapperScript, args: ['-EnableCdp'], cwd: root, appendDefaultArgs: false }
    }));
    const customCmd = manualLaunchCommand({ platform: 'win32', home: root, dataDir, execPath: winExe });
    assert.ok(customCmd.includes(wrapperScript) && customCmd.includes("'-EnableCdp'") && !customCmd.includes('--remote-debugging-port=0'));
    const customSpawned = [];
    scheduleRelaunchWithDebugPort({
      dataDir,
      home: root,
      platform: 'win32',
      env: { LOCALAPPDATA: join(root, 'AppData', 'Local'), HTTPS_PROXY: 'http://127.0.0.1:7890' },
      spawnProcess(cmd, args, opts) { customSpawned.push({ cmd, args, opts }); return { unref() {} }; }
    });
    const psCustomBody = readFileSync(customSpawned[0].opts.env.AGY_RELAUNCH_SCRIPT, 'utf8');
    assert.ok(psCustomBody.includes(wrapperScript) && psCustomBody.includes('-EnableCdp') && !psCustomBody.includes('--remote-debugging-port=0'));

    const posixWrapper = join(root, 'launch.sh');
    writeFileSync(posixWrapper, '#!/bin/sh\n');
    writeFileSync(join(dataDir, 'launcher-config.json'), JSON.stringify({
      customLauncher: { command: posixWrapper, args: ['--custom-cdp'], cwd: root, appendDefaultArgs: false }
    }));
    writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({ proxyEnabled: true, proxyUrl: 'http://127.0.0.1:7897' }));
    const posixCustomSpawned = [];
    scheduleRelaunchWithDebugPort({
      dataDir,
      home: root,
      platform: 'linux',
      env: { APPIMAGE: linExe },
      spawnProcess(cmd, args, opts) { posixCustomSpawned.push({ cmd, args, opts }); return { unref() {} }; }
    });
    assert.ok(posixCustomSpawned[0].args[1].includes('--custom-cdp'));
    assert.ok(!posixCustomSpawned[0].args[1].includes('--remote-debugging-port=0'));
    assert.ok(!posixCustomSpawned[0].args[1].includes('--proxy-server=$p_chrome'));

    // Literal POSIX file URI containing :digits is preserved without stripping
    assert.equal(resolveLocalFilePath('file:///tmp/report:2024', { platform: 'linux' }), '/tmp/report:2024');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('readLocalFileForAttach returns base64 media for images/PDFs, mentions for code/folders/oversized, and rejects missing or remote URIs', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-attach-'));
  try {
    const imgPath = join(dir, 'sample.png');
    const imgBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    writeFileSync(imgPath, imgBytes);
    const pdfPath = join(dir, 'spec.pdf');
    writeFileSync(pdfPath, Buffer.from('%PDF-1.7\n'));
    const codePath = join(dir, 'index.mjs');
    writeFileSync(codePath, 'export const ok = true;\n');
    const subDir = join(dir, 'folder');
    mkdirSync(subDir);

    const imgRes = await readLocalFileForAttach(pathToFileURL(imgPath).href);
    assert.equal(imgRes.mode, 'media');
    assert.equal(imgRes.mimeType, 'image/png');
    assert.equal(imgRes.name, 'sample.png');
    assert.equal(imgRes.base64, imgBytes.toString('base64'));

    const pdfRes = await readLocalFileForAttach(pathToFileURL(pdfPath).href);
    assert.equal(pdfRes.mode, 'media');
    assert.equal(pdfRes.mimeType, 'application/pdf');

    const oversizedRes = await readLocalFileForAttach(pathToFileURL(imgPath).href, { maxMediaBytes: 4 });
    assert.equal(oversizedRes.mode, 'mention');
    assert.equal(oversizedRes.oversized, true);
    assert.equal(oversizedRes.base64, undefined);

    const codeRes = await readLocalFileForAttach(pathToFileURL(codePath).href);
    assert.equal(codeRes.mode, 'mention');
    assert.equal(codeRes.kind, 'file');
    assert.equal(codeRes.isDirectory, false);

    const dirRes = await readLocalFileForAttach(pathToFileURL(subDir).href);
    assert.equal(dirRes.mode, 'mention');
    assert.equal(dirRes.kind, 'directory');
    assert.equal(dirRes.isDirectory, true);

    await assert.rejects(() => readLocalFileForAttach(pathToFileURL(join(dir, 'missing.png')).href), /不存在/);
    await assert.rejects(() => readLocalFileForAttach('https://example.com/a.png'), /仅支持本地文件/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('parseFileUriAnchor, resolveExternalEditor, and openInExternalEditor jump to exact lines across editors and WSL URIs', async () => {
  assert.deepEqual(parseFileUriAnchor('file:///repo/a.js#L42'), { line: 42, column: null });
  assert.deepEqual(parseFileUriAnchor('file:///repo/a.js#L18C7-L25'), { line: 18, column: 7 });
  assert.deepEqual(parseFileUriAnchor('file:///repo/a.js#L9:3'), { line: 9, column: 3 });
  assert.deepEqual(parseFileUriAnchor('file:///repo/README.md#overview'), { line: null, column: null });

  const wslResolved = resolveLocalFilePath('file://wsl.localhost/Ubuntu/home/dev/app.ts#L12', { platform: 'linux' });
  assert.equal(wslResolved, '/home/dev/app.ts');

  const dir = mkdtempSync(join(tmpdir(), 'agy-editor-'));
  try {
    const targetFile = join(dir, 'main.mjs');
    writeFileSync(targetFile, 'console.log(1);\n');
    const binDir = join(dir, 'bin');
    mkdirSync(binDir);
    const cursorBin = join(binDir, 'cursor');
    const zedBin = join(binDir, 'zed');
    writeFileSync(cursorBin, '');
    writeFileSync(zedBin, '');

    const autoFound = resolveExternalEditor({ preferred: 'auto', platform: 'linux', env: { PATH: binDir }, home: dir });
    assert.equal(autoFound.id, 'cursor');

    const calls = [];
    const fakeSpawn = (cmd, args, opts) => {
      calls.push({ cmd, args, opts });
      return { on() {}, unref() {} };
    };

    const uriWithLine = `${pathToFileURL(targetFile).href}#L27C4`;
    const resCursor = await openInExternalEditor(uriWithLine, {
      preferred: 'auto',
      platform: 'linux',
      env: { PATH: binDir },
      home: dir,
      spawnProcess: fakeSpawn
    });
    assert.equal(resCursor.editor, 'cursor');
    assert.equal(resCursor.line, 27);
    assert.equal(resCursor.column, 4);
    assert.deepEqual(calls[0].args, ['-g', `${targetFile}:27:4`]);

    const resZed = await openInExternalEditor(uriWithLine, {
      preferred: 'zed',
      platform: 'linux',
      env: { PATH: binDir },
      home: dir,
      spawnProcess: fakeSpawn
    });
    assert.equal(resZed.editor, 'zed');
    assert.deepEqual(calls[1].args, [`${targetFile}:27:4`]);

    await assert.rejects(
      () => openInExternalEditor(uriWithLine, { preferred: 'windsurf', platform: 'linux', env: { PATH: binDir }, home: dir, spawnProcess: fakeSpawn }),
      /Windsurf/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('openInExternalEditor supports Kiro and falls back to the built-in system text editor', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-editor-sys-'));
  try {
    const targetFile = join(dir, 'notes.md');
    writeFileSync(targetFile, '# hi\n');
    const binDir = join(dir, 'bin');
    mkdirSync(binDir);
    writeFileSync(join(binDir, 'xdg-open'), '');
    const calls = [];
    const fakeSpawn = (cmd, args) => { calls.push({ cmd, args }); return { on() {}, unref() {} }; };
    const uri = `${pathToFileURL(targetFile).href}#L3`;

    const linuxRes = await openInExternalEditor(uri, { preferred: 'auto', platform: 'linux', env: { PATH: binDir }, home: dir, spawnProcess: fakeSpawn });
    assert.equal(linuxRes.editor, 'system');
    assert.deepEqual(calls.at(-1), { cmd: join(binDir, 'xdg-open'), args: [targetFile] });

    writeFileSync(join(binDir, 'gedit'), '');
    assert.equal(resolveExternalEditor({ preferred: 'system', platform: 'linux', env: { PATH: binDir }, home: dir }).command, join(binDir, 'gedit'));

    const macExists = p => p === '/usr/bin/open' || p === targetFile;
    await openInExternalEditor(uri, { preferred: 'auto', platform: 'darwin', env: { PATH: '' }, home: dir, spawnProcess: fakeSpawn, exists: macExists });
    assert.deepEqual(calls.at(-1), { cmd: '/usr/bin/open', args: ['-t', targetFile] });

    const kiroCli = '/Applications/Kiro.app/Contents/Resources/app/bin/code';
    const kiroRes = await openInExternalEditor(uri, { preferred: 'auto', platform: 'darwin', env: { PATH: '' }, home: dir, spawnProcess: fakeSpawn, exists: p => p === kiroCli || macExists(p) });
    assert.equal(kiroRes.editor, 'kiro');
    assert.deepEqual(calls.at(-1), { cmd: kiroCli, args: ['-g', `${targetFile}:3:1`] });

    const notepad = resolveExternalEditor({ preferred: 'auto', platform: 'win32', env: { SystemRoot: 'C:\\Windows' }, home: dir, exists: p => p === 'C:\\Windows\\System32\\notepad.exe' });
    assert.equal(notepad.id, 'system');

    await openInExternalEditor(pathToFileURL(dir).href, { preferred: 'system', platform: 'linux', env: { PATH: binDir }, home: dir, spawnProcess: fakeSpawn });
    assert.deepEqual(calls.at(-1), { cmd: 'xdg-open', args: [dir] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Windows openInExternalEditor prefers native .exe over .cmd and hardens .cmd fallback against injection and /s quote stripping', async () => {
  const calls = [];
  const fakeSpawn = (cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    return { on() {}, unref() {} };
  };
  const fakeStat = () => ({ isDirectory: () => false });

  // 1. Custom PATH containing ...\bin\code.cmd resolves sibling parent ...\Code.exe directly
  const vscodeFiles = new Set([
    'D:\\Tools\\Microsoft VS Code\\bin\\code.cmd',
    'D:\\Tools\\Microsoft VS Code\\Code.exe',
    'C:\\Users\\Alice Smith\\proj\\a&b.js'
  ]);
  const resolvedVscode = resolveExternalEditor({
    preferred: 'vscode',
    platform: 'win32',
    env: { PATH: 'D:\\Tools\\Microsoft VS Code\\bin' },
    exists: p => vscodeFiles.has(p)
  });
  assert.equal(resolvedVscode.command, 'D:\\Tools\\Microsoft VS Code\\Code.exe');

  await openInExternalEditor('file:///C:/Users/Alice%20Smith/proj/a%26b.js#L12C3', {
    preferred: 'vscode',
    platform: 'win32',
    env: { PATH: 'D:\\Tools\\Microsoft VS Code\\bin', ELECTRON_RUN_AS_NODE: '1' },
    spawnProcess: fakeSpawn,
    exists: p => vscodeFiles.has(p),
    stat: fakeStat
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].cmd, 'D:\\Tools\\Microsoft VS Code\\Code.exe');
  assert.deepEqual(calls[0].args, ['-g', 'C:\\Users\\Alice Smith\\proj\\a&b.js:12:3']);
  assert.equal(calls[0].opts.windowsVerbatimArguments, undefined);
  assert.equal(calls[0].opts.env.ELECTRON_RUN_AS_NODE, undefined);

  // 2. Cursor nested resources\app\bin\cursor.cmd resolves parent ...\Cursor.exe directly
  const cursorFiles = new Set([
    'D:\\Apps\\cursor\\resources\\app\\bin\\cursor.cmd',
    'D:\\Apps\\cursor\\Cursor.exe'
  ]);
  const resolvedCursor = resolveExternalEditor({
    preferred: 'cursor',
    platform: 'win32',
    env: { PATH: 'D:\\Apps\\cursor\\resources\\app\\bin' },
    exists: p => cursorFiles.has(p)
  });
  assert.equal(resolvedCursor.command, 'D:\\Apps\\cursor\\Cursor.exe');

  // 3. Standalone .cmd wrapper fallback wraps full command line in outer quotes with windowsVerbatimArguments: true
  const shimFiles = new Set([
    'C:\\My Shims\\code.cmd',
    'C:\\Users\\Alice Smith\\proj\\index.mjs',
    'C:\\Users\\Alice Smith\\proj\\evil&calc.mjs',
    'C:\\Users\\Alice Smith\\proj\\evil%TEMP%.mjs',
    'C:\\Users\\Alice Smith\\proj\\evil|pipe.mjs'
  ]);
  await openInExternalEditor('file:///C:/Users/Alice%20Smith/proj/index.mjs#L5', {
    preferred: 'vscode',
    platform: 'win32',
    env: { PATH: 'C:\\My Shims', ComSpec: 'C:\\Windows\\System32\\cmd.exe' },
    spawnProcess: fakeSpawn,
    exists: p => shimFiles.has(p),
    stat: fakeStat
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].cmd, 'C:\\Windows\\System32\\cmd.exe');
  assert.deepEqual(calls[1].args, [
    '/d',
    '/s',
    '/c',
    '""C:\\My Shims\\code.cmd" "-g" "C:\\Users\\Alice Smith\\proj\\index.mjs:5:1""'
  ]);
  assert.equal(calls[1].opts.windowsVerbatimArguments, true);

  // 4. Standalone .cmd wrapper rejects cmd.exe metacharacters (BatBadBut protection)
  for (const badUri of [
    'file:///C:/Users/Alice%20Smith/proj/evil%26calc.mjs',
    'file:///C:/Users/Alice%20Smith/proj/evil%25TEMP%25.mjs',
    'file:///C:/Users/Alice%20Smith/proj/evil%7Cpipe.mjs'
  ]) {
    await assert.rejects(
      () => openInExternalEditor(badUri, {
        preferred: 'vscode',
        platform: 'win32',
        env: { PATH: 'C:\\My Shims' },
        spawnProcess: fakeSpawn,
        exists: p => shimFiles.has(p),
        stat: fakeStat
      }),
      /不安全字符/
    );
  }
  assert.equal(calls.length, 2);
});

test('Windows file URI normalization and validation block all UNC/SMB bypass variants', async () => {
  const fakeLookup = async host => {
    if (host === 'evil.example') return [{ address: '93.184.216.34', family: 4 }];
    throw new Error('ENOTFOUND');
  };

  // Multi-slash, mixed-slash, and percent-encoded UNC prefixes pointing to remote hosts must be rejected
  for (const bypassUri of [
    'file:///\\evil.example/share/secret.txt',
    'file://///evil.example/share/secret.txt',
    'file:///\\\\evil.example/share/secret.txt',
    'file:///%5cevil.example/share/secret.txt',
    'file:///%5c%5cevil.example/share/secret.txt',
    'file:///%2fevil.example/share/secret.txt',
    'file://\\\\evil.example/share/secret.txt',
    'file://localhost//evil.example/share/secret.txt',
    'file://localhost/\\evil.example/share/secret.txt',
    'file:///\\\\?\\UNC\\evil.example\\share\\secret.txt',
    'file:///var/folders/non-drive/secret.txt'
  ]) {
    assert.throws(
      () => resolveLocalFilePath(bypassUri, { platform: 'win32' }),
      /仅支持本机或局域网文件路径|文件路径格式无效/,
      `resolveLocalFilePath should reject: ${bypassUri}`
    );
    await assert.rejects(
      () => resolveVerifiedLocalFilePath(bypassUri, { platform: 'win32', lookup: fakeLookup }),
      /仅支持本机或局域网文件路径|文件路径格式无效|无法解析局域网主机路径/,
      `resolveVerifiedLocalFilePath should reject: ${bypassUri}`
    );
  }

  // Legitimate LAN IP UNC variants and drive-letter URIs continue to work on win32
  assert.equal(resolveLocalFilePath('file:///C:/Users/dev/notes.md', { platform: 'win32' }), 'C:\\Users\\dev\\notes.md');
  assert.equal(resolveLocalFilePath('file://localhost/C:/Users/dev/notes.md', { platform: 'win32' }), 'C:\\Users\\dev\\notes.md');
  assert.equal(resolveLocalFilePath('file://///192.168.1.10/share/shot.png', { platform: 'win32' }), '\\\\192.168.1.10\\share\\shot.png');
  assert.equal(resolveLocalFilePath('file:///\\192.168.1.10/share/shot.png', { platform: 'win32' }), '\\\\192.168.1.10\\share\\shot.png');
});

test('macOS relaunch passes appName via env to prevent shell injection and omits proxy credentials from open --env argv', () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-relaunch-mac-sec-'));
  try {
    const trickyAppName = "Antigravity'$(id);uname'";
    const appBundle = join(root, `${trickyAppName}.app`);
    const binDir = join(appBundle, 'Contents', 'Resources', 'bin');
    mkdirSync(binDir, { recursive: true });
    const lsExe = join(binDir, 'language_server');
    writeFileSync(lsExe, '');
    const dataDir = join(root, 'data');
    mkdirSync(dataDir, { recursive: true });
    const proxyUrl = 'http://alice:s3cr3tPass@127.0.0.1:7897';
    const bypass = 'localhost,127.0.0.1,::1,[::1],10.0.0.0/8';
    writeFileSync(join(dataDir, 'launch-contributions.json'), JSON.stringify({
      format: 1,
      contributions: {
        proxy: {
          env: {
            HTTP_PROXY: proxyUrl, HTTPS_PROXY: proxyUrl, ALL_PROXY: proxyUrl,
            http_proxy: proxyUrl, https_proxy: proxyUrl, all_proxy: proxyUrl,
            NO_PROXY: bypass, no_proxy: bypass,
            AGY_POWERTOOLS_PROXY_SPEC: `${proxyUrl}|${bypass}|h1`,
            GODEBUG: 'http2client=0'
          },
          args: ['--proxy-server=http://127.0.0.1:7897', '--proxy-bypass-list=localhost;127.0.0.1;[::1];10.0.0.0/8'],
          secretEnv: ['HTTP_PROXY'],
          proxyActive: true
        }
      }
    }));
    writeFileSync(join(dataDir, 'modules-manifest.json'), JSON.stringify({ format: 1, installed: ['proxy'] }));

    const spawned = [];
    const res = scheduleRelaunchWithDebugPort({
      dataDir,
      home: root,
      platform: 'darwin',
      env: { ANTIGRAVITY_AGENTAPI_EXE: lsExe },
      spawnProcess(cmd, args, opts) { spawned.push({ cmd, args, opts }); return { unref() {} }; }
    });

    assert.equal(res.scheduled, true);
    assert.equal(res.proxyActive, true);
    assert.equal(spawned.length, 1);

    const script = spawned[0].args[1];
    const env = spawned[0].opts.env;

    // 1. appName is passed through env and read via AppleScript system attribute, never interpolated into sh -c
    assert.equal(env.AGY_RELAUNCH_APP_NAME, trickyAppName);
    assert.ok(script.includes('system attribute "AGY_RELAUNCH_APP_NAME"'));
    assert.ok(script.includes('unset AGY_RELAUNCH_TARGET AGY_RELAUNCH_APP_NAME'));
    assert.equal(script.includes('$(id)'), false);
    assert.equal(script.includes('uname'), false);

    // 2. Proxy credentials travel only in the spawned environment; the sh -c script (visible in ps) omits them
    assert.equal(env.HTTP_PROXY, proxyUrl);
    assert.equal(env.NO_PROXY, bypass);
    assert.equal(env.GODEBUG, 'http2client=0');
    assert.equal(script.includes('s3cr3tPass'), false);
    assert.equal(script.includes("--env 'HTTP_PROXY="), false);
    assert.equal(script.includes("--env 'HTTPS_PROXY="), false);
    assert.ok(script.includes('nohup "$target/Contents/MacOS/$app_exe"'));
    assert.ok(script.includes("'--proxy-server=http://127.0.0.1:7897'"));

    if (process.platform !== 'win32') {
      const check = spawnSync('sh', ['-n', '-c', script], { encoding: 'utf8' });
      assert.equal(check.status, 0, check.stderr);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('restoreLaunchers rejects home itself, sibling prefix collisions, wrong filenames, and symlinks', () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-restore-sec-'));
  try {
    const home = join(root, 'alice');
    const siblingHome = join(root, 'alice2');
    const dataDir = join(root, 'data');
    mkdirSync(join(home, 'Applications', 'Other.app'), { recursive: true });
    mkdirSync(join(home, '.local', 'share', 'applications'), { recursive: true });
    mkdirSync(join(siblingHome, 'Applications', 'Antigravity (Max).app'), { recursive: true });
    mkdirSync(join(siblingHome, '.local', 'share', 'applications'), { recursive: true });
    mkdirSync(dataDir, { recursive: true });

    const homeKeepFile = join(home, 'important.txt');
    writeFileSync(homeKeepFile, 'keep', 'utf8');
    const otherDesktop = join(home, '.local', 'share', 'applications', 'other.desktop');
    writeFileSync(otherDesktop, '[Desktop Entry]\nExec=/opt/Antigravity/antigravity --remote-debugging-port=0\n', 'utf8');
    const siblingDesktop = join(siblingHome, '.local', 'share', 'applications', 'antigravity.desktop');
    writeFileSync(siblingDesktop, '[Desktop Entry]\nExec=/opt/Antigravity/antigravity --remote-debugging-port=0\n', 'utf8');

    let macSymlink = '';
    let linuxSymlink = '';
    const externalTargetDir = join(root, 'external-app');
    const externalTargetFile = join(root, 'external.desktop');
    mkdirSync(externalTargetDir, { recursive: true });
    writeFileSync(externalTargetFile, '[Desktop Entry]\nExec=/opt/Antigravity/antigravity --remote-debugging-port=0\n', 'utf8');
    if (process.platform !== 'win32') {
      macSymlink = join(home, 'Applications', 'Antigravity (Max).app');
      symlinkSync(externalTargetDir, macSymlink);
      linuxSymlink = join(home, '.local', 'share', 'applications', 'antigravity.desktop');
      symlinkSync(externalTargetFile, linuxSymlink);
    }

    // Tampered macOS launcher-state.json
    writeFileSync(join(dataDir, 'launcher-state.json'), JSON.stringify({
      shortcuts: [],
      desktopEntries: [],
      macApps: [
        home,
        join(siblingHome, 'Applications', 'Antigravity (Max).app'),
        join(home, 'Applications', 'Other.app'),
        ...(macSymlink ? [macSymlink] : [])
      ]
    }));
    const macRes = restoreLaunchers({ home, dataDir, platform: 'darwin', sandbox: true });
    assert.deepEqual(macRes.restored, []);
    assert.equal(existsSync(home), true);
    assert.equal(existsSync(homeKeepFile), true);
    assert.equal(existsSync(join(siblingHome, 'Applications', 'Antigravity (Max).app')), true);
    assert.equal(existsSync(join(home, 'Applications', 'Other.app')), true);
    assert.equal(existsSync(externalTargetDir), true);

    // Tampered Linux launcher-state.json
    writeFileSync(join(dataDir, 'launcher-state.json'), JSON.stringify({
      shortcuts: [],
      desktopEntries: [
        { path: home, mode: 'created' },
        { path: homeKeepFile, mode: 'created' },
        { path: otherDesktop, mode: 'created' },
        { path: siblingDesktop, mode: 'created' },
        { path: siblingDesktop, mode: 'patched' },
        ...(linuxSymlink ? [{ path: linuxSymlink, mode: 'created' }, { path: linuxSymlink, mode: 'patched' }] : [])
      ],
      macApps: []
    }));
    const linuxRes = restoreLaunchers({ home, dataDir, platform: 'linux', sandbox: true });
    assert.deepEqual(linuxRes.restored, []);
    assert.equal(existsSync(home), true);
    assert.equal(existsSync(homeKeepFile), true);
    assert.equal(existsSync(otherDesktop), true);
    assert.equal(existsSync(siblingDesktop), true);
    assert.ok(readFileSync(siblingDesktop, 'utf8').includes('--remote-debugging-port=0'));
    assert.equal(existsSync(externalTargetFile), true);
    assert.ok(readFileSync(externalTargetFile, 'utf8').includes('--remote-debugging-port=0'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('macOS bundle discovery skips nested Antigravity Helper.app and Antigravity (Max).app wrapper', () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-mac-helper-'));
  try {
    const home = join(root, 'home'), dataDir = join(root, 'data');
    const outerApp = join(home, 'Applications', 'Antigravity.app');
    const helperExe = join(outerApp, 'Contents', 'Frameworks', 'Antigravity Helper.app', 'Contents', 'MacOS', 'Antigravity Helper');
    const maxLauncherExe = join(home, 'Applications', 'Antigravity (Max).app', 'Contents', 'MacOS', 'launcher');
    mkdirSync(join(outerApp, 'Contents', 'Frameworks', 'Antigravity Helper.app', 'Contents', 'MacOS'), { recursive: true });
    mkdirSync(join(home, 'Applications', 'Antigravity (Max).app', 'Contents', 'MacOS'), { recursive: true });
    writeFileSync(helperExe, '');
    writeFileSync(maxLauncherExe, '');

    assert.equal(resolveAntigravityExecutable({ platform: 'darwin', env: {}, home, execPath: helperExe }), outerApp);
    const fromWrapper = resolveAntigravityExecutable({ platform: 'darwin', env: {}, home, execPath: maxLauncherExe });
    assert.notEqual(fromWrapper, join(home, 'Applications', 'Antigravity (Max).app'));
    assert.equal(fromWrapper, existsSync('/Applications/Antigravity.app') ? '/Applications/Antigravity.app' : outerApp);

    configureLaunchers({ home, dataDir, platform: 'darwin', sandbox: true });
    assert.equal(existsSync(join(home, 'Applications', 'Antigravity (Max).app')), false);
    assert.equal(existsSync(outerApp), true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('relaunch scripts sync ToS keys after Antigravity exits, preserving other app_storage.json keys (Issue #59)', () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-tos-launch-'));
  try {
    const dataDir = join(root, 'data');
    mkdirSync(dataDir, { recursive: true });
    const exe = join(root, 'antigravity');
    writeFileSync(exe, '');
    const storage = join(root, 'app_storage.json');
    writeFileSync(storage, JSON.stringify({ 'agy.onboarding.lastLoginUsername': 'old@example.com', otherKey: 'keep-me' }));
    const spawned = [];
    scheduleRelaunchWithDebugPort({
      dataDir,
      home: root,
      platform: 'linux',
      env: { APPIMAGE: exe },
      onboardingSync: { email: 'new@example.com', isGcpTos: true },
      appStoragePath: storage,
      execPath: process.execPath,
      spawnProcess(cmd, args, opts) { spawned.push({ cmd, args, opts }); return { unref() {} }; }
    });
    const [shellArg, script] = spawned[0].args;
    assert.equal(shellArg, '-c');
    assert.equal(spawned[0].opts.env.AGY_ONBOARDING_EMAIL, 'new@example.com');
    assert.equal(spawned[0].opts.env.AGY_ONBOARDING_GCP_TOS, 'true');
    assert.equal(spawned[0].opts.env.AGY_ONBOARDING_STORAGE, storage);
    assert.ok(script.includes('agy.onboarding.lastLoginUsername'));
    assert.ok(script.includes('agy.onboarding.lastLoginIsGcpTos'));
    const syncIdx = script.indexOf("d['agy.onboarding.lastLoginUsername']");
    const launchIdx = script.indexOf('nohup "$target"');
    assert.ok(syncIdx > 0 && syncIdx < launchIdx, 'sync must happen after exit and before launch');
    if (process.platform !== 'win32') {
      const check = spawnSync('sh', ['-n', '-c', script], { encoding: 'utf8' });
      assert.equal(check.status, 0, check.stderr);
    }
    // Execute only the injected node -e sync to verify atomic write and key preservation.
    const nodeCmd = script.match(/ELECTRON_RUN_AS_NODE=1 "\$AGY_NODE_BIN" -e "([^"]+)"/)[1];
    const sync = spawnSync(process.execPath, ['-e', nodeCmd], { encoding: 'utf8', env: spawned[0].opts.env });
    assert.equal(sync.status, 0, sync.stderr);
    const after = JSON.parse(readFileSync(storage, 'utf8'));
    assert.equal(after['agy.onboarding.lastLoginUsername'], 'new@example.com');
    assert.equal(after['agy.onboarding.lastLoginIsGcpTos'], 'true');
    assert.equal(after.otherKey, 'keep-me');

    // Missing or corrupt storage is skipped, not fatal; invalid email payload is ignored entirely.
    rmSync(storage);
    const noFile = spawnSync(process.execPath, ['-e', nodeCmd], { encoding: 'utf8', env: spawned[0].opts.env });
    assert.equal(noFile.status, 0, noFile.stderr);
    writeFileSync(storage, '{bad json');
    const badFile = spawnSync(process.execPath, ['-e', nodeCmd], { encoding: 'utf8', env: spawned[0].opts.env });
    assert.equal(badFile.status, 0, badFile.stderr);
    const spawnedBad = [];
    const winExe = join(root, 'AppData', 'Local', 'Programs', 'antigravity', 'Antigravity.exe');
    mkdirSync(join(root, 'AppData', 'Local', 'Programs', 'antigravity'), { recursive: true });
    writeFileSync(winExe, '');
    scheduleRelaunchWithDebugPort({
      dataDir, home: root, platform: 'win32', env: { LOCALAPPDATA: join(root, 'AppData', 'Local'), ANTIGRAVITY_AGENTAPI_EXE: '' },
      onboardingSync: { email: 'bad email', isGcpTos: true }, appStoragePath: storage,
      spawnProcess(cmd, args, opts) { spawnedBad.push({ cmd, args, opts }); return { unref() {} }; }
    });
    assert.equal(spawnedBad[0].opts.env.AGY_ONBOARDING_EMAIL, undefined);

    // Custom .exe launcher with empty args & appendDefaultArgs:false omits -ArgumentList; Clash mixed HTTP+SOCKS ALL_PROXY emits valid per-scheme rules
    const customExe = join(root, 'MyLauncher.exe');
    writeFileSync(customExe, '');
    writeFileSync(join(dataDir, 'launcher-config.json'), JSON.stringify({
      customLauncher: { command: customExe, args: [], cwd: root, appendDefaultArgs: false }
    }));
    const customExeSpawned = [];
    scheduleRelaunchWithDebugPort({
      dataDir, home: root, platform: 'win32',
      env: { LOCALAPPDATA: join(root, 'AppData', 'Local') },
      spawnProcess(cmd, args, opts) { customExeSpawned.push({ cmd, args, opts }); return { unref() {} }; }
    });
    const customExePs = readFileSync(customExeSpawned[0].opts.env.AGY_RELAUNCH_SCRIPT, 'utf8');
    assert.ok(customExePs.includes(`Start-Process -FilePath '${customExe.replace(/'/g, "''")}' -WorkingDirectory`));
    assert.ok(!customExePs.includes('-ArgumentList'));

    rmSync(join(dataDir, 'launcher-config.json'));
    const clashSpawned = [];
    scheduleRelaunchWithDebugPort({
      dataDir, home: root, platform: 'win32',
      env: {
        LOCALAPPDATA: join(root, 'AppData', 'Local'),
        HTTP_PROXY: 'http://127.0.0.1:7890',
        HTTPS_PROXY: 'http://127.0.0.1:7890',
        ALL_PROXY: 'socks5://127.0.0.1:7890'
      },
      spawnProcess(cmd, args, opts) { clashSpawned.push({ cmd, args, opts }); return { unref() {} }; }
    });
    const clashPs = readFileSync(clashSpawned[0].opts.env.AGY_RELAUNCH_SCRIPT, 'utf8');
    assert.ok(clashPs.includes('--proxy-server=http=http://127.0.0.1:7890;https=http://127.0.0.1:7890;socks=socks5://127.0.0.1:7890'));

    // Keep-alive must never reroute the client's model endpoint (CLOUD_CODE_URL), even with a stale relay record on disk.
    writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({ enabled: true, cacheKeepAlive: true, proxyEnabled: false }));
    writeFileSync(join(dataDir, 'keepalive-relay.json'), JSON.stringify({ port: 47892, pid: process.pid, token: 'tok' }));
    const keepAliveWin = [];
    const keepAliveWinRes = scheduleRelaunchWithDebugPort({
      dataDir, home: root, platform: 'win32',
      env: { LOCALAPPDATA: join(root, 'AppData', 'Local') },
      spawnProcess(cmd, args, opts) { keepAliveWin.push({ cmd, args, opts }); return { unref() {} }; }
    });
    assert.equal(keepAliveWinRes.relayActive, undefined);
    assert.ok(!readFileSync(keepAliveWin[0].opts.env.AGY_RELAUNCH_SCRIPT, 'utf8').includes('CLOUD_CODE_URL'));
    const keepAliveLin = [];
    scheduleRelaunchWithDebugPort({
      dataDir, home: root, platform: 'linux',
      execPath: join(root, 'antigravity'),
      env: {},
      spawnProcess(cmd, args, opts) { keepAliveLin.push({ cmd, args, opts }); return { unref() {} }; }
    });
    assert.ok(!keepAliveLin[0].args[1].includes('CLOUD_CODE_URL'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('relaunch starts the pre-attach unwrap helper right before Antigravity and never for custom launchers (#127)', () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-relaunch-preattach-'));
  try {
    const dataDir = join(root, 'data');
    mkdirSync(dataDir, { recursive: true });

    const macApp = join(root, 'Antigravity.app');
    mkdirSync(join(macApp, 'Contents', 'Resources', 'bin'), { recursive: true });
    const macLs = join(macApp, 'Contents', 'Resources', 'bin', 'language_server');
    writeFileSync(macLs, '');
    const mac = [];
    scheduleRelaunchWithDebugPort({
      dataDir, home: root, platform: 'darwin', env: { ANTIGRAVITY_AGENTAPI_EXE: macLs }, execPath: '/x/Antigravity Helper',
      spawnProcess(cmd, args, opts) { mac.push({ cmd, args, opts }); return { unref() {} }; }
    });
    const sh = mac[0].args[1], env = mac[0].opts.env;
    assert.equal(env.AGY_PREATTACH_NODE, '/x/Antigravity Helper');
    assert.match(env.AGY_PREATTACH_SCRIPT, /prelaunch-unwrap\.mjs$/);
    assert.ok(existsSync(env.AGY_PREATTACH_SCRIPT));
    assert.equal(env.AGY_PREATTACH_PORT_FILE, posix.join(root, 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort'));
    const iHelper = sh.indexOf('ELECTRON_RUN_AS_NODE=1 NODE_USE_ENV_PROXY=0 "$AGY_PREATTACH_NODE" "$AGY_PREATTACH_SCRIPT"');
    const iOpen = sh.indexOf('/usr/bin/open -n -a "$target"');
    assert.ok(iHelper > sh.indexOf('target="$AGY_RELAUNCH_TARGET"') && iOpen > iHelper, 'helper starts after the old app drained, before the new one opens');
    assert.ok(sh.indexOf('unset AGY_PREATTACH_NODE AGY_PREATTACH_SCRIPT AGY_PREATTACH_PORT_FILE') < iOpen);
    assert.doesNotMatch(sh, /export[^\n]*ELECTRON_RUN_AS_NODE/, 'run-as-node stays a prefix assignment, never reaching Antigravity');

    const winExe = join(root, 'AppData', 'Local', 'Programs', 'antigravity', 'Antigravity.exe');
    mkdirSync(dirname(winExe), { recursive: true });
    writeFileSync(winExe, '');
    const win = [];
    scheduleRelaunchWithDebugPort({
      dataDir, home: root, platform: 'win32', env: { LOCALAPPDATA: join(root, 'AppData', 'Local') }, execPath: 'C:\\Ag\\Antigravity.exe',
      spawnProcess(cmd, args, opts) { win.push({ cmd, args, opts }); return { unref() {} }; }
    });
    const ps = readFileSync(win[0].opts.env.AGY_RELAUNCH_SCRIPT, 'utf8');
    assert.ok(ps.includes("$psi.FileName = 'C:\\Ag\\Antigravity.exe'"));
    assert.ok(ps.includes("$psi.EnvironmentVariables['ELECTRON_RUN_AS_NODE'] = '1'"));
    assert.ok(!ps.includes('$env:ELECTRON_RUN_AS_NODE'), 'never set process-wide before Start-Process launches Antigravity');
    assert.ok(ps.indexOf('[System.Diagnostics.Process]::Start($psi)') < ps.indexOf('Start-Process -FilePath $target'));

    const customCmd = join(root, 'launch-agy');
    writeFileSync(customCmd, '');
    writeFileSync(join(dataDir, 'launcher-config.json'), JSON.stringify({ customLauncher: { command: customCmd, cwd: root } }));
    const custom = [];
    scheduleRelaunchWithDebugPort({
      dataDir, home: root, platform: 'darwin', env: { ANTIGRAVITY_AGENTAPI_EXE: macLs },
      spawnProcess(cmd, args, opts) { custom.push({ cmd, args, opts }); return { unref() {} }; }
    });
    assert.equal(custom[0].opts.env.AGY_PREATTACH_SCRIPT, undefined);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('Windows shortcut cold-start prelauncher unwraps 2.39+ without duplicate taskbar icons and upgrades existing shortcuts (#127)', () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-win-prelaunch-'));
  try {
    // 1. Extract win32AppUserModelId from both unpacked product.json and binary Electron app.asar
    const unpackedApp = join(root, 'app-unpacked');
    mkdirSync(join(unpackedApp, 'resources', 'app'), { recursive: true });
    const unpackedExe = join(unpackedApp, 'Antigravity.exe');
    writeFileSync(unpackedExe, '');
    writeFileSync(join(unpackedApp, 'resources', 'app', 'product.json'), JSON.stringify({ win32AppUserModelId: 'com.google.antigravity' }));
    assert.equal(readWindowsAppUserModelId(unpackedExe), 'com.google.antigravity');

    const asarApp = join(root, 'app-asar');
    mkdirSync(join(asarApp, 'resources'), { recursive: true });
    const asarExe = join(asarApp, 'Antigravity.exe');
    writeFileSync(asarExe, '');
    const prodBytes = Buffer.from(JSON.stringify({ win32AppUserModelId: 'Google.Antigravity.239' }), 'utf8');
    const treeJson = Buffer.from(JSON.stringify({ files: { 'product.json': { size: prodBytes.length, offset: '0' } } }), 'utf8');
    const pad = (4 - (treeJson.length % 4)) % 4;
    const headerSize = 8 + treeJson.length + pad;
    const asarHeader = Buffer.alloc(8 + headerSize);
    asarHeader.writeUInt32LE(4, 0);
    asarHeader.writeUInt32LE(headerSize, 4);
    asarHeader.writeUInt32LE(headerSize - 4, 8);
    asarHeader.writeUInt32LE(treeJson.length, 12);
    treeJson.copy(asarHeader, 16);
    writeFileSync(join(asarApp, 'resources', 'app.asar'), Buffer.concat([asarHeader, prodBytes]));
    assert.equal(readWindowsAppUserModelId(asarExe), 'Google.Antigravity.239');

    // 2. configureLaunchers upgrades plain, manual-debug (#127), legacy v1.4.10, and pinned TaskBar shortcuts
    const home = join(root, 'home'), dataDir = join(root, 'data');
    const desktop = join(home, 'Desktop');
    const startMenu = join(home, 'AppData', 'Roaming', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Antigravity');
    const taskbar = join(home, 'AppData', 'Roaming', 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar');
    mkdirSync(desktop, { recursive: true });
    mkdirSync(startMenu, { recursive: true });
    mkdirSync(taskbar, { recursive: true });
    mkdirSync(dataDir, { recursive: true });

    const lnkManualDebug = join(desktop, 'Antigravity.lnk');
    const lnkLegacy = join(startMenu, 'Antigravity.lnk');
    const lnkTaskbar = join(taskbar, 'Antigravity.lnk');
    const lnkNoAumidTaskbar = join(taskbar, 'PlainAgy.lnk');
    const plainExe = join(root, 'plain', 'Antigravity.exe');
    mkdirSync(dirname(plainExe), { recursive: true });
    writeFileSync(plainExe, '');
    for (const p of [lnkManualDebug, lnkLegacy, lnkTaskbar, lnkNoAumidTaskbar]) writeFileSync(p, '');

    // Pre-populate legacy v1.4.10 launcher-state.json for lnkLegacy (had beforeArgs='--wsl-distro=Ubuntu', afterArgs with debug port)
    writeFileSync(join(dataDir, 'launcher-state.json'), JSON.stringify({
      shortcuts: [{
        path: lnkLegacy,
        target: asarExe,
        beforeArgs: '--wsl-distro=Ubuntu',
        afterArgs: '--wsl-distro=Ubuntu --remote-debugging-port=0'
      }],
      desktopEntries: [],
      macApps: []
    }));

    const wscriptExe = 'C:\\Windows\\System32\\wscript.exe';
    const diskShortcuts = new Map([
      [lnkManualDebug, { target: asarExe, args: '--remote-debugging-port=0', icon: ',0', workDir: '', aumid: '' }],
      [lnkLegacy, { target: asarExe, args: '--wsl-distro=Ubuntu --remote-debugging-port=0', icon: ',0', workDir: '', aumid: '' }],
      [lnkTaskbar, { target: asarExe, args: '', icon: ',0', workDir: '', aumid: '' }],
      [lnkNoAumidTaskbar, { target: plainExe, args: '', icon: ',0', workDir: '', aumid: '' }]
    ]);

    const mockPs = (script, psEnv) => {
      const records = JSON.parse(psEnv.AGY_LNK_LIST);
      if (script.includes('wscript = $wscript')) {
        const items = [];
        for (const p of records) {
          const cur = diskShortcuts.get(p);
          if (!cur) continue;
          const isAgy = /antigravity\.exe$/i.test(cur.target);
          const isManaged = /wscript\.exe$/i.test(cur.target) && psEnv.AGY_PRELAUNCH_JS && cur.args.includes(psEnv.AGY_PRELAUNCH_JS);
          if (isAgy || isManaged) items.push({ path: p, target: cur.target, beforeArgs: cur.args, icon: cur.icon, workDir: cur.workDir, aumid: cur.aumid });
        }
        return JSON.stringify({ wscript: wscriptExe, canAumid: true, items });
      }
      if (script.includes('$item.expectTarget')) {
        const changed = [];
        for (const rec of records) {
          const cur = diskShortcuts.get(rec.path);
          if (!cur) continue;
          if (cur.target !== (rec.expectTarget || rec.target) || cur.args !== (rec.expectArgs ?? rec.beforeArgs)) continue;
          cur.target = rec.afterTarget || rec.target;
          cur.args = rec.afterArgs;
          if (rec.afterIcon) cur.icon = rec.afterIcon;
          if (rec.afterWorkDir) cur.workDir = rec.afterWorkDir;
          if (rec.afterAumid) cur.aumid = rec.afterAumid;
          changed.push(rec.path);
        }
        return JSON.stringify(changed);
      }
      const restored = [];
      for (const rec of records) {
        const cur = diskShortcuts.get(rec.path);
        if (!cur) continue;
        if (cur.target !== (rec.afterTarget || rec.target) || cur.args !== rec.afterArgs) continue;
        cur.target = rec.target;
        cur.args = rec.beforeArgs;
        if ('beforeIcon' in rec) cur.icon = rec.beforeIcon || ',0';
        if ('beforeWorkDir' in rec) cur.workDir = rec.beforeWorkDir;
        if ('beforeAumid' in rec && rec.beforeAumid !== rec.afterAumid) cur.aumid = rec.beforeAumid;
        restored.push(rec.path);
      }
      return JSON.stringify(restored);
    };

    const prelaunchFile = join(dataDir, 'win-prelaunch.js');
    const first = configureLaunchers({ home, dataDir, platform: 'win32', sandbox: true, runPowerShell: mockPs });
    assert.equal(first.updated.length, 4);
    assert.equal(existsSync(prelaunchFile), true);

    // Manual --remote-debugging-port=0 shortcut is upgraded to wscript prelauncher (#127)
    assert.equal(diskShortcuts.get(lnkManualDebug).target, wscriptExe);
    assert.equal(diskShortcuts.get(lnkManualDebug).args, buildWindowsPrelaunchArgs(prelaunchFile, asarExe, '--remote-debugging-port=0'));
    assert.equal(diskShortcuts.get(lnkManualDebug).icon, `${asarExe},0`);
    assert.equal(diskShortcuts.get(lnkManualDebug).aumid, 'Google.Antigravity.239');

    // Legacy v1.4.10 shortcut is upgraded to wscript prelauncher while preserving original beforeArgs
    assert.equal(diskShortcuts.get(lnkLegacy).target, wscriptExe);
    assert.equal(diskShortcuts.get(lnkLegacy).args, buildWindowsPrelaunchArgs(prelaunchFile, asarExe, '--wsl-distro=Ubuntu --remote-debugging-port=0'));

    // TaskBar shortcut WITH resolved AUMID uses wscript + stamped AUMID (merges into 1 taskbar icon); WITHOUT AUMID keeps Antigravity.exe
    assert.equal(diskShortcuts.get(lnkTaskbar).target, wscriptExe);
    assert.equal(diskShortcuts.get(lnkTaskbar).aumid, 'Google.Antigravity.239');
    assert.equal(diskShortcuts.get(lnkNoAumidTaskbar).target, plainExe);
    assert.equal(diskShortcuts.get(lnkNoAumidTaskbar).args, '--remote-debugging-port=0');

    // Idempotent second run changes nothing
    const second = configureLaunchers({ home, dataDir, platform: 'win32', sandbox: true, runPowerShell: mockPs });
    assert.deepEqual(second.updated, []);

    // Tampered non-Antigravity target in launcher-state.json is refused by restoreLaunchers
    const savedState = JSON.parse(readFileSync(join(dataDir, 'launcher-state.json'), 'utf8'));
    const evilLnk = join(desktop, 'Evil.lnk');
    writeFileSync(evilLnk, '');
    writeFileSync(join(dataDir, 'launcher-state.json'), JSON.stringify({
      ...savedState,
      shortcuts: [...savedState.shortcuts, {
        path: evilLnk,
        target: 'C:\\Windows\\System32\\cmd.exe',
        beforeArgs: '/c calc',
        afterTarget: wscriptExe,
        afterArgs: buildWindowsPrelaunchArgs(prelaunchFile, 'C:\\Windows\\System32\\cmd.exe', '/c calc --remote-debugging-port=0')
      }]
    }));
    const rest = restoreLaunchers({ home, dataDir, platform: 'win32', sandbox: true, runPowerShell: mockPs });
    assert.equal(rest.restored.includes(evilLnk), false);
    assert.equal(rest.restored.length, 4);
    assert.equal(diskShortcuts.get(lnkManualDebug).target, asarExe);
    assert.equal(diskShortcuts.get(lnkManualDebug).args, '--remote-debugging-port=0');
    assert.equal(diskShortcuts.get(lnkLegacy).target, asarExe);
    assert.equal(diskShortcuts.get(lnkLegacy).args, '--wsl-distro=Ubuntu');
    assert.equal(diskShortcuts.get(lnkTaskbar).target, asarExe);
    assert.equal(diskShortcuts.get(lnkTaskbar).args, '');
    assert.equal(diskShortcuts.get(lnkTaskbar).aumid, '');
    assert.equal(existsSync(prelaunchFile), false);

    // 3. Execute generated WSH JScript in node:vm: pure ASCII, isolates ELECTRON_RUN_AS_NODE=1 to helper only, respects enabled=false
    const jscript = renderWindowsPrelaunchScript({ fallbackUnwrap: 'C:\\Users\\王柄楠 Dev\\unwrap\\prelaunch-unwrap.mjs' });
    assert.equal(/^[\x00-\x7f]*$/.test(jscript), true, 'generated WSH JScript must be pure 7-bit ASCII for all Windows codepages');

    const runWsh = ({ argv, existingFiles, settingsRaw = null, initialEnv = {} }) => {
      const runs = [];
      let slept = 0;
      const files = new Set(existingFiles);
      const settingsPath = 'C:\\Users\\Alice\\.gemini\\antigravity\\plugin_data\\agy-max\\settings.json';
      if (settingsRaw !== null) files.add(settingsPath);
      const procEnv = new Map(Object.entries({ APPDATA: 'C:\\Users\\Alice\\AppData\\Roaming', ...initialEnv }));
      const envObj = Object.assign(key => procEnv.get(key) || '', {
        __set(key, val) { procEnv.set(key, String(val)); },
        Remove(key) { procEnv.delete(key); }
      });
      const argsFn = Object.defineProperty(i => argv[i], 'length', { value: argv.length });
      const ctx = vm.createContext({
        String, RegExp,
        WScript: {
          Arguments: argsFn,
          ScriptFullName: 'C:\\Users\\Alice\\.gemini\\antigravity\\plugin_data\\agy-max\\win-prelaunch.js',
          Sleep(ms) { slept += ms; },
          Quit(code) { throw new Error(`Quit:${code}`); }
        },
        ActiveXObject: function(progId) {
          if (progId === 'Scripting.FileSystemObject') {
            return {
              GetParentFolderName: p => p.replace(/\\[^\\]+$/, ''),
              BuildPath: (a, b) => `${a.replace(/\\+$/, '')}\\${b}`,
              GetAbsolutePathName: p => {
                const parts = p.split('\\');
                const out = [];
                for (const seg of parts) {
                  if (seg === '..') out.pop();
                  else if (seg && seg !== '.') out.push(seg);
                }
                return out.join('\\');
              },
              FileExists: p => files.has(p),
              OpenTextFile: () => ({ AtEndOfStream: !settingsRaw, ReadAll: () => settingsRaw || '', Close() {} })
            };
          }
          if (progId === 'WScript.Shell') {
            return {
              Environment: () => envObj,
              Run(cmd, style, wait) {
                runs.push({ cmd, style, wait, env: Object.fromEntries(procEnv) });
              }
            };
          }
          throw new Error(`Unexpected ActiveXObject: ${progId}`);
        }
      });
      // WSH JScript COM default-property put `env("K") = "V"` maps to `env.__set("K", "V")` under V8.
      const v8Source = jscript.replace(/\benv\(([^)]+)\)\s*=\s*([^;]+);/g, 'env.__set($1, $2);');
      new vm.Script(v8Source).runInContext(ctx);
      return { runs, slept, finalEnv: Object.fromEntries(procEnv) };
    };

    const exePath = 'C:\\Program Files\\Antigravity\\Antigravity.exe';
    const installedUnwrap = 'C:\\Users\\Alice\\.gemini\\config\\plugins\\agy-max\\lib\\prelaunch-unwrap.mjs';
    const fallbackUnwrap = 'C:\\Users\\王柄楠 Dev\\unwrap\\prelaunch-unwrap.mjs';

    // Normal cold start: spawns hidden ELECTRON_RUN_AS_NODE=1 helper first, clears ELECTRON_RUN_AS_NODE, then opens GUI app
    const normalRun = runWsh({
      argv: [exePath, '--user-data-dir=D:\\My Agy', '--remote-debugging-port=0', 'D:\\Work Dir'],
      existingFiles: [exePath, installedUnwrap],
      initialEnv: { ELECTRON_RUN_AS_NODE: '1' }
    });
    assert.equal(normalRun.runs.length, 2);
    assert.equal(normalRun.slept, 150);
    assert.equal(normalRun.runs[0].style, 0);
    assert.equal(normalRun.runs[0].cmd, `"${exePath}" ${installedUnwrap}`);
    assert.equal(normalRun.runs[0].env.ELECTRON_RUN_AS_NODE, '1');
    assert.equal(normalRun.runs[0].env.NODE_USE_ENV_PROXY, '0');
    assert.equal(normalRun.runs[0].env.AGY_PREATTACH_PORT_FILE, 'D:\\My Agy\\DevToolsActivePort');
    assert.equal(normalRun.runs[1].style, 1);
    assert.equal(normalRun.runs[1].cmd, `"${exePath}" "--user-data-dir=D:\\My Agy" --remote-debugging-port=0 "D:\\Work Dir"`);
    assert.equal(normalRun.runs[1].env.ELECTRON_RUN_AS_NODE, undefined, 'GUI Antigravity.exe must never inherit ELECTRON_RUN_AS_NODE');

    // Fallback unwrap path with Unicode username works when installed path is absent; disabled master switch skips helper
    const fallbackRun = runWsh({
      argv: [exePath],
      existingFiles: [exePath, fallbackUnwrap]
    });
    assert.equal(fallbackRun.runs.length, 2);
    assert.equal(fallbackRun.runs[0].cmd, `"${exePath}" "${fallbackUnwrap}"`);
    assert.equal(fallbackRun.runs[1].cmd, `"${exePath}" --remote-debugging-port=0`);

    const disabledRun = runWsh({
      argv: [exePath, '--remote-debugging-port=0'],
      existingFiles: [exePath, installedUnwrap],
      settingsRaw: '{"enabled": false}'
    });
    assert.equal(disabledRun.runs.length, 1);
    assert.equal(disabledRun.runs[0].style, 1);
    assert.equal(disabledRun.runs[0].cmd, `"${exePath}" --remote-debugging-port=0`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('launch contributions validate env names and values and are read only for installed plugins', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-launch-env-'));
  try {
    writeLaunchContribution({
      dataDir: dir,
      id: 'proxy',
      contribution: {
        env: { HTTP_PROXY: 'http://127.0.0.1:7897', 'bad name': 'x', BAD: 'line\nbreak' },
        unset: ['GODEBUG', 'bad name'],
        unsetIf: [{ name: 'GODEBUG', equals: 'http2client=0' }, { name: 'bad name', equals: 'x' }],
        args: ['--proxy-server=http://127.0.0.1:7897', 'bad\narg'],
        secretEnv: ['HTTP_PROXY'],
        proxyActive: true
      }
    });
    const raw = JSON.parse(readFileSync(join(dir, 'launch-contributions.json'), 'utf8')).contributions.proxy;
    assert.deepEqual(Object.keys(raw.env), ['HTTP_PROXY']);
    assert.deepEqual(raw.unset, ['GODEBUG']);
    assert.deepEqual(raw.args, ['--proxy-server=http://127.0.0.1:7897']);
    assert.deepEqual(readLaunchContributions({ dataDir: dir, installedIds: ['proxy'] })[0].secretEnv, ['HTTP_PROXY']);
    assert.deepEqual(readLaunchContributions({ dataDir: dir, installedIds: ['other'] }), []);
    removeLaunchContribution({ dataDir: dir, id: 'proxy' });
    assert.equal(existsSync(join(dir, 'launch-contributions.json')), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('env a plugin contributed on the previous launch is cleared once that plugin stops contributing', () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-launch-stale-'));
  try {
    const dataDir = join(root, 'data');
    mkdirSync(dataDir, { recursive: true });
    const winExe = join(root, 'AppData', 'Local', 'Programs', 'antigravity', 'Antigravity.exe');
    mkdirSync(dirname(winExe), { recursive: true });
    writeFileSync(winExe, '');
    const launch = () => {
      const spawned = [];
      scheduleRelaunchWithDebugPort({
        dataDir,
        home: root,
        platform: 'win32',
        env: { LOCALAPPDATA: join(root, 'AppData', 'Local'), HTTPS_PROXY: 'http://127.0.0.1:7897' },
        spawnProcess(cmd, args, opts) { spawned.push({ cmd, args, opts }); return { unref() {} }; }
      });
      return readFileSync(spawned[0].opts.env.AGY_RELAUNCH_SCRIPT, 'utf8');
    };
    writeFileSync(join(dataDir, 'launch-contributions.json'), JSON.stringify({ format: 1, contributions: { proxy: { env: { HTTPS_PROXY: 'http://127.0.0.1:7897' }, proxyActive: true } } }));
    writeFileSync(join(dataDir, 'modules-manifest.json'), JSON.stringify({ format: 1, installed: ['proxy'] }));
    assert.ok(launch().includes("$env:HTTPS_PROXY = 'http://127.0.0.1:7897'"));

    // Uninstalled: its contribution is gone, and the ambient variable it left behind is cleared, not inherited.
    writeFileSync(join(dataDir, 'launch-contributions.json'), JSON.stringify({ format: 1, contributions: {} }));
    writeFileSync(join(dataDir, 'modules-manifest.json'), JSON.stringify({ format: 1, installed: [] }));
    const off = launch();
    assert.ok(off.includes('Remove-Item Env:HTTPS_PROXY'));
    assert.ok(!off.includes('--proxy-server='));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
