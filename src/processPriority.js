const { exec } = require("child_process");

// ─── Prioridad de proceso ─────────────────────────────────────────────────────

function setPriority(pid, level) {
  return new Promise((resolve) => {
    const cmd = `powershell -NoProfile -Command "try { $p = Get-Process -Id ${pid} -ErrorAction Stop; $p.PriorityClass = '${level}'; Write-Output 'ok' } catch { Write-Output $_.Exception.Message }"`;
    exec(cmd, { windowsHide: true }, (err, stdout) => {
      resolve(!err && stdout.trim() === "ok");
    });
  });
}

function setHighPriority(pid) { return setPriority(pid, "High"); }
function setNormalPriority(pid) { return setPriority(pid, "Normal"); }

// ─── Prioridad por nombre (batch) ─────────────────────────────────────────────

function setPriorityByNames(names, level) {
  if (!names || !names.length) return;

  const filter = names.map(n => `$_.Name -like '*${n}*'`).join(" -or ");
  const cmd = `powershell -NoProfile -Command "Get-Process -ErrorAction SilentlyContinue | Where-Object { ${filter} } | ForEach-Object { try { $_.PriorityClass = '${level}' } catch {} }"`;

  exec(cmd, { windowsHide: true });
}

function setLowPriorityByName(name) { setPriorityByNames([name], "BelowNormal"); }
function restorePriorityByName(name) { setPriorityByNames([name], "Normal"); }

// ─── Afinidad de CPU ──────────────────────────────────────────────────────────

function detectCoreTopology() {
  return new Promise((resolve) => {
    const cmd = `powershell -NoProfile -Command "$c = Get-WmiObject -Class Win32_Processor | Select-Object -First 1; Write-Output ($c.NumberOfLogicalProcessors.ToString() + ',' + $c.NumberOfCores.ToString())"`;

    exec(cmd, { windowsHide: true }, (err, stdout) => {
      if (err || !stdout) return resolve(null);

      const [logical, physical] = stdout.trim().split(",").map(Number);
      if (!logical || !physical) return resolve(null);

      const hasHybrid = logical > physical * 2;
      const pCoreLogical = hasHybrid ? Math.round((logical - physical) * 2) : logical;
      const pCoreMask = (1 << pCoreLogical) - 1;

      resolve({ total: logical, pCores: pCoreLogical, hasHybrid, pCoreMask });
    });
  });
}

function setCpuAffinity(pid, mask) {
  return new Promise((resolve) => {
    const cmd = `powershell -NoProfile -Command "try { $p = Get-Process -Id ${pid} -ErrorAction Stop; $p.ProcessorAffinity = ${mask}; Write-Output 'ok' } catch { Write-Output $_.Exception.Message }"`;
    exec(cmd, { windowsHide: true }, (err, stdout) => {
      resolve(!err && stdout.trim() === "ok");
    });
  });
}

async function pinMinecraftToPCores(pid) {
  const topology = await detectCoreTopology();
  if (!topology || !topology.hasHybrid) return false;
  return setCpuAffinity(pid, topology.pCoreMask);
}

module.exports = {
  setHighPriority,
  setNormalPriority,
  setLowPriorityByName,
  restorePriorityByName,
  setPriorityByNames,
  setCpuAffinity,
  pinMinecraftToPCores,
  detectCoreTopology
};