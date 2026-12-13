// HeistBall · Designed by Dairema9
const canvas = document.getElementById("campo");
const ctx = canvas.getContext("2d");
const $ = (id) => document.getElementById(id);

// ===================== CAMPO =====================
const FPS = 60, DURACION = 120, POSTE_R = 6;
const X_DELANTERO = 0.40;   // posición inicial del jugador principal (delantero), como fracción del ancho
const CAMPO_GRANDE = [1280, 720, 120], CAMPO_CHICO = [1088, 612, 95];   // ancho, alto, mitad de la boca de gol
let W = 1280, H = 720, XMIN = 40, XMAX = W - 40, CY = H / 2, GY1 = CY - 120, GY2 = CY + 120;
let ESC = 1;   // escala de dibujo (nitidez en pantallas grandes y de alta densidad)

// ===================== ESTADO =====================
let estado = "menu";   // menu | llave | cuenta | jugando | pausa | gol | fin
let marcador = { rojo: 0, azul: 0 }, tiempo = DURACION * FPS, prorroga = false;
let tiempoGol = 0, temblor = 0, ganador = null, equipoGol = "rojo", cuenta = 0, frame = 0, ultimoSeg = -1;
let particulas = [], pistas = 2, pistaActiva = false;
let modo = "bot", dificultad = "medio", conEquipo = true, conHabilidades = true, hayPortero = true;
const nuevasStats = () => ({ rojo: { tiros: 0, pos: 0, poderes: 0 }, azul: { tiros: 0, pos: 0, poderes: 0 } });
let stats = nuevasStats();
const esTactil = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
const ui = { rojo: $("golesRojo"), azul: $("golesAzul"), tiempo: $("tiempo") };

// ===================== AJUSTES Y RÉCORDS (se guardan en el navegador) =====================
const cargar = (k, def) => { try { return Object.assign(def, JSON.parse(localStorage.getItem(k)) || {}); } catch (e) { return def; } };
const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const CFG = cargar("heistball_cfg", { modo: "bot", conEquipo: true, dificultad: "medio", conHabilidades: true, vol: 0 });
const REC = cargar("heistball_rec", { copas: 0, victorias: 0, partidas: 0 });
({ modo, conEquipo, dificultad, conHabilidades } = CFG);

// Dificultad de la IA
const DIF = {
    facil:   { vel: 0.6,  rx: 30, err: 260, rango: 320, tol: 0.5,  pred: 0,  itemR: 120, esp: false },
    medio:   { vel: 0.85, rx: 14, err: 120, rango: 400, tol: 0.35, pred: 3,  itemR: 220, esp: true },
    dificil: { vel: 1.0,  rx: 6,  err: 40,  rango: 480, tol: 0.2,  pred: 8,  itemR: 350, esp: true },
    experto: { vel: 1.08, rx: 3,  err: 18,  rango: 540, tol: 0.14, pred: 10, itemR: 450, esp: true }
};
const NOM_DIF = { facil: "Fácil", medio: "Medio", dificil: "Difícil", experto: "Experto" };
if (!["1v1", "bot", "torneo"].includes(modo)) modo = "bot";
if (!DIF[dificultad]) dificultad = "medio";

// Torneo contra el bot: 4 rondas de dificultad creciente
const RONDAS = [{ n: "Octavos", dif: "facil" }, { n: "Cuartos", dif: "medio" }, { n: "Semifinal", dif: "dificil" }, { n: "Final", dif: "experto" }];
const RIVALES = ["Tiburones", "Relámpago", "Dragones", "Halcones", "Lobos", "Titanes", "Cobras", "Fénix", "Panteras", "Vikingos"];
const COL_AZUL = ["#3b82f6", "#1737a0"];
const PALETA = [COL_AZUL, ["#a855f7", "#5b21b6"], ["#14b8a6", "#0f766e"], ["#f97316", "#9a3412"]];
let ronda = 0, torneoRivales = [];
const rivalNombre = () => torneoRivales[ronda] || "Rival";
function iniciarTorneo() { ronda = 0; torneoRivales = RIVALES.slice().sort(() => Math.random() - 0.5).slice(0, RONDAS.length); }

// ===================== TECLAS CONFIGURABLES =====================
const CTRL_DEF = {
    p1: { u: ["KeyW"], d: ["KeyS"], l: ["KeyA"], r: ["KeyD"], p: ["ControlLeft", "ShiftLeft"], s: ["Space"] },
    p2: { u: ["ArrowUp"], d: ["ArrowDown"], l: ["ArrowLeft"], r: ["ArrowRight"], p: ["Enter"], s: ["ShiftRight"] }
};
const CTRL = JSON.parse(JSON.stringify(CTRL_DEF));
try {
    const g = JSON.parse(localStorage.getItem("heistball_ctrl"));
    if (g) for (const pl of ["p1", "p2"]) for (const a in CTRL_DEF[pl])
        if (g[pl] && Array.isArray(g[pl][a]) && g[pl][a].length) CTRL[pl][a] = g[pl][a];
} catch (e) {}
const guardarCtrl = () => guardar("heistball_ctrl", CTRL);
function resetCtrl() { for (const pl in CTRL_DEF) for (const a in CTRL_DEF[pl]) CTRL[pl][a] = CTRL_DEF[pl][a].slice(); guardarCtrl(); }
const teclaDeJuego = (code) => Object.values(CTRL).some(pl => Object.values(pl).some(arr => arr.includes(code)));
let esperando = null;   // {p, a} mientras se reasigna una tecla

// ===================== ENTIDADES =====================
const POWERS = {
    grande:   { e: "🔍", c: "#a855f7", d: 480 },   // jugador gigante
    rapido:   { e: "⚡", c: "#facc15", d: 480 },   // más velocidad
    tiro:     { e: "💥", c: "#f97316", d: 600 },   // disparo potente
    iman:     { e: "🧲", c: "#ef4444", d: 540 },   // atrae el balón
    hielo:    { e: "❄️", c: "#38bdf8", d: 150 },   // congela al rival
    portero:  { e: "🧤", c: "#22c55e", d: 600 },   // portero gigante
    escudo:   { e: "🛡️", c: "#fbbf24", d: 420 },   // nadie te quita el balón ni te afecta el rival
    energia:  { e: "🔋", c: "#84cc16", d: 360 },   // esprint infinito
    lento:    { e: "🐌", c: "#a3a3a3", d: 300 },   // ralentiza al rival
    invertir: { e: "🔀", c: "#f472b6", d: 270 }    // invierte los controles del rival
};
const ENEMIGO = new Set(["hielo", "lento", "invertir"]);   // poderes que afectan al rival

const jugadores = [
    { id: "rojo", x: 0, y: CY, sx: 0, vx: 0, vy: 0, r: 30, kick: 0, cool: 0, cargando: false, carga: 0, color: "#ff4757", oscuro: "#a31526", k: CTRL.p1 },
    { id: "azul", x: 0, y: CY, sx: 0, vx: 0, vy: 0, r: 30, kick: 0, cool: 0, cargando: false, carga: 0, color: COL_AZUL[0], oscuro: COL_AZUL[1], k: CTRL.p2 }
];
const [j1, j2] = jugadores;
jugadores.forEach((j, i) => {
    j.sx = j.x = W * (i ? 1 - X_DELANTERO : X_DELANTERO);
    Object.assign(j, { dir: i ? Math.PI : 0, energia: 100, agotado: false, pad: null, cogerCool: 0, ef: {}, tap: false, tope: false, rival: jugadores[1 - i] });
    j.gk = { x: i ? XMAX - 20 : XMIN + 20, y: CY, r: 14, vy: 0, obj: CY, err: 0 };
});

// Compañeros despistados (5 por equipo, posiciones como fracción del campo)
// El jugador principal es el delantero (X_DELANTERO): todos sus compañeros se colocan por detrás de él.
const FORMACION = [[0.15, 0.30], [0.15, 0.70], [0.26, 0.50], [0.33, 0.18], [0.33, 0.82]];   // 2 defensas, 1 medio, 2 interiores
const botsTodos = [];
let bots = botsTodos;   // activos: todos (con equipo) o ninguno (solo)
jugadores.forEach((j, i) => {
    for (const [fx, fy] of FORMACION) {
        const hx = W * (i ? 1 - fx : fx), hy = H * fy;
        botsTodos.push({ eq: j.id, color: j.color, oscuro: j.oscuro, r: 19, fx, fy, lado: i, hx, hy, x: hx, y: hy, vx: 0, vy: 0,
                         cool: 0, dorm: 0, fase: Math.random() * 40 | 0, ex: 0, ey: 0 });
    }
});

const balon = { x: W / 2, y: CY, r: 14, vx: 0, vy: 0, ang: 0, spin: 0 };
const postes = [[XMIN, GY1], [XMIN, GY2], [XMAX, GY1], [XMAX, GY2]];
let poseedor = null, robo = 0, contacto = 0, items = [], spawnT = 240;

