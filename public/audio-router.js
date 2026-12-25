// =============================================================================
// 聲音輸出：單聲道 / 左右聲道，以及分軌輸出到不同硬體 (混音器分軌的概念)
//
// 專案檔欄位 (全部選填，沒寫就跟以前一樣：立體聲、系統預設喇叭)：
//   projectData.audioOutputs = [               輸出路，使用者自己決定開幾路
//     { id, name, deviceId, deviceLabel,       哪一個聲音裝置 (deviceId '' = 系統預設)
//       channel: 'LR' | 'L' | 'R',             送到這個裝置的左右兩聲道 / 只有左 / 只有右
//       gainDb }                               這一路的音量 (dB，預設 0)
//   ]
//   聲音 cue：
//     audioChannelMode: 'stereo' (預設，原樣) | 'mono' (單聲道) | 'split' (左右分開)
//     outputBus        立體聲 / 單聲道時送到哪一路 (沒寫 = 第一路)
//     outputBusL / outputBusR  左右分開時，左聲道、右聲道各送哪一路
//
// 系統預設裝置直接用主控台的音效引擎；其他裝置各開一個音效引擎，用 setSinkId 指到該裝置。
// =============================================================================
(function (global) {
  const DEFAULT_BUS_ID = '';
  let mainCtx = null;
  let outputs = [];                 // 目前專案的輸出路設定
  const buses = new Map();          // bus id -> { input, nodes, key }
  const deviceOuts = new Map();     // deviceId -> { ctx, dest, el, ready, ok }
  let warnFn = null;
  const warned = new Set();

  function warnOnce(key, msg) {
    if (warned.has(key)) return;
    warned.add(key);
    if (typeof warnFn === 'function') warnFn(msg);
    console.warn('[AudioRouter]', msg);
  }

  function num(v, d) {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : d;
  }

  function normalizeOutputs(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(o => o && typeof o === 'object').map((o, i) => ({
      id: String(o.id || `bus_${i + 1}`),
      name: String(o.name || `第 ${i + 1} 路`),
      deviceId: String(o.deviceId || ''),
      deviceLabel: String(o.deviceLabel || ''),
      channel: o.channel === 'L' || o.channel === 'R' ? o.channel : 'LR',
      gainDb: Math.max(-60, Math.min(12, num(o.gainDb, 0)))
    }));
  }

  function busKey(o) {
    return `${o.deviceId}|${o.channel}|${o.gainDb}`;
  }

  // ---------------------------------------------------------------------------
  // 聲音裝置
  // ---------------------------------------------------------------------------
  async function listDevices() {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
      const all = await navigator.mediaDevices.enumerateDevices();
      return all.filter(d => d.kind === 'audiooutput');
    } catch (e) {
      return [];
    }
  }

  // 有些電腦要先允許一次「麥克風」才看得到裝置名稱；只拿名稱，馬上關掉
  async function unlockDeviceLabels() {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach(t => t.stop());
      return true;
    } catch (e) {
      return false;
    }
  }

  // 依 deviceId 找裝置；換了電腦 id 不同時，用名稱找
  async function resolveDeviceId(o) {
    if (!o.deviceId || o.deviceId === 'default') return '';
    const devs = await listDevices();
    if (devs.some(d => d.deviceId === o.deviceId)) return o.deviceId;
    if (o.deviceLabel) {
      const hit = devs.find(d => d.label && d.label === o.deviceLabel);
      if (hit) return hit.deviceId;
    }
    return null; // 找不到
  }

  function getDeviceOut(deviceId) {
    if (!deviceId) return { dest: mainCtx.destination, ready: Promise.resolve(true), ok: true };
    if (deviceOuts.has(deviceId)) return deviceOuts.get(deviceId);
    const entry = { ctx: null, dest: null, el: null, ok: false, ready: null };
    const AC = global.AudioContext || global.webkitAudioContext;
    // 主音效引擎 → 串流 → 該裝置自己的音效引擎 (或播放元素) → 裝置
    const streamDest = mainCtx.createMediaStreamDestination();
    entry.dest = streamDest;
    entry.ready = (async () => {
      try {
        const devCtx = new AC({ latencyHint: 'interactive' });
        if (typeof devCtx.setSinkId === 'function') {
          await devCtx.setSinkId(deviceId);
          const src = devCtx.createMediaStreamSource(streamDest.stream);
          src.connect(devCtx.destination);
          if (devCtx.state === 'suspended') devCtx.resume().catch(() => {});
          entry.ctx = devCtx;
          entry.ok = true;
          return true;
        }
        try { devCtx.close(); } catch (e) {}
        const el = new Audio();
        if (typeof el.setSinkId !== 'function') throw new Error('這台電腦不支援指定輸出裝置');
        el.srcObject = streamDest.stream;
        await el.setSinkId(deviceId);
        await el.play();
        entry.el = el;
        entry.ok = true;
        return true;
      } catch (e) {
        console.warn('[AudioRouter] 無法開啟輸出裝置', deviceId, e);
        entry.ok = false;
        return false;
      }
    })();
    deviceOuts.set(deviceId, entry);
    return entry;
  }

  // ---------------------------------------------------------------------------
  // 輸出路 (bus)：輸入一律當立體聲，依 channel 送到裝置的左右/只左/只右
  // ---------------------------------------------------------------------------
  function buildBus(o, deviceId) {
    const ctx = mainCtx;
    const input = ctx.createGain();
    input.channelCount = 2;
    input.channelCountMode = 'explicit';
    input.channelInterpretation = 'speakers';
    input.gain.value = Math.pow(10, o.gainDb / 20);
    const out = getDeviceOut(deviceId);
    const nodes = [input];
    if (o.channel === 'LR') {
      input.connect(out.dest);
    } else {
      const mono = ctx.createGain();
      mono.channelCount = 1;
      mono.channelCountMode = 'explicit';
      mono.channelInterpretation = 'speakers';
      const merger = ctx.createChannelMerger(2);
      input.connect(mono);
      mono.connect(merger, 0, o.channel === 'L' ? 0 : 1);
      merger.connect(out.dest);
      nodes.push(mono, merger);
    }
    return { input, nodes, key: busKey(o) + '|' + deviceId, out };
  }

  async function ensureBus(o) {
    const deviceId = await resolveDeviceId(o);
    if (deviceId === null) {
      warnOnce(`dev:${o.id}:${o.deviceId}`, `⚠️ 找不到「${o.name}」設定的聲音裝置${o.deviceLabel ? `（${o.deviceLabel}）` : ''}，這一路先改用系統預設喇叭`);
    }
    const devId = deviceId || '';
    const key = busKey(o) + '|' + devId;
    const old = buses.get(o.id);
    if (old && old.key === key) return old;
    if (old) old.nodes.forEach(n => { try { n.disconnect(); } catch (e) {} });
    const bus = buildBus(o, devId);
    buses.set(o.id, bus);
    bus.out.ready.then(ok => {
      if (!ok) warnOnce(`open:${o.id}:${devId}`, `⚠️ 「${o.name}」的聲音裝置打不開，請檢查裝置是否接好`);
    });
    return bus;
  }

  // 專案載入或輸出設定改了：事先把每一路接好 (播放時才不會先從預設喇叭冒出來)
  async function configure(ctx, list) {
    mainCtx = ctx || mainCtx;
    outputs = normalizeOutputs(list);
    if (!mainCtx) return;
    const ids = new Set(outputs.map(o => o.id));
    buses.forEach((b, id) => {
      if (!ids.has(id)) {
        b.nodes.forEach(n => { try { n.disconnect(); } catch (e) {} });
        buses.delete(id);
      }
    });
    await Promise.all(outputs.map(o => ensureBus(o)));
    await Promise.all(outputs.map(o => {
      const b = buses.get(o.id);
      return b ? b.out.ready : true;
    }));
  }

  function findOutput(id) {
    if (id === undefined || id === null || id === '') return outputs[0] || null;
    return outputs.find(o => o.id === id) || outputs[0] || null;
  }

  // 已接好的那一路的輸入點；沒設定輸出路時回傳 null (= 系統預設)
  function busInput(id) {
    const o = findOutput(id);
    if (!o) return null;
    const b = buses.get(o.id);
    if (b) return b.input;
    ensureBus(o); // 還沒接好：先接 (這一次先用預設喇叭)
    return null;
  }

  function channelMode(cue) {
    const m = cue && cue.audioChannelMode;
    return m === 'mono' || m === 'split' ? m : 'stereo';
  }

  // 這個 cue 需不需要改走音效引擎？立體聲送到「系統預設、左右兩聲道、0 dB」就照舊不動
  function needsRouting(cue) {
    if (!cue) return false;
    const mode = channelMode(cue);
    if (mode !== 'stereo') return true;
    const o = findOutput(cue.outputBus);
    return !!o && !(o.deviceId === '' && o.channel === 'LR' && o.gainDb === 0);
  }

  function makeNode(ctx, channels) {
    const g = ctx.createGain();
    g.channelCount = channels;
    g.channelCountMode = 'explicit';
    g.channelInterpretation = 'speakers';
    return g;
  }

  // 給 CueClip.attachClipEdit 的 route：把 cue 的聲音 (gainNode) 接到該去的輸出
  function routeFor(cue) {
    if (!needsRouting(cue)) return undefined;
    return (gainNode) => {
      const ctx = gainNode.context;
      if (ctx !== mainCtx) return false;
      const dest = (id) => busInput(id) || ctx.destination;
      const mode = channelMode(cue);
      const made = [];
      if (mode === 'mono') {
        const mono = makeNode(ctx, 1); // 左右混成一聲道，送到該路 (立體路兩邊都有)
        gainNode.connect(mono);
        mono.connect(dest(cue.outputBus));
        made.push(mono);
      } else if (mode === 'split') {
        const stereo = makeNode(ctx, 2); // 單聲道檔也先變成左右相同
        const splitter = ctx.createChannelSplitter(2);
        const left = makeNode(ctx, 1);
        const right = makeNode(ctx, 1);
        gainNode.connect(stereo);
        stereo.connect(splitter);
        splitter.connect(left, 0);
        splitter.connect(right, 1);
        left.connect(dest(cue.outputBusL));
        right.connect(dest(cue.outputBusR !== undefined ? cue.outputBusR : cue.outputBusL));
        made.push(stereo, splitter, left, right);
      } else {
        gainNode.connect(dest(cue.outputBus));
      }
      gainNode._routeNodes = made;
      return true;
    };
  }

  // 測試聲：在某一路放 0.6 秒 1 kHz
  function testTone(busId) {
    if (!mainCtx) return false;
    if (mainCtx.state === 'suspended') mainCtx.resume().catch(() => {});
    const input = busInput(busId) || mainCtx.destination;
    const osc = mainCtx.createOscillator();
    const g = mainCtx.createGain();
    osc.frequency.value = 1000;
    const t = mainCtx.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.25, t + 0.02);
    g.gain.setValueAtTime(0.25, t + 0.55);
    g.gain.linearRampToValueAtTime(0, t + 0.6);
    osc.connect(g);
    g.connect(input);
    osc.start(t);
    osc.stop(t + 0.62);
    osc.onended = () => { try { g.disconnect(); } catch (e) {} };
    return true;
  }

  function describeCue(cue) {
    const mode = channelMode(cue);
    const nameOf = (id) => { const o = findOutput(id); return o ? o.name : '系統預設'; };
    if (mode === 'mono') return `單聲道 → ${nameOf(cue.outputBus)}`;
    if (mode === 'split') return `左 → ${nameOf(cue.outputBusL)}、右 → ${nameOf(cue.outputBusR !== undefined ? cue.outputBusR : cue.outputBusL)}`;
    return outputs.length ? `立體聲 → ${nameOf(cue.outputBus)}` : '立體聲';
  }

  global.AudioRouter = {
    DEFAULT_BUS_ID,
    configure,
    normalizeOutputs,
    getOutputs: () => outputs.slice(),
    listDevices,
    unlockDeviceLabels,
    needsRouting,
    routeFor,
    channelMode,
    testTone,
    describeCue,
    setWarn: (fn) => { warnFn = fn; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
