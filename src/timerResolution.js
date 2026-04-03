const { exec } = require("child_process");

function enableLowLatencyTimers() {
  exec("powershell -NoProfile -Command \"powercfg /setactive SCHEME_MIN\"", { windowsHide: true });
  exec("powershell -NoProfile -Command \"[System.Diagnostics.Process]::GetCurrentProcess().PriorityClass='High'\"", { windowsHide: true });
  exec("powershell -NoProfile -Command \"powercfg /SETDCVALUEINDEX SCHEME_MIN 2a737441-1930-4402-8d77-b2bebba308a3 48e6b7a6-50f5-4782-a5d4-53bb8f07e226 0\"", { windowsHide: true });
}

function restoreTimers() {
  exec("powershell -NoProfile -Command \"powercfg /setactive SCHEME_BALANCED\"", { windowsHide: true });
}

function optimizeTcpStack() {
  const commands = [
    // Deshabilitar auto-tuning — la causa principal de variación de ping en Telmex
    "netsh int tcp set global autotuninglevel=disabled",
    // Deshabilitar algoritmo de Nagle — reduce latencia en paquetes pequeños de MC
    "netsh int tcp set global nagle=disabled",
    // Heuristics off — evita que Windows cambie parámetros TCP solo
    "netsh int tcp set heuristics disabled",
    // RSS (Receive Side Scaling) — mejor distribución en multi-core
    "netsh int tcp set global rss=enabled",
    // ECN deshabilitado — algunos routers de ISP lo manejan mal y añaden latencia
    "netsh int tcp set global ecncapability=disabled",
    // Timestamps off — reduce overhead por paquete
    "netsh int tcp set global timestamps=disabled",
    // Registros de buffers TCP en el registry
    "Set-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters' -Name 'TcpMaxDataRetransmissions' -Value 3 -ErrorAction SilentlyContinue",
    "Set-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters' -Name 'DefaultTTL' -Value 64 -ErrorAction SilentlyContinue"
  ];
  // Separar netsh de Set-ItemProperty porque son comandos distintos
  const netshCmds = commands.filter(c => c.startsWith("netsh"));
  const psCmds = commands.filter(c => !c.startsWith("netsh"));

  netshCmds.forEach(cmd => exec(cmd, { windowsHide: true }));
  if (psCmds.length) exec(`powershell -NoProfile -Command "${psCmds.join("; ")}"`, { windowsHide: true });
}

function restoreTcpStack() {
  const netshCmds = [
    "netsh int tcp set global autotuninglevel=normal",
    "netsh int tcp set global nagle=enabled",
    "netsh int tcp set heuristics enabled",
    "netsh int tcp set global ecncapability=default",
    "netsh int tcp set global timestamps=default"
  ];
  const psCmds = [
    "Set-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters' -Name 'TcpMaxDataRetransmissions' -Value 5 -ErrorAction SilentlyContinue"
  ];
  netshCmds.forEach(cmd => exec(cmd, { windowsHide: true }));
  exec(`powershell -NoProfile -Command "${psCmds.join("; ")}"`, { windowsHide: true });
}

function applyQoSPolicy() {
  const remove = "Remove-NetQosPolicy -Name 'MinecraftQoS' -Confirm:$false -ErrorAction SilentlyContinue";
  const create = "New-NetQosPolicy -Name 'MinecraftQoS' -AppPathNameMatchCondition 'Minecraft.Windows.exe' -IPProtocolMatchCondition Both -DSCPAction 46 -NetworkProfile All -ErrorAction SilentlyContinue";
  exec(`powershell -NoProfile -Command "${remove}; ${create}"`, { windowsHide: true });
}

function removeQoSPolicy() {
  exec("powershell -NoProfile -Command \"Remove-NetQosPolicy -Name 'MinecraftQoS' -Confirm:$false -ErrorAction SilentlyContinue\"", { windowsHide: true });
}

function flushDNS() {
  return new Promise((resolve) => {
    exec("ipconfig /flushdns", { windowsHide: true }, (err) => resolve(!err));
  });
}

function isRunningAsAdmin() {
  return new Promise((resolve) => {
    exec("whoami /groups", { windowsHide: true }, (err, stdout) => {
      if (err || !stdout) return resolve(false);
      const isAdmin = stdout.includes("S-1-16-12288") || stdout.toLowerCase().includes("s-1-5-32-544");
      resolve(isAdmin);
    });
  });
}

module.exports = {
  enableLowLatencyTimers,
  restoreTimers,
  optimizeTcpStack,
  restoreTcpStack,
  applyQoSPolicy,
  removeQoSPolicy,
  flushDNS,
  isRunningAsAdmin
};