// ===================== ENTRADA: TECLADO =====================
const teclas = {}, raton = { x: 0, y: 0, activo: false };
const touch = { ax: 0, ay: 0, disp: false, corre: false, mira: null, tap: false };
const dn = (arr) => arr.some(c => teclas[c]);
const bloquear = ["Space", "Enter", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
const limpiarTeclas = () => { for (const k in teclas) teclas[k] = false; };

// Evita teclas "pegadas": el estado real de Ctrl/Shift/botón corrige el guardado
function sincronizar(e) {
    if (!e.ctrlKey) { teclas.ControlLeft = false; teclas.ControlRight = false; }
    if (!e.shiftKey) { teclas.ShiftLeft = false; teclas.ShiftRight = false; }
    if (e.metaKey || e.altKey) limpiarTeclas();
    if (e.buttons !== undefined && !(e.buttons & 1)) teclas.Mouse0 = false;
}

function atras() {   // Esc
    if ($("menu").classList.contains("ver-ayuda")) $("menu").classList.remove("ver-ayuda");
    else if (estado === "jugando") estado = "pausa";
    else if (estado === "pausa") estado = "jugando";
    else if (estado === "llave" || estado === "fin") volverMenu();
}
function accion(code) {   // Espacio / Enter
    if (estado === "menu") { if (code === "Enter" && !$("menu").classList.contains("ver-ayuda")) jugarDesdeMenu(); }
    else if (estado === "llave") nuevaPartida(true);
    else if (estado === "fin") continuarFin();
    else if (estado === "pausa") alternarPausa();
}

window.addEventListener("keydown", (e) => {
    sincronizar(e);
    if (esperando) {   // reasignando una tecla desde el menú
        e.preventDefault();
        if (e.code !== "Escape") asignarTecla(e.code);
        esperando = null; renderTeclas(); renderControles();
        return;
    }
    const enBoton = !!(e.target && e.target.closest && e.target.closest("button"));
    if (estado !== "menu") { if (bloquear.includes(e.code) || teclaDeJuego(e.code)) e.preventDefault(); }
    else if (!enBoton && bloquear.includes(e.code)) e.preventDefault();
    teclas[e.code] = true;
    if (estado === "jugando") jugadores.forEach(j => { if (!j.ia && j.k.p.includes(e.code)) j.tap = true; });   // toques rápidos
    if (e.repeat) return;
    iniciarAudio();
    const c = e.code;
    if (c === "KeyM") alternarSonido();
    else if (c === "KeyF") pantallaCompleta();
    else if (c === "KeyP") alternarPausa();
    else if (c === "Escape") atras();
    else if (c === "KeyR" && (estado === "pausa" || (estado === "fin" && modo !== "torneo"))) nuevaPartida(true);
    else if ((c === "Space" || c === "Enter") && !enBoton) accion(c);
});
window.addEventListener("keyup", (e) => { sincronizar(e); teclas[e.code] = false; });
window.addEventListener("blur", () => { limpiarTeclas(); if (estado === "jugando") estado = "pausa"; });
document.addEventListener("visibilitychange", () => { if (document.hidden) { limpiarTeclas(); if (estado === "jugando") estado = "pausa"; } });
// Clic derecho: nunca abre el menú del navegador sobre el juego
window.addEventListener("contextmenu", (e) => { if (estado !== "menu" || (e.target && e.target.closest && e.target.closest("#pantalla"))) e.preventDefault(); });

// ===================== ENTRADA: RATÓN =====================
// En 1 vs Bot y Torneo: el ratón apunta (solo con balón), clic izq. = disparo con carga, clic der. = disparo directo
window.addEventListener("mousedown", (e) => {
    sincronizar(e);
    if (!j1.raton || estado !== "jugando" || (e.target && e.target.closest && e.target.closest("button"))) return;
    iniciarAudio();
    if (e.button === 0) { teclas.Mouse0 = true; j1.tap = true; }
    else if (e.button === 2) patada(j1, 0.75);
    e.preventDefault();
});
window.addEventListener("mouseup", (e) => { if (e.button === 0) teclas.Mouse0 = false; });
window.addEventListener("mousemove", (e) => {
    sincronizar(e);
    const r = canvas.getBoundingClientRect();
    if (!r.width) return;
    raton.x = (e.clientX - r.left) * W / r.width;
    raton.y = (e.clientY - r.top) * H / r.height;
    raton.activo = true;
});

// ===================== ENTRADA: MANDOS =====================
const listaMandos = () => (typeof navigator !== "undefined" && navigator.getGamepads) ? [...navigator.getGamepads()].filter(Boolean) : [];
const prevPad = {};
// Botones de menú: Start = pausa / empezar / continuar, A = continuar, Select = salir al menú
function mandosGlobal() {
    listaMandos().forEach((g, i) => {
        const prev = prevPad[i] || {}, now = {};
        [0, 8, 9].forEach(b => { now[b] = !!(g.buttons[b] && g.buttons[b].pressed); });
        const nuevo = (b) => now[b] && !prev[b];
        if (nuevo(9) || nuevo(0)) {
            if (estado === "menu") jugarDesdeMenu();
            else if (estado === "llave") nuevaPartida(true);
            else if (estado === "fin") continuarFin();
            else if (estado === "pausa") alternarPausa();
            else if (estado === "jugando" && nuevo(9)) alternarPausa();
        }
        if (nuevo(8) && (estado === "pausa" || estado === "fin" || estado === "llave")) volverMenu();
        prevPad[i] = now;
    });
}
function leerMandos() {   // mandos y táctil -> j.pad (el primer mando es el Jugador 1, el segundo el Jugador 2)
    const gps = listaMandos();
    jugadores.forEach((j, i) => {
        if (j.ia) { j.pad = null; return; }
        const g = gps[i];
        let pad = null;
        if (g) {
            const dz = (v) => Math.abs(v) < 0.25 ? 0 : v, b = (k) => !!(g.buttons[k] && g.buttons[k].pressed);
            let ax = dz(g.axes[0] || 0), ay = dz(g.axes[1] || 0);
            if (b(14)) ax = -1; if (b(15)) ax = 1; if (b(12)) ay = -1; if (b(13)) ay = 1;
            const rx = g.axes[2] || 0, ry = g.axes[3] || 0;
            pad = { activo: ax !== 0 || ay !== 0, ax, ay, disp: b(0) || b(2) || b(5) || b(7), corre: b(1) || b(4) || b(6),
                    mira: Math.hypot(rx, ry) > 0.5 ? Math.atan2(ry, rx) : null };
        }
        if (i === 0 && esTactil && (touch.ax || touch.ay || touch.disp || touch.corre || touch.tap || touch.mira !== null)) {
            pad = pad || { activo: false, ax: 0, ay: 0, disp: false, corre: false, mira: null };
            if (Math.hypot(touch.ax, touch.ay) > 0.15) { pad.activo = true; pad.ax = touch.ax; pad.ay = touch.ay; }
            pad.disp = pad.disp || touch.disp || touch.tap; pad.corre = pad.corre || touch.corre;
            if (touch.mira !== null) pad.mira = touch.mira;
            touch.tap = false;
        }
        j.pad = pad;
    });
}

// ===================== AUDIO (WebAudio, sin archivos) =====================
let audio = null, master = null;
const VOLS = [1, 0.5, 0.25, 0], ICONOS_VOL = ["🔊", "🔉", "🔈", "🔇"];
let volIdx = Math.max(0, Math.min(3, CFG.vol | 0));
function iniciarAudio() {
    try {
        if (!audio) {
            audio = new (window.AudioContext || window.webkitAudioContext)();
            master = audio.createGain(); master.gain.value = VOLS[volIdx]; master.connect(audio.destination);
        }
        if (audio.state === "suspended") audio.resume();
    } catch (e) {}
}
function beep(f, dur, tipo = "sine", vol = 0.15, f2 = f) {
    if (!audio || !master || !VOLS[volIdx]) return;
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
    o.type = tipo;
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur);
}
const sonidoGol = () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.3, "triangle", 0.2), i * 110));
const sonidoPitido = () => beep(1800, 0.35, "square", 0.08, 1500);
function alternarSonido() {   // 100 % -> 50 % -> 25 % -> silencio
    volIdx = (volIdx + 1) % VOLS.length;
    if (master) master.gain.value = VOLS[volIdx];
    $("btnSnd").textContent = ICONOS_VOL[volIdx]; guardarCfg();
}
function vibrar(ms, fuerza = 0.5) {   // móvil y mandos
    try { if (esTactil && navigator.vibrate) navigator.vibrate(ms); } catch (e) {}
    listaMandos().forEach(g => { try { if (g.vibrationActuator && g.vibrationActuator.playEffect)
        g.vibrationActuator.playEffect("dual-rumble", { duration: ms, strongMagnitude: fuerza, weakMagnitude: fuerza }).catch(() => {}); } catch (e) {} });
}
function guardarCfg() { Object.assign(CFG, { modo, conEquipo, dificultad, conHabilidades, vol: volIdx }); guardar("heistball_cfg", CFG); }

// ===================== PARTÍCULAS =====================
function chispas(x, y, n, color, vel = 4, vida = 30) {
    for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, v = Math.random() * vel;
        particulas.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vida, max: vida, color, s: 2 + Math.random() * 3 });
    }
}
function confeti() {
    const cols = ["#ffcc00", "#ff4757", "#3b82f6", "#2ed573", "#ffffff"];
    for (let i = 0; i < 120; i++) {
        particulas.push({ x: Math.random() * W, y: -10 - Math.random() * 100, vx: (Math.random() - 0.5) * 3,
            vy: 2 + Math.random() * 4, vida: 120, max: 120, color: cols[i % cols.length], s: 4 + Math.random() * 4, g: 0.05 });
    }
}
function actualizarParticulas() {
    particulas.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += p.g || 0; p.vida--; });
    particulas = particulas.filter(p => p.vida > 0);
}

// ===================== CONTROL DE PARTIDA =====================
function reiniciarPosiciones() {
    Object.assign(balon, { x: W / 2, y: CY, vx: 0, vy: 0, spin: 0 });
    jugadores.forEach(j => {
        Object.assign(j, { x: j.sx, y: CY, vx: 0, vy: 0, kick: 0, cool: 0, cogerCool: 0, ef: {}, r: 30,
                           cargando: false, carga: 0, tope: false, tap: false, energia: 100, agotado: false });
        j.dir = j.sx < W / 2 ? 0 : Math.PI; j.gk.y = CY; j.gk.obj = CY; j.gk.r = 14;
    });
    poseedor = null; items = []; robo = 0; contacto = 0; touch.mira = null;
    bots.forEach(b => Object.assign(b, { x: b.hx, y: b.hy, vx: 0, vy: 0, cool: 0, dorm: 0 }));
}

