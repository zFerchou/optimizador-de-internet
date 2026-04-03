const { exec } = require("child_process");

function isMinecraftRunning() {
  return new Promise((resolve) => {

    // Primero intentar con PowerShell (una sola línea, sin saltos)
    const cmd = `powershell -NoProfile -Command "$p = Get-Process -Name 'Minecraft.Windows' -ErrorAction SilentlyContinue | Select-Object Id,CPU,WorkingSet64; if ($p) { $p | ConvertTo-Json -Compress } else { Write-Output 'null' }"`;

    exec(cmd, { windowsHide: true }, (err, stdout) => {
      const raw = stdout ? stdout.trim() : "";

      // Si PowerShell funcionó y encontró el proceso
      if (!err && raw && raw !== "null") {
        try {
          const data = JSON.parse(raw);
          const proc = Array.isArray(data) ? data[0] : data;
          return resolve({
            pid: proc.Id,
            name: "Minecraft Bedrock",
            cpuTime: proc.CPU,
            memoryMB: Math.round(proc.WorkingSet64 / 1024 / 1024)
          });
        } catch { /* caer al fallback */ }
      }

      // Fallback: tasklist (más compatible, siempre funciona)
      exec("tasklist /FO CSV /NH", { windowsHide: true }, (err2, stdout2) => {
        if (err2 || !stdout2) return resolve(null);

        const line = stdout2
          .toLowerCase()
          .split("\n")
          .find(l => l.includes("minecraft.windows.exe"));

        if (!line) return resolve(null);

        const parts = line.replace(/"/g, "").split(",");
        const pid = parseInt(parts[1], 10);

        if (isNaN(pid)) return resolve(null);

        resolve({ pid, name: "Minecraft Bedrock", memoryMB: null });
      });
    });
  });
}

function getMinecraftRemoteHost(pid) {
  return new Promise((resolve) => {
    if (!pid) return resolve(null);

    // Una sola línea, sin saltos de línea
    const cmd = `powershell -NoProfile -Command "$c = Get-NetUDPEndpoint -OwningProcess ${pid} -ErrorAction SilentlyContinue | Where-Object { $_.RemoteAddress -and $_.RemoteAddress -ne '0.0.0.0' -and $_.RemoteAddress -ne '::' } | Select-Object -First 1; if ($c) { $c.RemoteAddress } else { 'null' }"`;

    exec(cmd, { windowsHide: true }, (err, stdout) => {
      if (err || !stdout) return resolve(null);
      const ip = stdout.trim();
      resolve(ip === "null" || !ip ? null : ip);
    });
  });
}

module.exports = { isMinecraftRunning, getMinecraftRemoteHost };