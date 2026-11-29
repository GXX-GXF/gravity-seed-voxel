// tools/capture.mjs — a development helper, not part of the game: it drives headless Chrome over
// the DevTools protocol, loads a ?shot= scene from the local server, prints every console message
// and page error, waits for window.__shotReady and saves a real 1280x720 JPEG of the frame.

import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';

const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT ?? 9333);
const WIDTH = 1280;
const HEIGHT = 720;
const quality = Number(process.env.JPEG_QUALITY ?? 88);

const [shot, output, query = ''] = process.argv.slice(2);
if (!shot || !output) {
  console.error('usage: node tools/capture.mjs <shot|url> <output.jpg> [extra-query]');
  process.exit(2);
}

const profile = join(tmpdir(), `gravity-seed-capture-${PORT}`);
const chrome = spawn(CHROME, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--hide-scrollbars',
  `--window-size=${WIDTH},${HEIGHT}`,
  '--enable-unsafe-swiftshader',
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--allow-file-access-from-files',
  'about:blank',
], { stdio: 'ignore' });

function connect(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const pending = new Map();
    const listeners = [];
    let nextId = 0;
    socket.onopen = () => resolve({
      send(method, params = {}) {
        return new Promise((done, fail) => {
          const id = (nextId += 1);
          pending.set(id, { done, fail });
          socket.send(JSON.stringify({ id, method, params }));
        });
      },
      on(listener) {
        listeners.push(listener);
      },
      close: () => socket.close(),
    });
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id && pending.has(message.id)) {
        const waiter = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) waiter.fail(new Error(message.error.message));
        else waiter.done(message.result);
      } else {
        for (const listener of listeners) listener(message);
      }
    };
    socket.onerror = () => reject(new Error('could not open the DevTools socket'));
  });
}

async function devtoolsTarget() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const targets = await response.json();
      const page = targets.find((target) => target.type === 'page');
      if (page) return page;
    } catch {
      // Chrome is still starting.
    }
    await sleep(150);
  }
  throw new Error('headless Chrome did not come up');
}

const target = await devtoolsTarget();
const cdp = await connect(target.webSocketDebuggerUrl);

const problems = [];
cdp.on((message) => {
  if (message.method === 'Runtime.consoleAPICalled') {
    const text = message.params.args.map((arg) => arg.value ?? arg.description ?? '').join(' ');
    console.log(`[console.${message.params.type}] ${text}`);
  } else if (message.method === 'Runtime.exceptionThrown') {
    const detail = message.params.exceptionDetails;
    const text = detail.exception?.description ?? detail.text;
    problems.push(text);
    console.log(`[exception] ${text}`);
  } else if (message.method === 'Log.entryAdded') {
    console.log(`[log.${message.params.entry.level}] ${message.params.entry.text}`);
  }
});

await cdp.send('Page.enable');
await cdp.send('Runtime.enable');
await cdp.send('Log.enable');
await cdp.send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });

const url = shot.startsWith('http') ? shot : `http://127.0.0.1:8080/?shot=${shot}${query ? `&${query}` : ''}`;
await cdp.send('Page.navigate', { url });

let ready = false;
for (let attempt = 0; attempt < 200; attempt += 1) {
  await sleep(100);
  try {
    const result = await cdp.send('Runtime.evaluate', { expression: 'window.__shotReady === true', returnByValue: true });
    if (result.result.value === true) {
      ready = true;
      break;
    }
  } catch {
    // The page is mid-navigation.
  }
}

if (!ready) {
  const state = await cdp.send('Runtime.evaluate', { expression: 'document.readyState + " | " + (window.__shotReady||false)', returnByValue: true });
  problems.push(`shot never became ready (${state.result.value})`);
}

await sleep(200);
const shotResult = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality, fromSurface: true });
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, Buffer.from(shotResult.data, 'base64'));
console.log(`wrote ${output}`);

cdp.close();
chrome.kill();
if (problems.length) {
  console.error(`\n${problems.length} page problem(s):`);
  for (const problem of problems) console.error(` - ${problem}`);
  process.exitCode = 1;
}