// Modo Solo: campo ~15 % más pequeño (mismo 16:9) y porterías más estrechas
function aplicarCampo(chico) {
    const [nW, nH, gh] = chico ? CAMPO_CHICO : CAMPO_GRANDE;
    if (nW === W) return;
    W = nW; H = nH; XMAX = W - 40; CY = H / 2; GY1 = CY - gh; GY2 = CY + gh;
    postes.length = 0;
    postes.push([XMIN, GY1], [XMIN, GY2], [XMAX, GY1], [XMAX, GY2]);
    jugadores.forEach((j, i) => { j.sx = W * (i ? 1 - X_DELANTERO : X_DELANTERO); j.gk.x = i ? XMAX - 20 : XMIN + 20; });
    botsTodos.forEach(b => { b.hx = W * (b.lado ? 1 - b.fx : b.fx); b.hy = H * b.fy; });
    fijarResolucion();
}

function configurarModo() {
    if (modo === "torneo" && !torneoRivales.length) iniciarTorneo();
    j1.raton = modo !== "1v1" && !esTactil;   // el ratón solo se usa fuera de pantallas táctiles
    bots = conEquipo ? botsTodos : [];
    hayPortero = conEquipo;                   // en modo Solo no hay porteros
    aplicarCampo(!conEquipo);
    const dif = modo === "torneo" ? RONDAS[ronda].dif : dificultad;
    j2.ia = modo !== "1v1" ? { ...DIF[dif], tx: W / 2, ty: CY, ex: 0, ey: 0, corre: false } : null;
    const col = modo === "torneo" ? PALETA[ronda] : COL_AZUL;   // en torneo cada rival tiene su color
    j2.color = col[0]; j2.oscuro = col[1];
    botsTodos.forEach(b => { if (b.eq === "azul") { b.color = col[0]; b.oscuro = col[1]; } });
    if (document.documentElement) document.documentElement.style.setProperty("--azul", col[0]);
    $("nomAzul").textContent = modo === "torneo" ? rivalNombre().toUpperCase() : "AZUL";
    $("chipModo").textContent = modo === "torneo" ? `🏆 ${RONDAS[ronda].n}` : modo === "bot" ? `🤖 ${NOM_DIF[dificultad]}` : "👥 1 vs 1";
}

function nuevaPartida(jugar) {
    configurarModo();
    marcador = { rojo: 0, azul: 0 }; ui.rojo.innerText = 0; ui.azul.innerText = 0;
    tiempo = DURACION * FPS; prorroga = false; ganador = null; tiempoGol = 0; particulas = []; stats = nuevasStats(); ultimoSeg = -1;
    reiniciarPosiciones(); actualizarMarcadorTiempo();
    estado = jugar ? "cuenta" : "menu"; cuenta = 180;
    if (jugar) { pistaActiva = pistas > 0; if (pistas > 0) pistas--; }
}

function jugarDesdeMenu() {
    iniciarAudio();
    $("menu").classList.add("oculto");
    if (esTactil && !document.fullscreenElement) pantallaCompleta();
    if (modo === "torneo") { iniciarTorneo(); nuevaPartida(false); estado = "llave"; }   // primero se ve el cuadro
    else nuevaPartida(true);
    guardarCfg();
}
function volverMenu() {
    nuevaPartida(false);
    $("menu").classList.remove("oculto", "ver-ayuda");
    actualizarRecord();
}
function alternarPausa() {
    if (estado === "jugando") estado = "pausa";
    else if (estado === "pausa") estado = "jugando";
}

function marcarGol(equipo) {
    marcador[equipo]++; ui[equipo].innerText = marcador[equipo];
    estado = "gol"; tiempoGol = 130; temblor = 20; equipoGol = equipo;
    confeti(); sonidoGol(); vibrar(300, 0.9);
}

function finPartida() {
    estado = "fin";
    ganador = marcador.rojo > marcador.azul ? "ROJO" : marcador.azul > marcador.rojo ? "AZUL" : null;
    if (modo !== "1v1") { REC.partidas++; if (ganador === "ROJO") REC.victorias++; }
    if (modo === "torneo" && ganador === "ROJO" && ronda === RONDAS.length - 1) { REC.copas++; confeti(); confeti(); }
    guardar("heistball_rec", REC);
    sonidoPitido(); setTimeout(sonidoPitido, 300); setTimeout(sonidoPitido, 600);
}

// Tras el final: en torneo avanza el cuadro (o vuelve a empezar si te eliminan)
function continuarFin() {
    if (modo === "torneo") {
        if (ganador === "ROJO" && ronda < RONDAS.length - 1) { ronda++; estado = "llave"; nuevaPartida(false); estado = "llave"; }
        else if (ganador === "ROJO") { iniciarTorneo(); volverMenu(); }     // campeón: de vuelta al menú
        else { iniciarTorneo(); nuevaPartida(false); estado = "llave"; }    // eliminado: cuadro nuevo
        return;
    }
    nuevaPartida(true);
}

// ===================== DISPARO =====================
const manual = (j) => !!(j.ia || (j.raton && raton.activo) || (j.pad && j.pad.mira !== null));
function angDisparo(j) {   // ratón o stick derecho apuntan libres; si no, hacia donde miras
    if (j.pad && j.pad.mira !== null) return j.pad.mira;
    return (j.raton && raton.activo) ? Math.atan2(raton.y - balon.y, raton.x - balon.x) : j.dir;
}
const nrm = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// Ayuda a la puntería (teclado y táctil): si el tiro se queda un poco fuera de los palos, se corrige hacia la portería
function asistir(j, ang) {
    const gx = j.sx < W / 2 ? XMAX : XMIN, dx = gx - balon.x;
    if (Math.abs(dx) > 650 || Math.cos(ang) * dx <= 0) return ang;
    const base = Math.atan2(CY - balon.y, dx);
    const r1 = nrm(Math.atan2(GY1 + 14 - balon.y, dx) - base), r2 = nrm(Math.atan2(GY2 - 14 - balon.y, dx) - base);
    const lo = Math.min(r1, r2), hi = Math.max(r1, r2), rel = nrm(ang - base);
    if (rel >= lo && rel <= hi) return ang;
    if (rel < lo && rel > lo - 0.16) return base + lo;
    if (rel > hi && rel < hi + 0.16) return base + hi;
    return ang;
}
const angFinal = (j) => manual(j) ? angDisparo(j) : asistir(j, angDisparo(j));

function patada(j, carga = 0.6) {
    if (poseedor !== j || j.ef.hielo > 0) return;
    const p = (j.ef.tiro > 0 ? 12 : 8) + 16 * carga;   // de 8 (toque) a 24 (máxima carga)
    const ang = angFinal(j);
    poseedor = null; j.cogerCool = 20; j.kick = 10; contacto = 0;
    balon.vx = Math.cos(ang) * p + j.vx * 0.5;
    balon.vy = Math.sin(ang) * p + j.vy * 0.5;
    // Efecto: si te mueves de lado al disparar, el balón sale desviado y se curva de vuelta
    const lateral = j.vx * -Math.sin(ang) + j.vy * Math.cos(ang);
    balon.spin = -Math.max(-0.014, Math.min(0.014, lateral * 0.0035)) * (0.6 + carga);
    stats[j.id].tiros++;
    if (j === j1) touch.mira = null;
    chispas(balon.x, balon.y, 8 + Math.round(carga * 16), j.ef.tiro > 0 ? "#f97316" : "#ffffff", 5, 20);
    beep(160 + carga * 90, 0.15, "square", 0.2, 60);
    vibrar(30 + carga * 50, 0.3 + carga * 0.6);
}

// ===================== IA DEL JUGADOR PRINCIPAL =====================
function controlIA(j) {
    const d = j.ia, rivalX = j.sx < W / 2 ? XMAX : XMIN;
    if (frame % d.rx === 0) {
        d.ex = (Math.random() - 0.5) * d.err; d.ey = (Math.random() - 0.5) * d.err;
        let tx = balon.x + balon.vx * d.pred + d.ex, ty = balon.y + balon.vy * d.pred + d.ey;
        const it = items.find(i => Math.hypot(i.x - j.x, i.y - j.y) < d.itemR);
        if (poseedor === j) { tx = rivalX; ty = CY + d.ey * 1.2; }
        else if (it) { tx = it.x; ty = it.y; }
        d.tx = tx; d.ty = ty;
    }
    if (poseedor === j) {
        const apunta = Math.atan2(CY + d.ey - j.y, rivalX - j.x);
        if (Math.abs(j.x - rivalX) < d.rango && Math.abs(nrm(apunta - j.dir)) < d.tol) patada(j, 0.55 + Math.random() * 0.45);
    }
    const dx = d.tx - j.x, dy = d.ty - j.y, dist = Math.hypot(dx, dy);
    d.corre = d.esp && dist > 180 && j.energia > 35;   // la IA también esprinta
    return dist > 6 ? [dx / dist, dy / dist] : [0, 0];
}

