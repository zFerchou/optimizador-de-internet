const { exec } = require("child_process");
const ping = require("ping");

// ─── Estado interno ───────────────────────────────────────────────────────────
let samples = [];
let baseline = [];
let optimized = [];
let mode = "idle";

const MAX_SAMPLES = 60;
const HISTORY_LIMIT = 120;

// Host principal = servidor de Minecraft real
// Se puede sobreescribir con setServerHost()
let primaryHost = "152.89.255.15";
let hostsToProbe = ["152.89.255.15", "8.8.8.8"];

// ─── API pública ──────────────────────────────────────────────────────────────
function setMode(newMode) {
  mode = newMode;
  if (newMode === "baseline") baseline = [];
  if (newMode === "optimized") optimized = [];
}

function setServerHost(ip) {
  if (!ip) return;
  primaryHost = ip;
  hostsToProbe = [ip, "8.8.8.8"];
}

async function measureNetwork() {
  const results = await Promise.all(
    hostsToProbe.map(host =>
      ping.promise
        .probe(host, { timeout: 2 })
        .then(r => ({ host, alive: r.alive, time: r.alive ? r.time : null }))
        .catch(() => ({ host, alive: false, time: null }))
    )
  );

  const primary = results.find(r => r.host === primaryHost) || results[0];

  if (!primary.alive) {
    return { ping: null, jitter: null, packetLoss: 100, stability: 0, hosts: results };
  }

  samples.push({ host: primary.host, time: primary.time, ts: Date.now() });
  if (samples.length > MAX_SAMPLES) samples.shift();

  if (mode === "baseline" && baseline.length < HISTORY_LIMIT) baseline.push(primary.time);
  if (mode === "optimized" && optimized.length < HISTORY_LIMIT) optimized.push(primary.time);

  const times = samples.map(s => s.time);
  const jitter = calcJitter(times);
  const { p50, p95, p99 } = calcPercentiles(times);

  const deadHosts = results.filter(r => !r.alive).length;
  const packetLoss = (deadHosts / results.length) * 100;

  const jitterScore = Math.max(0, 100 - jitter * 3);
  const spikeRatio = p50 > 0 ? (p99 - p50) / p50 : 0;
  const spikeScore = Math.max(0, 100 - spikeRatio * 50);
  const stability = Math.round(jitterScore * 0.6 + spikeScore * 0.4);

  return {
    ping: primary.time,
    jitter: +jitter.toFixed(2),
    p50: +p50.toFixed(1),
    p95: +p95.toFixed(1),
    p99: +p99.toFixed(1),
    packetLoss: +packetLoss.toFixed(0),
    stability,
    hosts: results
  };
}

function getImprovement() {
  if (baseline.length < 10 || optimized.length < 10) return null;

  const avg = arr => arr.reduce((a, b) => a + b, 0) / arr.length;
  const { p95: bp95, p99: bp99 } = calcPercentiles(baseline);
  const { p95: op95, p99: op99 } = calcPercentiles(optimized);

  return {
    avgPingDelta: +(avg(baseline) - avg(optimized)).toFixed(2),
    baselineAvg: +avg(baseline).toFixed(2),
    optimizedAvg: +avg(optimized).toFixed(2),
    jitterBaseline: +calcJitter(baseline).toFixed(2),
    jitterOptimized: +calcJitter(optimized).toFixed(2),
    p95Delta: +(bp95 - op95).toFixed(2),
    p99Delta: +(bp99 - op99).toFixed(2)
  };
}

function getLocalGateway() {
  return new Promise((resolve) => {
    exec(
      "powershell -NoProfile -Command \"(Get-NetRoute -DestinationPrefix '0.0.0.0/0' | Sort-Object RouteMetric | Select-Object -First 1).NextHop\"",
      { windowsHide: true },
      (err, stdout) => resolve(err ? null : stdout.trim())
    );
  });
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function calcJitter(arr) {
  if (arr.length < 2) return 0;
  const diffs = arr.slice(1).map((v, i) => Math.abs(v - arr[i]));
  return diffs.reduce((a, b) => a + b, 0) / diffs.length;
}

function calcPercentiles(arr) {
  if (!arr.length) return { p50: 0, p95: 0, p99: 0 };
  const sorted = [...arr].sort((a, b) => a - b);
  const at = p => sorted[Math.floor((p / 100) * (sorted.length - 1))];
  return { p50: at(50), p95: at(95), p99: at(99) };
}

module.exports = {
  measureNetwork,
  setMode,
  setServerHost,
  getImprovement,
  getLocalGateway
};