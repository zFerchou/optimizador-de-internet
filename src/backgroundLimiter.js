const { setPriorityByNames } = require("./processPriority");

// ─── Procesos que compiten por red/CPU ────────────────────────────────────────
// Separados en grupos según el impacto que tienen:
//   networkHeavy: procesos que usan mucho ancho de banda
//   cpuHeavy:     procesos que consumen CPU pero poco ancho de banda
const BACKGROUND_PROCESSES = {
  networkHeavy: [
    "brave", "chrome", "msedge", "firefox", "opera",  // navegadores
    "steam", "epicgameslauncher", "battlenet",         // launchers de juegos
    "onedrive", "googledrivesync", "dropbox",          // sync en la nube
    "spotify",                                         // streaming de audio
    "teams", "zoom", "slack"                           // videollamadas / chat
  ],
  cpuHeavy: [
    "discord",    // Discord usa mucho CPU en idle por Electron
    "antimalware", "msmpeng", "mbam",                  // antivirus
    "searchindexer", "wsappx"                          // indexación de Windows
  ]
};

const ALL_PATTERNS = [
  ...BACKGROUND_PROCESSES.networkHeavy,
  ...BACKGROUND_PROCESSES.cpuHeavy
];

/**
 * Baja la prioridad de todos los procesos de ruido de fondo.
 * Usa un solo comando PowerShell (batch) en lugar de uno por proceso.
 */
function lowerBackgroundNoise() {
  setPriorityByNames(ALL_PATTERNS, "BelowNormal");
}

/**
 * Restaura la prioridad de todos los procesos de ruido de fondo.
 */
function restoreBackgroundNoise() {
  setPriorityByNames(ALL_PATTERNS, "Normal");
}

module.exports = {
  lowerBackgroundNoise,
  restoreBackgroundNoise,
  BACKGROUND_PROCESSES
};