// ===================== MOVIMIENTO =====================
function moverJugador(j) {
    const ef = j.ef;
    if (!j.ia) {   // mantén el botón para cargar; al soltar, disparas (la carga llega al tope en ~0,6 s)
        const pulsa = dn(j.k.p) || (j.raton && teclas.Mouse0) || (j.pad && j.pad.disp) || j.tap;
        j.tap = false;   // un toque rapidísimo también cuenta
        if (pulsa && poseedor === j && !(ef.hielo > 0)) {
            j.cargando = true; j.carga = Math.min(1, j.carga + 1 / 35);
            if (j.carga >= 1 && !j.tope) { j.tope = true; beep(1000, 0.07, "triangle", 0.12); }
        } else {
            if (j.cargando && !pulsa && poseedor === j) patada(j, j.carga);
            if (!pulsa || poseedor !== j) { j.cargando = false; j.carga = 0; j.tope = false; }
        }
    }
    let ax = (dn(j.k.r) ? 1 : 0) - (dn(j.k.l) ? 1 : 0);
    let ay = (dn(j.k.d) ? 1 : 0) - (dn(j.k.u) ? 1 : 0);
    if (j.pad && j.pad.activo) { ax = j.pad.ax; ay = j.pad.ay; }   // mando o joystick táctil (analógico)
    if (j.ia) [ax, ay] = controlIA(j);
    if (ef.invertir > 0) { ax = -ax; ay = -ay; }
    if (ef.hielo > 0) { ax = 0; ay = 0; }     // congelado
    const len = Math.hypot(ax, ay);
    if (len) {
        ax /= len; ay /= len;                  // diagonal sin ventaja de velocidad
        const t = Math.atan2(ay, ax);          // la dirección se gira suavemente
        j.dir += nrm(t - j.dir) * 0.3;
    }
    // Esprint con barra de energía
    const quiere = j.ia ? j.ia.corre : (dn(j.k.s) || (j.pad && j.pad.corre));
    const infinita = ef.energia > 0;
    const corre = !!quiere && len > 0 && (infinita || (j.energia > 0 && !j.agotado));
    if (corre) {
        if (!infinita) { j.energia = Math.max(0, j.energia - 0.9); if (j.energia === 0) j.agotado = true; }
        if (frame % 3 === 0) chispas(j.x, j.y, 1, "rgba(255,255,255,0.6)", 0.8, 14);
    } else {
        j.energia = Math.min(100, j.energia + 0.35);
        if (j.agotado && j.energia > 25) j.agotado = false;
    }
    const acc = (ef.rapido > 0 ? 1.7 : 1.0) * (j.ia ? j.ia.vel : 1) * (corre ? 1.6 : 1) * (ef.lento > 0 ? 0.55 : 1) * Math.min(1, len);
    j.vx = (j.vx + ax * acc) * 0.87;
    j.vy = (j.vy + ay * acc) * 0.87;
    j.r += ((ef.grande > 0 ? 44 : 30) - j.r) * 0.15;
    for (const k in ef) if (ef[k] > 0) ef[k]--;
    if (j.cogerCool > 0) j.cogerCool--;
    j.x += j.vx; j.y += j.vy;
    if (j.x < XMIN + j.r) { j.x = XMIN + j.r; j.vx = 0; }
    if (j.x > XMAX - j.r) { j.x = XMAX - j.r; j.vx = 0; }
    if (j.y < j.r) { j.y = j.r; j.vy = 0; }
    if (j.y > H - j.r) { j.y = H - j.r; j.vy = 0; }
    if (j.cool > 0) j.cool--;
    if (j.kick > 0) j.kick--;
}

function separarJugadores() {
    const todos = [...jugadores, ...bots];
    for (let i = 0; i < todos.length; i++) for (let k = i + 1; k < todos.length; k++) {
        const a = todos[i], b = todos[k], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = a.r + b.r;
        if (d < min && d > 0) {
            const nx = dx / d, ny = dy / d, o = (min - d) / 2;
            a.x -= nx * o; a.y -= ny * o; b.x += nx * o; b.y += ny * o;
        }
    }
    // Los porteros son sólidos: nadie los atraviesa ni los empuja
    if (hayPortero) for (const j of jugadores) {
        const g = j.gk;
        for (const c of todos) {
            const dx = c.x - g.x, dy = c.y - g.y, d = Math.hypot(dx, dy), min = c.r + g.r;
            if (d < min && d > 0) { c.x = g.x + dx / d * min; c.y = g.y + dy / d * min; c.vx *= 0.5; c.vy *= 0.5; }
        }
    }
}

// Compañeros torpes: lentos, solo persiguen el balón si está cerca de su zona (y su jugador no lo lleva),
// se equivocan de sitio, a veces se duermen y patean sin puntería
function moverBot(b) {
    if (b.cool > 0) b.cool--;
    if (frame % 40 === b.fase) {
        b.ex = (Math.random() - 0.5) * 120; b.ey = (Math.random() - 0.5) * 120;
        if (Math.random() < 0.2) b.dorm = 50;
    }
    let tx = b.hx, ty = b.hy;
    if (b.dorm > 0) { b.dorm--; tx = b.x; ty = b.y; }
    else if (Math.hypot(balon.x - b.hx, balon.y - b.hy) < 340 && !(poseedor && poseedor.id === b.eq)) { tx = balon.x + b.ex; ty = balon.y + b.ey; }
    const dx = tx - b.x, dy = ty - b.y, d = Math.hypot(dx, dy) || 1;
    if (d > 8) { b.vx += dx / d * 0.5; b.vy += dy / d * 0.5; }
    b.vx *= 0.87; b.vy *= 0.87;
    b.x = Math.max(XMIN + b.r, Math.min(XMAX - b.r, b.x + b.vx));
    b.y = Math.max(b.r, Math.min(H - b.r, b.y + b.vy));
}
function toqueBot(b) {
    if (Math.hypot(balon.x - b.x, balon.y - b.y) > b.r + balon.r + 2) return;
    if (b.cool > 0) { rebotarContra(b.x, b.y, b.r, b.vx, b.vy, 0.6); return; }
    const gx = b.eq === "rojo" ? XMAX : XMIN;     // hacia la portería rival, con mucho error
    const a = Math.atan2(CY - b.y, gx - b.x) + (Math.random() - 0.5) * 1.4;
    const p = 8 + Math.random() * 6;
    balon.vx = Math.cos(a) * p; balon.vy = Math.sin(a) * p; b.cool = 40;
    beep(200, 0.06, "square", 0.08, 100);
}

// Portero despistado: reacciona con retraso, se equivoca de posición y no predice el tiro
function moverPortero(j) {
    const g = j.gk, izq = j.sx < W / 2;
    if (frame % 45 === 0) g.err = (Math.random() - 0.5) * 100;
    const amenaza = izq ? balon.x < W * 0.4 : balon.x > W * 0.6;
    const meta = amenaza ? balon.y + g.err : CY;
    g.obj += (meta - g.obj) * 0.04;
    g.r += ((j.ef.portero > 0 ? 28 : 14) - g.r) * 0.1;
    g.vy = Math.max(-2.2, Math.min(2.2, g.obj - g.y));
    g.y = Math.max(GY1 + g.r, Math.min(GY2 - g.r, g.y + g.vy));
}

// ===================== BALÓN =====================
// Rebote del balón contra un círculo (jugador, poste, portero). v = velocidad del círculo.
function rebotarContra(cx, cy, cr, cvx, cvy, e) {
    const dx = balon.x - cx, dy = balon.y - cy, d = Math.hypot(dx, dy), min = cr + balon.r;
    if (d >= min || d === 0) return;
    const nx = dx / d, ny = dy / d;
    balon.x = cx + nx * min; balon.y = cy + ny * min;
    const rel = (balon.vx - cvx) * nx + (balon.vy - cvy) * ny;
    if (rel < 0) {
        balon.spin = 0;
        balon.vx -= (1 + e) * rel * nx;
        balon.vy -= (1 + e) * rel * ny;
        if (-rel > 2) beep(220 + Math.min(-rel, 15) * 20, 0.08, "sine", 0.12);
    }
}

