// ─── Capturar errores antes de que crashee sin mensaje ───────────────────────
process.on("uncaughtException", (err) => {
  const fs = require("fs");
  const path = require("path");
  const logPath = path.join(path.dirname(process.execPath), "error.log");
  fs.writeFileSync(logPath, err.stack || err.message);
  process.exit(1);
});

process.on("unhandledRejection", (reason) => {
  const fs = require("fs");
  const path = require("path");
  const logPath = path.join(path.dirname(process.execPath), "error.log");
  fs.writeFileSync(logPath, String(reason?.stack || reason));
  process.exit(1);
});

const { isMinecraftRunning, getMinecraftRemoteHost } = require("./src/detectMinecraft");
const { setHighPriority, setNormalPriority, pinMinecraftToPCores } = require("./src/processPriority");
const { lowerBackgroundNoise, restoreBackgroundNoise } = require("./src/backgroundLimiter");
const { measureNetwork, setMode, setServerHost, getImprovement, getLocalGateway } = require("./src/jitterMonitor");
const {
  enableLowLatencyTimers,
  restoreTimers,
  optimizeTcpStack,
  restoreTcpStack,
  applyQoSPolicy,
  removeQoSPolicy,
  flushDNS,
  isRunningAsAdmin
} = require("./src/timerResolution");

// ─── Estado global ────────────────────────────────────────────────────────────
let isOptimized = false;
let monitorInterval = null;
let watchdogInterval = null;
let currentMC = null;

const POLL_INTERVAL_MS = 1000;
const WATCHDOG_INTERVAL_MS = 3000;

// ─── Activar optimizaciones ───────────────────────────────────────────────────
async function activateOptimizations(mc) {
  if (isOptimized) return;

  const admin = await isRunningAsAdmin();
  if (!admin) {
    console.warn("[OPT]  No se tienen permisos de administrador. Algunas optimizaciones no aplicarán.");
  }

  console.log(`[OPT]  Minecraft detectado (PID: ${mc.pid}, RAM: ${mc.memoryMB ?? "?"}MB)`);

  await flushDNS();
  console.log("[OPT]  DNS caché limpiado");

  enableLowLatencyTimers();
  if (admin) optimizeTcpStack();
  if (admin) applyQoSPolicy();

  const ok = await setHighPriority(mc.pid);
  console.log(`[OPT] ⬆ Prioridad CPU: ${ok ? "High ✓" : "sin cambio (¿falta admin?)"}`);

  const pinned = await pinMinecraftToPCores(mc.pid);
  if (pinned) console.log("[OPT]  Minecraft fijado a P-cores ✓");

  lowerBackgroundNoise();
  console.log("[OPT]  Procesos de fondo → BelowNormal");

  setTimeout(async () => {
    try {
      const serverIP = await getMinecraftRemoteHost(mc.pid);
      if (serverIP) {
        setServerHost(serverIP);
        console.log(`\n[OPT]  Servidor detectado: ${serverIP}`);
      }
      const gw = await getLocalGateway();
      if (gw) console.log(`[OPT]  Gateway local: ${gw}`);
    } catch { /* no crítico */ }
  }, 5000);

  isOptimized = true;
  currentMC = mc;

  setMode("baseline");
  setTimeout(() => setMode("optimized"), 15000);

  startNetworkMonitor();
}

// ─── Desactivar optimizaciones ────────────────────────────────────────────────
function deactivateOptimizations() {
  if (!isOptimized) return;

  console.log("\n[OPT]  Minecraft cerrado. Revirtiendo optimizaciones...");

  stopNetworkMonitor();
  restoreTimers();
  restoreTcpStack();
  removeQoSPolicy();
  restoreBackgroundNoise();
  if (currentMC) setNormalPriority(currentMC.pid);

  const improvement = getImprovement();
  if (improvement) {
    console.log("\n[OPT]  Resumen de sesión:");
    console.log(`  Ping:   ${improvement.baselineAvg}ms → ${improvement.optimizedAvg}ms (Δ${improvement.avgPingDelta}ms)`);
    console.log(`  Jitter: ${improvement.jitterBaseline}ms → ${improvement.jitterOptimized}ms`);
    console.log(`  P95:    Δ${improvement.p95Delta}ms | P99: Δ${improvement.p99Delta}ms`);
  }

  isOptimized = false;
  currentMC = null;
  setMode("idle");
}

// ─── Monitor de red ───────────────────────────────────────────────────────────
function startNetworkMonitor() {
  monitorInterval = setInterval(async () => {
    try {
      const metrics = await measureNetwork();
      const filled = Math.round((metrics.stability ?? 0) / 10);
      const stabilityBar = "█".repeat(filled) + "░".repeat(10 - filled);

      if (metrics.ping !== null) {
        process.stdout.write(
          `\r[NET] Ping: ${String(metrics.ping).padStart(4)}ms | ` +
          `Jitter: ${String(metrics.jitter).padStart(5)}ms | ` +
          `P95: ${String(metrics.p95 ?? "-").padStart(5)}ms | ` +
          `Estabilidad: [${stabilityBar}] ${metrics.stability ?? 0}%`
        );
      } else {
        process.stdout.write("\r[NET] ⚠ Sin respuesta de red...");
      }
    } catch { /* ignorar error puntual de ping */ }
  }, POLL_INTERVAL_MS);
}

function stopNetworkMonitor() {
  if (monitorInterval) {
    clearInterval(monitorInterval);
    monitorInterval = null;
    process.stdout.write("\n");
  }
}

// ─── Watchdog ─────────────────────────────────────────────────────────────────
async function runWatchdog() {
  try {
    const mc = await isMinecraftRunning();
    if (mc && !isOptimized) {
      await activateOptimizations(mc);
    } else if (!mc && isOptimized) {
      deactivateOptimizations();
    }
  } catch { /* ignorar error de detección puntual */ }
}

// ─── Inicio ───────────────────────────────────────────────────────────────────
async function start() {
  console.log("[OPT]  Optimizador de Minecraft iniciado");
  console.log("[OPT] Esperando que Minecraft se abra...\n");
  console.log("[OPT] Este optimizador fue creado por zFerchou\n");

  await runWatchdog();
  watchdogInterval = setInterval(runWatchdog, WATCHDOG_INTERVAL_MS);
}

function stop() {
  if (watchdogInterval) clearInterval(watchdogInterval);
  deactivateOptimizations();
}

process.on("SIGINT", () => {
  console.log("\n[OPT] Deteniendo optimizador...");
  stop();
  process.exit(0);
});

start();