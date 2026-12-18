/* Para Miki — navegación, sonido y cueva de Minecraft */
(() => {
  'use strict';

  /* ==========================================================
     CONFIGURACIÓN
     ========================================================== */
  const G = 15;                 // lado de la cueva en casillas (impar)
  const TAM = 36;               // píxeles por casilla
  const LUZ = 2.6;              // radio de la antorcha, en casillas
  const NUM_CREEPERS = 3;
  const FUSIBLE_MS = 1200;      // tiempo que tenés para alejarte antes de la explosión
  const PRIMER_RETRASO = 260;   // ms antes de repetir el paso al mantener una tecla
  const REPETICION = 140;       // ms entre pasos al mantener una tecla
  const MOVER_CREEPERS_MS = 650;
  const MENSAJE_FINAL = 'Hasta el viaje más largo parece corto cuando vas marcando el camino con antorchas';

  const DIRS = {
    arriba: [0, -1],
    abajo: [0, 1],
    izq: [-1, 0],
    der: [1, 0]
  };

  const MAPA_TECLAS = {
    ArrowUp: 'arriba', w: 'arriba', W: 'arriba',
    ArrowDown: 'abajo', s: 'abajo', S: 'abajo',
    ArrowLeft: 'izq', a: 'izq', A: 'izq',
    ArrowRight: 'der', d: 'der', D: 'der'
  };

  // Dibujo del creeper: G verde, k negro, . transparente
  const CREEPER = [
    '..GGGG..',
    '.GGGGGG.',
    '.kkGGkk.',
    '.kkGGkk.',
    'GGGkkGGG',
    'GGkkkkGG',
    'GGkkkkGG',
    'GG.GG.GG'
  ];

  const movimientoReducido = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- Sonido ----------
     Todo se genera con Web Audio, sin archivos. Arranca apagado. */
  const Sonido = (() => {
    let ctx = null;
    let activo = false;

    function contexto() {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
      }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    }

    function nota(frecuencia, inicio, duracion, volumen) {
      const t = ctx.currentTime + inicio;
      const osc = ctx.createOscillator();
      const ganancia = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(frecuencia, t);
      ganancia.gain.setValueAtTime(0.0001, t);
      ganancia.gain.exponentialRampToValueAtTime(volumen, t + 0.02);
      ganancia.gain.exponentialRampToValueAtTime(0.0001, t + duracion);
      osc.connect(ganancia).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + duracion + 0.05);
    }

    function ruido(duracion, volumen, frecuencia) {
      const largo = Math.floor(ctx.sampleRate * duracion);
      const buffer = ctx.createBuffer(1, largo, ctx.sampleRate);
      const datos = buffer.getChannelData(0);
      for (let i = 0; i < largo; i++) {
        datos[i] = (Math.random() * 2 - 1) * (1 - i / largo);
      }
      const fuente = ctx.createBufferSource();
      const filtro = ctx.createBiquadFilter();
      const ganancia = ctx.createGain();
      fuente.buffer = buffer;
      filtro.type = 'lowpass';
      filtro.frequency.value = frecuencia;
      ganancia.gain.value = volumen;
      fuente.connect(filtro).connect(ganancia).connect(ctx.destination);
      fuente.start();
    }

    function suena() {
      return activo && contexto();
    }

    return {
      alternar() {
        activo = !activo;
        if (activo && contexto()) nota(660, 0, 0.4, 0.04);
        return activo;
      },
      carpeta() {
        if (suena()) nota(523.25, 0, 0.12, 0.03);
      },
      paso() {
        if (suena()) nota(220, 0, 0.04, 0.015);
      },
      chispa() {
        if (suena()) nota(1400, 0, 0.06, 0.02);
      },
      explosion() {
        if (suena()) ruido(0.9, 0.35, 900);
      },
      victoria() {
        if (!suena()) return;
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => nota(f, i * 0.12, 0.4, 0.05));
        ruido(0.4, 0.15, 3000);
      }
    };
  })();

  /* ---------- Navegación entre pantallas ---------- */
  const pantallas = document.querySelectorAll('.pantalla');
  const btnVolver = document.getElementById('btnVolver');

  function irA(id) {
    const destino = document.getElementById(id);
    if (!destino) return;

    if (id !== 'sorpresa' && estado === 'jugando') volverAlInicio();

    pantallas.forEach((p) => p.classList.toggle('is-active', p === destino));
    destino.scrollTop = 0;
    btnVolver.classList.toggle('is-visible', id !== 'portada' && id !== 'menu');

    const titulo = destino.querySelector('h1, h2');
    if (titulo) {
      titulo.setAttribute('tabindex', '-1');
      titulo.focus({ preventScroll: true });
    }
  }

  document.getElementById('btnGalleta').addEventListener('click', () => irA('menu'));
  btnVolver.addEventListener('click', () => irA('menu'));

  document.querySelectorAll('.bloque').forEach((carpeta) => {
    carpeta.addEventListener('click', () => {
      Sonido.carpeta();
      carpeta.classList.add('is-pulsada');
      const retraso = movimientoReducido.matches ? 0 : 380;
      setTimeout(() => {
        carpeta.classList.remove('is-pulsada');
        irA(carpeta.dataset.destino);
      }, retraso);
    });
  });

  /* ---------- Bloques del menú: texturas de Minecraft ----------
     Se dibujan con código: estantería (Carta), cartel (Frases) y cofre (Sorpresa). */
  function hash(a, b, k) {
    let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(k, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (h ^ (h >>> 16)) >>> 0;
  }

  function pintar(ctx, x, y, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 1, 1);
  }

  const PALETA_MADERA = ['#9C7A45', '#8A6A3A', '#B08A52', '#7E5E32'];

  function dibujarMadera(ctx) {
    for (let y = 0; y < 16; y++) {
      const tabla = Math.floor(y / 4);
      for (let x = 0; x < 16; x++) {
        const corrida = x + tabla * 5;
        let color = PALETA_MADERA[hash(tabla, Math.floor(corrida / 8), 1) % PALETA_MADERA.length];
        if ((x * 7 + y * 3) % 11 === 0) color = '#6E4F2A';
        if (corrida % 8 === 0) color = '#5E4224';
        if (y % 4 === 3) color = '#5E4224';
        pintar(ctx, x, y, color);
      }
    }
  }

  function dibujarEstanteria(ctx) {
    dibujarMadera(ctx);
    const LOMOS = ['#8B2C2C', '#3B6B2E', '#2E4C8B', '#7A5230', '#B8862E', '#5E3A6E'];
    [[1, 4], [6, 9], [11, 14]].forEach(([desde, hasta], banda) => {
      for (let x = 1; x < 15; x++) {
        const libro = LOMOS[hash(x, banda, 2) % LOMOS.length];
        for (let y = desde; y <= hasta; y++) {
          pintar(ctx, x, y, x % 3 === 0 ? '#2A1A0C' : libro);
        }
      }
    });
  }

  function dibujarCartel(ctx) {
    dibujarMadera(ctx);
    for (let y = 2; y <= 10; y++) {
      for (let x = 1; x <= 14; x++) {
        const borde = y === 2 || y === 10 || x === 1 || x === 14;
        pintar(ctx, x, y, borde ? '#4A3218' : (hash(x, y, 4) % 5 === 0 ? '#D9B77C' : '#E8CB8E'));
      }
    }
    [4, 6, 8].forEach((y) => {
      for (let x = 3; x <= 12; x++) {
        if (x % 4 !== 0 || y === 6) pintar(ctx, x, y, '#5A3A1A');
      }
    });
    for (let y = 11; y <= 15; y++) {
      pintar(ctx, 7, y, '#4A3218');
      pintar(ctx, 8, y, '#4A3218');
    }
  }

  function dibujarCofre(ctx) {
    dibujarMadera(ctx);
    for (let y = 4; y <= 13; y++) {
      for (let x = 2; x <= 13; x++) {
        const borde = x === 2 || x === 13 || y === 4 || y === 13 || y === 7;
        pintar(ctx, x, y, borde ? '#4E3218' : '#8A5A2A');
      }
    }
    pintar(ctx, 7, 6, '#F2C14E');
    pintar(ctx, 8, 6, '#F2C14E');
    pintar(ctx, 7, 7, '#D9A93A');
    pintar(ctx, 8, 7, '#D9A93A');
    pintar(ctx, 7, 8, '#F2C14E');
    pintar(ctx, 8, 8, '#F2C14E');
  }

  // Corazón de vida de 9 x 8 píxeles, con contorno calculado
  const CORAZON = [
    '.XXX.XXX.',
    'XXXXXXXXX',
    'XXXXXXXXX',
    'XXXXXXXXX',
    '.XXXXXXX.',
    '..XXXXX..',
    '...XXX...',
    '....X....'
  ];

  function dibujarVidas(canvas, cantidad) {
    const ctx = canvas.getContext('2d');
    canvas.width = cantidad * 10 - 1;
    canvas.height = 8;
    const lleno = (x, y) => y >= 0 && y < 8 && x >= 0 && x < 9 && CORAZON[y][x] === 'X';
    for (let i = 0; i < cantidad; i++) {
      const ox = i * 10;
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 9; x++) {
          if (!lleno(x, y)) continue;
          const borde = !(lleno(x - 1, y) && lleno(x + 1, y) && lleno(x, y - 1) && lleno(x, y + 1));
          let color = '#D7262F';
          if (borde) color = '#4A0A0A';
          else if (y === 1 && (x === 1 || x === 2)) color = '#FF9A9A';
          pintar(ctx, ox + x, y, color);
        }
      }
    }
  }

  const TEXTURAS = { estanteria: dibujarEstanteria, cartel: dibujarCartel, cofre: dibujarCofre };

  document.querySelectorAll('[data-textura]').forEach((canvas) => {
    canvas.width = 16;
    canvas.height = 16;
    TEXTURAS[canvas.dataset.textura](canvas.getContext('2d'));
  });

  document.querySelectorAll('[data-vidas]').forEach((canvas) => dibujarVidas(canvas, 10));

  const btnSonido = document.getElementById('btnSonido');
  const textoSonido = document.getElementById('textoSonido');

  btnSonido.addEventListener('click', () => {
    const encendido = Sonido.alternar();
    btnSonido.setAttribute('aria-pressed', String(encendido));
    textoSonido.textContent = encendido ? 'Sonido activado' : 'Sonido apagado';
  });

  /* ==========================================================
     CUEVA
     ========================================================== */
  const canvas = document.getElementById('cueva');
  const ctx = canvas.getContext('2d');
  const capaPanel = document.getElementById('capaPanel');
  const tituloPanel = document.getElementById('tituloPanel');
  const textoPanel = document.getElementById('textoPanel');
  const btnAccion = document.getElementById('btnAccion');

  canvas.width = G * TAM;
  canvas.height = G * TAM;

  const imgSteve = new Image();
  imgSteve.src = 'assets/steve-cabeza.png';

  let estado = 'listo';          // 'listo' | 'jugando' | 'perdido' | 'ganado'
  let mapa = [];                 // mapa[y][x] = true si es pared
  let visto = [];                // casillas ya descubiertas por la antorcha
  let jugador = { x: 1, y: 1 };
  let salida = { x: G - 2, y: G - 2 };
  let creepers = [];
  let efectos = [];              // partículas de pólvora o de explosión
  let destello = 0;              // flash blanco de 0 a 1
  let temporizadorCreepers = 0;
  let timers = [];
  let ultimoFrame = performance.now();

  const teclas = {
    arriba: { activo: false, repetir: 0 },
    abajo: { activo: false, repetir: 0 },
    izq: { activo: false, repetir: 0 },
    der: { activo: false, repetir: 0 }
  };

  function limpiarTimers() {
    timers.forEach(clearTimeout);
    timers = [];
  }

  function programar(fn, ms) {
    timers.push(setTimeout(fn, ms));
  }

  function libre(x, y) {
    return x >= 0 && y >= 0 && x < G && y < G && !mapa[y][x];
  }

  // Laberinto perfecto (backtracking recursivo): siempre tiene un camino a la salida
  function generarCueva() {
    const m = Array.from({ length: G }, () => Array(G).fill(true));
    const pila = [[1, 1]];
    m[1][1] = false;
    while (pila.length) {
      const [x, y] = pila[pila.length - 1];
      const opciones = [[2, 0], [-2, 0], [0, 2], [0, -2]].filter(([dx, dy]) => {
        const nx = x + dx;
        const ny = y + dy;
        return nx > 0 && ny > 0 && nx < G - 1 && ny < G - 1 && m[ny][nx];
      });
      if (!opciones.length) {
        pila.pop();
        continue;
      }
      const [dx, dy] = opciones[Math.floor(Math.random() * opciones.length)];
      m[y + dy / 2][x + dx / 2] = false;
      m[y + dy][x + dx] = false;
      pila.push([x + dx, y + dy]);
    }
    return m;
  }

  function estaIluminada(x, y) {
    return Math.hypot(x - jugador.x, y - jugador.y) <= LUZ;
  }

  function iluminar() {
    for (let y = 0; y < G; y++) {
      for (let x = 0; x < G; x++) {
        if (estaIluminada(x, y)) visto[y][x] = true;
      }
    }
  }

  // Un callejón sin salida tiene una sola casilla abierta alrededor
  function esCallejon(x, y) {
    const abiertos = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .filter(([dx, dy]) => libre(x + dx, y + dy)).length;
    return abiertos === 1;
  }

  function crearCreepers() {
    const suelo = [];
    for (let y = 0; y < G; y++) {
      for (let x = 0; x < G; x++) {
        const lejosDelInicio = Math.hypot(x - 1, y - 1) > 6;
        const noEsSalida = !(x === salida.x && y === salida.y);
        if (libre(x, y) && lejosDelInicio && noEsSalida) suelo.push({ x, y });
      }
    }
    // Preferimos callejones: así los creepers no tapan el camino principal
    const callejones = suelo.filter((p) => esCallejon(p.x, p.y));
    const fuente = callejones.length >= NUM_CREEPERS ? callejones : suelo;
    const elegidos = [];
    while (elegidos.length < NUM_CREEPERS && fuente.length) {
      const i = Math.floor(Math.random() * fuente.length);
      const p = fuente.splice(i, 1)[0];
      elegidos.push({ x: p.x, y: p.y, fusible: 0, sonado: false });
    }
    return elegidos;
  }

  // Deja lista una cueva nueva, sin empezar todavía
  function prepararCueva() {
    mapa = generarCueva();
    mapa[salida.y][salida.x] = false;
    visto = Array.from({ length: G }, () => Array(G).fill(false));
    jugador = { x: 1, y: 1 };
    creepers = crearCreepers();
    efectos = [];
    destello = 0;
    temporizadorCreepers = 0;
    iluminar();
  }

  // "suave": el aviso de victoria va abajo y no tapa la explosión de pólvora
  function mostrarPanel(titulo, texto, boton, suave = false) {
    tituloPanel.textContent = titulo;
    textoPanel.textContent = texto;
    btnAccion.textContent = boton;
    capaPanel.classList.toggle('capa--suave', suave);
    capaPanel.hidden = false;
  }

  function volverAlInicio() {
    estado = 'listo';
    limpiarTimers();
    prepararCueva();
    mostrarPanel('Encontrá la salida',
      'Llegá al bloque dorado sin que te explote un creeper.',
      'Empezar');
  }

  function empezar() {
    limpiarTimers();
    prepararCueva();
    estado = 'jugando';
    capaPanel.hidden = true;
  }

  btnAccion.addEventListener('click', empezar);

  function paso(nombre) {
    if (estado !== 'jugando') return;
    const [dx, dy] = DIRS[nombre];
    const nx = jugador.x + dx;
    const ny = jugador.y + dy;
    if (!libre(nx, ny)) return;
    jugador.x = nx;
    jugador.y = ny;
    iluminar();
    Sonido.paso();
    if (nx === salida.x && ny === salida.y) ganar();
  }

  function moverCreepers() {
    creepers.forEach((c) => {
      if (c.fusible > 0) return;                       // ya está encendido: se queda quieto
      if (Math.hypot(c.x - jugador.x, c.y - jugador.y) > 5) return;   // solo te persigue de cerca
      const vecinos = [[1, 0], [-1, 0], [0, 1], [0, -1]]
        .map(([dx, dy]) => ({ x: c.x + dx, y: c.y + dy }))
        .filter((p) => libre(p.x, p.y)
          && !(p.x === jugador.x && p.y === jugador.y)
          && !creepers.some((o) => o !== c && o.x === p.x && o.y === p.y));
      if (!vecinos.length) return;

      const distJugador = (p) => Math.hypot(p.x - jugador.x, p.y - jugador.y);
      const elegido = Math.random() < 0.75
        ? vecinos.reduce((mejor, p) => (distJugador(p) < distJugador(mejor) ? p : mejor), vecinos[0])
        : vecinos[Math.floor(Math.random() * vecinos.length)];
      c.x = elegido.x;
      c.y = elegido.y;
    });
  }

  function actualizarCreepers(dtMs) {
    creepers.forEach((c) => {
      if (estado !== 'jugando') return;
      const pegado = Math.abs(c.x - jugador.x) + Math.abs(c.y - jugador.y) <= 1;
      if (pegado) {
        if (!c.sonado) {
          c.sonado = true;
          Sonido.chispa();
        }
        c.fusible += dtMs;
        if (c.fusible >= FUSIBLE_MS) explotar();
      } else {
        c.fusible = 0;
        c.sonado = false;
      }
    });
  }

  function ganar() {
    estado = 'ganado';
    crearParticulas(jugador, 'polvora');
    destello = 0.9;
    Sonido.victoria();
    programar(() => {
      mostrarPanel('¡Llegaste!', MENSAJE_FINAL, 'Jugar otra vez', true);
    }, 1800);
  }

  function explotar() {
    if (estado !== 'jugando') return;
    estado = 'perdido';
    crearParticulas(jugador, 'explosion');
    destello = 1;
    Sonido.explosion();
    programar(() => {
      mostrarPanel('¡BOOM!',
        'Un creeper te explotó. Probá otra vez y alejate antes de que chispee.',
        'Reintentar');
    }, 900);
  }

  /* ---------- Partículas ----------
     "polvora": los granos grises que suelta un creeper al explotar.
     "explosion": humo y fuego al perder. */
  function crearParticulas(pos, tipo) {
    const px = pos.x * TAM + TAM / 2;
    const py = pos.y * TAM + TAM / 2;
    const esPolvora = tipo === 'polvora';
    const cantidad = esPolvora ? 170 : 110;
    const colores = esPolvora
      ? ['#F2F2F2', '#D0D0D0', '#A8A8A8', '#6E6E6E', '#2E2E2E']
      : ['#4A4A4A', '#7A7A7A', '#B0B0B0', '#FFB347', '#FF7A2B'];

    for (let i = 0; i < cantidad; i++) {
      const angulo = Math.random() * Math.PI * 2;
      const velocidad = esPolvora ? 2 + Math.random() * 6 : 1.5 + Math.random() * 5;
      efectos.push({
        x: px,
        y: py,
        vx: Math.cos(angulo) * velocidad,
        vy: Math.sin(angulo) * velocidad - (esPolvora ? 2 : 0),
        vida: 0,
        duracion: 1400 + Math.random() * 1200,
        tam: esPolvora ? 3 + Math.floor(Math.random() * 3) : 4 + Math.floor(Math.random() * 7),
        color: colores[Math.floor(Math.random() * colores.length)],
        gravedad: esPolvora ? 0.22 : 0.04,
        tipo
      });
    }
  }

  function actualizarEfectos(f, dtMs) {
    efectos.forEach((p) => {
      p.vida += dtMs;
      p.x += p.vx * f;
      p.y += p.vy * f;
      p.vy += p.gravedad * f;
      p.vx *= Math.pow(0.985, f);
      // La pólvora rebota en el piso de la cueva
      if (p.tipo === 'polvora' && p.y > canvas.height - p.tam) {
        p.y = canvas.height - p.tam;
        p.vy *= -0.35;
        p.vx *= 0.7;
      }
    });
    efectos = efectos.filter((p) => p.vida < p.duracion
      && p.x > -20 && p.x < canvas.width + 20 && p.y < canvas.height + 20);
  }

  function dibujarEfectos() {
    efectos.forEach((p) => {
      ctx.globalAlpha = Math.max(0, Math.min(1, 1 - p.vida / p.duracion));
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.tam, p.tam);
    });
    ctx.globalAlpha = 1;
  }

  /* ---------- Dibujo ---------- */
  function hash(a, b, k) {
    let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(k, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (h ^ (h >>> 16)) >>> 0;
  }

  function dibujarPared(px, py, x, y) {
    ctx.fillStyle = '#6F6F6F';
    ctx.fillRect(px, py, TAM, TAM);
    const celda = TAM / 4;
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const h = hash(x * 4 + i, y * 4 + j, 1) % 100;
        ctx.fillStyle = h < 28 ? '#5A5A5A' : h < 55 ? '#7F7F7F' : h < 62 ? '#8D8D8D' : '#6F6F6F';
        ctx.fillRect(px + i * celda, py + j * celda, celda, celda);
      }
    }
    ctx.fillStyle = 'rgba(0, 0, 0, .25)';
    ctx.fillRect(px, py + TAM - 2, TAM, 2);
    ctx.fillRect(px + TAM - 2, py, 2, TAM);
  }

  function dibujarSuelo(px, py, x, y) {
    ctx.fillStyle = '#5E4630';
    ctx.fillRect(px, py, TAM, TAM);
    const celda = TAM / 4;
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const h = hash(x * 4 + i, y * 4 + j, 2) % 100;
        if (h < 22) {
          ctx.fillStyle = '#4B3624';
          ctx.fillRect(px + i * celda, py + j * celda, celda, celda);
        } else if (h < 34) {
          ctx.fillStyle = '#6F5538';
          ctx.fillRect(px + i * celda, py + j * celda, celda, celda);
        }
      }
    }
  }

  function dibujarSalida(px, py, t) {
    const pulso = 0.5 + 0.5 * Math.sin(t / 300);
    ctx.fillStyle = `rgba(255, 220, 120, ${0.2 + 0.25 * pulso})`;
    ctx.fillRect(px - 2, py - 2, TAM + 4, TAM + 4);
    ctx.fillStyle = '#E0A92E';
    ctx.fillRect(px, py, TAM, TAM);
    ctx.fillStyle = '#F2C14E';
    ctx.fillRect(px + 4, py + 4, TAM - 8, TAM - 8);
    ctx.fillStyle = '#FFE38A';
    ctx.fillRect(px + 8, py + 8, 6, 6);
    ctx.fillRect(px + 20, py + 18, 6, 6);
  }

  function colorCreeper(ch, x, y, destellando) {
    if (ch === 'k') return destellando ? '#777777' : '#0E0E0E';
    if (destellando) return '#EDEDED';
    const h = hash(x, y, 3) % 3;
    return h === 0 ? '#4CA33A' : h === 1 ? '#3F8F30' : '#5DB847';
  }

  function dibujarCreeper(c, t) {
    const destellando = c.fusible > 0 && Math.floor(t / 120) % 2 === 0;
    const s = 4;
    const offset = (TAM - 8 * s) / 2;
    const px = c.x * TAM + offset;
    const py = c.y * TAM + offset;
    CREEPER.forEach((fila, r) => {
      [...fila].forEach((ch, col) => {
        if (ch === '.') return;
        ctx.fillStyle = colorCreeper(ch, col + c.x, r + c.y, destellando);
        ctx.fillRect(px + col * s, py + r * s, s, s);
      });
    });
  }

  function dibujarJugador() {
    const cx = jugador.x * TAM + TAM / 2;
    const cy = jugador.y * TAM + TAM / 2;
    const ancho = 28;
    const alto = 30;
    if (imgSteve.complete && imgSteve.naturalWidth) {
      ctx.drawImage(imgSteve, cx - ancho / 2, cy - alto / 2, ancho, alto);
    } else {
      ctx.fillStyle = '#B8794A';
      ctx.fillRect(cx - ancho / 2, cy - alto / 2, ancho, alto);
    }
  }

  function dibujar(t) {
    ctx.fillStyle = '#0C0C10';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let y = 0; y < G; y++) {
      for (let x = 0; x < G; x++) {
        const px = x * TAM;
        const py = y * TAM;
        const luz = estaIluminada(x, y);
        if (!visto[y][x] && !luz) continue;

        if (mapa[y][x]) dibujarPared(px, py, x, y);
        else dibujarSuelo(px, py, x, y);

        if (x === salida.x && y === salida.y) dibujarSalida(px, py, t);

        if (!luz) {
          ctx.fillStyle = 'rgba(0, 0, 0, .62)';
          ctx.fillRect(px, py, TAM, TAM);
        }
      }
    }

    creepers.forEach((c) => {
      if (estaIluminada(c.x, c.y)) dibujarCreeper(c, t);
    });

    // Resplandor cálido de la antorcha
    const cx = jugador.x * TAM + TAM / 2;
    const cy = jugador.y * TAM + TAM / 2;
    const brillo = ctx.createRadialGradient(cx, cy, 4, cx, cy, LUZ * TAM * 1.2);
    brillo.addColorStop(0, 'rgba(255, 190, 90, .22)');
    brillo.addColorStop(1, 'rgba(255, 190, 90, 0)');
    ctx.fillStyle = brillo;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    dibujarJugador();
    dibujarEfectos();

    if (destello > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${destello * 0.85})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }

  /* ---------- Entradas: teclado y botones que se mantienen apretados ---------- */
  function sorpresaActiva() {
    return document.getElementById('sorpresa').classList.contains('is-active');
  }

  function presionar(nombre) {
    const tecla = teclas[nombre];
    if (tecla.activo) return;
    tecla.activo = true;
    tecla.repetir = PRIMER_RETRASO;
    paso(nombre);
  }

  function soltar(nombre) {
    teclas[nombre].activo = false;
  }

  document.addEventListener('keydown', (e) => {
    if (!sorpresaActiva()) return;
    const nombre = MAPA_TECLAS[e.key];
    if (!nombre) return;
    if (e.key.startsWith('Arrow')) e.preventDefault();
    if (estado === 'jugando') presionar(nombre);
  });

  document.addEventListener('keyup', (e) => {
    const nombre = MAPA_TECLAS[e.key];
    if (nombre) soltar(nombre);
  });

  window.addEventListener('blur', () => {
    Object.keys(teclas).forEach(soltar);
  });

  document.querySelectorAll('.mando').forEach((boton) => {
    const nombre = boton.dataset.dir;
    boton.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      boton.classList.add('is-activo');
      if (estado === 'jugando') presionar(nombre);
    });
    const liberar = () => {
      boton.classList.remove('is-activo');
      soltar(nombre);
    };
    boton.addEventListener('pointerup', liberar);
    boton.addEventListener('pointerleave', liberar);
    boton.addEventListener('pointercancel', liberar);
  });

  /* ---------- Bucle principal ---------- */
  function bucle(t) {
    const dtMs = Math.min(t - ultimoFrame, 50);
    ultimoFrame = t;
    const f = dtMs / 16.67;

    if (estado === 'jugando') {
      Object.keys(teclas).forEach((nombre) => {
        const tecla = teclas[nombre];
        if (!tecla.activo || estado !== 'jugando') return;
        tecla.repetir -= dtMs;
        if (tecla.repetir <= 0) {
          paso(nombre);
          tecla.repetir = REPETICION;
        }
      });

      temporizadorCreepers += dtMs;
      if (temporizadorCreepers >= MOVER_CREEPERS_MS) {
        temporizadorCreepers = 0;
        moverCreepers();
      }
      actualizarCreepers(dtMs);
    }

    actualizarEfectos(f, dtMs);
    if (destello > 0) destello = Math.max(0, destello - dtMs / 600);
    dibujar(t);
    requestAnimationFrame(bucle);
  }

  volverAlInicio();
  requestAnimationFrame(bucle);
})();