function moverBalon() {
    if (robo > 0) robo--;
    const px = balon.x, py = balon.y;   // posición previa, para saber por dónde cruza la línea
    if (poseedor) {
        // Balón controlado: pegado al pie, delante del jugador (sin salirse del campo, salvo por la boca de gol)
        const j = poseedor, o = j.rival, d = j.r + balon.r + 1;
        let tx = j.x + Math.cos(j.dir) * d, ty = j.y + Math.sin(j.dir) * d;
        const boca = ty > GY1 && ty < GY2;
        ty = Math.max(balon.r, Math.min(H - balon.r, ty));
        if (!boca) tx = Math.max(XMIN + balon.r, Math.min(XMAX - balon.r, tx));
        balon.x += (tx - balon.x) * 0.4; balon.y += (ty - balon.y) * 0.4;
        balon.vx = j.vx; balon.vy = j.vy; balon.spin = 0;
        stats[j.id].pos++;
        // El rival puede robarlo al tocarlo
        if (!robo && !(j.ef.escudo > 0) && Math.hypot(balon.x - o.x, balon.y - o.y) < o.r + balon.r + 2) {
            j.cogerCool = 30; poseedor = null; robo = 30;
            const a = Math.atan2(balon.y - o.y, balon.x - o.x);
            balon.vx = Math.cos(a) * 6; balon.vy = Math.sin(a) * 6;
            beep(120, 0.1, "sawtooth", 0.15, 80);
        }
        // Los compañeros rivales también pueden quitártelo
        if (poseedor && !robo && !(poseedor.ef.escudo > 0)) for (const b of bots) {
            if (b.eq === poseedor.id || Math.hypot(balon.x - b.x, balon.y - b.y) > b.r + balon.r + 2) continue;
            const a = Math.atan2(balon.y - b.y, balon.x - b.x);
            poseedor.cogerCool = 30; poseedor = null; robo = 30; b.cool = 30;
            balon.vx = Math.cos(a) * 7; balon.vy = Math.sin(a) * 7;
            beep(120, 0.1, "sawtooth", 0.15, 80);
            break;
        }
    } else {
        balon.x += balon.vx; balon.y += balon.vy;
        balon.vx *= 0.99; balon.vy *= 0.99;
        if (balon.spin) {   // la trayectoria se curva
            const c = Math.cos(balon.spin), sn = Math.sin(balon.spin), nvx = balon.vx * c - balon.vy * sn;
            balon.vy = balon.vx * sn + balon.vy * c; balon.vx = nvx;
            balon.spin *= 0.975; if (Math.abs(balon.spin) < 0.0004) balon.spin = 0;
        }
        const s = Math.hypot(balon.vx, balon.vy);
        if (s > 28) { balon.vx *= 28 / s; balon.vy *= 28 / s; }
        if (s < 0.03) { balon.vx = 0; balon.vy = 0; }
        for (const j of jugadores) {
            const d = Math.hypot(balon.x - j.x, balon.y - j.y) - j.r - balon.r;
            const im = j.ef.iman > 0;
            const relv = Math.hypot(balon.vx - j.vx, balon.vy - j.vy);
            if (!j.cogerCool && d < (im ? 40 : 6) && relv < (im ? 30 : 11)) {
                poseedor = j; beep(500, 0.06, "triangle", 0.1); break;   // controla el balón
            }
            rebotarContra(j.x, j.y, j.r, j.vx, j.vy, 0.7);              // si va muy rápido, rebota
        }
        if (!poseedor) bots.forEach(toqueBot);
        postes.forEach(([qx, qy]) => rebotarContra(qx, qy, POSTE_R, 0, 0, 0.8));
    }
    const v = Math.hypot(balon.vx, balon.vy);
    balon.ang += balon.vx * 0.05 + balon.spin * 6;

    // Porteros: paran el balón (y lo quitan si lo llevas encima)
    if (hayPortero) jugadores.forEach(j => {
        const g = j.gk;
        if (Math.hypot(balon.x - g.x, balon.y - g.y) < g.r + balon.r) {
            if (poseedor) { poseedor.cogerCool = 30; poseedor = null; }
            rebotarContra(g.x, g.y, g.r, 0, g.vy, 0.6);
        }
    });

    // Paredes superior e inferior
    if (balon.y - balon.r < 0) { balon.y = balon.r; balon.vy = Math.abs(balon.vy) * 0.9; }
    if (balon.y + balon.r > H) { balon.y = H - balon.r; balon.vy = -Math.abs(balon.vy) * 0.9; }

    // Laterales: el balón solo entra en la red si cruza la línea POR la boca de la portería
    for (const lado of [-1, 1]) {
        const linea = lado < 0 ? XMIN : XMAX;
        const pasada = (x) => lado < 0 ? x < linea : x > linea;
        let dentro = pasada(balon.x);
        if (dentro && !pasada(px)) {
            const yc = py + (balon.y - py) * ((linea - px) / (balon.x - px));   // y al cruzar la línea
            if (yc < GY1 + 2 || yc > GY2 - 2) {                                  // cruzó por fuera de los palos
                dentro = false;
                balon.x = linea - lado * balon.r;
                balon.vx = -lado * Math.abs(balon.vx) * 0.9;
            }
        }
        const enBoca = balon.y > GY1 && balon.y < GY2;
        if (!dentro && !enBoca) {
            if (lado < 0 && balon.x - balon.r < XMIN) { balon.x = XMIN + balon.r; balon.vx = Math.abs(balon.vx) * 0.9; }
            if (lado > 0 && balon.x + balon.r > XMAX) { balon.x = XMAX - balon.r; balon.vx = -Math.abs(balon.vx) * 0.9; }
        } else if (dentro) {
            if (balon.y - balon.r < GY1) { balon.y = GY1 + balon.r; balon.vy = Math.abs(balon.vy) * 0.6; }
            if (balon.y + balon.r > GY2) { balon.y = GY2 - balon.r; balon.vy = -Math.abs(balon.vy) * 0.6; }
            if (lado < 0 && balon.x - balon.r < 0) { balon.x = balon.r; balon.vx = Math.abs(balon.vx) * 0.3; }   // fondo de la red
            if (lado > 0 && balon.x + balon.r > W) { balon.x = W - balon.r; balon.vx = -Math.abs(balon.vx) * 0.3; }
        }
    }

    // Gol: el balón cruza COMPLETAMENTE la línea
    if (balon.x + balon.r < XMIN) marcarGol("azul");
    else if (balon.x - balon.r > XMAX) marcarGol("rojo");

    // Estela (azul si lleva efecto)
    if ((v > 8 || (balon.spin && v > 4)) && frame % 2 === 0)
        chispas(balon.x, balon.y, 1, Math.abs(balon.spin) > 0.003 ? "rgba(120,200,255,0.9)" : "rgba(255,255,255,0.5)", 0.3, 15);
}

// ===================== POTENCIADORES =====================
function aplicarPoder(j, tipo) {
    const p = POWERS[tipo];
    stats[j.id].poderes++;
    if (ENEMIGO.has(tipo)) {
        if (j.rival.ef.escudo > 0) { beep(200, 0.2, "sawtooth", 0.15, 120); return; }   // el escudo lo bloquea
        j.rival.ef[tipo] = p.d;
    } else { j.ef[tipo] = p.d; if (tipo === "energia") j.energia = 100; }
    chispas(j.x, j.y, 25, p.c, 5, 35);
    beep(700, 0.25, "triangle", 0.2, 1400);
}
function actualizarItems() {
    if (!conHabilidades) { items = []; return; }   // sin habilidades: no aparecen potenciadores
    if (--spawnT <= 0) {
        spawnT = 300 + Math.random() * 300;           // cada 5-10 s
        if (items.length < 2) {
            const ks = Object.keys(POWERS).filter(k => hayPortero || k !== "portero");
            items.push({ tipo: ks[Math.random() * ks.length | 0], x: 250 + Math.random() * (W - 500), y: 60 + Math.random() * (H - 120), vida: 540 });
            beep(900, 0.15, "sine", 0.1, 1200);
        }
    }
    items = items.filter(it => {
        if (--it.vida <= 0) return false;              // desaparece a los 9 s
        for (const j of jugadores) {
            if (Math.hypot(it.x - j.x, it.y - j.y) < j.r + 16) { aplicarPoder(j, it.tipo); return false; }
        }
        return true;
    });
}

// ===================== BUCLE DE ACTUALIZACIÓN =====================
function actualizarMarcadorTiempo() {
    if (prorroga) { ui.tiempo.innerText = "GOL DE ORO"; return; }
    const s = Math.ceil(tiempo / FPS);
    if (s !== ultimoSeg) {
        ultimoSeg = s;
        ui.tiempo.innerText = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    }
}

function actualizar() {
    frame++;
    actualizarParticulas();
    if (estado === "gol") {
        if (--tiempoGol <= 0) {
            if (prorroga) { finPartida(); return; }
            reiniciarPosiciones();
            if (tiempo <= 0) {   // el gol llegó justo al final del tiempo
                if (marcador.rojo === marcador.azul) { prorroga = true; actualizarMarcadorTiempo(); }
                else { finPartida(); return; }
            }
            estado = "jugando"; sonidoPitido();   // tras un gol se reanuda directamente
        }
        return;
    }
    if (estado === "cuenta") {   // 3, 2, 1 solo al empezar el partido
        if (cuenta % 60 === 0) beep(660, 0.15, "square", 0.1);
        if (--cuenta <= 0) { estado = "jugando"; sonidoPitido(); }
        return;
    }
    if (estado !== "jugando") return;

    leerMandos();
    jugadores.forEach(moverJugador);
    if (hayPortero) jugadores.forEach(moverPortero);
    bots.forEach(moverBot);
    separarJugadores();
    // Si el rival principal toca 1,5 s seguidos a quien lleva el balón, éste lo suelta
    if (poseedor) {
        const o = poseedor.rival;
        if (Math.hypot(o.x - poseedor.x, o.y - poseedor.y) <= poseedor.r + o.r + 3) contacto++; else contacto = 0;
        if (contacto >= 90 && !(poseedor.ef.escudo > 0)) {
            const a = Math.atan2(balon.y - poseedor.y, balon.x - poseedor.x);
            poseedor.cogerCool = 45; poseedor = null; contacto = 0; robo = 20;
            balon.vx = Math.cos(a) * 5; balon.vy = Math.sin(a) * 5;
            beep(120, 0.1, "sawtooth", 0.15, 80);
        }
    } else contacto = 0;
    actualizarItems();
    moverBalon();
    if (estado !== "jugando") return;   // hubo gol en este fotograma

    if (!prorroga && --tiempo <= 0) {
        if (marcador.rojo === marcador.azul) { prorroga = true; sonidoPitido(); }
        else finPartida();
    }
    actualizarMarcadorTiempo();
}

// ===================== DIBUJO =====================
// El campo se pinta entero en CADA fotograma, sobre una base sólida: así nunca queda negro ni deja estelas,
// pase lo que pase con el tamaño de la ventana, la pantalla completa o la memoria gráfica.
function pintarCampo() {
    const c = ctx, k = H / 720;
    c.fillStyle = "#1f6b43"; c.fillRect(0, 0, W, H);
    const franja = (XMAX - XMIN) / 10;
    for (let i = 0; i < 10; i++) {
        c.fillStyle = i % 2 ? "#2e8b57" : "#339a60";
        c.fillRect(XMIN + i * franja, 0, franja, H);
    }
    // redes
    c.fillStyle = "rgba(0,0,0,0.25)";
    c.fillRect(0, GY1, XMIN, GY2 - GY1); c.fillRect(XMAX, GY1, W - XMAX, GY2 - GY1);
    c.strokeStyle = "rgba(255,255,255,0.25)"; c.lineWidth = 1; c.beginPath();
    for (let i = 0; i <= XMIN; i += 8) for (const x0 of [i, XMAX + i]) { c.moveTo(x0, GY1); c.lineTo(x0, GY2); }
    for (let y = GY1; y <= GY2; y += 10) { c.moveTo(0, y); c.lineTo(XMIN, y); c.moveTo(XMAX, y); c.lineTo(W, y); }
    c.stroke();
    // líneas del campo
    c.strokeStyle = "rgba(255,255,255,0.7)"; c.lineWidth = 3;
    c.strokeRect(XMIN, 3, XMAX - XMIN, H - 6);
    c.beginPath(); c.moveTo(W / 2, 3); c.lineTo(W / 2, H - 3); c.stroke();
    c.beginPath(); c.arc(W / 2, CY, 100 * k, 0, Math.PI * 2); c.stroke();
    c.strokeRect(XMIN, CY - 220 * k, 170 * k, 440 * k); c.strokeRect(XMAX - 170 * k, CY - 220 * k, 170 * k, 440 * k);
    c.strokeRect(XMIN, CY - 150 * k, 70 * k, 300 * k); c.strokeRect(XMAX - 70 * k, CY - 150 * k, 70 * k, 300 * k);
    [[XMIN, 3, 0], [XMAX, 3, 1], [XMAX, H - 3, 2], [XMIN, H - 3, 3]].forEach(([x, y, q]) => {   // córners
        c.beginPath(); c.arc(x, y, 22 * k, q * Math.PI / 2, (q + 1) * Math.PI / 2); c.stroke();
    });
    c.fillStyle = "rgba(255,255,255,0.8)";
    [[W / 2, CY], [XMIN + 120 * k, CY], [XMAX - 120 * k, CY]].forEach(([x, y]) => { c.beginPath(); c.arc(x, y, 5, 0, Math.PI * 2); c.fill(); });
    // focos: bordes ligeramente más oscuros
    const v = c.createRadialGradient(W / 2, CY, H * 0.35, W / 2, CY, W * 0.62);
    v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.3)");
    c.fillStyle = v; c.fillRect(0, 0, W, H);
}
function fijarResolucion() {
    canvas.width = Math.round(W * ESC); canvas.height = Math.round(H * ESC);
}
function ajustarResolucion() {   // más píxeles si el campo se ve grande o la pantalla es de alta densidad
    const r = canvas.getBoundingClientRect(), dpr = (typeof window !== "undefined" && window.devicePixelRatio) || 1;
    const e = Math.max(1, Math.min(2, Math.round(((r.width || W) / W) * dpr * 4) / 4));
    if (!isFinite(e)) return;
    if (e !== ESC || canvas.width !== Math.round(W * e)) { ESC = e; fijarResolucion(); }
}
window.addEventListener("resize", ajustarResolucion);

function rr(x, y, w, h, r) {   // rectángulo redondeado
    ctx.beginPath(); ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function texto(t, x, y, tam, color = "#fff", al = "center") {
    ctx.font = `bold ${tam}px Arial`; ctx.textAlign = al; ctx.textBaseline = "middle";
    ctx.lineWidth = 6; ctx.strokeStyle = "rgba(0,0,0,0.6)"; ctx.strokeText(t, x, y);
    ctx.fillStyle = color; ctx.fillText(t, x, y);
}
function tarjeta(w, h) {
    ctx.fillStyle = "rgba(14,16,28,0.94)"; ctx.strokeStyle = "#ffcc00"; ctx.lineWidth = 3;
    rr(W / 2 - w / 2, CY - h / 2, w, h, 24); ctx.fill(); ctx.stroke();
}
function velo(alpha = 0.65) { ctx.fillStyle = `rgba(0,0,0,${alpha})`; ctx.fillRect(0, 0, W, H); }

function dibujarJugador(j) {
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath(); ctx.ellipse(j.x + 4, j.y + 6, j.r, j.r * 0.9, 0, 0, Math.PI * 2); ctx.fill();
    // cuerpo con reborde amarillo (jugador principal)
    const g = ctx.createRadialGradient(j.x - 10, j.y - 10, 4, j.x, j.y, j.r);
    g.addColorStop(0, j.color); g.addColorStop(1, j.oscuro);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(j.x, j.y, j.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#ffcc00"; ctx.lineWidth = 4; ctx.stroke();
    if (j.kick > 0) {   // anillo de patada
        ctx.strokeStyle = `rgba(255,255,255,${j.kick / 10})`; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(j.x, j.y, j.r + 14 - j.kick, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = "#fff";   // indicador de dirección
    ctx.beginPath(); ctx.arc(j.x + Math.cos(j.dir) * (j.r - 8), j.y + Math.sin(j.dir) * (j.r - 8), 5, 0, Math.PI * 2); ctx.fill();
    // línea de apuntado cuando llevas el balón: crece y cambia de color con la carga
    if (poseedor === j && !j.ia) {
        const ang = angFinal(j), len = 70 + 150 * j.carga, x1 = balon.x + Math.cos(ang) * len, y1 = balon.y + Math.sin(ang) * len;
        const col = j.carga > 0.85 ? "#ff4757" : j.carga > 0.4 ? "#ffcc00" : "rgba(255,255,255,0.65)";
        ctx.setLineDash([6, 8]); ctx.strokeStyle = col; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(balon.x, balon.y); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x1, y1);
        ctx.lineTo(x1 - Math.cos(ang - 0.4) * 13, y1 - Math.sin(ang - 0.4) * 13);
        ctx.lineTo(x1 - Math.cos(ang + 0.4) * 13, y1 - Math.sin(ang + 0.4) * 13); ctx.closePath(); ctx.fill();
    }
    if (j.ef.hielo > 0) { ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(j.x, j.y, j.r + 4, 0, Math.PI * 2); ctx.stroke(); }
    if (j.ef.escudo > 0) {
        ctx.strokeStyle = "#fbbf24"; ctx.lineWidth = 3; ctx.setLineDash([8, 6]);
        ctx.beginPath(); ctx.arc(j.x, j.y, j.r + 6, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    }
    if (poseedor === j && contacto > 0) {   // anillo rojo: el rival te toca, vas a soltar el balón
        ctx.strokeStyle = "#ff4757"; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(j.x, j.y, j.r + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, contacto / 90)); ctx.stroke();
    }
    if (j.cargando) {   // barra de potencia del disparo
        const w = 70, x0 = j.x - w / 2, y0 = j.y + j.r + 10;
        ctx.fillStyle = "rgba(0,0,0,0.7)"; ctx.fillRect(x0 - 2, y0 - 2, w + 4, 13);
        const gr = ctx.createLinearGradient(x0, 0, x0 + w, 0);
        gr.addColorStop(0, "#2ed573"); gr.addColorStop(0.6, "#ffcc00"); gr.addColorStop(1, "#ff4757");
        ctx.fillStyle = gr; ctx.fillRect(x0, y0, w * j.carga, 9);
        ctx.strokeStyle = j.carga >= 1 ? "#ffcc00" : "#fff"; ctx.lineWidth = j.carga >= 1 ? 2.5 : 1.5; ctx.strokeRect(x0 - 2, y0 - 2, w + 4, 13);
    }
}
function dibujarBot(b) {
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath(); ctx.arc(b.x + 3, b.y + 5, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.85; ctx.fillStyle = b.color;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = b.oscuro; ctx.lineWidth = 3; ctx.stroke();
    if (b.dorm > 0) { ctx.font = "16px Arial"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#fff"; ctx.fillText("💤", b.x, b.y - b.r - 8); }
}
function dibujarPortero(j) {
    const g = j.gk;
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath(); ctx.ellipse(g.x + 3, g.y + 4, g.r, g.r, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = j.color;
    ctx.beginPath(); ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#ffcc00"; ctx.lineWidth = 3; ctx.stroke();
    ctx.font = `${Math.round(g.r * 0.9)}px Arial`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#fff";
    ctx.fillText("🧤", g.x, g.y + 1);
}
function dibujarItem(it) {
    const p = POWERS[it.tipo];
    if (it.vida < 120 && Math.floor(it.vida / 6) % 2) return;   // parpadea antes de desaparecer
    ctx.globalAlpha = 0.35; ctx.fillStyle = p.c;
    ctx.beginPath(); ctx.arc(it.x, it.y, 22 + Math.sin(frame * 0.1) * 3, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = p.c; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(it.x, it.y, 18, 0, Math.PI * 2); ctx.stroke();
    ctx.font = "20px Arial"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#fff";
    ctx.fillText(p.e, it.x, it.y + 1);
}
function dibujarBalon() {
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath(); ctx.ellipse(balon.x + 3, balon.y + 5, balon.r, balon.r * 0.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(balon.x, balon.y); ctx.rotate(balon.ang);
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, 0, balon.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#222"; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = "#222";
    ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * 2 / 5;
        ctx.beginPath(); ctx.arc(Math.cos(a) * 11, Math.sin(a) * 11, 2.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
}
// Energía de esprint y potenciadores activos (con su tiempo restante)
function dibujarHUD() {
    jugadores.forEach((j, i) => {
        const w = 190, x0 = i ? W - 70 - w : 70, y0 = 14;
        ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fillRect(x0 - 3, y0 - 3, w + 6, 14);
        ctx.fillStyle = j.agotado ? "#ff4757" : (j.ef.energia > 0 ? "#84cc16" : "#facc15");
        ctx.fillRect(x0, y0, w * j.energia / 100, 8);
        ctx.font = "14px Arial"; ctx.textAlign = i ? "left" : "right"; ctx.textBaseline = "middle"; ctx.fillStyle = "#fff";
        ctx.fillText("⚡", i ? x0 + w + 10 : x0 - 10, y0 + 4);
        Object.keys(j.ef).filter(k => j.ef[k] > 0 && POWERS[k]).forEach((k, n) => {
            const cx = i ? x0 + w - 16 - n * 36 : x0 + 16 + n * 36, cy = y0 + 36, p = POWERS[k];
            ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.beginPath(); ctx.arc(cx, cy, 15, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = p.c; ctx.lineWidth = 3; ctx.beginPath();
            ctx.arc(cx, cy, 15, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, j.ef[k] / p.d)); ctx.stroke();
            ctx.font = "16px Arial"; ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.fillText(p.e, cx, cy + 1);
        });
    });
}

function pistaControles() {   // ayuda breve en las primeras cuentas atrás
    if (esTactil) return "Joystick: moverte · ⚽ mantén y suelta (arrastra para apuntar) · ⚡ esprint";
    const k = (a) => nombres(CTRL.p1[a]);
    if (modo === "1v1") return `Rojo: ${k("u")} ${k("l")} ${k("d")} ${k("r")} · disparo ${k("p")} · esprint ${k("s")}    |    Azul: flechas · Enter · ${nombres(CTRL.p2.s)}`;
    return `Mueve: ${k("u")} ${k("l")} ${k("d")} ${k("r")} · esprint ${k("s")} · ratón apunta · clic izq. mantén = tiro cargado · clic der. = tiro directo`;
}
function dibujarLlave() {
    velo(0.8); tarjeta(820, 520);
    texto("🏆 TORNEO", W / 2, CY - 215, 44, "#ffcc00");
    RONDAS.forEach((r, i) => {
        const y = CY - 130 + i * 80, act = i === ronda, hecha = i < ronda;
        ctx.fillStyle = act ? "rgba(255,204,0,0.2)" : "rgba(255,255,255,0.06)";
        rr(W / 2 - 370, y - 32, 740, 66, 14); ctx.fill();
        if (act) { ctx.strokeStyle = "#ffcc00"; ctx.lineWidth = 3; ctx.stroke(); }
        texto(hecha ? "✔" : act ? "▶" : "🔒", W / 2 - 335, y, 28, hecha ? "#2ed573" : act ? "#ffcc00" : "#8a8fb0");
        texto(r.n, W / 2 - 295, y, 30, act ? "#fff" : "#aab", "left");
        texto("vs " + (torneoRivales[i] || "?"), W / 2 - 30, y, 28, hecha ? "#6f7499" : "#fff", "left");
        texto("★".repeat(i + 1) + "☆".repeat(RONDAS.length - i - 1), W / 2 + 340, y, 28, "#ffcc00", "right");
    });
    texto(`Copas: ${REC.copas}   ·   Victorias contra el bot: ${REC.victorias}`, W / 2, CY + 215, 20, "#aab");
    texto(esTactil ? "Toca para jugar" : "Espacio · jugar   ·   Esc · menú", W / 2, CY + 245, 24, "#ccc");
}

const pausaEl = $("pausa");
let cursorAct = "", pausaVisible = null;
function dibujar() {
    const cur = (j1.raton && estado === "jugando") ? "crosshair" : "";
    if (cur !== cursorAct) { cursorAct = cur; canvas.style.cursor = cur; }
    const pv = estado === "pausa";
    if (pv !== pausaVisible) { pausaVisible = pv; pausaEl.classList.toggle("oculto", !pv); }
    ctx.setTransform(ESC, 0, 0, ESC, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (temblor > 0) {
        ctx.translate((Math.random() - 0.5) * temblor * 0.6, (Math.random() - 0.5) * temblor * 0.6);
        temblor--;
    }
    pintarCampo();
    ctx.fillStyle = "#ffcc00";   // postes
    postes.forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x, y, POSTE_R, 0, Math.PI * 2); ctx.fill(); });
    items.forEach(dibujarItem);
    if (hayPortero) jugadores.forEach(dibujarPortero);
    bots.forEach(dibujarBot);
    jugadores.forEach(dibujarJugador);
    dibujarBalon();
    dibujarHUD();
    particulas.forEach(p => {
        ctx.globalAlpha = Math.max(0, p.vida / p.max);
        ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, p.s, p.s);
    });
    ctx.globalAlpha = 1;

    if (estado === "gol") {
        const col = equipoGol === "rojo" ? "#ff4757" : j2.color;
        velo(0.35);
        const t = Math.min(1, (130 - tiempoGol) / 12), pulso = 1 + Math.sin(frame * 0.25) * 0.04;
        const g = ctx.createLinearGradient(0, 0, W, 0);
        g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.15, col); g.addColorStop(0.85, col); g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g; ctx.fillRect(0, CY - 100 * t, W, 200 * t);
        if (t >= 1) {
            ctx.save(); ctx.translate(W / 2, CY); ctx.scale(pulso, pulso);
            texto("¡GOOOL!", 0, -22, 92);
            const nom = equipoGol === "rojo" ? "ROJO" : (modo === "torneo" ? rivalNombre().toUpperCase() : "AZUL");
            texto(nom + "   ·   " + marcador.rojo + " - " + marcador.azul, 0, 52, 30, "#ffe27a");
            ctx.restore();
        }
    } else if (estado === "pausa") {
        velo(0.6);
    } else if (estado === "cuenta") {
        velo(0.3);
        const n = Math.ceil(cuenta / 60), f = (cuenta % 60) / 60;
        ctx.save(); ctx.translate(W / 2, CY); ctx.scale(1 + f * 0.4, 1 + f * 0.4);
        texto(String(n), 0, 0, 180, "#ffcc00");
        ctx.restore();
        if (modo === "torneo") texto(`${RONDAS[ronda].n} · vs ${rivalNombre()}`, W / 2, CY + 150, 34);
        if (pistaActiva) texto(pistaControles(), W / 2, H - 50, 20, "#e8eaff");
    } else if (estado === "llave") {
        dibujarLlave();
    } else if (estado === "menu") {
        velo(0.75);
    } else if (estado === "fin") {
        velo(0.7); tarjeta(780, 480);
        const torneo = modo === "torneo", gano = ganador === "ROJO", ultima = ronda === RONDAS.length - 1;
        texto(torneo ? (gano ? (ultima ? "🏆 ¡CAMPEÓN!" : "¡RONDA SUPERADA!") : "ELIMINADO") : "FIN DEL PARTIDO", W / 2, CY - 175, 42, "#ffcc00");
        texto(`${marcador.rojo}  -  ${marcador.azul}`, W / 2, CY - 85, 96);
        texto(ganador ? `¡Gana ${torneo && ganador === "AZUL" ? rivalNombre() : ganador}!` : "¡Empate!", W / 2, CY + 5, 38, ganador === "ROJO" ? "#ff5a68" : ganador === "AZUL" ? j2.color : "#fff");
        if (torneo) texto(RONDAS.map((r, i) => (i < ronda || (i === ronda && gano) ? "✔ " : i === ronda ? "✖ " : "· ") + r.n).join("   "), W / 2, CY + 60, 20, "#ccc");
        const tot = stats.rojo.pos + stats.azul.pos, pr = tot ? Math.round(100 * stats.rojo.pos / tot) : 50;
        texto(`Tiros ${stats.rojo.tiros}-${stats.azul.tiros}     Posesión ${pr}%-${100 - pr}%     Poderes ${stats.rojo.poderes}-${stats.azul.poderes}`, W / 2, CY + 105, 20, "#bbb");
        texto(torneo ? (gano && !ultima ? "Espacio · siguiente ronda" : gano ? "Espacio · volver al menú" : "Espacio · reintentar") : "Espacio · otra vez", W / 2, CY + 175, 24, "#ccc");
    }
    ctx.restore();
}

// ===================== MENÚ Y INTERFAZ =====================
function marcar(grupo, valor) {
    document.querySelectorAll(`#${grupo} button`).forEach(b => b.classList.toggle("sel", b.dataset.v === valor));
}
function elegir(grupo, fn) {
    $(grupo).addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) fn(b.dataset.v); });
}
const mostrarDif = () => { $("filaDif").style.display = modo === "bot" ? "" : "none"; };
const actualizarRecord = () => { $("record").textContent = `🏆 Copas ${REC.copas}  ·  Victorias vs bot ${REC.victorias}`; };
elegir("modos", (v) => { modo = v; marcar("modos", v); mostrarDif(); guardarCfg(); });
elegir("equipos", (v) => { conEquipo = v === "equipo"; marcar("equipos", v); guardarCfg(); });
elegir("dificultad", (v) => { dificultad = v; marcar("dificultad", v); guardarCfg(); });
elegir("habilidades", (v) => { conHabilidades = v === "si"; marcar("habilidades", v); guardarCfg(); });
$("btnJugar").addEventListener("click", jugarDesdeMenu);
$("btnAyuda").addEventListener("click", () => $("menu").classList.add("ver-ayuda"));
$("btnVolver").addEventListener("click", () => $("menu").classList.remove("ver-ayuda"));
$("btnSnd").addEventListener("click", alternarSonido);
$("btnPausa").addEventListener("click", alternarPausa);
$("btnFS").addEventListener("click", pantallaCompleta);
$("btnContinuar").addEventListener("click", alternarPausa);
$("btnReiniciar").addEventListener("click", () => nuevaPartida(true));
$("btnSalir").addEventListener("click", volverMenu);
// Tocar / hacer clic en el campo continúa desde el cuadro del torneo o la pantalla final
$("pantalla").addEventListener("pointerdown", (e) => {
    if (e.target.closest && e.target.closest("button")) return;
    if (estado === "fin") continuarFin(); else if (estado === "llave") nuevaPartida(true);
});

function pantallaCompleta() {
    const el = $("juego");
    if (document.fullscreenElement || document.webkitFullscreenElement) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    const p = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen ? el.webkitRequestFullscreen() : null;
    if (p && p.then) p.then(() => { try { screen.orientation.lock("landscape").catch(() => {}); } catch (e) {} }).catch(() => {});
}
const alCambiarPantalla = () => { document.body.classList.toggle("fs", !!(document.fullscreenElement || document.webkitFullscreenElement)); ajustarResolucion(); };
document.addEventListener("fullscreenchange", alCambiarPantalla);
document.addEventListener("webkitfullscreenchange", alCambiarPantalla);

// ----- Ayuda: pestañas y reasignación de teclas -----
const NOMBRES = { Space: "Espacio", Enter: "Enter", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→",
    ControlLeft: "Ctrl", ControlRight: "Ctrl", ShiftLeft: "Shift", ShiftRight: "Shift", Backspace: "⌫", Slash: "/", Period: ".", Comma: "," };
const nombreTecla = (c) => NOMBRES[c] || c.replace(/^Key/, "").replace(/^Digit/, "").replace(/^Numpad/, "Num");
const nombres = (codes) => [...new Set(codes.map(nombreTecla))].join(" / ") || "—";
const ACCIONES = [["u", "Arriba"], ["d", "Abajo"], ["l", "Izquierda"], ["r", "Derecha"], ["p", "Disparo"], ["s", "Esprint"]];

function asignarTecla(code) {
    const { p, a } = esperando, viejo = CTRL[p][a];
    for (const pl of ["p1", "p2"]) for (const ac in CTRL[pl])
        if ((pl !== p || ac !== a) && CTRL[pl][ac].includes(code)) CTRL[pl][ac] = viejo.slice(0, 1);   // intercambio
    CTRL[p][a] = [code]; guardarCtrl();
}
function renderTeclas() {
    $("tab-teclas").innerHTML = ["p1", "p2"].map(pl => `<div class="bloque"><h3 class="${pl === "p1" ? "rojo" : "azul"}">${pl === "p1" ? "Rojo · Jugador 1" : "Azul · Jugador 2"}</h3>` +
        ACCIONES.map(([a, n]) => `<div class="remap"><span>${n}</span><button data-p="${pl}" data-a="${a}">${esperando && esperando.p === pl && esperando.a === a ? "Pulsa una tecla…" : nombres(CTRL[pl][a])}</button></div>`).join("") + "</div>").join("") +
        '<div class="bloque"><button id="btnReset">↺ Restablecer</button><p>Pulsa una tecla de la lista y luego la nueva. Esc cancela.</p></div>';
}
function renderControles() {
    const k = (pl, a) => nombres(CTRL[pl][a]);
    $("tab-controles").innerHTML = `
        <div class="bloque"><h3 class="rojo">Rojo · Jugador 1</h3><ul><li>Moverte: ${k("p1","u")} ${k("p1","l")} ${k("p1","d")} ${k("p1","r")}</li><li>Disparo: mantén ${k("p1","p")} y suelta (≈0,6 s para la fuerza máxima)</li><li>Esprint: ${k("p1","s")} (gasta energía)</li></ul></div>
        <div class="bloque"><h3>1 vs Bot y Torneo · ratón</h3><ul><li>Mueve el ratón para apuntar (solo con balón)</li><li><b>Clic izquierdo</b>: mantén y suelta, disparo cargado</li><li><b>Clic derecho</b>: disparo directo</li></ul></div>
        <div class="bloque"><h3 class="azul">Azul · Jugador 2 (1 vs 1)</h3><ul><li>Moverte: ${k("p2","u")} ${k("p2","l")} ${k("p2","d")} ${k("p2","r")}</li><li>Disparo: mantén ${k("p2","p")} y suelta</li><li>Esprint: ${k("p2","s")}</li></ul></div>
        <div class="bloque"><h3>🎮 Mando</h3><ul><li>Stick izquierdo o cruceta: moverte</li><li>A / RB / RT: disparo · B / LB / LT: esprint</li><li>Stick derecho: apuntar el disparo</li><li>Start: pausa · A: continuar · Select: menú</li></ul></div>
        <div class="bloque"><h3>📱 Móvil</h3><ul><li>Pulsa en la mitad izquierda: aparece el joystick</li><li>⚽ mantén y suelta para disparar; arrástralo para apuntar</li><li>⚡ esprint · ⏸ pausa</li></ul></div>
        <div class="bloque"><h3>Atajos</h3><p>P / Esc pausa · R reiniciar (en pausa) · F pantalla completa · M volumen</p></div>`;
}
$("tab-teclas").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "btnReset") { resetCtrl(); esperando = null; }
    else esperando = { p: b.dataset.p, a: b.dataset.a };
    renderTeclas(); renderControles();
});
elegir("tabs", (v) => {
    marcar("tabs", v);
    document.querySelectorAll(".tab").forEach(t => t.classList.toggle("sel", t.id === "tab-" + v));
});

// ----- Controles táctiles: joystick flotante (mitad izquierda), ⚽ con arrastre para apuntar, ⚡ -----
if (esTactil) {
    document.body.classList.add("tactil");
    const zona = $("zonaMov"), joy = $("joy"), knob = $("joyKnob");
    let jid = null, ox = 0, oy = 0;
    const mover = (e) => {
        const R = joy.offsetWidth / 2 || 55;
        let dx = e.clientX - ox, dy = e.clientY - oy; const d = Math.hypot(dx, dy);
        if (d > R) { dx *= R / d; dy *= R / d; }
        touch.ax = dx / R; touch.ay = dy / R; knob.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    zona.addEventListener("pointerdown", (e) => {
        jid = e.pointerId; zona.setPointerCapture(e.pointerId); ox = e.clientX; oy = e.clientY;
        const r = zona.getBoundingClientRect(); joy.style.left = (ox - r.left) + "px"; joy.style.top = (oy - r.top) + "px";
        joy.classList.add("activo"); mover(e); e.preventDefault();
    });
    zona.addEventListener("pointermove", (e) => { if (e.pointerId === jid) mover(e); });
    const soltarJoy = (e) => { if (e.pointerId === jid) { jid = null; touch.ax = 0; touch.ay = 0; knob.style.transform = ""; joy.classList.remove("activo"); } };
    zona.addEventListener("pointerup", soltarJoy); zona.addEventListener("pointercancel", soltarJoy);

    const bd = $("tDisp"); let did = null, sx = 0, sy = 0;
    bd.addEventListener("pointerdown", (e) => { did = e.pointerId; bd.setPointerCapture(e.pointerId); sx = e.clientX; sy = e.clientY; touch.disp = true; touch.tap = true; touch.mira = null; e.preventDefault(); });
    bd.addEventListener("pointermove", (e) => { if (e.pointerId !== did) return; const dx = e.clientX - sx, dy = e.clientY - sy; if (Math.hypot(dx, dy) > 18) touch.mira = Math.atan2(dy, dx); });
    const soltarDisp = (e) => { if (e.pointerId === did) { touch.disp = false; did = null; } };
    bd.addEventListener("pointerup", soltarDisp); bd.addEventListener("pointercancel", soltarDisp);

    const bc = $("tCorre");
    bc.addEventListener("pointerdown", (e) => { touch.corre = true; bc.setPointerCapture(e.pointerId); e.preventDefault(); });
    const soltarCorre = () => { touch.corre = false; };
    bc.addEventListener("pointerup", soltarCorre); bc.addEventListener("pointercancel", soltarCorre);
}
// Sonidos suaves de menú: al pasar por encima (nota distinta cada vez, nunca la misma dos veces seguidas) y al pulsar
const ESCALA = [523, 587, 659, 784, 880];   // pentatónica: siempre suena agradable
let ultimaNota = -1, ultimoHover = 0;
function notaSuave() {
    let i; do { i = Math.random() * ESCALA.length | 0; } while (i === ultimaNota);
    ultimaNota = i; return ESCALA[i] * (0.99 + Math.random() * 0.02);
}
function sonidoHover() {
    const t = Date.now(); if (t - ultimoHover < 80) return; ultimoHover = t;
    beep(notaSuave(), 0.07, "sine", 0.035);
}
function sonidoClick(grande) {
    const f = notaSuave() / 2;
    beep(f, 0.09, "triangle", 0.07, f * 1.25);
    if (grande) setTimeout(() => beep(f * 1.5, 0.12, "sine", 0.06), 70);
}
const botonUI = (el) => { const b = el && el.closest && el.closest("button"); return b && b.closest("#menu, #pausa, #hud") ? b : null; };
document.addEventListener("mouseover", (e) => { const b = botonUI(e.target); if (b && b !== botonUI(e.relatedTarget)) sonidoHover(); });
document.addEventListener("click", (e) => { const b = botonUI(e.target); if (b) { iniciarAudio(); sonidoClick(b.id === "btnJugar"); } }, true);
// los botones no se quedan con el foco (Enter/Espacio los pulsarían otra vez)
document.querySelectorAll("button").forEach(b => b.addEventListener("click", () => b.blur()));

// ===================== BUCLE PRINCIPAL (paso fijo: igual de rápido en cualquier monitor) =====================
let previo = performance.now(), acumulado = 0, errores = 0;
function bucle(ahora) {
    requestAnimationFrame(bucle);   // lo primero: el bucle nunca se detiene
    try {
        acumulado += Math.min(ahora - previo, 100);
        previo = ahora;
        mandosGlobal();
        while (acumulado >= 1000 / FPS) { actualizar(); acumulado -= 1000 / FPS; }
        dibujar();
        errores = 0;
    } catch (e) {
        console.error("HeistBall:", e);
        acumulado = 0;
        if (++errores >= 3) {   // si el fallo se repite, se reinicia limpiamente al menú
            errores = 0;
            try { fijarResolucion(); volverMenu(); } catch (e2) { console.error(e2); }
        }
    }
}
// si el navegador pierde o recupera el lienzo, se redimensiona (y se repinta) sin dejar rastros
canvas.addEventListener("contextlost", (e) => e.preventDefault());
canvas.addEventListener("contextrestored", () => fijarResolucion());

// ----- Arranque -----
marcar("modos", modo); marcar("equipos", conEquipo ? "equipo" : "solo"); marcar("dificultad", dificultad);
marcar("habilidades", conHabilidades ? "si" : "no"); marcar("tabs", "controles"); mostrarDif();
$("btnSnd").textContent = ICONOS_VOL[volIdx];
renderControles(); renderTeclas(); actualizarRecord();
nuevaPartida(false);
ajustarResolucion();
requestAnimationFrame(bucle);