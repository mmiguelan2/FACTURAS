(() => {
  const C = window.APP_CONFIG;
  const sb = supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY);
  const $ = (id) => document.getElementById(id);
  const POR_PAGINA = 50;
  const STORAGE_KEY_WS = "beval_ws_enviados_v1";
  const STORAGE_KEY_WS_ANALISTAS = "beval_ws_analistas_enviados_v1";
  const STORAGE_KEY_TEMA = "beval_tema";
  const STORAGE_KEY_TELS = "beval_telefonos_vendedores_custom";
  const STORAGE_KEY_COMPROBANTES = "beval_comprobantes_asociados_v1";
  const STORAGE_KEY_SESION = "beval_sesion_local_v1";
  const STORAGE_KEY_PAPELERA = "beval_papelera_facturas_v1";
  const STORAGE_KEY_WA_CANAL = "beval_wa_canal_v1";
  const STORAGE_KEY_DIRECTORIO = "beval_directorio_vendedores_v1";

  const SQL_DIRECTORIO_VENDEDORES = [
    "CREATE TABLE IF NOT EXISTS public.directorio_vendedores (",
    "  clave TEXT PRIMARY KEY,",
    "  codigo TEXT DEFAULT '',",
    "  zona TEXT DEFAULT '',",
    "  nombre TEXT NOT NULL,",
    "  telefono TEXT DEFAULT '',",
    "  activo BOOLEAN NOT NULL DEFAULT TRUE,",
    "  destino_egreso TEXT DEFAULT 'analista',",
    "  reemplazo_nombre TEXT DEFAULT '',",
    "  reemplazo_telefono TEXT DEFAULT '',",
    "  analista_asignado TEXT DEFAULT '',",
    "  observacion TEXT DEFAULT '',",
    "  actualizado_en TIMESTAMPTZ DEFAULT NOW()",
    ");",
    "ALTER TABLE public.directorio_vendedores ENABLE ROW LEVEL SECURITY;",
    "CREATE POLICY \"Acceso publico directorio_vendedores\" ON public.directorio_vendedores FOR ALL USING (true) WITH CHECK (true);"
  ].join("\n");

  const claveDirectorio = (txt) => {
    return String(txt || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[.,\-_()]/g, " ")
      .toUpperCase()
      .replace(/\s+/g, " ")
      .trim();
  };

  const normalizarRegistroDirectorio = (raw = {}) => {
    const nombre = String(raw.nombre || raw.asesor || raw.vendedor || "").trim();
    const codigo = String(raw.codigo || raw.cod || "").trim();
    const zonaRaw = String(raw.zona || "").trim().toUpperCase();
    const zona = zonaRaw ? (zonaRaw.startsWith("Z") || !/^\d+$/.test(zonaRaw) ? zonaRaw : `Z${zonaRaw.padStart(3, "0")}`) : "";
    const clave = claveDirectorio(raw.clave || nombre || codigo || zona);
    const estTxt = String(raw.estado ?? "").trim().toUpperCase();
    let activo = true;
    if (raw.activo === false || raw.egresado === true) activo = false;
    else if (["FALSE", "0", "NO", "INACTIVO", "EGRESADO", "EGRESO", "BAJA", "RETIRADO"].includes(estTxt)) activo = false;

    const destTxt = String(raw.destino_egreso ?? raw.destinoEgreso ?? "analista").trim().toLowerCase();
    let destinoEgreso = "analista";
    if (destTxt.includes("reemplazo") || destTxt.includes("nuevo")) destinoEgreso = "reemplazo";
    else if (destTxt.includes("omit") || destTxt.includes("no ") || destTxt === "ninguno") destinoEgreso = "omitir";

    return {
      clave,
      codigo,
      zona,
      nombre: nombre || clave,
      telefono: String(raw.telefono || "").trim(),
      activo,
      destinoEgreso,
      reemplazoNombre: String(raw.reemplazo_nombre ?? raw.reemplazoNombre ?? "").trim(),
      reemplazoTelefono: String(raw.reemplazo_telefono ?? raw.reemplazoTelefono ?? "").trim(),
      analistaAsignado: String(raw.analista_asignado ?? raw.analistaAsignado ?? "").trim(),
      motivoEgreso: String(raw.observacion ?? raw.motivoEgreso ?? "").trim(),
    };
  };

  const sonMismoAsesor = (objA, objB) => {
    if (!objA || !objB) return false;
    const limpiar = (s) => claveDirectorio(String(s || "").replace(/\(\s*(SC|CD)\s*\)/gi, ""));
    const normA = limpiar(objA.nombre || objA);
    const normB = limpiar(objB.nombre || objB);
    if (!normA || !normB) return false;
    if (normA === normB) return true;

    const wordsA = normA.split(" ").filter((w) => w.length >= 2);
    const wordsB = normB.split(" ").filter((w) => w.length >= 2);
    if (wordsA.length > 0 && wordsB.length > 0) {
      const primerMatch =
        wordsA[0] === wordsB[0] ||
        (wordsA[0].length >= 4 && wordsB[0].length >= 4 && (wordsA[0].startsWith(wordsB[0]) || wordsB[0].startsWith(wordsA[0])));
      if (primerMatch) {
        const [corto, largo] = wordsA.length <= wordsB.length ? [wordsA, wordsB] : [wordsB, wordsA];
        const todosCoinciden = corto.every((w) =>
          largo.some((lw) => lw === w || (w.length >= 4 && lw.length >= 4 && (lw.startsWith(w) || w.startsWith(lw))))
        );
        if (todosCoinciden) return true;
      }
    }

    const codA = String(objA.codigo || "").replace(/^Z0*/, "").trim();
    const codB = String(objB.codigo || "").replace(/^Z0*/, "").trim();
    if (codA && codB && /^\d+$/.test(codA) && codA === codB && !["777", "776", "243"].includes(codA)) {
      return true;
    }
    return false;
  };

  const cargarDirectorioOverrides = () => {
    const mapa = new Map();
    const registrar = (raw) => {
      const reg = normalizarRegistroDirectorio(raw);
      if (!reg.clave) return;
      // Auto-reparación: si un guardado previo marcó erróneamente como reemplazo al mismo asesor (ej. FAYNES CAROLINA MALAVE FE -> FAYNES MALAVE)
      if (reg.activo === false && reg.destinoEgreso === "reemplazo" && reg.reemplazoNombre && sonMismoAsesor(reg, { nombre: reg.reemplazoNombre })) {
        reg.activo = true;
        reg.telefono = reg.reemplazoTelefono || reg.telefono || "";
        reg.reemplazoNombre = "";
        reg.reemplazoTelefono = "";
        reg.motivoEgreso = "";
      }
      mapa.set(reg.clave, reg);
    };
    (C.VENDEDORES_DEFAULT || []).forEach((v) => {
      if (v && (v.activo === false || v.egresado || v.destinoEgreso || v.reemplazoNombre)) {
        registrar(v);
      }
    });
    try {
      const g = localStorage.getItem(STORAGE_KEY_DIRECTORIO);
      const arr = g ? JSON.parse(g) : [];
      if (Array.isArray(arr)) arr.forEach(registrar);
    } catch {}
    return mapa;
  };

  const guardarDirectorioOverrides = (mapa) => {
    try {
      const arr = mapa instanceof Map ? [...mapa.values()] : (Array.isArray(mapa) ? mapa : []);
      localStorage.setItem(STORAGE_KEY_DIRECTORIO, JSON.stringify(arr));
    } catch (e) {
      console.warn("No se pudo guardar directorio en localStorage", e);
    }
  };

  const cargarCanalWa = () => {
    try {
      const g = localStorage.getItem(STORAGE_KEY_WA_CANAL);
      return g === "wa_me" ? "wa_me" : "web_whatsapp";
    } catch {
      return "web_whatsapp";
    }
  };
  const guardarCanalWa = (canal) => {
    try { localStorage.setItem(STORAGE_KEY_WA_CANAL, canal); } catch {}
  };

  const cargarPapelera = () => {
    try {
      const g = localStorage.getItem(STORAGE_KEY_PAPELERA);
      const arr = g ? JSON.parse(g) : [];
      return new Set(Array.isArray(arr) ? arr.map((x) => String(x || "").trim()).filter(Boolean) : []);
    } catch {
      return new Set();
    }
  };
  const guardarPapelera = (set) => {
    try {
      localStorage.setItem(STORAGE_KEY_PAPELERA, JSON.stringify([...set]));
    } catch (e) {
      console.warn("No se pudo guardar papelera en localStorage", e);
    }
  };

  // Cargar y guardar sesión local rápida (sin contraseña compleja)
  const guardarSesionLocal = (p) => {
    try { localStorage.setItem(STORAGE_KEY_SESION, JSON.stringify(p)); } catch (e) {}
  };
  const cargarSesionLocal = () => {
    try {
      const g = localStorage.getItem(STORAGE_KEY_SESION);
      return g ? JSON.parse(g) : null;
    } catch { return null; }
  };
  const limpiarSesionLocal = () => {
    try { localStorage.removeItem(STORAGE_KEY_SESION); } catch (e) {}
  };

  // Cargar comprobantes guardados asociados
  const cargarComprobantesGuardados = () => {
    try {
      const g = localStorage.getItem(STORAGE_KEY_COMPROBANTES);
      return g ? JSON.parse(g) : {};
    } catch {
      return {};
    }
  };

  const guardarComprobanteEnStorage = (comp) => {
    try {
      const g = cargarComprobantesGuardados();
      g[comp.numero] = comp;
      localStorage.setItem(STORAGE_KEY_COMPROBANTES, JSON.stringify(g));
    } catch (e) {
      console.warn("No se pudo guardar comprobante en localStorage", e);
    }
  };

  const eliminarComprobanteDeStorage = (num) => {
    try {
      const g = cargarComprobantesGuardados();
      delete g[num];
      localStorage.setItem(STORAGE_KEY_COMPROBANTES, JSON.stringify(g));
    } catch (e) {
      console.warn("No se pudo eliminar comprobante de localStorage", e);
    }
  };

  // Cargar estado de envíos de WhatsApp del día
  const cargarSetStorage = (clave) => {
    try {
      const guardado = localStorage.getItem(clave);
      return guardado ? new Set(JSON.parse(guardado)) : new Set();
    } catch {
      return new Set();
    }
  };
  const guardarSetStorage = (clave, set) => {
    try {
      localStorage.setItem(clave, JSON.stringify([...set]));
    } catch (e) {
      console.warn("No se pudo guardar en localStorage", e);
    }
  };
  const cargarWsEnviados = () => cargarSetStorage(STORAGE_KEY_WS);
  const guardarWsEnviados = (set) => guardarSetStorage(STORAGE_KEY_WS, set);
  const cargarWsAnalistasEnviados = () => cargarSetStorage(STORAGE_KEY_WS_ANALISTAS);
  const guardarWsAnalistasEnviados = (set) => guardarSetStorage(STORAGE_KEY_WS_ANALISTAS, set);

  function reiniciarEstadosWsHoy() {
    estado.wsEnviados.clear();
    estado.wsAnalistasEnviados.clear();
    guardarWsEnviados(estado.wsEnviados);
    guardarWsAnalistasEnviados(estado.wsAnalistasEnviados);
    pintarVendedores();
    renderizarVistaAnalistas();
    actualizarModalMasivo();
    actualizarModalAnalistas();
    if ($("modal-ejecutor-bot") && !$("modal-ejecutor-bot").hidden) {
      inicializarSeleccionBot();
      pintarTablaEjecutorBot();
    }
  }

  // Cargar teléfonos personalizados guardados por el usuario
  const cargarTelefonosCustom = () => {
    try {
      const g = localStorage.getItem(STORAGE_KEY_TELS);
      return g ? JSON.parse(g) : {};
    } catch {
      return {};
    }
  };

  const guardarTelefonoCustom = (nom, tel) => {
    try {
      const g = cargarTelefonosCustom();
      if (tel) g[nom.toUpperCase()] = tel;
      else delete g[nom.toUpperCase()];
      localStorage.setItem(STORAGE_KEY_TELS, JSON.stringify(g));
    } catch (e) {
      console.warn("No se pudo guardar teléfono en localStorage", e);
    }
  };

  // ---------- TELÉFONOS DE ANALISTAS DE COBRANZA ----------
  const STORAGE_KEY_TELS_ANALISTAS = "beval_telefonos_analistas";

  const ANALISTAS_TELS_DEFECTO = {
    "MYRLANYELIS PALENCIA": "584122490933",
    "WILSON PEREZ": "584144293262",
    "LOLIMAR OROPEZA": "584244167050",
    "CAROLINA ACHE": "584122365039",
    "AMBAR GARCIA": "584122464290",
    "YURISNELITH PEREZ": "",
    "LUIS CARDOZO": "584121301507"
  };

  const cargarTelefonosAnalistas = () => {
    try {
      const g = localStorage.getItem(STORAGE_KEY_TELS_ANALISTAS);
      return g ? JSON.parse(g) : {};
    } catch {
      return {};
    }
  };

  // ---------- TELÉFONOS DE SUPERVISORES DE VENTAS (PARA ZONAS VACANTES) ----------
  const STORAGE_KEY_SUPERVISORES = "beval_telefonos_supervisores_v1";

  const normalizarTelefonoMostrar = (tel) => {
    const raw = String(tel ?? "").trim();
    if (!raw || /vacante|sin tel/i.test(raw)) return "";
    let dig = raw.replace(/\D/g, "");
    if (!dig) return "";
    if (dig.length === 10 && dig.startsWith("4")) dig = "0" + dig;
    if (dig.length === 12 && dig.startsWith("58")) dig = "0" + dig.slice(2);
    if (dig.length === 11 && dig.startsWith("0")) {
      return `${dig.slice(0, 4)}-${dig.slice(4)}`;
    }
    return raw;
  };

  const esValorVacante = (txt) => {
    const t = String(txt ?? "").trim();
    if (!t) return true;
    return /^(vacante\b|por asignar|disponible|sin asignar|sin vendedor|n\/?a$)/i.test(t) || /\bvacante\b/i.test(t);
  };

  const cargarTelefonosSupervisores = () => {
    const mapa = {};
    (C.SUPERVISORES_DEFAULT || []).forEach((s) => {
      if (s?.nombre) mapa[normalizarTexto(s.nombre)] = normalizarTelefonoMostrar(s.telefono || "");
    });
    try {
      const g = localStorage.getItem(STORAGE_KEY_SUPERVISORES);
      const obj = g ? JSON.parse(g) : {};
      Object.entries(obj || {}).forEach(([k, v]) => {
        mapa[normalizarTexto(k)] = normalizarTelefonoMostrar(v);
      });
    } catch {}
    return mapa;
  };

  const guardarTelefonoSupervisor = (nombre, tel) => {
    try {
      const g = localStorage.getItem(STORAGE_KEY_SUPERVISORES);
      const obj = g ? JSON.parse(g) : {};
      const k = normalizarTexto(nombre);
      if (!k) return;
      const limpio = normalizarTelefonoMostrar(tel);
      if (limpio) obj[k] = limpio;
      else obj[k] = "";
      localStorage.setItem(STORAGE_KEY_SUPERVISORES, JSON.stringify(obj));
    } catch (e) {
      console.warn("No se pudo guardar teléfono de supervisor:", e);
    }
  };

  const obtenerTelefonoSupervisor = (nombre) => {
    const k = normalizarTexto(nombre);
    if (!k || esValorVacante(k)) return "";
    const supMap = cargarTelefonosSupervisores();
    if (supMap[k]) return supMap[k];
    for (const [sn, st] of Object.entries(supMap)) {
      if (st && (sn.includes(k) || k.includes(sn))) return st;
    }
    // Buscar respaldo en directorio de vendedores si el supervisor aparece allí con teléfono
    const defList = C.VENDEDORES_DEFAULT || [];
    for (const d of defList) {
      const dn = normalizarTexto(d.nombre);
      if (d.telefono && d.activo !== false && (dn === k || dn.includes(k) || k.includes(dn))) {
        return normalizarTelefonoMostrar(d.telefono);
      }
    }
    return "";
  };

  const obtenerListaSupervisores = () => {
    const supMap = cargarTelefonosSupervisores();
    return Object.entries(supMap)
      .filter(([nom]) => nom && !esValorVacante(nom))
      .map(([nombre, telefono]) => ({ nombre, telefono }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  };

  const guardarTelefonoAnalista = (nom, tel) => {
    try {
      const g = cargarTelefonosAnalistas();
      const k = String(nom || "").trim().toUpperCase();
      if (tel) g[k] = String(tel).trim();
      else delete g[k];
      localStorage.setItem(STORAGE_KEY_TELS_ANALISTAS, JSON.stringify(g));
    } catch (e) {
      console.warn("No se pudo guardar teléfono de analista en localStorage", e);
    }
  };

  const obtenerTelefonoAnalista = (nombreAnalista) => {
    if (!nombreAnalista) return "";
    const k = normalizarTexto(nombreAnalista).toUpperCase();
    const telsGuardados = cargarTelefonosAnalistas();

    // 1. Revisar si hay teléfono editado en localStorage
    if (telsGuardados[k]) return telsGuardados[k];
    for (const [nom, tel] of Object.entries(telsGuardados)) {
      const nomN = normalizarTexto(nom).toUpperCase();
      if (nomN === k || k.includes(nomN) || nomN.includes(k)) return tel;
    }

    // 2. Revisar en config.js (C.ANALISTAS_DEFAULT)
    if (Array.isArray(C.ANALISTAS_DEFAULT)) {
      const match = C.ANALISTAS_DEFAULT.find((item) => {
        const nomN = normalizarTexto(item.nombre || "").toUpperCase();
        return nomN === k || k.includes(nomN) || nomN.includes(k);
      });
      if (match && match.telefono) return match.telefono;
    }

    // 3. Revisar en diccionario defecto
    for (const [nom, tel] of Object.entries(ANALISTAS_TELS_DEFECTO)) {
      const nomN = normalizarTexto(nom).toUpperCase();
      if (nomN === k || k.includes(nomN) || nomN.includes(k)) return tel;
    }

    return "";
  };

  // ---------- GESTIÓN DE CREDENCIALES (USUARIOS Y CONTRASEÑAS) ----------
  const STORAGE_KEY_CREDENCIALES = "beval_credenciales_vendedores";

  const cargarCredencialesCustom = () => {
    try {
      const g = localStorage.getItem(STORAGE_KEY_CREDENCIALES);
      return g ? JSON.parse(g) : {};
    } catch {
      return {};
    }
  };

  const guardarCredencialCustom = (nomOcod, usuario, clave, asesorNom, zona) => {
    try {
      const g = cargarCredencialesCustom();
      const k = String(nomOcod || "").trim().toUpperCase();
      if (usuario && clave) {
        const item = {
          usuario: String(usuario).trim(),
          clave: String(clave).trim(),
          nombre: asesorNom || nomOcod,
          zona: zona || "",
          fecha: new Date().toISOString()
        };
        g[k] = item;
        if (asesorNom && asesorNom.trim().toUpperCase() !== k) {
          g[asesorNom.trim().toUpperCase()] = item;
        }
      } else {
        delete g[k];
        if (asesorNom) delete g[asesorNom.trim().toUpperCase()];
      }
      localStorage.setItem(STORAGE_KEY_CREDENCIALES, JSON.stringify(g));
    } catch (e) {
      console.warn("No se pudo guardar credencial en localStorage", e);
    }
  };

  const eliminarCredencialCustom = (nomOcod, asesorNom) => {
    try {
      const g = cargarCredencialesCustom();
      const k = String(nomOcod || "").trim().toUpperCase();
      delete g[k];
      if (asesorNom) delete g[asesorNom.trim().toUpperCase()];
      localStorage.setItem(STORAGE_KEY_CREDENCIALES, JSON.stringify(g));
    } catch (e) {
      console.warn("No se pudo eliminar credencial de localStorage", e);
    }
  };

  const obtenerCredencialVendedor = (nomOcod, zonaOpcional) => {
    const k = String(nomOcod || "").trim().toUpperCase();
    const v = buscarVendedor(nomOcod, null, zonaOpcional);
    const nombreV = v?.nombre || nomOcod || "";
    const pNom = normalizarTexto(nombreV).split(" ")[0].toLowerCase() || "asesor";
    const codNum = String(v?.codigo || (zonaOpcional ? String(zonaOpcional).replace(/^Z0*/, "") : "")).toLowerCase();
    const zonaNorm = String(v?.zona || zonaOpcional || "").toUpperCase();

    // 1. Revisar si hay credencial personalizada guardada en localStorage
    const creds = cargarCredencialesCustom();
    const custom = creds[k] || creds[nombreV.toUpperCase()] || (v?.codigo && creds[String(v.codigo).toUpperCase()]) || (zonaNorm && creds[zonaNorm]);
    if (custom && custom.usuario && custom.clave) {
      return {
        usuario: custom.usuario,
        clave: custom.clave,
        esPersonalizada: true,
        nombre: nombreV,
        zona: zonaNorm,
        primerNombre: pNom,
        codigo: codNum
      };
    }

    // 2. Si no hay personalizada, calcular los datos por defecto (usuario = primer nombre, clave = primer nombre o excel/config)
    const claveDeExcel = estado.clavesExcel?.get(nombreV.toUpperCase()) ||
                         estado.clavesExcel?.get(pNom.toUpperCase()) ||
                         (codNum && estado.clavesExcel?.get(codNum));

    const claveConfig = C.CLAVES_VENDEDORES && (
      C.CLAVES_VENDEDORES[pNom] ||
      C.CLAVES_VENDEDORES[codNum] ||
      C.CLAVES_VENDEDORES[v?.codigo]
    );

    const claveDefecto = claveDeExcel || claveConfig || pNom || "beval2026";
    const usuarioDefecto = pNom;

    return {
      usuario: usuarioDefecto,
      clave: claveDefecto,
      esPersonalizada: false,
      nombre: nombreV,
      zona: zonaNorm,
      primerNombre: pNom,
      codigo: codNum
    };
  };

  const estado = {
    perfil: null,
    facturas: [],
    vendedores: new Map(),
    clavesExcel: new Map(),
    noEspeciales: new Set(),
    
    // Tab Sin Retención
    filtradas: [],
    orden: { campo: "dias_vencida", asc: false },
    pagina: 0,
    seleccionadas: new Set(),

    // Tab Pendiente por Procesar
    filtradasProc: [],
    ordenProc: { campo: "dias_vencida", asc: false },
    paginaProc: 0,
    seleccionadasProc: new Set(),

    // Papelera interna (exclusión sincronizada en Supabase con respaldo local)
    papelera: cargarPapelera(),
    papeleraNubeActiva: false,
    seleccionadasPapelera: new Set(),
    directorioOverrides: cargarDirectorioOverrides(),
    directorioNubeActiva: false,
    canalWa: cargarCanalWa(),

    tabActiva: "facturas",
    wsEnviados: cargarWsEnviados(),
    tema: "light", // Siempre abre en Modo Claro por defecto
    vistaCartera: "completa",
    filtroSemaforo: "todos",

    // Comprobantes Digitales y OCR Asistido
    comprobantesAsociados: cargarComprobantesGuardados(),
    filtroComprobante: null,
    comprobanteActivo: {
      numero: "",
      fecha: "",
      cliente: "",
      facturas: new Map(),
    },

    // Modalidad y Selección de Mensajería Masiva
    modoMasivo: "vencidas",
    masivoVendedoresSel: new Set(),
    masivoAnalistasSel: new Set(),
    wsAnalistasEnviados: cargarWsAnalistasEnviados(),
    telefonosAnalistas: new Map(),
    subvistaEquipo: "vendedores",
    filtroMasivoVend: "",
    filtroSoloVencidasMasivo: false,
    filtroSoloPendientesMasivo: false,
  };

  // Pre-poblar estado.vendedores desde el inicio con el directorio base de C.VENDEDORES_DEFAULT
  (C.VENDEDORES_DEFAULT || []).forEach((v) => {
    if (v.codigo) estado.vendedores.set(String(v.codigo), v);
    if (v.nombre) estado.vendedores.set(v.nombre.trim().toUpperCase(), v);
  });

  // ---------- utilidades ----------
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const usd = (n) => (Number(n) || 0).toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const ent = (n) => (Number(n) || 0).toLocaleString("es-VE");
  const fecha = (d) => {
    if (!d) return "";
    const partes = String(d).trim().split("-");
    if (partes.length === 3 && partes[0].length === 4) {
      return `${partes[2]}/${partes[1]}/${partes[0]}`;
    }
    return String(d).replace(/-/g, "/");
  };
  const esAdmin = () => !estado.perfil || estado.perfil?.rol === "admin";

  function esFacturaDeAsesor(f, perfil) {
    if (!f || !perfil) return false;
    if (perfil.rol === "admin") return true;

    const vNom = (f.vendedor || "").trim();
    const objVend = buscarVendedor(vNom);
    const codF = String(objVend?.codigo || "").trim();
    const codZona = (f.zona || "").trim().toUpperCase().replace(/^Z0*/, "");

    const codPerfil = String(perfil.codigo_num || perfil.codigo_vendedor || "").trim().replace(/^Z0*/, "");
    const nomPerfil = normalizarTexto(perfil.nombre || "");
    const nomF = normalizarTexto(vNom);
    const zonaPerfil = (perfil.zona || "").trim().toUpperCase();
    const zonaF = (f.zona || "").trim().toUpperCase();

    // Coincidencia por código de asesor o código de zona
    if (codPerfil && (codF === codPerfil || codZona === codPerfil)) return true;
    // Coincidencia por nombre completo o primer nombre normalizado
    if (nomPerfil && (nomF === nomPerfil || nomF.includes(nomPerfil) || nomPerfil.includes(nomF))) return true;
    // Coincidencia por zona asignada del asesor
    if (zonaPerfil && zonaF === zonaPerfil) return true;
    // Coincidencia exacta de string
    if (perfil.codigo_vendedor && vNom.toUpperCase() === String(perfil.codigo_vendedor).toUpperCase()) return true;

    return false;
  }

  function aviso(txt) {
    const a = $("aviso");
    if (!a) return;
    a.textContent = txt;
    a.hidden = false;
    clearTimeout(aviso.t);
    aviso.t = setTimeout(() => { a.hidden = true; }, 3200);
  }

  // Normalización de texto para coincidencia inteligente de nombres
  function normalizarTexto(txt) {
    if (!txt) return "";
    return txt.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[.,\-_()]/g, " ").toUpperCase().replace(/\s+/g, " ").trim();
  }

  function obtenerOverrideDirectorio(nomOcodigo, zonaOpcional) {
    if (!estado.directorioOverrides || estado.directorioOverrides.size === 0) return null;
    const sClean = claveDirectorio(nomOcodigo);
    if (sClean && estado.directorioOverrides.has(sClean)) return estado.directorioOverrides.get(sClean);
    const zNorm = String(zonaOpcional || "").replace(/^Z0*/, "").toUpperCase();
    const codNorm = String(nomOcodigo || "").replace(/^Z0*/, "").toUpperCase();
    const vals = [...estado.directorioOverrides.values()];
    if (sClean) {
      const exact = vals.find((ov) => ov.clave === sClean);
      if (exact) return exact;
    }
    if (codNorm && /^\d+$/.test(codNorm)) {
      const porCodActivo = vals.find((ov) => ov.activo !== false && (String(ov.codigo || "").replace(/^Z0*/, "").toUpperCase() === codNorm || String(ov.zona || "").replace(/^Z0*/, "").toUpperCase() === codNorm));
      if (porCodActivo) return porCodActivo;
      const porCod = vals.find((ov) => String(ov.codigo || "").replace(/^Z0*/, "").toUpperCase() === codNorm || String(ov.zona || "").replace(/^Z0*/, "").toUpperCase() === codNorm);
      if (porCod) return porCod;
    }
    if (zNorm && /^\d+$/.test(zNorm)) {
      const porZonaActivo = vals.find((ov) => ov.activo !== false && String(ov.zona || "").replace(/^Z0*/, "").toUpperCase() === zNorm);
      if (porZonaActivo) return porZonaActivo;
      const porZona = vals.find((ov) => String(ov.zona || "").replace(/^Z0*/, "").toUpperCase() === zNorm);
      if (porZona) return porZona;
    }
    return null;
  }

  function combinarConOverride(base, nomOcodigo, telCustom, zonaOpcional) {
    const ov = obtenerOverrideDirectorio(base?.nombre || nomOcodigo, zonaOpcional || base?.zona);
    const activo = ov ? ov.activo !== false : (base?.activo !== false);
    const destinoEgreso = ov?.destinoEgreso || base?.destinoEgreso || "analista";
    const telBase = ov?.telefono || base?.telefono || "";
    const telefono = (activo || destinoEgreso !== "omitir") ? (telCustom || telBase) : "";
    return {
      ...base,
      codigo: ov?.codigo || base?.codigo || "",
      nombre: base?.nombre || ov?.nombre || nomOcodigo || "",
      zona: ov?.zona || base?.zona || zonaOpcional || "",
      telefono,
      activo,
      egresado: !activo,
      esVacante: Boolean(ov?.esVacante || base?.esVacante),
      destinoEgreso,
      reemplazoNombre: ov?.reemplazoNombre || base?.reemplazoNombre || "",
      reemplazoTelefono: ov?.reemplazoTelefono || base?.reemplazoTelefono || "",
      analistaAsignado: ov?.analistaAsignado || base?.analistaAsignado || "",
      motivoEgreso: ov?.motivoEgreso || base?.motivoEgreso || "",
    };
  }

  // Buscador inteligente de asesor (por nombre completo, parcial, zona, código o primer nombre)
  function buscarVendedor(nomOcodigo, dbList, zonaOpcional) {
    if (!nomOcodigo && !zonaOpcional) return { codigo: "", nombre: "", telefono: "", activo: true };
    const k = String(nomOcodigo || "").trim().toUpperCase();
    
    // 0. Si tiene teléfono guardado manualmente en localStorage
    const telsCustom = cargarTelefonosCustom();
    const telCustom = telsCustom[k];

    const list = dbList || (estado.vendedores && estado.vendedores.size > 0 ? [...estado.vendedores.values()] : (C.VENDEDORES_DEFAULT || []));
    const ovDirecto = obtenerOverrideDirectorio(nomOcodigo, zonaOpcional);

    // 1. Si ya está en Map por clave exacta y TIENE TELÉFONO (o tiene override activo/egresado)
    if (estado.vendedores && estado.vendedores.has(k)) {
      const v = estado.vendedores.get(k);
      if (v.telefono || telCustom || ovDirecto || v.activo === false) {
        return combinarConOverride(v, nomOcodigo, telCustom, zonaOpcional);
      }
    }

    // 2. Coincidencia por zona opcional (ej. Z054 -> Sócrates Aguilera)
    if (zonaOpcional) {
      const zNorm = String(zonaOpcional).replace(/^Z0*/, "").toUpperCase();
      for (const v of list) {
        const vZona = String(v.zona || "").replace(/^Z0*/, "").toUpperCase();
        const vCod = String(v.codigo || "").replace(/^Z0*/, "").toUpperCase();
        if ((vZona === zNorm || vCod === zNorm) && (v.telefono || telCustom || v.activo === false)) {
          return combinarConOverride(v, nomOcodigo, telCustom, zonaOpcional);
        }
      }
    }

    const sClean = normalizarTexto(k);
    const sWords = sClean.split(" ").filter((w) => w.length >= 2);

    // 3. Coincidencia exacta limpia
    for (const v of list) {
      if (normalizarTexto(v.nombre) === sClean) {
        return combinarConOverride(v, nomOcodigo, telCustom, zonaOpcional);
      }
    }

    // 4. Coincidencia por código numérico de zona o vendedor (ej. Z075 -> 75, o 103)
    const numZona = k.replace(/^Z0*/, "").trim();
    if (numZona && /^\d+$/.test(numZona)) {
      for (const v of list) {
        const codLimpio = String(v.codigo || "").replace(/^Z0*/, "").trim();
        const zonaLimpia = String(v.zona || "").replace(/^Z0*/, "").trim();
        if (codLimpio === numZona || zonaLimpia === numZona) {
          return combinarConOverride(v, nomOcodigo, telCustom, zonaOpcional);
        }
      }
    }

    // 5. Coincidencia por PRIMER NOMBRE (ej. 'SOCRATES', 'ANGEL', 'RONNY', 'LISETH', 'MIGUEL')
    if (sWords.length === 1 && sWords[0].length >= 3) {
      const pNom = sWords[0];
      for (const v of list) {
        const vParts = normalizarTexto(v.nombre).split(" ");
        if (vParts[0] === pNom && (v.telefono || telCustom)) {
          return combinarConOverride(v, nomOcodigo, telCustom, zonaOpcional);
        }
      }
      for (const v of list) {
        const vParts = normalizarTexto(v.nombre).split(" ");
        if (vParts[0] === pNom) {
          return combinarConOverride(v, nomOcodigo, telCustom, zonaOpcional);
        }
      }
    }

    // 6. Subconjuntos de palabras (ej. 'SOCRATES AGUILERA' con 'SOCRATES AGUILERAS')
    for (const v of list) {
      const vWords = normalizarTexto(v.nombre).split(" ").filter((w) => w.length >= 2);
      if (vWords.length >= 2 && sWords.length >= 2) {
        const matchAll = sWords.every((w) => vWords.some((vw) => vw.includes(w) || w.includes(vw)));
        if (matchAll) {
          return combinarConOverride(v, nomOcodigo, telCustom, zonaOpcional);
        }
      }
    }

    // 7. Primer nombre y algún apellido
    for (const v of list) {
      const vParts = normalizarTexto(v.nombre).split(" ");
      const sParts = sClean.split(" ");
      if (vParts.length >= 2 && sParts.length >= 2) {
        if (vParts[0] === sParts[0] && (vParts[1] === sParts[1] || vParts[vParts.length - 1] === sParts[sParts.length - 1])) {
          return combinarConOverride(v, nomOcodigo, telCustom, zonaOpcional);
        }
      }
    }

    // 8. Fallback si estaba en Map (aunque no tuviera teléfono)
    if (estado.vendedores && estado.vendedores.has(k)) {
      const v = estado.vendedores.get(k);
      let telFinal = telCustom || v.telefono || "";
      if (!telFinal && Array.isArray(C.VENDEDORES_DEFAULT)) {
        const zNorm = String(zonaOpcional || v.zona || "").replace(/^Z0*/, "").toUpperCase();
        for (const defV of C.VENDEDORES_DEFAULT) {
          if (!defV.telefono) continue;
          const defNom = normalizarTexto(defV.nombre).toUpperCase();
          const defZona = String(defV.zona || "").replace(/^Z0*/, "").toUpperCase();
          if (defNom === sClean || (zNorm && defZona === zNorm) || defNom.includes(sClean) || sClean.includes(defNom)) {
            telFinal = defV.telefono;
            break;
          }
        }
      }
      return combinarConOverride({ ...v, telefono: telFinal }, nomOcodigo, telCustom, zonaOpcional);
    }

    // 9. Respaldo directo en C.VENDEDORES_DEFAULT
    let telDirecto = telCustom || "";
    if (Array.isArray(C.VENDEDORES_DEFAULT)) {
      const zNorm = String(zonaOpcional || "").replace(/^Z0*/, "").toUpperCase();
      for (const defV of C.VENDEDORES_DEFAULT) {
        const defNom = normalizarTexto(defV.nombre).toUpperCase();
        const defZona = String(defV.zona || "").replace(/^Z0*/, "").toUpperCase();
        if (defNom === sClean || (zNorm && defZona === zNorm) || defNom.includes(sClean) || sClean.includes(defNom)) {
          return combinarConOverride({ ...defV, nombre: nomOcodigo || defV.nombre }, nomOcodigo, telCustom, zonaOpcional);
        }
      }
    }

    return combinarConOverride({ codigo: numZona || k, nombre: nomOcodigo, telefono: telDirecto || "", zona: zonaOpcional || "" }, nomOcodigo, telCustom, zonaOpcional);
  }

  // ---------- TEMA OSCURO / CLARO ----------
  function aplicarTema(t) {
    estado.tema = t;
    document.documentElement.setAttribute("data-theme", t);
    localStorage.setItem(STORAGE_KEY_TEMA, t);
    const lbl = $("tema-texto");
    if (lbl) lbl.textContent = t === "light" ? "Claro" : "Oscuro";
  }

  $("btn-tema")?.addEventListener("click", () => {
    const nuevoTema = estado.tema === "light" ? "dark" : "light";
    aplicarTema(nuevoTema);
    aviso(`Modo ${nuevoTema === "light" ? "Claro" : "Oscuro"} activado`);
  });

  // Forzar siempre modo claro al abrir la página
  aplicarTema("light");

  // Definición de Columnas para Sin Retención
  const COLUMNAS = [
    { campo: "sel", titulo: "", ancho: "62px", noSort: true },
    { campo: "factura", titulo: "Factura", ancho: "102px" },
    { campo: "fecha_emision", titulo: "Emisión / Vence", ancho: "104px" },
    { campo: "dias_vencida", titulo: "Mora", ancho: "54px", num: true, html: true },
    { campo: "cliente_consolidado", titulo: "Cliente / Razón Social", ancho: "auto", noSort: true, html: true },
    { campo: "vendedor", titulo: "Asesor · Zona / Analista", ancho: "195px" },
    { campo: "monto_dolar", titulo: "Monto / Saldo", ancho: "110px", num: true, html: true },
    { campo: "monto_estimado", titulo: "Est. 75%", ancho: "86px", num: true, html: true },
  ];

  // Definición de Columnas para Pendiente por Procesar
  const COLUMNAS_POR_PROCESAR = [
    { campo: "sel", titulo: "", ancho: "62px", noSort: true },
    { campo: "factura", titulo: "Factura", ancho: "102px" },
    { campo: "fecha_emision", titulo: "Emisión / Vence", ancho: "104px" },
    { campo: "dias_vencida", titulo: "Mora", ancho: "54px", num: true, html: true },
    { campo: "cliente_consolidado", titulo: "Cliente / Razón Social", ancho: "auto", noSort: true, html: true },
    { campo: "retencion", titulo: "Comprobante", ancho: "148px", html: true },
    { campo: "vendedor", titulo: "Asesor · Zona / Analista", ancho: "185px" },
    { campo: "saldo_usd", titulo: "Saldo USD", ancho: "84px", num: true, html: true },
    { campo: "monto_retencion", titulo: "Monto Ret.", ancho: "90px", num: true, html: true },
  ];

  // ---------- sesión y autenticación simplificada ----------
  async function entrarConPerfil(perfil) {
    estado.perfil = perfil;
    guardarSesionLocal(perfil);
    $("usuario-nombre").textContent = perfil.nombre || "Usuario";
    $("usuario-rol").textContent = perfil.rol === "admin" ? "Administrador" : `Asesor (${perfil.codigo_vendedor || ""})`;
    document.body.classList.toggle("es-admin", esAdmin());
    document.body.classList.toggle("es-vendedor", !esAdmin());
    document.querySelectorAll(".solo-admin").forEach((el) => (el.hidden = !esAdmin()));
    await cargarDatos();
    $("vista-login").hidden = true;
    $("vista-app").hidden = false;
  }

  async function iniciar() {
    // 1. Revisar si hay sesión local activa recordada
    const sesionLocal = cargarSesionLocal();
    if (sesionLocal) {
      await entrarConPerfil(sesionLocal);
      $("cargando").hidden = true;
      return;
    }

    // 2. Revisar si hay sesión en Supabase Auth
    try {
      const { data } = await sb.auth.getSession();
      if (data?.session) {
        await entrar();
        $("cargando").hidden = true;
        return;
      }
    } catch {}

    // Precargar datos en segundo plano para tener el catálogo y las claves de Excel al instante
    cargarDatos().catch((e) => console.warn("Precarga inicial:", e));

    mostrarLogin();
    $("cargando").hidden = true;
  }

  function mostrarLogin() {
    $("vista-app").hidden = true;
    $("vista-login").hidden = false;
  }

  $("form-login")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("btn-entrar");
    if (btn) btn.disabled = true;
    $("login-error").hidden = true;

    const userInput = ($("login-correo")?.value || "").trim();
    const passInput = ($("login-clave")?.value || "").trim();
    const userLower = userInput.toLowerCase();
    const passLower = passInput.toLowerCase();

    const passAceptadas = (C.CLAVES_ACEPTADAS || ["beval2026", "beval", "123456", "admin"]).map((x) => x.toLowerCase());

    // 1. Acceso Administrador (admin, lolimar, carolina, gerencia, cobranzas, sistemas o @beval.biz)
    const admins = ["admin", "lolimar", "carolina", "gerencia", "sistemas", "cobranzas"];
    if (admins.includes(userLower) || userInput.endsWith("@beval.biz")) {
      if (passAceptadas.includes(passLower) || passInput === "admin" || passInput === "beval2026" || passInput === "beval") {
        if (btn) btn.disabled = false;
        await entrarConPerfil({
          rol: "admin",
          nombre: userInput.includes("@") ? userInput.split("@")[0].toUpperCase() : userInput.toUpperCase(),
          codigo_vendedor: null,
        });
        return;
      }
    }

    // 2. Acceso Asesor Comercial (usuario personalizado, primer nombre, código, zona o correo)
    const credsCustom = cargarCredencialesCustom();
    let asesorEncontrado = null;
    let claveEsperadaCustom = null;

    // 2.0 Revisar si userInput coincide con algún nombre de usuario personalizado guardado
    for (const [vKey, c] of Object.entries(credsCustom)) {
      if (c && c.usuario && c.usuario.trim().toLowerCase() === userLower) {
        asesorEncontrado = buscarVendedor(vKey);
        claveEsperadaCustom = c.clave;
        break;
      }
    }

    // 2.1 Si no coincidió con usuario personalizado, buscar asesor por nombre, zona o código
    if (!asesorEncontrado) {
      asesorEncontrado = buscarVendedor(userInput);
    }

    if (asesorEncontrado && asesorEncontrado.nombre) {
      const v = asesorEncontrado;
      const cred = obtenerCredencialVendedor(v.nombre, v.zona);
      const primerNombreV = v?.nombre ? normalizarTexto(v.nombre).split(" ")[0].toLowerCase() : "";
      const codV = String(v?.codigo || "").replace(/^Z0*/, "").toLowerCase();

      // Claves alternativas de Excel o config
      const claveDeExcel = estado.clavesExcel?.get(v?.nombre?.toUpperCase()) ||
                           estado.clavesExcel?.get(primerNombreV.toUpperCase()) ||
                           estado.clavesExcel?.get(userLower.toUpperCase()) ||
                           (codV && estado.clavesExcel?.get(codV));

      const claveConfig = C.CLAVES_VENDEDORES && (
        C.CLAVES_VENDEDORES[userLower] ||
        C.CLAVES_VENDEDORES[primerNombreV] ||
        C.CLAVES_VENDEDORES[codV] ||
        C.CLAVES_VENDEDORES[v?.codigo]
      );

      // Validación de clave inteligente:
      // Acepta la clave personalizada configurada en la página, la de Excel, la de config,
      // o los comodines por defecto (primer nombre, código, beval2026, 123456)
      let claveValida = false;
      const passCorrecta = claveEsperadaCustom || cred.clave;
      if (passCorrecta && (passInput === passCorrecta || passLower === passCorrecta.toLowerCase())) {
        claveValida = true;
      } else if (claveDeExcel && passInput === claveDeExcel) {
        claveValida = true;
      } else if (claveConfig && passInput === claveConfig) {
        claveValida = true;
      } else if (
        passAceptadas.includes(passLower) ||
        (primerNombreV && passLower === primerNombreV) ||
        (userLower && passLower === userLower) ||
        (codV && passLower === codV) ||
        passLower === "beval" ||
        passLower === "beval2026" ||
        passLower === "123456"
      ) {
        claveValida = true;
      }

      if (claveValida) {
        if (btn) btn.disabled = false;
        await entrarConPerfil({
          rol: "vendedor",
          nombre: v.nombre,
          codigo_vendedor: v.nombre,
          codigo_num: v.codigo || codV,
          zona: v.zona || null,
        });
        return;
      }
    }

    // 3. Fallback a Supabase Auth estándar si existiese cuenta registrada
    let usuarioSupa = userLower;
    if (!usuarioSupa.includes("@")) usuarioSupa = `v${usuarioSupa}@${C.DOMINIO_VENDEDORES}`;
    try {
      const { error } = await sb.auth.signInWithPassword({ email: usuarioSupa, password: passInput });
      if (!error) {
        if (btn) btn.disabled = false;
        await entrar();
        return;
      }
    } catch {}

    if (btn) btn.disabled = false;
    $("login-error").textContent = "Acceso incorrecto. Asesor: escribe tu primer nombre (ej. angel, ronny) y tu contraseña (tu primer nombre o beval).";
    $("login-error").hidden = false;
  });

  $("btn-salir")?.addEventListener("click", async () => {
    limpiarSesionLocal();
    try { await sb.auth.signOut(); } catch {}
    location.reload();
  });

  // ---------- BOTÓN REFRESCAR / SINCRONIZAR CON GOOGLE SHEETS ----------
  $("btn-refrescar")?.addEventListener("click", async () => {
    const btn = $("btn-refrescar");
    const icono = btn?.querySelector(".icono-refrescar");
    if (btn?.disabled) return;
    if (btn) btn.disabled = true;
    if (icono) icono.classList.add("girando");
    aviso("⏳ Leyendo datos en vivo desde Google Sheets...");
    const inicioTiempo = Date.now();
    try {
      await cargarDatos();
      const demora = Math.max(0, 600 - (Date.now() - inicioTiempo));
      setTimeout(() => {
        if (icono) icono.classList.remove("girando");
        if (btn) btn.disabled = false;
        aviso("Datos sincronizados con Google Sheets");
      }, demora);
    } catch (err) {
      console.error("Error al refrescar datos:", err);
      if (icono) icono.classList.remove("girando");
      if (btn) btn.disabled = false;
      aviso("Error al leer Google Sheets: " + (err.message || "Verifique la conexión"));
    }
  });

  async function entrar() {
    const { data: u } = await sb.auth.getUser();
    const { data: perfil } = await sb.from("perfiles").select("*").eq("user_id", u.user.id).maybeSingle();
    if (!perfil) {
      await sb.auth.signOut();
      mostrarLogin();
      $("login-error").textContent = "Tu usuario no tiene acceso asignado. Contacta al administrador.";
      $("login-error").hidden = false;
      return;
    }
    estado.perfil = perfil;
    $("usuario-nombre").textContent = perfil.nombre || u.user.email;
    $("usuario-rol").textContent = perfil.rol;
    document.body.classList.toggle("es-admin", esAdmin());
    document.body.classList.toggle("es-vendedor", !esAdmin());
    document.querySelectorAll(".solo-admin").forEach((el) => (el.hidden = !esAdmin()));
    await cargarDatos();
    $("vista-login").hidden = true;
    $("vista-app").hidden = false;
  }

  // ---------- CSV PARSER RFC 4180 ----------
  function parseCSV(text) {
    const rows = [];
    let currentRow = [];
    let currentField = "";
    let insideQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      const nextChar = text[i + 1];
      if (char === '"') {
        if (insideQuotes && nextChar === '"') {
          currentField += '"';
          i++;
        } else {
          insideQuotes = !insideQuotes;
        }
      } else if (char === "," && !insideQuotes) {
        currentRow.push(currentField);
        currentField = "";
      } else if ((char === "\r" || char === "\n") && !insideQuotes) {
        if (char === "\r" && nextChar === "\n") i++;
        currentRow.push(currentField);
        currentField = "";
        if (currentRow.length > 1 || (currentRow.length === 1 && currentRow[0] !== "")) {
          rows.push(currentRow);
        }
        currentRow = [];
      } else {
        currentField += char;
      }
    }
    if (currentField || currentRow.length > 0) {
      currentRow.push(currentField);
      rows.push(currentRow);
    }
    return rows;
  }

  const parseNum = (v) => {
    if (!v) return 0;
    const limpio = String(v).replace(/\./g, "").replace(",", ".").trim();
    const n = parseFloat(limpio);
    return isNaN(n) ? 0 : n;
  };

  const parseFechaIso = (d) => {
    if (!d) return "";
    const s = String(d).trim();
    const m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (m) {
      return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    }
    const m2 = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
    if (m2) {
      return `${m2[1]}-${m2[2].padStart(2, "0")}-${m2[3].padStart(2, "0")}`;
    }
    return s;
  };

  function calcularDiasVencida(fechaVenceIso) {
    if (!fechaVenceIso) return 0;
    const partes = fechaVenceIso.split("-");
    if (partes.length !== 3) return 0;
    const vence = new Date(Number(partes[0]), Number(partes[1]) - 1, Number(partes[2]));
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const diffMs = hoy.getTime() - vence.getTime();
    const diffDias = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    return diffDias > 0 ? diffDias : 0;
  }

  function procesarCsvGoogleSheet(text) {
    const rows = parseCSV(text);
    if (!rows || rows.length < 2) return [];

    // 1. Análisis de Zonas para determinar el VENDEDOR ACTIVO actual de cada zona
    // (el que tenga facturas más recientes de noviembre 2026 y mayor volumen en esa zona)
    const zonaStats = new Map();
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.length < 3 || !r[2]) continue;
      const zona = (r[9] || "").trim();
      const vend = (r[10] || "").trim();
      const fEmision = parseFechaIso(r[3]);
      if (!zona || !vend) continue;
      if (!zonaStats.has(zona)) zonaStats.set(zona, new Map());
      const zMap = zonaStats.get(zona);
      const stat = zMap.get(vend) || { maxFecha: "", count: 0 };
      stat.count++;
      if (fEmision > stat.maxFecha) stat.maxFecha = fEmision;
      zMap.set(vend, stat);
    }

    const mapaZonaActivo = new Map();
    for (const [z, zMap] of zonaStats.entries()) {
      // Filtrar cuentas internas que no son asesores como TRANSPORTE o PROVEEDORES
      const cand = [...zMap.entries()].filter(([v]) => v !== "TRANSPORTE" && v !== "PROVEEDORES");
      const listaCand = cand.length > 0 ? cand : [...zMap.entries()];
      listaCand.sort((a, b) => {
        const dComp = (b[1].maxFecha || "").localeCompare(a[1].maxFecha || "");
        if (dComp !== 0) return dComp;
        return b[1].count - a[1].count;
      });
      if (listaCand.length > 0) {
        mapaZonaActivo.set(z, listaCand[0][0]);
      }
    }

    const facturas = [];
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.length < 3 || !r[2]) continue;

      const codCliente = (r[0] || "").trim();
      const razonSocial = (r[1] || "").trim();
      const numFactura = (r[2] || "").trim();
      const codClienteLimpio = corregirCodigoClienteBeval(codCliente, razonSocial, numFactura);
      const fEmision = parseFechaIso(r[3]);
      const fVence = parseFechaIso(r[4]);
      const montoDolar = parseNum(r[5]);
      const saldoUsd = parseNum(r[6]);
      const retencion = (r[7] || "").trim();
      const montoRetencion = parseNum(r[8]);
      const zona = (r[9] || "").trim();
      const vendedorOriginal = (r[10] || "").trim();
      const analista = (r[11] || "").trim();
      const estadoFila = (r[12] || "").trim().toUpperCase() || "SIN RETENCION";
      const correoCliente = (r[13] || "").trim();
      const correoVendedor = (r[14] || "").trim();
      const ultimaAct = (r[15] || "").trim();

      const diasV = calcularDiasVencida(fVence);
      const estimado = montoRetencion > 0
        ? montoRetencion
        : (montoDolar > 0 ? Math.round(montoDolar * (12.0 / 116.0) * 100) / 100 : 0);

      // Reasignación a vendedor activo de la zona
      const activoDeZona = mapaZonaActivo.get(zona) || vendedorOriginal;
      const esInterno = (vendedorOriginal === "TRANSPORTE" || vendedorOriginal === "PROVEEDORES");
      const vendedorFinal = esInterno ? vendedorOriginal : activoDeZona;
      const esReasignado = (vendedorFinal !== vendedorOriginal);

      // Columna 17 (índice 16 en base 0): si el usuario coloca una columna CLAVE en Excel o Google Sheets
      const claveDesdeExcel = (r[16] || "").trim();
      if (claveDesdeExcel && claveDesdeExcel.toUpperCase() !== "CLAVE" && claveDesdeExcel.toUpperCase() !== "PASSWORD") {
        estado.clavesExcel.set(vendedorFinal.toUpperCase(), claveDesdeExcel);
        estado.clavesExcel.set(vendedorOriginal.toUpperCase(), claveDesdeExcel);
        const pNom = normalizarTexto(vendedorFinal).split(" ")[0].toLowerCase();
        if (pNom) estado.clavesExcel.set(pNom, claveDesdeExcel);
        if (zona) estado.clavesExcel.set(zona.replace(/^Z0*/, "").toLowerCase(), claveDesdeExcel);
      }

      facturas.push({
        codigo_cliente: codClienteLimpio,
        razon_social: razonSocial,
        rif: codClienteLimpio,
        factura: numFactura,
        fecha_emision: fEmision,
        fecha_vence: fVence,
        dias_vencida: diasV,
        monto_dolar: montoDolar,
        saldo_usd: saldoUsd,
        retencion: retencion,
        monto_retencion: montoRetencion,
        monto_estimado: estimado,
        zona: zona,
        vendedor: vendedorFinal,
        vendedor_original: vendedorOriginal,
        es_reasignado: esReasignado,
        es_interno: esInterno,
        vendedor_nombre: vendedorFinal,
        analista: analista,
        estado: estadoFila,
        correo_cliente: correoCliente,
        correo_vendedor: correoVendedor,
        ultima_actualizacion: ultimaAct,
      });
    }
    return facturas;
  }

  // ---------- DATOS (SIEMPRE LEYENDO GOOGLE SHEETS) ----------
  async function todo(tabla, select = "*") {
    const filas = [];
    for (let desde = 0; ; desde += 1000) {
      const { data, error } = await sb.from(tabla).select(select).range(desde, desde + 999);
      if (error) throw error;
      filas.push(...data);
      if (data.length < 1000) return filas;
    }
  }

  async function cargarDatos() {
    let facturasCargadas = [];
    let textoCarga = "";

    // 1. Siempre intentar leer directamente de Google Sheets
    try {
      const urlCsv = (C.GOOGLE_SHEET_CSV_URL || "") + ((C.GOOGLE_SHEET_CSV_URL || "").includes("?") ? "&" : "?") + "t=" + Date.now();
      const resp = await fetch(urlCsv, { cache: "no-store" });
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      const csvTexto = await resp.text();
      const filasParsed = procesarCsvGoogleSheet(csvTexto);
      if (!filasParsed || filasParsed.length === 0) {
        throw new Error("Google Sheets respondió sin registros de facturas activos");
      }
      facturasCargadas = filasParsed;
      try {
        localStorage.setItem("beval_facturas_cache_csv", csvTexto);
      } catch (e) {}
      const horaStr = new Date().toLocaleTimeString("es-VE", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      textoCarga = `Google Sheets en vivo · Sincronizado a las ${horaStr}`;
    } catch (errSheets) {
      console.warn("No se pudo conectar directamente a Google Sheets o venía vacío, buscando respaldo:", errSheets);

      // Respaldo A: Caché local persistente en localStorage
      try {
        const cacheLocal = localStorage.getItem("beval_facturas_cache_csv");
        if (cacheLocal) {
          const fsCache = procesarCsvGoogleSheet(cacheLocal);
          if (fsCache && fsCache.length > 0) {
            facturasCargadas = fsCache;
            textoCarga = "Caché local activa · Google Sheets en actualización";
          }
        }
      } catch (e) {}

      // Respaldo B: Archivo de datos local test_sheet.csv
      if (!facturasCargadas || facturasCargadas.length === 0) {
        try {
          const respLocal = await fetch("test_sheet.csv", { cache: "no-store" });
          if (respLocal.ok) {
            const txtLocal = await respLocal.text();
            const fsLocal = procesarCsvGoogleSheet(txtLocal);
            if (fsLocal && fsLocal.length > 0) {
              facturasCargadas = fsLocal;
              textoCarga = "Respaldo local sincronizado · Google Sheets en actualización";
            }
          }
        } catch (e) {}
      }

      // Respaldo C: Base de datos Supabase
      if (!facturasCargadas || facturasCargadas.length === 0) {
        try {
          const [facturasSb, cargaSb] = await Promise.all([
            todo("facturas"),
            sb.from("cargas").select("fecha,facturas").order("fecha", { ascending: false }).limit(1),
          ]);
          if (facturasSb && facturasSb.length > 0) {
            const zonaStatsSb = new Map();
            facturasSb.forEach((f) => {
              const zona = (f.zona || "").trim();
              const vend = (f.vendedor || "").trim();
              const fEmision = f.fecha_emision || "";
              if (!zona || !vend) return;
              if (!zonaStatsSb.has(zona)) zonaStatsSb.set(zona, new Map());
              const zMap = zonaStatsSb.get(zona);
              const stat = zMap.get(vend) || { maxFecha: "", count: 0 };
              stat.count++;
              if (fEmision > stat.maxFecha) stat.maxFecha = fEmision;
              zMap.set(vend, stat);
            });

            const mapaZonaActivoSb = new Map();
            for (const [z, zMap] of zonaStatsSb.entries()) {
              const cand = [...zMap.entries()].filter(([v]) => v !== "TRANSPORTE" && v !== "PROVEEDORES");
              const listaCand = cand.length > 0 ? cand : [...zMap.entries()];
              listaCand.sort((a, b) => {
                const dComp = (b[1].maxFecha || "").localeCompare(a[1].maxFecha || "");
                if (dComp !== 0) return dComp;
                return b[1].count - a[1].count;
              });
              if (listaCand.length > 0) {
                mapaZonaActivoSb.set(z, listaCand[0][0]);
              }
            }

            facturasCargadas = facturasSb.map((f) => {
              const montoDolar = Number(f.monto_dolar) || 0;
              const montoEst = Number(f.monto_estimado);
              const montoRet = Number(f.monto_retencion) || 0;
              const estimado = montoRet > 0 ? montoRet : (montoEst && !isNaN(montoEst) && montoEst > 0 ? montoEst : (montoDolar > 0 ? Math.round(montoDolar * (12.0 / 116.0) * 100) / 100 : 0));
              const vendedorOrig = (f.vendedor || "").trim();
              const activoZona = mapaZonaActivoSb.get(f.zona) || vendedorOrig;
              const esInterno = (vendedorOrig === "TRANSPORTE" || vendedorOrig === "PROVEEDORES");
              const vendedorFinal = esInterno ? vendedorOrig : activoZona;

              return {
                ...f,
                vendedor: vendedorFinal,
                vendedor_original: vendedorOrig,
                es_reasignado: vendedorFinal !== vendedorOrig,
                es_interno: esInterno,
                analista: f.analista || "Lolimar Oropeza",
                estado: f.estado || (f.retencion ? "RETENCION CARGADA NO APLICADA" : "SIN RETENCION"),
                monto_estimado: estimado,
                dias_vencida: calcularDiasVencida(f.fecha_vence)
              };
            });
            const c = cargaSb.data?.[0];
            const fechaUltima = c ? new Date(c.fecha).toLocaleString("es-VE") : new Date().toLocaleString("es-VE");
            textoCarga = `Caché BD · Actualizado ${fechaUltima}`;
          }
        } catch (e) {
          console.warn("Fallo carga de respaldo Supabase:", e);
        }
      }
    }

    estado.facturas = facturasCargadas;
    $("ultima-carga").textContent = textoCarga;

    // 1b. Sincronizar Papelera y Directorio de Vendedores (Ingresos/Egresos)
    await cargarPapeleraRemota();
    await cargarDirectorioRemoto();

    // 2. Cargar tabla de vendedores (teléfonos y códigos) para WhatsApp con blindaje total
    let vendedoresSb = [...(C.VENDEDORES_DEFAULT || [])];
    try {
      const dbVends = await todo("vendedores");
      if (dbVends && dbVends.length > 0) {
        // Mapa de teléfonos válidos por defecto desde config.js
        const mapaTelDefecto = new Map();
        (C.VENDEDORES_DEFAULT || []).forEach((v) => {
          if (v.telefono) {
            if (v.nombre) mapaTelDefecto.set(normalizarTexto(v.nombre).toUpperCase(), v.telefono);
            if (v.codigo) mapaTelDefecto.set(String(v.codigo).toUpperCase(), v.telefono);
            if (v.zona) mapaTelDefecto.set(String(v.zona).toUpperCase(), v.telefono);
          }
        });

        // Combinar datos: Si Supabase trae un teléfono vacío o nulo, conservar el de config.js
        vendedoresSb = dbVends.map((dbV) => {
          let t = dbV.telefono;
          if (!t || String(t).trim() === "" || String(t).toLowerCase() === "null") {
            const nomK = normalizarTexto(dbV.nombre).toUpperCase();
            const codK = String(dbV.codigo || "").toUpperCase();
            const zonK = String(dbV.zona || "").toUpperCase();
            t = mapaTelDefecto.get(nomK) || mapaTelDefecto.get(codK) || mapaTelDefecto.get(zonK) || "";
          }
          return { ...dbV, telefono: t };
        });

        // Asegurar que los vendedores de config.js que no estén en Supabase se mantengan intactos
        (C.VENDEDORES_DEFAULT || []).forEach((defV) => {
          const yaEsta = vendedoresSb.some((x) =>
            normalizarTexto(x.nombre).toUpperCase() === normalizarTexto(defV.nombre).toUpperCase() ||
            (x.codigo && defV.codigo && String(x.codigo) === String(defV.codigo))
          );
          if (!yaEsta) vendedoresSb.push(defV);
        });
      }
    } catch (e) {
      console.warn("No se pudo cargar tabla vendedores de Supabase (usando directorio base):", e);
    }

    estado.vendedores = new Map();
    vendedoresSb.forEach((v) => {
      if (v.codigo) estado.vendedores.set(v.codigo, v);
      if (v.nombre) estado.vendedores.set(v.nombre.trim().toUpperCase(), v);
    });

    // Mapear inteligentemente todos los vendedores presentes en las facturas
    estado.facturas.forEach((f) => {
      const nom = (f.vendedor || "").trim();
      const nomKey = nom.toUpperCase();
      if (nom) {
        const match = buscarVendedor(nom, vendedoresSb, f.zona);
        const yaExistente = estado.vendedores.get(nomKey);
        const telFinal = match.telefono || yaExistente?.telefono || "";
        const objVend = {
          codigo: match.codigo || yaExistente?.codigo || (f.zona ? f.zona.replace(/^Z0*/, "") : nomKey),
          nombre: nom,
          telefono: telFinal,
          zona: f.zona || match.zona || yaExistente?.zona || "",
          correo: f.correo_vendedor || match.correo || yaExistente?.correo || "",
          activo: match.activo !== false,
          egresado: match.activo === false,
          destinoEgreso: match.destinoEgreso || "analista",
          reemplazoNombre: match.reemplazoNombre || "",
          reemplazoTelefono: match.reemplazoTelefono || "",
          analistaAsignado: match.analistaAsignado || "",
          motivoEgreso: match.motivoEgreso || ""
        };
        estado.vendedores.set(nomKey, objVend);
        if (objVend.codigo && !estado.vendedores.has(objVend.codigo)) {
          estado.vendedores.set(objVend.codigo, objVend);
        }
      }
    });

    // 3. Poblar selectores de filtros dinámicos e interconectados
    construirCatalogoFiltros();

    const listaAnalistas = [...(estado.catalogoAnalistas?.keys() || [])].sort((a, b) => a.localeCompare(b, "es"));
    const labelAnalistaDefault = esAdmin()
      ? "Todos los analistas"
      : (listaAnalistas.length > 1 ? "Todos mis analistas" : "Mi analista");
    llenarSelect("f-analista", listaAnalistas, (a) => a, labelAnalistaDefault);

    if (esAdmin()) {
      actualizarOpcionesVendedores("");
    } else {
      const vNombre = estado.perfil?.nombre || estado.perfil?.codigo_vendedor || "";
      if ($("f-vendedor")) $("f-vendedor").value = vNombre;
      if ($("f-vendedor-input")) $("f-vendedor-input").value = vNombre;
    }
    actualizarOpcionesZonas("");
    actualizarOpcionesPeriodo();
    inicializarComboboxVendedor();
    inicializarComboboxBuscar();

    aplicarFiltros();
  }

  // Catálogo inteligente de Filtros Cruzados (Vendedor, Analista, Zona)
  function construirCatalogoFiltros() {
    const vendsMap = new Map();
    const analistasMap = new Map();
    const zonasMap = new Map();

    const facturasParaCatalogo = esAdmin()
      ? estado.facturas
      : estado.facturas.filter((f) => esFacturaDeAsesor(f, estado.perfil));

    facturasParaCatalogo.forEach((f) => {
      const v = (f.vendedor || "").trim();
      const a = (f.analista || "").trim();
      const z = (f.zona || "").trim();

      if (v) {
        if (!vendsMap.has(v)) {
          const match = buscarVendedor(v, null, z);
          let cod = "";
          const codCand = String(match?.codigo || "").trim();
          if (codCand && codCand !== v && !v.includes(codCand) && /^\d+$/.test(codCand)) {
            cod = codCand;
          } else if (z && /^Z0*(\d+)$/i.test(z)) {
            cod = z.replace(/^Z0*/i, "");
          }
          vendsMap.set(v, {
            nombre: v,
            codigo: cod,
            zonas: new Set(),
            analistas: new Set(),
            count: 0
          });
        }
        const vObj = vendsMap.get(v);
        if (z) vObj.zonas.add(z);
        if (a) vObj.analistas.add(a);
        vObj.count++;
      }

      if (a) {
        if (!analistasMap.has(a)) analistasMap.set(a, { nombre: a, vendedores: new Set(), zonas: new Set() });
        const aObj = analistasMap.get(a);
        if (v) aObj.vendedores.add(v);
        if (z) aObj.zonas.add(z);
      }

      if (z) {
        if (!zonasMap.has(z)) zonasMap.set(z, { zona: z, vendedores: new Set(), analistas: new Set() });
        const zObj = zonasMap.get(z);
        if (v) zObj.vendedores.add(v);
        if (a) zObj.analistas.add(a);
      }
    });

    estado.catalogoVendedores = vendsMap;
    estado.catalogoAnalistas = analistasMap;
    estado.catalogoZonas = zonasMap;
  }

  function etiquetaVendedorFormato(vNombre) {
    const vObj = estado.catalogoVendedores?.get(vNombre);
    if (!vObj) return vNombre;
    const zonasStr = [...vObj.zonas].sort().join(", ");
    const zonaPart = zonasStr ? ` [${zonasStr}]` : "";
    if (vObj.codigo && vObj.codigo !== vNombre && !vNombre.includes(vObj.codigo)) {
      return `${vObj.codigo} · ${vObj.nombre}${zonaPart}`;
    }
    return `${vObj.nombre}${zonaPart}`;
  }

  let vendedoresDisponiblesCombo = [];

  function inicializarComboboxVendedor() {
    const input = $("f-vendedor-input");
    const selectOculto = $("f-vendedor");
    const listDiv = $("combo-vendedor-list");
    const clearBtn = $("btn-clear-vendedor");
    if (!input || !listDiv) return;
    if (input.dataset.comboInited) return;
    input.dataset.comboInited = "1";

    let vActiveIndex = -1;

    function renderOpciones(query = "") {
      const q = normalizarTexto(query);
      const selVal = selectOculto?.value || "";
      vActiveIndex = -1;

      let filtrados = vendedoresDisponiblesCombo;
      if (q) {
        filtrados = vendedoresDisponiblesCombo.filter((vNom) => {
          const vObj = estado.catalogoVendedores?.get(vNom);
          const s1 = normalizarTexto(vNom);
          const s2 = normalizarTexto(vObj?.codigo || "");
          const s3 = normalizarTexto([...(vObj?.zonas || [])].join(" "));
          return s1.includes(q) || s2.includes(q) || s3.includes(q);
        });
      }

      if (filtrados.length === 0) {
        listDiv.innerHTML = `<div style="padding: 10px 14px; font-size: 12px; color: var(--suave); text-align: center;">No se encontraron asesores</div>`;
        listDiv.hidden = false;
        return;
      }

      let html = "";
      if (!q) {
        html += `<div class="combo-item ${!selVal ? "selected" : ""}" data-val="">
          <span class="combo-item-nom">Todos los vendedores</span>
        </div>`;
      }

      html += filtrados.map((vNom) => {
        const vObj = estado.catalogoVendedores?.get(vNom);
        const zonasStr = [...(vObj?.zonas || [])].sort().join(", ");
        const codPart = (vObj?.codigo && vObj.codigo !== vNom && !vNom.includes(vObj.codigo)) ? `${vObj.codigo} · ` : "";
        const isSelected = vNom === selVal;
        return `
          <div class="combo-item ${isSelected ? "selected" : ""}" data-val="${esc(vNom)}">
            <span class="combo-item-nom">${esc(codPart + vNom)}</span>
            ${zonasStr ? `<span class="combo-item-zona">${esc(zonasStr)}</span>` : ""}
          </div>
        `;
      }).join("");

      listDiv.innerHTML = html;
      listDiv.hidden = false;
    }

    input.addEventListener("focus", () => {
      renderOpciones(input.value && input.value !== "Todos los vendedores" ? "" : "");
    });

    input.addEventListener("input", () => {
      const query = input.value;
      if (clearBtn) clearBtn.hidden = !query;
      renderOpciones(query);
      if (!query.trim()) {
        seleccionarVendedorDirecto("", false);
      }
    });

    listDiv.addEventListener("mousedown", (e) => {
      const item = e.target.closest(".combo-item");
      if (!item) return;
      e.preventDefault();
      const val = item.dataset.val || "";
      seleccionarVendedorDirecto(val, true);
    });

    if (clearBtn) {
      clearBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        seleccionarVendedorDirecto("", true);
        input.focus();
      });
    }

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".combo-vendedor-wrap")) {
        listDiv.hidden = true;
      }
    });

    input.addEventListener("keydown", (e) => {
      const items = [...listDiv.querySelectorAll(".combo-item")];
      if (e.key === "Escape") {
        listDiv.hidden = true;
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        if (listDiv.hidden) {
          renderOpciones(input.value);
          return;
        }
        vActiveIndex = (vActiveIndex + 1) % items.length;
        items.forEach((it, idx) => it.classList.toggle("active", idx === vActiveIndex));
        items[vActiveIndex]?.scrollIntoView({ block: "nearest" });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (listDiv.hidden) return;
        vActiveIndex = (vActiveIndex - 1 + items.length) % items.length;
        items.forEach((it, idx) => it.classList.toggle("active", idx === vActiveIndex));
        items[vActiveIndex]?.scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (vActiveIndex >= 0 && items[vActiveIndex]) {
          seleccionarVendedorDirecto(items[vActiveIndex].dataset.val || "", true);
        } else {
          const primerItem = listDiv.querySelector(".combo-item");
          if (primerItem) {
            seleccionarVendedorDirecto(primerItem.dataset.val || "", true);
          }
        }
      }
    });
  }

  function seleccionarVendedorDirecto(vNom, dispararCascada = true) {
    const input = $("f-vendedor-input");
    const selectOculto = $("f-vendedor");
    const listDiv = $("combo-vendedor-list");
    const clearBtn = $("btn-clear-vendedor");

    if (selectOculto) selectOculto.value = vNom;
    if (input) {
      input.value = vNom ? etiquetaVendedorFormato(vNom) : "";
      if (clearBtn) clearBtn.hidden = !vNom;
    }
    if (listDiv) listDiv.hidden = true;

    if (dispararCascada) {
      onVendedorChange(vNom);
    }
  }

  // ========================================================
  // COMBOBOX DEL BUSCADOR GENERAL CON DESGLOSE INTELIGENTE
  // (Igual a la lista de vendedor: desglose por facturas,
  // clientes, asesores, analistas y montos)
  // ========================================================
  function inicializarComboboxBuscar() {
    const input = $("f-buscar");
    const listDiv = $("combo-buscar-list");
    const clearBtn = $("btn-clear-buscar");
    if (!input || !listDiv) return;
    if (input.dataset.comboInited) return;
    input.dataset.comboInited = "1";

    let activeIndex = -1;

    function renderOpciones(query = "") {
      const q = normalizarTexto(query);
      activeIndex = -1;

      const poolBase = obtenerFacturasActivas();
      const poolFacturas = esAdmin()
        ? poolBase
        : poolBase.filter((f) => esFacturaDeAsesor(f, estado.perfil));

      // Si query está vacío, mostrar clientes con mayor saldo pendiente como sugerencia rápida
      if (!q) {
        const clientesMap = new Map();
        poolFacturas.forEach((f) => {
          if (!f.razon_social) return;
          const cNom = f.razon_social.trim();
          if (!clientesMap.has(cNom)) {
            clientesMap.set(cNom, {
              nombre: cNom,
              codigo: f.codigo_cliente || f.rif || "",
              vendedor: f.vendedor || "",
              zona: f.zona || "",
              facturas: 0,
              saldo: 0
            });
          }
          const c = clientesMap.get(cNom);
          c.facturas++;
          c.saldo += Number(f.saldo_usd) || 0;
        });

        const topClientes = [...clientesMap.values()]
          .sort((a, b) => b.saldo - a.saldo)
          .slice(0, 5);

        if (topClientes.length === 0) {
          listDiv.innerHTML = `<div class="combo-desglose-empty">Escribe N° de factura, cliente o RIF para buscar</div>`;
          listDiv.hidden = false;
          return;
        }

        let html = `<div class="combo-desglose-section">
          <div class="combo-desglose-header">
            ${esAdmin() ? "Clientes con mayor saldo sin retención" : "Mis clientes con mayor saldo"}
          </div>`;

        html += topClientes.map((c) => `
          <div class="combo-desglose-item" data-tipo="cliente" data-val="${esc(c.nombre)}">
            <div class="combo-desglose-principal">
              <div class="combo-desglose-titulo">
                <span class="combo-item-badge-pill pill-cliente">Cliente</span>
                <strong>${esc(c.nombre)}</strong>
              </div>
              <div class="combo-desglose-sub">
                <span>Cód: ${esc(c.codigo)}</span>
                ${c.vendedor ? `<span>· Asesor: ${esc(c.vendedor)}</span>` : ""}
              </div>
            </div>
            <div class="combo-desglose-lateral">
              <span class="combo-desglose-monto">$${usd(c.saldo)} USD</span>
              <span class="combo-cant-pill">${c.facturas} facturas</span>
            </div>
          </div>
        `).join("");
        html += `</div>`;

        html += `<div class="combo-desglose-section">
          <div class="combo-desglose-tip">
            Escribe un <strong>N° de factura</strong>, <strong>cliente</strong> o <strong>RIF</strong> para desglosar resultados al instante.
          </div>
        </div>`;

        listDiv.innerHTML = html;
        listDiv.hidden = false;
        return;
      }

      // 1. Facturas coincidentes
      const facturasCoinciden = poolFacturas.filter((f) => {
        const numF = String(f.factura || "").toLowerCase();
        return numF.includes(q);
      }).slice(0, 6);

      // 2. Clientes coincidentes (agrupados por razón social / código)
      const clientesCoincidenMap = new Map();
      poolFacturas.forEach((f) => {
        const rSocial = (f.razon_social || "").trim();
        const codCli = (f.codigo_cliente || "").trim();
        const rif = (f.rif || "").trim();
        const s1 = normalizarTexto(rSocial);
        const s2 = normalizarTexto(codCli);
        const s3 = normalizarTexto(rif);
        if (s1.includes(q) || s2.includes(q) || s3.includes(q)) {
          if (!clientesCoincidenMap.has(rSocial)) {
            clientesCoincidenMap.set(rSocial, {
              nombre: rSocial,
              codigo: codCli || rif,
              vendedor: f.vendedor || "",
              zona: f.zona || "",
              facturas: 0,
              saldo: 0
            });
          }
          const c = clientesCoincidenMap.get(rSocial);
          c.facturas++;
          c.saldo += Number(f.saldo_usd) || 0;
        }
      });
      const clientesCoinciden = [...clientesCoincidenMap.values()].slice(0, 5);

      // 3. Vendedores / Asesores coincidentes: SOLO ADMIN
      const vendedoresCoinciden = [];
      if (esAdmin() && estado.catalogoVendedores) {
        for (const [vNom, vObj] of estado.catalogoVendedores.entries()) {
          const s1 = normalizarTexto(vNom);
          const s2 = normalizarTexto(vObj.codigo || "");
          const s3 = normalizarTexto([...(vObj.zonas || [])].join(" "));
          if (s1.includes(q) || s2.includes(q) || s3.includes(q)) {
            vendedoresCoinciden.push({
              nombre: vNom,
              codigo: vObj.codigo || "",
              zonas: [...(vObj.zonas || [])].sort().join(", ")
            });
            if (vendedoresCoinciden.length >= 4) break;
          }
        }
      }

      // 4. Analistas coincidentes
      const analistasCoinciden = [];
      if (estado.catalogoAnalistas) {
        for (const [aNom, aObj] of estado.catalogoAnalistas.entries()) {
          const s1 = normalizarTexto(aNom);
          if (s1.includes(q)) {
            analistasCoinciden.push({
              nombre: aNom,
              zonas: [...(aObj.zonas || [])].sort().join(", ")
            });
            if (analistasCoinciden.length >= 3) break;
          }
        }
      }

      // 5. Total de facturas que coinciden con la búsqueda
      const totalCoincidencias = poolFacturas.filter((f) => {
        const campos = [f.razon_social, f.codigo_cliente, f.rif, f.factura, f.retencion, f.analista, f.vendedor, f.zona];
        return campos.some((x) => (x || "").toLowerCase().includes(q));
      }).length;

      let html = "";

      // Sección Facturas
      if (facturasCoinciden.length > 0) {
        html += `<div class="combo-desglose-section">
          <div class="combo-desglose-header">
            Facturas coincidentes (${facturasCoinciden.length})
          </div>`;
        html += facturasCoinciden.map((f) => {
          const dias = Number(f.dias_vencida) || 0;
          const badgeV = dias > 0
            ? `<span class="combo-desglose-badge combo-badge-vencida">${dias >= 45 ? "45+ días" : `${dias}d`}</span>`
            : `<span class="combo-desglose-badge combo-badge-aldia">Al día</span>`;
          return `
            <div class="combo-desglose-item" data-tipo="factura" data-val="${esc(f.factura)}">
              <div class="combo-desglose-principal">
                <div class="combo-desglose-titulo">
                  <span class="combo-item-badge-pill">Factura</span>
                  <strong>#${esc(f.factura)}</strong>
                </div>
                <div class="combo-desglose-sub">
                  <span>${esc(f.razon_social)}</span>
                  <span>· Zona ${esc(f.zona || "—")}</span>
                  <span>· Vence: ${fecha(f.fecha_vence)}</span>
                </div>
              </div>
              <div class="combo-desglose-lateral">
                <span class="combo-desglose-monto">$${usd(f.saldo_usd)} USD</span>
                ${badgeV}
              </div>
            </div>
          `;
        }).join("");
        html += `</div>`;
      }

      // Sección Clientes
      if (clientesCoinciden.length > 0) {
        html += `<div class="combo-desglose-section">
          <div class="combo-desglose-header">
            Clientes / Razón Social (${clientesCoinciden.length})
          </div>`;
        html += clientesCoinciden.map((c) => `
          <div class="combo-desglose-item" data-tipo="cliente" data-val="${esc(c.nombre)}">
            <div class="combo-desglose-principal">
              <div class="combo-desglose-titulo">
                <span class="combo-item-badge-pill pill-cliente">Cliente</span>
                <strong>${esc(c.nombre)}</strong>
              </div>
              <div class="combo-desglose-sub">
                <span>Cód: ${esc(c.codigo)}</span>
                ${c.vendedor ? `<span>· Asesor: ${esc(c.vendedor)}</span>` : ""}
              </div>
            </div>
            <div class="combo-desglose-lateral">
              <span class="combo-desglose-monto">$${usd(c.saldo)} USD</span>
              <span class="combo-cant-pill">${c.facturas} facturas</span>
            </div>
          </div>
        `).join("");
        html += `</div>`;
      }

      // Sección Asesores
      if (vendedoresCoinciden.length > 0) {
        html += `<div class="combo-desglose-section">
          <div class="combo-desglose-header">
            Asesores Comerciales (${vendedoresCoinciden.length})
          </div>`;
        html += vendedoresCoinciden.map((v) => `
          <div class="combo-desglose-item" data-tipo="vendedor" data-val="${esc(v.nombre)}">
            <div class="combo-desglose-principal">
              <div class="combo-desglose-titulo">
                <span class="combo-item-badge-pill pill-vendedor">Asesor</span>
                <strong>${esc((v.codigo ? v.codigo + " · " : "") + v.nombre)}</strong>
              </div>
              <div class="combo-desglose-sub">
                <span>Zona(s): ${esc(v.zonas || "Sin zona")}</span>
              </div>
            </div>
            <div class="combo-desglose-lateral">
              <span class="combo-action-pill">Filtrar asesor →</span>
            </div>
          </div>
        `).join("");
        html += `</div>`;
      }

      // Sección Analistas
      if (analistasCoinciden.length > 0) {
        html += `<div class="combo-desglose-section">
          <div class="combo-desglose-header">
            Analistas de Crédito (${analistasCoinciden.length})
          </div>`;
        html += analistasCoinciden.map((a) => `
          <div class="combo-desglose-item" data-tipo="analista" data-val="${esc(a.nombre)}">
            <div class="combo-desglose-principal">
              <div class="combo-desglose-titulo">
                <span class="combo-item-badge-pill pill-analista">Analista</span>
                <strong>${esc(a.nombre)}</strong>
              </div>
              <div class="combo-desglose-sub">
                <span>Analista de Crédito</span>
              </div>
            </div>
            <div class="combo-desglose-lateral">
              <span class="combo-action-pill">Filtrar analista →</span>
            </div>
          </div>
        `).join("");
        html += `</div>`;
      }

      // Fila de búsqueda general
      html += `<div class="combo-desglose-section">
        <div class="combo-desglose-item" data-tipo="texto" data-val="${esc(query)}">
          <div class="combo-desglose-principal">
            <div class="combo-desglose-titulo">
              <strong>Buscar "${esc(query)}" en toda la tabla</strong>
            </div>
            <div class="combo-desglose-sub">
              ${totalCoincidencias} facturas coinciden con este criterio
            </div>
          </div>
          <div class="combo-desglose-lateral">
            <span class="combo-action-pill pill-destacado">Ver tabla →</span>
          </div>
        </div>
      </div>`;

      listDiv.innerHTML = html;
      listDiv.hidden = false;
    }

    function seleccionarItem(item) {
      if (!item) return;
      const tipo = item.dataset.tipo;
      const val = item.dataset.val || "";

      if (tipo === "factura") {
        input.value = val;
        if (clearBtn) clearBtn.hidden = false;
        listDiv.hidden = true;
        aplicarFiltros();
      } else if (tipo === "cliente") {
        input.value = val;
        if (clearBtn) clearBtn.hidden = false;
        listDiv.hidden = true;
        aplicarFiltros();
      } else if (tipo === "vendedor") {
        input.value = "";
        if (clearBtn) clearBtn.hidden = true;
        listDiv.hidden = true;
        seleccionarVendedorDirecto(val, true);
      } else if (tipo === "analista") {
        input.value = "";
        if (clearBtn) clearBtn.hidden = true;
        listDiv.hidden = true;
        if ($("f-analista")) {
          $("f-analista").value = val;
          onAnalistaChange();
        }
      } else {
        input.value = val;
        if (clearBtn) clearBtn.hidden = !val;
        listDiv.hidden = true;
        aplicarFiltros();
      }
    }

    input.addEventListener("focus", () => {
      renderOpciones(input.value);
    });

    input.addEventListener("input", () => {
      const q = input.value;
      if (clearBtn) clearBtn.hidden = !q;
      renderOpciones(q);
      clearTimeout(aplicarFiltros.t);
      aplicarFiltros.t = setTimeout(aplicarFiltros, 200);
    });

    listDiv.addEventListener("mousedown", (e) => {
      const item = e.target.closest(".combo-desglose-item");
      if (!item) return;
      e.preventDefault();
      seleccionarItem(item);
    });

    if (clearBtn) {
      clearBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        input.value = "";
        clearBtn.hidden = true;
        listDiv.hidden = true;
        aplicarFiltros();
        input.focus();
      });
    }

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".combo-buscar-wrap")) {
        listDiv.hidden = true;
      }
    });

    input.addEventListener("keydown", (e) => {
      const items = [...listDiv.querySelectorAll(".combo-desglose-item")];
      if (e.key === "Escape") {
        listDiv.hidden = true;
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        if (listDiv.hidden) {
          renderOpciones(input.value);
          return;
        }
        activeIndex = (activeIndex + 1) % items.length;
        items.forEach((it, idx) => it.classList.toggle("active", idx === activeIndex));
        items[activeIndex]?.scrollIntoView({ block: "nearest" });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (listDiv.hidden) return;
        activeIndex = (activeIndex - 1 + items.length) % items.length;
        items.forEach((it, idx) => it.classList.toggle("active", idx === activeIndex));
        items[activeIndex]?.scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (activeIndex >= 0 && items[activeIndex]) {
          seleccionarItem(items[activeIndex]);
        } else {
          listDiv.hidden = true;
          aplicarFiltros();
        }
      }
    });
  }

  // Cascada Inteligente de Filtros Conectados (Vendedor <-> Analista <-> Zona)
  function onVendedorChange(vNom) {
    if (vNom) {
      const vObj = estado.catalogoVendedores?.get(vNom);
      if (vObj) {
        // Conectar Analista
        const analistasVend = [...vObj.analistas];
        if (analistasVend.length === 1) {
          if ($("f-analista")) $("f-analista").value = analistasVend[0];
        } else if (analistasVend.length > 1) {
          const aActual = $("f-analista")?.value;
          if (!aActual || !analistasVend.includes(aActual)) {
            if ($("f-analista")) $("f-analista").value = analistasVend[0];
          }
        }

        // Conectar Zona
        const zonasVend = [...vObj.zonas];
        if (zonasVend.length === 1) {
          if ($("f-zona")) $("f-zona").value = zonasVend[0];
        } else if (zonasVend.length > 1) {
          const zActual = $("f-zona")?.value;
          if (!zActual || !zonasVend.includes(zActual)) {
            if ($("f-zona")) $("f-zona").value = zonasVend[0];
          }
        }
      }
    }
    aplicarFiltros();
  }

  function onAnalistaChange() {
    const aSel = $("f-analista")?.value || "";
    if (esAdmin()) {
      actualizarOpcionesVendedores(aSel);
    }
    actualizarOpcionesZonas(aSel);
    aplicarFiltros();
  }

  function onZonaChange() {
    const zSel = $("f-zona")?.value || "";
    if (zSel) {
      const zObj = estado.catalogoZonas?.get(zSel);
      if (zObj) {
        // Si la zona pertenece a un solo analista, auto-seleccionar
        const analistasZona = [...zObj.analistas];
        if (analistasZona.length === 1) {
          if ($("f-analista")) $("f-analista").value = analistasZona[0];
        }
        // Si la zona tiene un solo vendedor, auto-seleccionar (solo para administrador)
        if (esAdmin()) {
          const vendsZona = [...zObj.vendedores];
          if (vendsZona.length === 1) {
            seleccionarVendedorDirecto(vendsZona[0], false);
          }
        }
      }
    }
    aplicarFiltros();
  }

  function actualizarOpcionesVendedores(analistaFiltro = "") {
    let lista = [];
    if (analistaFiltro) {
      const aObj = estado.catalogoAnalistas?.get(analistaFiltro);
      lista = aObj ? [...aObj.vendedores] : [];
    } else {
      lista = [...(estado.catalogoVendedores?.keys() || [])];
    }
    lista = lista.filter(Boolean).sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
    vendedoresDisponiblesCombo = lista;

    llenarSelect("f-vendedor", lista, (v) => etiquetaVendedorFormato(v));

    const vActual = $("f-vendedor")?.value;
    if (vActual && !lista.includes(vActual)) {
      seleccionarVendedorDirecto("", false);
    }
  }

  function actualizarOpcionesZonas(analistaFiltro = "") {
    let lista = [];
    if (analistaFiltro) {
      const aObj = estado.catalogoAnalistas?.get(analistaFiltro);
      lista = aObj ? [...aObj.zonas] : [];
    } else {
      lista = [...(estado.catalogoZonas?.keys() || [])];
    }
    lista = lista.filter(Boolean).sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
    const textoPrimero = esAdmin() ? "Todas" : (lista.length > 1 ? "Todas mis zonas" : "Mi zona");
    llenarSelect("f-zona", lista, (z) => z, textoPrimero);

    const zActual = $("f-zona")?.value;
    if (zActual && !lista.includes(zActual)) {
      if ($("f-zona")) $("f-zona").value = "";
    }
  }

  function llenarSelect(id, valores, etiqueta = (v) => v, textoPrimero = null) {
    const sel = $(id);
    if (!sel) return;
    const valorActual = sel.value;
    const primeroTexto = textoPrimero || (id === "f-analista" ? (esAdmin() ? "Todos los analistas" : "Mi analista") : (id === "f-zona" ? (esAdmin() ? "Todas" : "Mi zona") : "Todos"));
    const primeroHtml = `<option value="">${esc(primeroTexto)}</option>`;
    valores = valores.filter(Boolean).sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
    sel.innerHTML = primeroHtml + valores.map((v) => `<option value="${esc(v)}">${esc(etiqueta(v))}</option>`).join("");
    if (valorActual && valores.includes(valorActual)) {
      sel.value = valorActual;
    }
  }

  // ---------- FILTROS COMUNES ----------
  // ---------- PAPELERA INTERNA DE FACTURAS (LOCAL + SUPABASE COMPARTIDA) ----------
  async function cargarPapeleraRemota() {
    try {
      const filas = await todo("papelera_facturas", "*");
      estado.papelera = new Set(
        (filas || []).map((r) => String(r.factura_id ?? r.factura ?? "").trim()).filter(Boolean)
      );
      guardarPapelera(estado.papelera);
      estado.papeleraNubeActiva = true;
    } catch (err) {
      estado.papeleraNubeActiva = false;
      console.warn("Papelera en modo local (tabla papelera_facturas no disponible aún en Supabase):", err?.message || err);
    }
  }

  async function sincronizarPapeleraAgregarRemoto(listaNumeros) {
    if (!esAdmin() || !listaNumeros || listaNumeros.length === 0) return false;
    try {
      const usuario = estado.perfil?.nombre || "ADMIN";
      const filas = listaNumeros.map((num) => ({
        factura_id: String(num).trim(),
        movido_por: usuario
      }));
      for (let i = 0; i < filas.length; i += 200) {
        const { error } = await sb.from("papelera_facturas").upsert(filas.slice(i, i + 200), { onConflict: "factura_id" });
        if (error) throw error;
      }
      estado.papeleraNubeActiva = true;
      return true;
    } catch (err) {
      estado.papeleraNubeActiva = false;
      console.warn("No se pudo sincronizar papelera en Supabase:", err?.message || err);
      return false;
    }
  }

  async function sincronizarPapeleraQuitarRemoto(listaNumeros) {
    if (!esAdmin() || !listaNumeros || listaNumeros.length === 0) return false;
    try {
      for (let i = 0; i < listaNumeros.length; i += 200) {
        const { error } = await sb.from("papelera_facturas").delete().in("factura_id", listaNumeros.slice(i, i + 200));
        if (error) throw error;
      }
      estado.papeleraNubeActiva = true;
      return true;
    } catch (err) {
      estado.papeleraNubeActiva = false;
      console.warn("No se pudo restaurar en Supabase:", err?.message || err);
      return false;
    }
  }

  // ---------- DIRECTORIO DINÁMICO DE INGRESOS Y EGRESOS (LOCAL + SUPABASE) ----------
  const STORAGE_KEY_DIRECTORIO_NUBE_OK = "beval_directorio_nube_ok";

  function puedeConsultarDirectorioNube(forzar = false) {
    if (forzar || C.DIRECTORIO_NUBE_ACTIVO === true) return true;
    try { return localStorage.getItem(STORAGE_KEY_DIRECTORIO_NUBE_OK) === "1"; } catch { return false; }
  }

  async function cargarDirectorioRemoto(forzar = false) {
    if (!puedeConsultarDirectorioNube(forzar)) {
      estado.directorioNubeActiva = false;
      return false;
    }
    try {
      const filas = await todo("directorio_vendedores", "*");
      const mapa = cargarDirectorioOverrides();
      (filas || []).forEach((r) => {
        const reg = normalizarRegistroDirectorio(r);
        if (reg.clave) mapa.set(reg.clave, reg);
      });
      estado.directorioOverrides = mapa;
      guardarDirectorioOverrides(mapa);
      estado.directorioNubeActiva = true;
      try { localStorage.setItem(STORAGE_KEY_DIRECTORIO_NUBE_OK, "1"); } catch {}
      return true;
    } catch (err) {
      estado.directorioNubeActiva = false;
      if (forzar) {
        console.warn("Tabla directorio_vendedores no disponible aún en Supabase:", err?.message || err);
      }
      return false;
    }
  }

  async function sincronizarDirectorioRemoto(registros) {
    if (!esAdmin() || !Array.isArray(registros) || registros.length === 0) return false;
    if (!puedeConsultarDirectorioNube(false)) return false;
    try {
      const filas = registros.map((r) => {
        const reg = normalizarRegistroDirectorio(r);
        return {
          clave: reg.clave,
          codigo: reg.codigo,
          zona: reg.zona,
          nombre: reg.nombre,
          telefono: reg.telefono,
          activo: reg.activo,
          destino_egreso: reg.destinoEgreso,
          reemplazo_nombre: reg.reemplazoNombre,
          reemplazo_telefono: reg.reemplazoTelefono,
          analista_asignado: reg.analistaAsignado,
          observacion: reg.motivoEgreso,
          actualizado_en: new Date().toISOString(),
        };
      });
      for (let i = 0; i < filas.length; i += 200) {
        const { error } = await sb.from("directorio_vendedores").upsert(filas.slice(i, i + 200), { onConflict: "clave" });
        if (error) throw error;
      }
      estado.directorioNubeActiva = true;
      return true;
    } catch (err) {
      estado.directorioNubeActiva = false;
      console.warn("No se pudo sincronizar directorio_vendedores en Supabase:", err?.message || err);
      return false;
    }
  }

  function obtenerFacturasActivas() {
    if (!estado.papelera || estado.papelera.size === 0) return estado.facturas || [];
    return (estado.facturas || []).filter((f) => !estado.papelera.has(String(f.factura || "").trim()));
  }

  function obtenerFacturasPapelera() {
    if (!estado.papelera || estado.papelera.size === 0) return [];
    return (estado.facturas || []).filter((f) => estado.papelera.has(String(f.factura || "").trim()));
  }

  function actualizarBadgePapelera() {
    const total = obtenerFacturasPapelera().length;
    const b = $("badge-papelera");
    if (b) b.textContent = ent(total);
    const estEl = $("papelera-sync-estado");
    if (estEl) {
      estEl.textContent = estado.papeleraNubeActiva
        ? "Sincronizada en la nube (Supabase): visible para todos los usuarios y vendedores sin modificar Google Sheets."
        : "Guardada solo en este navegador (falta crear la tabla 'papelera_facturas' en Supabase para sincronizarla a todos).";
    }
  }

  async function moverAFacturasPapelera(numeros) {
    if (!esAdmin()) return;
    const lista = (Array.isArray(numeros) ? numeros : [numeros])
      .map((n) => String(n || "").trim())
      .filter(Boolean);
    if (lista.length === 0) return;

    lista.forEach((n) => {
      estado.papelera.add(n);
      estado.seleccionadas.delete(n);
      estado.seleccionadasProc.delete(n);
    });
    guardarPapelera(estado.papelera);
    actualizarContadorSeleccionados();
    aplicarFiltros();
    pintarPapelera();
    if (!$("modal-masivo")?.hidden) {
      actualizarModalMasivo();
      actualizarModalAnalistas();
    }

    const okRemoto = await sincronizarPapeleraAgregarRemoto(lista);
    actualizarBadgePapelera();
    const sufijo = okRemoto ? " (actualizado para todos)" : " (solo local en este navegador)";
    aviso(lista.length === 1
      ? `Factura #${lista[0]} movida a Papelera${sufijo}`
      : `${ent(lista.length)} facturas movidas a Papelera${sufijo}`);
  }

  async function restaurarDesdePapelera(numeros) {
    if (!esAdmin()) return;
    const lista = (Array.isArray(numeros) ? numeros : [numeros])
      .map((n) => String(n || "").trim())
      .filter(Boolean);
    if (lista.length === 0) return;

    lista.forEach((n) => {
      estado.papelera.delete(n);
      estado.seleccionadasPapelera.delete(n);
    });
    guardarPapelera(estado.papelera);
    aplicarFiltros();
    pintarPapelera();
    if (!$("modal-masivo")?.hidden) {
      actualizarModalMasivo();
      actualizarModalAnalistas();
    }

    const okRemoto = await sincronizarPapeleraQuitarRemoto(lista);
    actualizarBadgePapelera();
    const sufijo = okRemoto ? " (actualizado para todos)" : " (solo local)";
    aviso(lista.length === 1
      ? `Factura #${lista[0]} restaurada al sistema${sufijo}`
      : `${ent(lista.length)} facturas restauradas al sistema${sufijo}`);
  }

  const MESES_ES = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
  ];

  function etiquetaMesYm(ym) {
    const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ""));
    if (!m) return ym || "";
    const idx = Number(m[2]) - 1;
    return `${MESES_ES[idx] || m[2]} ${m[1]}`;
  }

  function obtenerAnclaMeses() {
    const hoy = new Date();
    const anio = hoy.getFullYear();
    const mes = hoy.getMonth();
    const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    return {
      anioActual: String(anio),
      ymActual: ym(new Date(anio, mes, 1)),
      ymAnterior: ym(new Date(anio, mes - 1, 1)),
      ymSiguiente: ym(new Date(anio, mes + 1, 1)),
    };
  }

  function actualizarOpcionesPeriodo() {
    const sel = $("f-periodo");
    if (!sel) return;
    const prev = sel.value || "";
    const { anioActual, ymActual, ymAnterior, ymSiguiente } = obtenerAnclaMeses();

    const pool = (esAdmin()
      ? obtenerFacturasActivas()
      : obtenerFacturasActivas().filter((f) => esFacturaDeAsesor(f, estado.perfil)));

    const conteoMeses = new Map();
    pool.forEach((f) => {
      const ym = String(f.fecha_emision || "").slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) {
        conteoMeses.set(ym, (conteoMeses.get(ym) || 0) + 1);
      }
    });
    const mesesOrdenados = [...conteoMeses.keys()].sort((a, b) => b.localeCompare(a));

    const opts = [
      `<option value="">Todas las fechas</option>`,
      `<option value="mes_actual">Este mes (${etiquetaMesYm(ymActual)})</option>`,
      `<option value="mes_anterior">Mes anterior (${etiquetaMesYm(ymAnterior)})</option>`,
      `<option value="anio_actual">Este año (${anioActual})</option>`,
    ];
    if (mesesOrdenados.length > 0) {
      opts.push(`<optgroup label="Por mes de emisión">${
        mesesOrdenados.map((ym) => `<option value="emision:${ym}">${esc(etiquetaMesYm(ym))} (${ent(conteoMeses.get(ym))})</option>`).join("")
      }</optgroup>`);
    }
    opts.push(`<optgroup label="Por vencimiento">
      <option value="vence_mes_actual">Vencen este mes (${etiquetaMesYm(ymActual)})</option>
      <option value="vence_mes_sig">Vencen próximo mes (${etiquetaMesYm(ymSiguiente)})</option>
    </optgroup>`);
    opts.push(`<option value="personalizado">Rango personalizado (Desde / Hasta)...</option>`);

    sel.innerHTML = opts.join("");
    if (prev && [...sel.options].some((o) => o.value === prev)) {
      sel.value = prev;
    } else if (prev && prev.startsWith("anio:")) {
      const optAnio = document.createElement("option");
      optAnio.value = prev;
      optAnio.textContent = `Año ${prev.slice(5)}`;
      sel.appendChild(optAnio);
      sel.value = prev;
    }
    estado._calConteoMeses = conteoMeses;
    if (!estado._calAnioVista) estado._calAnioVista = Number(anioActual) || new Date().getFullYear();
    renderCalendarioPeriodo();
  }

  const MESES_CORTOS_CAL = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

  function textoEtiquetaPeriodoCal(val) {
    if (!val) return "Todas las fechas";
    const { anioActual, ymActual, ymAnterior } = obtenerAnclaMeses();
    if (val === "mes_actual") return `Este mes (${etiquetaMesYm(ymActual)})`;
    if (val === "mes_anterior") return `Mes ant. (${etiquetaMesYm(ymAnterior)})`;
    if (val === "anio_actual") return `Todo ${anioActual}`;
    if (val.startsWith("anio:")) return `Todo ${val.slice(5)}`;
    if (val.startsWith("emision:")) return etiquetaMesYm(val.slice(8));
    if (val === "personalizado") return "Rango personalizado";
    return val;
  }

  function renderCalendarioPeriodo() {
    const sel = $("f-periodo");
    const val = sel?.value || "";
    const lbl = $("cal-periodo-lbl");
    if (lbl) lbl.textContent = textoEtiquetaPeriodoCal(val);

    const anio = Number(estado._calAnioVista) || Number(obtenerAnclaMeses().anioActual) || new Date().getFullYear();
    const anioBtn = $("cal-anio-lbl");
    if (anioBtn) {
      anioBtn.textContent = String(anio);
      anioBtn.classList.toggle("activo", val === `anio:${anio}` || (val === "anio_actual" && String(anio) === obtenerAnclaMeses().anioActual));
    }

    document.querySelectorAll("#cal-periodo-pop .cal-atajo-btn").forEach((b) => {
      b.classList.toggle("activo", (b.dataset.calVal || "") === val);
    });

    const grid = $("cal-meses-grid");
    if (!grid) return;
    const mapa = estado._calConteoMeses || new Map();
    const ymActual = obtenerAnclaMeses().ymActual;
    grid.innerHTML = MESES_CORTOS_CAL.map((nom, idx) => {
      const mStr = String(idx + 1).padStart(2, "0");
      const ymKey = `${anio}-${mStr}`;
      const cnt = mapa.get(ymKey) || 0;
      const activo = val === `emision:${ymKey}` || (val === "mes_actual" && ymKey === ymActual);
      return `<button type="button" class="cal-mes-btn ${activo ? "activo" : ""} ${cnt === 0 ? "vacio" : ""}" data-cal-ym="${ymKey}" title="${esc(etiquetaMesYm(ymKey))} (${ent(cnt)} facturas)">
        <strong>${nom}</strong>
        <small>${cnt > 0 ? ent(cnt) : "—"}</small>
      </button>`;
    }).join("");
  }

  function seleccionarPeriodoCalendario(val) {
    const sel = $("f-periodo");
    if (!sel) return;
    if (val && ![...sel.options].some((o) => o.value === val)) {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = textoEtiquetaPeriodoCal(val);
      sel.appendChild(opt);
    }
    sel.value = val;
    const pop = $("cal-periodo-pop");
    const trig = $("btn-f-periodo-cal");
    if (pop) pop.hidden = true;
    if (trig) trig.setAttribute("aria-expanded", "false");
    renderCalendarioPeriodo();
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function coincideFiltroPeriodo(f) {
    const per = $("f-periodo")?.value || "";
    if (!per) return true;
    const { anioActual, ymActual, ymAnterior, ymSiguiente } = obtenerAnclaMeses();
    const fEm = String(f.fecha_emision || "");
    const fVe = String(f.fecha_vence || "");

    if (per === "mes_actual") return fEm.startsWith(ymActual);
    if (per === "mes_anterior") return fEm.startsWith(ymAnterior);
    if (per === "anio_actual") return fEm.startsWith(anioActual);
    if (per.startsWith("anio:")) return fEm.startsWith(per.slice(5));
    if (per.startsWith("emision:")) return fEm.startsWith(per.slice(8));
    if (per === "vence_mes_actual") return fVe.startsWith(ymActual);
    if (per === "vence_mes_sig") return fVe.startsWith(ymSiguiente);
    if (per === "personalizado") {
      const tipo = $("f-fecha-tipo")?.value || "emision";
      const val = tipo === "vence" ? fVe : fEm;
      const fDesde = $("f-fecha-desde")?.value || "";
      const fHasta = $("f-fecha-hasta")?.value || "";
      if (!val && (fDesde || fHasta)) return false;
      if (fDesde && val < fDesde) return false;
      if (fHasta && val > fHasta) return false;
    }
    return true;
  }

  function filtrar(lista) {
    const v = $("f-vendedor")?.value || "";
    const analista = $("f-analista")?.value || "";
    const z = $("f-zona")?.value || "";
    const e = $("f-estado")?.value || "";
    const q = ($("f-buscar")?.value || "").trim().toLowerCase();
    const desde = parseFloat($("f-desde")?.value);
    const hasta = parseFloat($("f-hasta")?.value);

    // Si el usuario logueado es asesor (no admin), solo ve sus facturas
    const vendedorFijo = estado.perfil && !esAdmin() ? (estado.perfil.codigo_vendedor || estado.perfil.nombre) : null;

    return lista.filter((f) => {
      if (estado.papelera && estado.papelera.has(String(f.factura || "").trim())) {
        return false;
      }

      // Bloqueo estricto: si es asesor, jamás puede ver facturas de otros
      if (!esAdmin() && estado.perfil && !esFacturaDeAsesor(f, estado.perfil)) {
        return false;
      }

      // Filtro especial activo por comprobante digital cargado
      if (estado.filtroComprobante && estado.filtroComprobante.facturas?.length > 0) {
        const setComp = new Set(estado.filtroComprobante.facturas.map((x) => String(x).trim()));
        if (!setComp.has(String(f.factura).trim())) {
          return false;
        }
      }
      if (vendedorFijo) {
        const nomVend = (f.vendedor || "").trim().toUpperCase();
        const objVend = buscarVendedor(nomVend);
        const codZona = (f.zona || "").replace(/^Z0*/, "");
        const fijLimpio = normalizarTexto(vendedorFijo);
        const nomLimpio = normalizarTexto(nomVend);
        const matchNombre = nomLimpio === fijLimpio || nomLimpio.includes(fijLimpio) || fijLimpio.includes(nomLimpio);
        if (
          f.vendedor !== vendedorFijo &&
          nomVend !== vendedorFijo.toUpperCase() &&
          !matchNombre &&
          objVend?.codigo !== vendedorFijo &&
          codZona !== vendedorFijo
        ) {
          return false;
        }
      }
      if (v) {
        const nomVend = (f.vendedor || "").trim().toUpperCase();
        const objVend = buscarVendedor(nomVend);
        if (f.vendedor !== v && objVend?.codigo !== v && nomVend !== v.toUpperCase()) return false;
      }
      if (analista && f.analista !== analista) return false;
      if (z && f.zona !== z) return false;
      if (e === "vencidas" && !(f.dias_vencida > 0)) return false;
      if (e === "sinvencer" && !(f.dias_vencida <= 0)) return false;
      if (!coincideFiltroPeriodo(f)) return false;
      const estFac = Number(f.monto_estimado) || Number(f.monto_retencion) || 0;
      if (!isNaN(desde) && estFac < desde) return false;
      if (!isNaN(hasta) && estFac > hasta) return false;
      if (q) {
        const buscarCampos = [
          f.razon_social,
          f.codigo_cliente,
          f.rif,
          f.factura,
          f.retencion,
          f.analista,
          f.vendedor,
          f.vendedor_original,
          f.zona
        ];
        if (!buscarCampos.some((x) => (x || "").toLowerCase().includes(q))) {
          return false;
        }
      }
      return true;
    });
  }

  function aplicarFiltros() {
    // 1. Separar universos activos según estado (excluyendo facturas en Papelera)
    const activas = obtenerFacturasActivas();
    const listaSinRetencion = activas.filter((f) => f.estado === "SIN RETENCION");
    const listaPorProcesar = activas.filter((f) => f.estado === "RETENCION CARGADA NO APLICADA");

    // 2. Aplicar filtros a ambas listas
    const filtradasSin = filtrar(listaSinRetencion);
    const filtradasProc = filtrar(listaPorProcesar);

    // 3. Ordenar Sin Retención
    const { campo: c1, asc: a1 } = estado.orden;
    estado.filtradas = filtradasSin.sort((a, b) => {
      const x = a[c1], y = b[c1];
      const r = typeof x === "number" || typeof y === "number" ? (x ?? 0) - (y ?? 0) : String(x ?? "").localeCompare(String(y ?? ""), "es", { numeric: true });
      return a1 ? r : -r;
    });

    // 4. Ordenar Pendiente por Procesar
    const { campo: c2, asc: a2 } = estado.ordenProc;
    estado.filtradasProc = filtradasProc.sort((a, b) => {
      const x = a[c2], y = b[c2];
      const r = typeof x === "number" || typeof y === "number" ? (x ?? 0) - (y ?? 0) : String(x ?? "").localeCompare(String(y ?? ""), "es", { numeric: true });
      return a2 ? r : -r;
    });

    estado.pagina = 0;
    estado.paginaProc = 0;

    // 5. Actualizar badges en pestañas de navegación
    const bSin = $("badge-sin-retencion");
    if (bSin) bSin.textContent = ent(estado.filtradas.length);
    const bProc = $("badge-por-procesar");
    if (bProc) bProc.textContent = ent(estado.filtradasProc.length);
    actualizarBadgePapelera();

    // 6. Actualizar métricas KPI globales y barra contextual de envío rápido
    pintarKpis(estado.filtradas, estado.filtradasProc);
    pintarHeroCard();
    pintarFacturas();
    pintarPorProcesar();
    pintarVendedores();
    actualizarBarraEnvioRapido();
    if (estado.tabActiva === "papelera") pintarPapelera();
  }

  $("f-vendedor")?.addEventListener("change", () => onVendedorChange($("f-vendedor").value));
  $("f-analista")?.addEventListener("change", onAnalistaChange);
  $("f-zona")?.addEventListener("change", onZonaChange);
  $("f-estado")?.addEventListener("change", aplicarFiltros);
  $("f-periodo")?.addEventListener("change", () => {
    const wrapFechas = $("wrap-f-fechas");
    if (wrapFechas) wrapFechas.hidden = ($("f-periodo")?.value || "") !== "personalizado";
    renderCalendarioPeriodo();
    aplicarFiltros();
  });

  // Eventos del Calendario visual de Meses y Años
  $("btn-f-periodo-cal")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const pop = $("cal-periodo-pop");
    const trig = $("btn-f-periodo-cal");
    if (!pop) return;
    const abrir = pop.hidden;
    pop.hidden = !abrir;
    if (trig) trig.setAttribute("aria-expanded", String(abrir));
    if (abrir) renderCalendarioPeriodo();
  });
  $("cal-anio-prev")?.addEventListener("click", (e) => {
    e.stopPropagation();
    estado._calAnioVista = (Number(estado._calAnioVista) || new Date().getFullYear()) - 1;
    renderCalendarioPeriodo();
  });
  $("cal-anio-next")?.addEventListener("click", (e) => {
    e.stopPropagation();
    estado._calAnioVista = (Number(estado._calAnioVista) || new Date().getFullYear()) + 1;
    renderCalendarioPeriodo();
  });
  $("cal-anio-lbl")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const a = Number(estado._calAnioVista) || new Date().getFullYear();
    seleccionarPeriodoCalendario(`anio:${a}`);
  });
  $("cal-periodo-pop")?.addEventListener("click", (e) => {
    const btnMes = e.target.closest("[data-cal-ym]");
    if (btnMes) {
      e.stopPropagation();
      seleccionarPeriodoCalendario(`emision:${btnMes.dataset.calYm}`);
      return;
    }
    const btnAt = e.target.closest("[data-cal-val]");
    if (btnAt) {
      e.stopPropagation();
      seleccionarPeriodoCalendario(btnAt.dataset.calVal || "");
    }
  });
  document.addEventListener("click", (e) => {
    const pop = $("cal-periodo-pop");
    if (pop && !pop.hidden && !e.target.closest("#lbl-f-periodo")) {
      pop.hidden = true;
      $("btn-f-periodo-cal")?.setAttribute("aria-expanded", "false");
    }
  });

  // Toggle para ocultar / mostrar el apartado de porcentajes en la tarjeta principal Hero
  const STORAGE_KEY_HERO_SIN_PCT = "beval_hero_ocultar_pct_v1";
  function aplicarEstadoHeroPct() {
    let ocultar = false;
    try { ocultar = localStorage.getItem(STORAGE_KEY_HERO_SIN_PCT) === "1"; } catch {}
    const hero = $("vendor-hero");
    const btn = $("btn-toggle-hero-pct");
    if (hero) hero.classList.toggle("sin-pct", ocultar);
    if (btn) btn.textContent = ocultar ? "Ver %" : "Ocultar %";
  }
  aplicarEstadoHeroPct();
  $("btn-toggle-hero-pct")?.addEventListener("click", () => {
    const hero = $("vendor-hero");
    const ocultar = !(hero?.classList.contains("sin-pct"));
    try { localStorage.setItem(STORAGE_KEY_HERO_SIN_PCT, ocultar ? "1" : "0"); } catch {}
    aplicarEstadoHeroPct();
  });
  ["f-fecha-tipo", "f-fecha-desde", "f-fecha-hasta"].forEach((id) => $(id)?.addEventListener("change", aplicarFiltros));
  ["f-desde", "f-hasta"].forEach((id) => $(id)?.addEventListener("input", () => {
    clearTimeout(aplicarFiltros.t);
    aplicarFiltros.t = setTimeout(aplicarFiltros, 200);
  }));

  $("btn-limpiar")?.addEventListener("click", () => {
    estado.seleccionadas.clear();
    estado.seleccionadasProc.clear();
    actualizarContadorSeleccionados();
    if (esAdmin()) {
      seleccionarVendedorDirecto("", false);
      actualizarOpcionesVendedores("");
    } else {
      const vNombre = estado.perfil?.nombre || estado.perfil?.codigo_vendedor || "";
      seleccionarVendedorDirecto(vNombre, false);
    }
    if ($("f-analista")) $("f-analista").value = "";
    if ($("f-zona")) $("f-zona").value = "";
    if ($("f-estado")) $("f-estado").value = "";
    if ($("f-periodo")) $("f-periodo").value = "";
    renderCalendarioPeriodo();
    if ($("f-fecha-tipo")) $("f-fecha-tipo").value = "emision";
    if ($("f-fecha-desde")) $("f-fecha-desde").value = "";
    if ($("f-fecha-hasta")) $("f-fecha-hasta").value = "";
    if ($("wrap-f-fechas")) $("wrap-f-fechas").hidden = true;
    if ($("f-buscar")) $("f-buscar").value = "";
    if ($("btn-clear-buscar")) $("btn-clear-buscar").hidden = true;
    if ($("combo-buscar-list")) $("combo-buscar-list").hidden = true;
    if ($("f-desde")) $("f-desde").value = "";
    if ($("f-hasta")) $("f-hasta").value = "";

    actualizarOpcionesZonas("");
    aplicarFiltros();
  });

  // ---------- MÉTRICAS REALES DE RETENCIÓN (ÚNICA FUENTE DE VERDAD) ----------
  function obtenerSetComprobantesLocales() {
    const set = new Set();
    for (const c of Object.values(estado.comprobantesAsociados || {})) {
      if (!c || !Array.isArray(c.facturas)) continue;
      c.facturas.forEach((num) => {
        const clean = String(num || "").trim();
        if (clean) set.add(clean);
      });
    }
    return set;
  }

  function obtenerMontoRetencionFactura(f) {
    if (!f) return 0;
    const est = Number(f.monto_estimado) || 0;
    const ret = Number(f.monto_retencion) || 0;
    return est > 0 ? est : ret;
  }

  function tieneRetencionReal(f, setComprobantesLocales) {
    if (!f) return false;
    const estUpper = String(f.estado || "").trim().toUpperCase();
    const tieneEstadoRet =
      estUpper === "RETENCION CARGADA NO APLICADA" ||
      estUpper === "RETENCION MONTADA" ||
      estUpper === "RETENCION APLICADA";
    const retNum = String(f.retencion || "").trim().toUpperCase();
    const tieneNumRet = Boolean(retNum && retNum !== "S/C" && retNum !== "SIN RETENCION");
    const tieneCompLocal = setComprobantesLocales
      ? setComprobantesLocales.has(String(f.factura || "").trim())
      : false;
    return tieneEstadoRet || tieneNumRet || tieneCompLocal;
  }

  function distribuirPorcentajes(total, valores) {
    if (!(total > 0)) return valores.map(() => 0);
    const items = valores.map((v, idx) => {
      const val = Math.max(0, Number(v) || 0);
      if (val <= 0) return { idx, val: 0, pct: 0, rem: -1 };
      const exact = (val / total) * 100;
      const base = Math.floor(exact);
      return { idx, val, pct: base, rem: exact - base };
    });
    const restante = 100 - items.reduce((s, it) => s + it.pct, 0);
    if (restante > 0) {
      const candidatos = items.filter((it) => it.val > 0).sort((a, b) => b.rem - a.rem || a.idx - b.idx);
      for (let i = 0; i < restante && i < candidatos.length; i++) {
        candidatos[i].pct += 1;
      }
    } else if (restante < 0) {
      const candidatos = items.filter((it) => it.pct > 0).sort((a, b) => a.rem - b.rem || b.idx - a.idx);
      for (let i = 0; i < Math.abs(restante) && i < candidatos.length; i++) {
        candidatos[i].pct -= 1;
      }
    }
    return items.map((it) => Math.max(0, Math.min(100, it.pct)));
  }

  function calcularMetricasRetencion(lista, setComprobantesLocales = null) {
    const setLocal = setComprobantesLocales || obtenerSetComprobantesLocales();
    let totalFacturado = 0;
    let saldoFacturas = 0;
    let retTotal = 0;
    let retCobrada = 0;
    let retPendienteAlDia = 0;
    let retPendienteVencida = 0;
    let facturasConRet = 0;
    let facturasSinRet = 0;
    let facturasSinRetVencidas = 0;

    (lista || []).forEach((f) => {
      const retFac = obtenerMontoRetencionFactura(f);
      totalFacturado += Number(f.monto_dolar) || 0;
      saldoFacturas += Number(f.saldo_usd) || 0;
      retTotal += retFac;

      // Solo cuenta como retención cobrada si tiene comprobante cargado en ERP/Sheet o montado en el portal.
      // Los abonos parciales de efectivo sobre facturas SIN RETENCION no representan retenciones entregadas.
      if (tieneRetencionReal(f, setLocal)) {
        retCobrada += retFac;
        facturasConRet++;
      } else {
        facturasSinRet++;
        if (Number(f.dias_vencida) > 0) {
          retPendienteVencida += retFac;
          facturasSinRetVencidas++;
        } else {
          retPendienteAlDia += retFac;
        }
      }
    });

    const retPendiente = Math.max(0, retTotal - retCobrada);
    const [pctCobrado, pctAlDia, pctVencido] = distribuirPorcentajes(retTotal, [
      retCobrada,
      retPendienteAlDia,
      retPendienteVencida,
    ]);

    return {
      totalFacturado,
      saldoFacturas,
      retTotal,
      retCobrada,
      retPendiente,
      retPendienteAlDia,
      retPendienteVencida,
      facturasTotal: (lista || []).length,
      facturasConRet,
      facturasSinRet,
      facturasSinRetVencidas,
      pctCobrado,
      pctAlDia,
      pctVencido,
    };
  }

  // ---------- EVALUACIÓN REAL DE CUMPLIMIENTO DE METAS ----------
  function calcularSemaforo(total, cobrado, saldoVencido, saldoPendiente, cantVencidas = null) {
    const totalVal = Math.max(0, Number(total) || 0);
    const cobradoVal = Math.max(0, Number(cobrado) || 0);
    const vencidoVal = Math.max(0, Number(saldoVencido) || 0);

    // Exigible real = lo ya cobrado + lo pendiente cuya fecha de vencimiento ya pasó
    const exigible = cobradoVal + vencidoVal;
    const pctExigible = exigible > 0 ? Math.round((cobradoVal / exigible) * 100) : 100;
    const pctMora = totalVal > 0 ? Math.round((vencidoVal / totalVal) * 100) : 0;
    const pctCobrado = totalVal > 0 ? Math.round((cobradoVal / totalVal) * 100) : 0;

    // 1. CUMPLE: Sin facturas vencidas pendientes (todo cobrado o al día),
    //    o cobró >= 80% de lo ya exigible con mora controlada (<= 15% del total)
    if (totalVal <= 0 || vencidoVal <= 0 || cantVencidas === 0) {
      return {
        nivel: "cumple",
        label: "Cumple",
        clase: "estable",
        pctExigible,
        pctMora,
        pctCobrado,
        detalle: totalVal <= 0 ? "Sin cartera activa" : "Sin retenciones vencidas (al día)"
      };
    }

    if (pctExigible >= 80 && pctMora <= 15) {
      return {
        nivel: "cumple",
        label: "Cumple",
        clase: "estable",
        pctExigible,
        pctMora,
        pctCobrado,
        detalle: `${pctExigible}% de lo exigible cobrado · ${pctMora}% vencido`
      };
    }

    // 2. EN SEGUIMIENTO (cumplimiento parcial): mora <= 20% del total,
    //    o ha cobrado al menos la mitad de lo exigible (50%+) con mora <= 35%
    if (pctMora <= 20 || (pctExigible >= 50 && pctMora <= 35)) {
      return {
        nivel: "parcial",
        label: "En seguimiento",
        clase: "precaucion",
        pctExigible,
        pctMora,
        pctCobrado,
        detalle: `${pctExigible}% de lo exigible cobrado · ${pctMora}% vencido`
      };
    }

    // 3. NO CUMPLE: mora elevada sin respaldo suficiente de cobro
    return {
      nivel: "nocumple",
      label: "No cumple",
      clase: "riesgo",
      pctExigible,
      pctMora,
      pctCobrado,
      detalle: `${pctMora}% vencido · ${pctExigible}% de lo exigible cobrado`
    };
  }

  // ---------- TARJETA EJECUTIVA HERO CARD ----------
  function pintarHeroCard() {
    const hero = $("vendor-hero");
    if (!hero) return;
    if (estado.tabActiva === "calculadora") {
      hero.hidden = true;
      return;
    }

    let codVendedor = null;
    let nombreVendedor = "";
    let esGlobal = false;

    if (!esAdmin() && estado.perfil) {
      codVendedor = estado.perfil.codigo_vendedor || estado.perfil.nombre;
      nombreVendedor = estado.perfil.nombre || `Asesor ${codVendedor}`;
    } else {
      const selVend = $("f-vendedor")?.value;
      if (selVend) {
        codVendedor = selVend;
        const objVend = buscarVendedor(selVend);
        nombreVendedor = objVend?.nombre || selVend;
      } else {
        esGlobal = true;
        nombreVendedor = "Beval · Vista Administrativa";
      }
    }

    hero.hidden = false;

    // ALCANCE Y REACTIVIDAD:
    // 1. Si hay facturas seleccionadas manualmente con checkboxes (en Sin Retención o Por Procesar), el alcance se ciñe a ellas.
    // 2. Si no, evalúa el universo filtrado activo completo (Sin Retención + Retención Cargada No Aplicada),
    //    respetando asesor, analista, zona, vencimiento, período, montos, comprobante y búsqueda.
    const setLocal = obtenerSetComprobantesLocales();
    const haySelSin = estado.seleccionadas && estado.seleccionadas.size > 0;
    const haySelProc = estado.seleccionadasProc && estado.seleccionadasProc.size > 0;
    const haySeleccionManual = haySelSin || haySelProc;

    let facturasHeroTotal;
    if (haySeleccionManual) {
      const selMap = new Map();
      if (haySelSin) {
        estado.filtradas.forEach((f) => {
          if (estado.seleccionadas.has(f.factura)) selMap.set(f.factura, f);
        });
      }
      if (haySelProc) {
        estado.filtradasProc.forEach((f) => {
          if (estado.seleccionadasProc.has(f.factura)) selMap.set(f.factura, f);
        });
      }
      facturasHeroTotal = [...selMap.values()];
    } else {
      facturasHeroTotal = filtrar(obtenerFacturasActivas());
    }

    const mGlobal = calcularMetricasRetencion(facturasHeroTotal, setLocal);
    const facturasSinRetAlDia = Math.max(0, mGlobal.facturasSinRet - mGlobal.facturasSinRetVencidas);

    // Cumplimiento evaluado sobre datos reales de retenciones y vencimientos
    const sem = calcularSemaforo(
      mGlobal.retTotal,
      mGlobal.retCobrada,
      mGlobal.retPendienteVencida,
      mGlobal.retPendiente,
      mGlobal.facturasSinRetVencidas
    );
    const semEl = $("vh-semaforo");
    if (semEl) {
      semEl.className = `badge-semaforo ${sem.clase}`;
      semEl.textContent = esGlobal ? `Meta: ${sem.label}` : `Asesor: ${sem.label}`;
      semEl.title = sem.detalle;
    }

    // Porcentajes 100% reales de distribución de la retención del 75% (suman 100%)
    const { pctCobrado, pctAlDia, pctVencido } = mGlobal;

    const bCob = $("vh-bar-cobrado"), bDia = $("vh-bar-aldia"), bVen = $("vh-bar-vencido");
    if (bCob) bCob.style.width = `${pctCobrado}%`;
    if (bDia) bDia.style.width = `${pctAlDia}%`;
    if (bVen) bVen.style.width = `${pctVencido}%`;

    const txtCob = $("vh-pct-cobrado"), txtDia = $("vh-pct-aldia"), txtVen = $("vh-pct-vencido");
    if (txtCob) txtCob.textContent = `${pctCobrado}%`;
    if (txtDia) txtDia.textContent = `${pctAlDia}%`;
    if (txtVen) txtVen.textContent = `${pctVencido}%`;

    const vista = estado.vistaCartera || "completa";
    let avancePct = pctCobrado;
    let tituloAvance = "Cobro Real de Retención (75%)";
    let etqPrincipal = "cobrado";
    let datoLbl = "Cobrado real";
    let datoVal = `$${usd(mGlobal.retCobrada)} · ${ent(mGlobal.facturasConRet)} fact.`;

    if (vista === "vencida") {
      tituloAvance = "Pendiente Vencido (En Mora)";
      avancePct = pctVencido;
      etqPrincipal = "vencido sin ret.";
      datoLbl = "En mora vencida";
      datoVal = `$${usd(mGlobal.retPendienteVencida)} · ${ent(mGlobal.facturasSinRetVencidas)} fact.`;
    } else if (vista === "aldia") {
      tituloAvance = "Pendiente Al Día (Por Vencer)";
      avancePct = pctAlDia;
      etqPrincipal = "al día por vencer";
      datoLbl = "Al día sin ret.";
      datoVal = `$${usd(mGlobal.retPendienteAlDia)} · ${ent(facturasSinRetAlDia)} fact.`;
    }

    if ($("vh-avance-txt")) $("vh-avance-txt").textContent = `${avancePct}%`;
    if ($("av-etq")) $("av-etq").textContent = etqPrincipal;
    if ($("av-dato-lbl")) $("av-dato-lbl").textContent = datoLbl;
    if ($("av-dato-val")) $("av-dato-val").textContent = datoVal;

    const codObj = buscarVendedor(codVendedor);
    const codDisplay = codObj?.codigo || (facturasHeroTotal[0]?.zona ? facturasHeroTotal[0].zona.replace(/^Z0*/, "") : (codVendedor || ""));
    const periodoSel = $("f-periodo");
    const textoPeriodo = periodoSel && periodoSel.value
      ? periodoSel.options[periodoSel.selectedIndex]?.textContent?.replace(/\s*\([\d.,]+\)$/, "")
      : "";
    $("vh-tag").textContent = esGlobal
      ? (textoPeriodo ? `Beval · ${textoPeriodo}` : "Beval · Vista Administrativa")
      : `Asesor Comercial Softland · ${codDisplay}`;
    $("vh-nombre").textContent = nombreVendedor;
    const desgloseSub = `${ent(mGlobal.facturasTotal)} facturas (${ent(mGlobal.facturasSinRet)} pend. · ${ent(mGlobal.facturasConRet)} con ret.)`;
    $("vh-sub").textContent = haySeleccionManual
      ? `${ent(mGlobal.facturasTotal)} facturas seleccionadas (${ent(mGlobal.facturasConRet)} con ret.)`
      : (esGlobal
          ? desgloseSub
          : `Zona ${facturasHeroTotal[0]?.zona || "N/A"} · ${desgloseSub}`);

    // Tarjeta 1: Total Facturado (Dato informativo bruto)
    $("vh-facturado").textContent = `$${usd(mGlobal.totalFacturado)}`;
    const subFacturado = $("vh-facturado-sub");
    if (subFacturado) subFacturado.textContent = `Saldo facturas: $${usd(mGlobal.saldoFacturas)}`;

    // Tarjeta 2: Cobrado (retenciones reales con comprobante cargado en ERP o montado en el portal)
    $("vh-cobrado").textContent = `$${usd(mGlobal.retCobrada)}`;
    const subCobrado = $("vh-cobrado-sub");
    if (subCobrado) subCobrado.textContent = `${pctCobrado}% del total (${ent(mGlobal.facturasConRet)} fact.)`;

    // Tarjeta 3: Falta / Saldo (retención estimada pendiente sin comprobante)
    $("vh-saldo").textContent = `$${usd(mGlobal.retPendiente)}`;
    const subSaldo = $("vh-saldo-sub");
    if (subSaldo) subSaldo.textContent = `${ent(mGlobal.facturasSinRet)} pend. · ${ent(mGlobal.facturasSinRetVencidas)} vencidas`;

    // Tarjeta 4: Retención Estimada 75% (Base real 100%)
    $("vh-retencion").textContent = `$${usd(mGlobal.retTotal)}`;
    const subRet = $("vh-retencion-sub");
    if (subRet) subRet.textContent = `Base real 100% (${ent(mGlobal.facturasTotal)} fact.)`;

    const titAvEl = $("vh-avance-titulo");
    if (titAvEl) titAvEl.textContent = tituloAvance;

    const fillBar = $("vh-gauge-fill");
    if (fillBar) {
      fillBar.dataset.vista = vista;
      fillBar.style.width = `${Math.min(100, Math.max(0, avancePct))}%`;
    }

    document.querySelectorAll("#vh-switch-cartera .vh-pill-btn").forEach((btn) => {
      btn.classList.toggle("activa", btn.dataset.vista === vista);
    });
  }

  $("vh-switch-cartera")?.addEventListener("click", (e) => {
    const btn = e.target.closest(".vh-pill-btn");
    if (!btn) return;
    estado.vistaCartera = btn.dataset.vista;
    pintarHeroCard();
    aviso(`Vista: ${btn.textContent}`);
  });

  // ---------- RENDER KPIS ----------
  function pintarKpis(listaSinRet, listaProc) {
    const facturasCount = listaSinRet.length;
    const procCount = listaProc.length;
    const estimado = listaSinRet.reduce((s, f) => s + (Number(f.monto_estimado) || 0), 0);
    const vencidas = listaSinRet.filter((f) => f.dias_vencida > 0).length;
    const clientes = new Set(listaSinRet.map((f) => f.codigo_cliente)).size;

    if ($("k-facturas")) $("k-facturas").textContent = ent(facturasCount);
    if ($("k-por-procesar")) $("k-por-procesar").textContent = ent(procCount);
    if ($("k-estimado")) $("k-estimado").textContent = usd(estimado);
    if ($("k-vencidas")) $("k-vencidas").textContent = ent(vencidas);
    if ($("k-clientes")) $("k-clientes").textContent = ent(clientes);
  }

  // ---------- TABLA 1: SIN RETENCIÓN ----------
  function filaHtml(f) {
    const isChecked = estado.seleccionadas.has(f.factura);
    const diasV = Number(f.dias_vencida) || 0;
    const badgeDias = diasV > 0
      ? `<span class="badge-dias vencido">${diasV >= 45 ? "45+ días" : `${diasV}d`}</span>`
      : `<span class="badge-dias al-dia">Al día</span>`;

    let compAsociado = "";
    for (const [cNum, cData] of Object.entries(estado.comprobantesAsociados || {})) {
      if (cData.facturas && cData.facturas.includes(String(f.factura).trim())) {
        compAsociado = cNum;
        break;
      }
    }
    const badgeComprobante = compAsociado
      ? `<span class="badge-comprobante-cargado" data-ver-detalle-comp="${esc(compAsociado)}" title="Comprobante digital cargado: ${esc(compAsociado)}. Clic para ver"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg> #${esc(compAsociado)}</span>`
      : "";

    const clienteHtml = `
      <div class="cliente-consolidado" title="${esc(f.razon_social)} · ${esc(f.codigo_cliente)}">
        <button type="button" class="btn-copiar-razon" data-copiar-codigo="${esc(f.razon_social)}" data-tipo="Razón Social" title="Clic para copiar razón social: ${esc(f.razon_social)}">
          <span class="cliente-nombre">${esc(f.razon_social || "Sin nombre")}</span>
          <span class="cod-icono-inline"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></span>
        </button>
        <button type="button" class="cliente-codigo-btn" data-copiar-codigo="${esc(f.codigo_cliente)}" data-tipo="Código Cliente" title="Toca para copiar código ${esc(f.codigo_cliente)}">
          <span class="cod-icono"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></span>
          <span class="cod-txt">${esc(f.codigo_cliente || "")}</span>
        </button>
        ${badgeDias}
        ${badgeComprobante}
      </div>`;

    const tituloAsesor = `${f.zona ? f.zona + " · " : ""}${f.vendedor || ""}`;
    return `<tr data-fac="${esc(f.factura)}">
      <td style="width: 62px; text-align: center;">
        <div class="celda-sel-papelera">
          <input type="checkbox" class="chk-factura" data-factura="${esc(f.factura)}" ${isChecked ? "checked" : ""}>
          <button type="button" class="btn-fila-papelera solo-admin" data-mover-papelera="${esc(f.factura)}" title="Sacar factura #${esc(f.factura)} a Papelera" aria-label="Mover a papelera" ${!esAdmin() ? "hidden" : ""}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>
          </button>
        </div>
      </td>
      <td style="width: 102px;">
        <button type="button" class="btn-copiar-factura" data-copiar-codigo="${esc(f.factura)}" data-tipo="Factura" title="Clic para copiar factura #${esc(f.factura)}">
          <span class="cod-txt">#${esc(f.factura)}</span>
          <span class="cod-icono"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></span>
        </button>
      </td>
      <td class="celda-fecha" style="width: 104px;">
        <div class="celda-apilada">
          <span><em class="etq-fecha">Em:</em> ${fecha(f.fecha_emision)}</span>
          <small><em class="etq-fecha">Vn:</em> <strong>${fecha(f.fecha_vence)}</strong></small>
        </div>
      </td>
      <td class="num" style="width: 54px;">${diasV > 0 ? `<span class="vencida">${ent(diasV)}d</span>` : `${ent(diasV)}d`}</td>
      <td style="width: auto;">${clienteHtml}</td>
      <td style="width: 195px;" title="${esc(tituloAsesor + (f.analista ? " | Analista: " + f.analista : ""))}">
        <div class="celda-apilada">
          <strong>${f.zona ? `<span class="tag-zona-mini">${esc(f.zona)}</span> ` : ""}${esc(f.vendedor)}</strong>
          <small>Analista: ${esc(f.analista || "—")}</small>
        </div>
      </td>
      <td class="num" style="width: 110px;">
        <div class="celda-apilada derecha">
          <strong>$${usd(f.monto_dolar)}</strong>
          <small>Saldo: $${usd(f.saldo_usd)}</small>
        </div>
      </td>
      <td class="num celda-estimado" style="width: 86px;">$${usd(f.monto_estimado)}</td>
    </tr>`;
  }

  function encabezado(tablaId, columnas, ordenActual, checkId) {
    const thead = $(tablaId)?.querySelector("thead");
    if (!thead) return;

    thead.innerHTML = "<tr>" + columnas.map((c) => {
      if (c.campo === "sel") {
        return `<th style="width: ${c.ancho}; text-align: center;">
          <input type="checkbox" id="${checkId}" title="Seleccionar todas las visibles">
        </th>`;
      }
      const flecha = c.campo === ordenActual.campo ? (ordenActual.asc ? " ▲" : " ▼") : "";
      return `<th data-campo="${c.campo}" class="${c.num ? "num" : ""}" style="width: ${c.ancho};">${c.titulo}${flecha}</th>`;
    }).join("") + "</tr>";
  }

  function pintarFacturas() {
    const total = estado.filtradas.length;
    const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
    const ini = estado.pagina * POR_PAGINA;
    encabezado("tabla-facturas", COLUMNAS, estado.orden, "th-check-todos");

    // Manejador del checkbox maestro
    const thCheck = $("th-check-todos");
    if (thCheck) {
      thCheck.onclick = (e) => {
        const marcar = e.target.checked;
        const paginaFacturas = estado.filtradas.slice(ini, ini + POR_PAGINA);
        paginaFacturas.forEach((f) => {
          if (marcar) estado.seleccionadas.add(f.factura);
          else estado.seleccionadas.delete(f.factura);
        });
        pintarFacturas();
        actualizarContadorSeleccionados();
        const listaKpi = estado.seleccionadas.size > 0
          ? estado.filtradas.filter((f) => estado.seleccionadas.has(f.factura))
          : estado.filtradas;
        pintarKpis(listaKpi, estado.filtradasProc);
        pintarHeroCard();
      };
    }

    const paginaFacturas = estado.filtradas.slice(ini, ini + POR_PAGINA);
    const tbody = $("tabla-facturas")?.querySelector("tbody");
    if (!tbody) return;

    tbody.innerHTML = paginaFacturas.map(filaHtml).join("") ||
      `<tr><td colspan="${COLUMNAS.length}" style="text-align: center; padding: 24px;">No hay facturas sin retención con estos filtros.</td></tr>`;

    if (thCheck && paginaFacturas.length > 0) {
      thCheck.checked = paginaFacturas.every((f) => estado.seleccionadas.has(f.factura));
    }

    $("conteo").textContent = `${ent(total)} facturas sin retención`;
    $("pag-info").textContent = `Página ${estado.pagina + 1} de ${paginas}`;
    $("pag-ant").disabled = estado.pagina === 0;
    $("pag-sig").disabled = estado.pagina >= paginas - 1;
    actualizarContadorSeleccionados();
  }

  $("tabla-facturas")?.addEventListener("change", (e) => {
    if (e.target.classList.contains("chk-factura")) {
      const fac = e.target.dataset.factura;
      if (e.target.checked) estado.seleccionadas.add(fac);
      else estado.seleccionadas.delete(fac);
      actualizarContadorSeleccionados();
      const listaKpi = estado.seleccionadas.size > 0
        ? estado.filtradas.filter((f) => estado.seleccionadas.has(f.factura))
        : estado.filtradas;
      pintarKpis(listaKpi, estado.filtradasProc);
      pintarHeroCard();
    }
  });

  function actualizarContadorSeleccionados() {
    const n = estado.seleccionadas.size;
    const nProc = estado.seleccionadasProc.size;
    const cEl = $("masivo-clientes-conteo");
    if (cEl) cEl.textContent = `${ent(n)} facturas seleccionadas`;
    const btnPap = $("btn-papelera-accion");
    if (btnPap) btnPap.hidden = !(esAdmin() && n > 0);
    const cntPap = $("count-sel-papelera");
    if (cntPap) cntPap.textContent = ent(n);
    const btnPapProc = $("btn-papelera-accion-proc");
    if (btnPapProc) btnPapProc.hidden = !(esAdmin() && nProc > 0);
    const cntPapProc = $("count-sel-papelera-proc");
    if (cntPapProc) cntPapProc.textContent = ent(nProc);
    actualizarBarraEnvioRapido();
  }

  $("pag-ant")?.addEventListener("click", () => { estado.pagina--; pintarFacturas(); });
  $("pag-sig")?.addEventListener("click", () => { estado.pagina++; pintarFacturas(); });

  document.addEventListener("click", (e) => {
    const th = e.target.closest("#tabla-facturas th[data-campo]");
    if (!th) return;
    const campo = th.dataset.campo;
    const colDef = COLUMNAS.find((c) => c.campo === campo);
    if (colDef?.noSort) return;
    estado.orden = { campo, asc: estado.orden.campo === campo ? !estado.orden.asc : true };
    aplicarFiltros();
  });

  // ---------- TABLA 2: PENDIENTE POR PROCESAR (RETENCIÓN ERP) ----------
  function filaPorProcesarHtml(f) {
    const isChecked = estado.seleccionadasProc.has(f.factura);
    const diasV = Number(f.dias_vencida) || 0;
    const badgeDias = diasV > 0
      ? `<span class="badge-dias vencido">${diasV >= 45 ? "45+ días" : `${diasV}d`}</span>`
      : `<span class="badge-dias al-dia">Al día</span>`;

    const clienteHtml = `
      <div class="cliente-consolidado" title="${esc(f.razon_social)} · ${esc(f.codigo_cliente)}">
        <button type="button" class="btn-copiar-razon" data-copiar-codigo="${esc(f.razon_social)}" data-tipo="Razón Social" title="Clic para copiar razón social: ${esc(f.razon_social)}">
          <span class="cliente-nombre">${esc(f.razon_social || "Sin nombre")}</span>
          <span class="cod-icono-inline"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></span>
        </button>
        <button type="button" class="cliente-codigo-btn" data-copiar-codigo="${esc(f.codigo_cliente)}" data-tipo="Código Cliente" title="Toca para copiar código ${esc(f.codigo_cliente)}">
          <span class="cod-icono"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></span>
          <span class="cod-txt">${esc(f.codigo_cliente || "")}</span>
        </button>
        ${badgeDias}
      </div>`;

    let compAsociado = "";
    for (const [cNum, cData] of Object.entries(estado.comprobantesAsociados || {})) {
      if (cData.facturas && cData.facturas.includes(String(f.factura).trim())) {
        compAsociado = cNum;
        break;
      }
    }
    const badgeCompMontado = compAsociado
      ? `<span class="badge-comprobante-cargado" data-ver-detalle-comp="${esc(compAsociado)}" title="Comprobante digital cargado: ${esc(compAsociado)}. Clic para ver"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg> #${esc(compAsociado)}</span>`
      : "";

    const comprobanteHtml = f.retencion
      ? `<button type="button" class="btn-copiar-comprobante" data-copiar-codigo="${esc(f.retencion)}" title="Toca para copiar comprobante ${esc(f.retencion)}">
          <span class="cod-icono"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg></span>
          <span class="cod-txt" style="font-family: monospace; font-weight: 700;">${esc(f.retencion)}</span>
        </button> ${badgeCompMontado}`
      : (badgeCompMontado || `<span style="color: var(--suave);">—</span>`);

    const tituloAsesorProc = `${f.zona ? f.zona + " · " : ""}${f.vendedor || ""}`;
    return `<tr data-fac="${esc(f.factura)}">
      <td style="width: 62px; text-align: center;">
        <div class="celda-sel-papelera">
          <input type="checkbox" class="chk-factura-proc" data-factura="${esc(f.factura)}" ${isChecked ? "checked" : ""}>
          <button type="button" class="btn-fila-papelera solo-admin" data-mover-papelera="${esc(f.factura)}" title="Sacar factura #${esc(f.factura)} a Papelera" aria-label="Mover a papelera" ${!esAdmin() ? "hidden" : ""}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>
          </button>
        </div>
      </td>
      <td style="width: 102px;">
        <button type="button" class="btn-copiar-factura" data-copiar-codigo="${esc(f.factura)}" data-tipo="Factura" title="Clic para copiar factura #${esc(f.factura)}">
          <span class="cod-txt">#${esc(f.factura)}</span>
          <span class="cod-icono"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></span>
        </button>
      </td>
      <td class="celda-fecha" style="width: 104px;">
        <div class="celda-apilada">
          <span><em class="etq-fecha">Em:</em> ${fecha(f.fecha_emision)}</span>
          <small><em class="etq-fecha">Vn:</em> <strong>${fecha(f.fecha_vence)}</strong></small>
        </div>
      </td>
      <td class="num" style="width: 54px;">${diasV > 0 ? `<span class="vencida">${ent(diasV)}d</span>` : `${ent(diasV)}d`}</td>
      <td style="width: auto;">${clienteHtml}</td>
      <td style="width: 148px;">${comprobanteHtml}</td>
      <td style="width: 185px;" title="${esc(tituloAsesorProc + (f.analista ? " | Analista: " + f.analista : ""))}">
        <div class="celda-apilada">
          <strong>${f.zona ? `<span class="tag-zona-mini">${esc(f.zona)}</span> ` : ""}${esc(f.vendedor)}</strong>
          <small>Analista: ${esc(f.analista || "—")}</small>
        </div>
      </td>
      <td class="num" style="width: 84px;">$${usd(f.saldo_usd)}</td>
      <td class="num" style="width: 90px; font-weight: 700; color: #a3b018;">$${usd(f.monto_retencion || f.monto_estimado)}</td>
    </tr>`;
  }

  function pintarPorProcesar() {
    const total = estado.filtradasProc.length;
    const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
    const ini = estado.paginaProc * POR_PAGINA;
    encabezado("tabla-por-procesar", COLUMNAS_POR_PROCESAR, estado.ordenProc, "th-check-proc");

    const thCheck = $("th-check-proc");
    if (thCheck) {
      thCheck.onclick = (e) => {
        const marcar = e.target.checked;
        const paginaFacturas = estado.filtradasProc.slice(ini, ini + POR_PAGINA);
        paginaFacturas.forEach((f) => {
          if (marcar) estado.seleccionadasProc.add(f.factura);
          else estado.seleccionadasProc.delete(f.factura);
        });
        pintarPorProcesar();
        actualizarContadorSeleccionados();
        pintarHeroCard();
      };
    }

    const paginaFacturas = estado.filtradasProc.slice(ini, ini + POR_PAGINA);
    const tbody = $("tabla-por-procesar")?.querySelector("tbody");
    if (!tbody) return;

    tbody.innerHTML = paginaFacturas.map(filaPorProcesarHtml).join("") ||
      `<tr><td colspan="${COLUMNAS_POR_PROCESAR.length}" style="text-align: center; padding: 24px;">No hay facturas por procesar con estos filtros.</td></tr>`;

    if (thCheck && paginaFacturas.length > 0) {
      thCheck.checked = paginaFacturas.every((f) => estado.seleccionadasProc.has(f.factura));
    }

    if ($("conteo-por-procesar")) $("conteo-por-procesar").textContent = `${ent(total)} facturas pendientes por procesar`;
    if ($("pag-info-proc")) $("pag-info-proc").textContent = `Página ${estado.paginaProc + 1} de ${paginas}`;
    if ($("pag-ant-proc")) $("pag-ant-proc").disabled = estado.paginaProc === 0;
    if ($("pag-sig-proc")) $("pag-sig-proc").disabled = estado.paginaProc >= paginas - 1;
    actualizarContadorSeleccionados();
  }

  $("tabla-por-procesar")?.addEventListener("change", (e) => {
    if (e.target.classList.contains("chk-factura-proc")) {
      const fac = e.target.dataset.factura;
      if (e.target.checked) estado.seleccionadasProc.add(fac);
      else estado.seleccionadasProc.delete(fac);
      actualizarContadorSeleccionados();
      pintarHeroCard();
    }
  });

  $("pag-ant-proc")?.addEventListener("click", () => { estado.paginaProc--; pintarPorProcesar(); });
  $("pag-sig-proc")?.addEventListener("click", () => { estado.paginaProc++; pintarPorProcesar(); });

  document.addEventListener("click", (e) => {
    const th = e.target.closest("#tabla-por-procesar th[data-campo]");
    if (!th) return;
    const campo = th.dataset.campo;
    const colDef = COLUMNAS_POR_PROCESAR.find((c) => c.campo === campo);
    if (colDef?.noSort) return;
    estado.ordenProc = { campo, asc: estado.ordenProc.campo === campo ? !estado.ordenProc.asc : true };
    aplicarFiltros();
  });

  // Copiar lista o seleccionados de "Por Procesar"
  $("btn-copiar-procesar")?.addEventListener("click", async () => {
    const lista = estado.seleccionadasProc.size > 0
      ? estado.filtradasProc.filter((f) => estado.seleccionadasProc.has(f.factura))
      : estado.filtradasProc;
    if (lista.length === 0) {
      aviso("No hay facturas por procesar para copiar");
      return;
    }
    const totalRet = lista.reduce((s, f) => s + (Number(f.monto_retencion) || Number(f.monto_estimado) || 0), 0);
    const lineas = lista.map((f) =>
      `• Fact. ${f.factura} | ${f.razon_social} | Comprobante: ${f.retencion || "S/C"} | Monto Ret: $${usd(f.monto_retencion || f.monto_estimado)} USD | Analista: ${f.analista || "N/A"}`
    );
    const texto = `*FACTURAS CON RETENCIÓN CARGADA EN ERP (PENDIENTES POR PROCESAR)*\n` +
      `Total: ${ent(lista.length)} facturas | Retenciones: $${usd(totalRet)} USD\n\n` +
      lineas.slice(0, 100).join("\n") +
      (lineas.length > 100 ? `\n\n... y ${lineas.length - 100} facturas más.` : "");
    await navigator.clipboard.writeText(texto);
    aviso(`Copiada lista de ${ent(lista.length)} facturas por procesar`);
  });

  // Exportar CSV de "Por Procesar"
  $("btn-csv-procesar")?.addEventListener("click", () => {
    const cab = ["Factura", "Emisión", "Vence", "Días Vencida", "Código Cliente", "Cliente", "Comprobante Retención", "Monto Retención USD", "Saldo USD", "Analista", "Vendedor", "Zona", "Estado"];
    const filas = estado.filtradasProc.map((f) => [
      f.factura,
      fecha(f.fecha_emision),
      fecha(f.fecha_vence),
      f.dias_vencida,
      f.codigo_cliente,
      f.razon_social,
      f.retencion,
      usd(f.monto_retencion || f.monto_estimado),
      usd(f.saldo_usd),
      f.analista,
      f.vendedor,
      f.zona,
      f.estado
    ].map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";"));

    const blob = new Blob(["\uFEFF" + [cab.join(";"), ...filas].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `facturas_por_procesar_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  });

  // Copiado inmediato de código de cliente o comprobante con un toque
  document.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-copiar-codigo]");
    if (!btn) return;
    e.stopPropagation();
    e.preventDefault();
    const cod = btn.dataset.copiarCodigo;
    if (!cod) return;
    const tipo = btn.dataset.tipo || "Dato";

    let copiado = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(cod);
        copiado = true;
      }
    } catch {
      copiado = false;
    }

    if (!copiado) {
      try {
        const ta = document.createElement("textarea");
        ta.value = cod;
        ta.style.position = "fixed";
        ta.style.top = "0";
        ta.style.left = "0";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        copiado = true;
      } catch (err) {
        console.warn("Error al copiar:", err);
      }
    }

    btn.classList.add("copiado");
    const icono = btn.querySelector(".cod-icono") || btn.querySelector(".cod-icono-inline");
    const htmlOrig = icono ? icono.innerHTML : "";
    if (icono) icono.textContent = "";
    setTimeout(() => {
      btn.classList.remove("copiado");
      if (icono) icono.innerHTML = htmlOrig;
    }, 1200);
    aviso(`${tipo} copiado al portapapeles: ${cod}`);
  });

  // Listener para editar / guardar teléfono de asesor comercial
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-editar-tel]");
    if (!btn) return;
    e.stopPropagation();
    e.preventDefault();
    const cod = btn.dataset.editarTel;
    const v = buscarVendedor(cod);
    const actual = v.telefono || "";
    const nuevo = prompt(`Ingresa o edita el número de WhatsApp para el asesor:\n\n${v.nombre || cod}\n\nEjemplo: 04141234567 o 584141234567\n(Deja en blanco para borrar):`, actual);
    if (nuevo === null) return;
    const limpio = nuevo.trim();
    guardarTelefonoCustom(cod, limpio);
    if (estado.vendedores.has(cod.toUpperCase())) {
      estado.vendedores.get(cod.toUpperCase()).telefono = limpio;
    }
    pintarVendedores();
    actualizarModalMasivo();
    aviso(limpio ? `Teléfono guardado para ${v.nombre || cod}: ${limpio}` : `Teléfono eliminado para ${v.nombre || cod}`);
  });

  // ---------- TABLA 3: VENDEDORES ----------
  function grupos(lista) {
    const setLocal = obtenerSetComprobantesLocales();
    const m = new Map();
    lista.forEach((f) => {
      // Excluir cuentas no comerciales o internas de la lista de cobranza a asesores
      if (f.es_interno || f.vendedor === "TRANSPORTE" || f.vendedor === "PROVEEDORES") return;
      const vKey = f.vendedor || "Sin registrar";
      if (!m.has(vKey)) m.set(vKey, []);
      m.get(vKey).push(f);
    });
    return [...m.entries()].map(([vendNom, fs]) => {
      const mRet = calcularMetricasRetencion(fs, setLocal);
      const fsVencidas = fs.filter((f) => f.dias_vencida > 0);
      const r = {
        facturas: fs.length,
        estimado: mRet.retTotal,
        vencidas: fsVencidas.length,
        estimadoVencidas: fsVencidas.reduce((s, f) => s + obtenerMontoRetencionFactura(f), 0),
        saldoVencido: fsVencidas.reduce((s, f) => s + (Number(f.saldo_usd) || 0), 0),
        clientes: new Set(fs.map((f) => f.codigo_cliente)).size,
      };
      return { cod: vendNom, vendNom, fs, r, avancePct: mRet.pctCobrado, zona: fs[0]?.zona || "" };
    }).sort((a, b) => b.r.estimado - a.r.estimado);
  }

  function pintarVendedores() {
    if (!esAdmin()) return;
    const setLocal = obtenerSetComprobantesLocales();
    const listaGrupos = grupos(estado.filtradas);

    // Universo completo filtrado (Sin Retención + Cargadas en ERP, sin Papelera) agrupado por asesor para porcentaje y semáforo reales
    const carteraPorAsesor = new Map();
    filtrar(obtenerFacturasActivas()).forEach((f) => {
      if (f.es_interno || f.vendedor === "TRANSPORTE" || f.vendedor === "PROVEEDORES") return;
      const vKey = f.vendedor || "Sin registrar";
      if (!carteraPorAsesor.has(vKey)) carteraPorAsesor.set(vKey, []);
      carteraPorAsesor.get(vKey).push(f);
    });

    let cntRiesgo = 0, cntPrecaucion = 0, cntEstable = 0, cntVacantes = 0;

    const listaConSemaforo = listaGrupos.map((g) => {
      const fsPortfolio = carteraPorAsesor.get(g.cod) || g.fs;
      const m = calcularMetricasRetencion(fsPortfolio, setLocal);
      const sem = calcularSemaforo(m.retTotal, m.retCobrada, m.retPendienteVencida, m.retPendiente, m.facturasSinRetVencidas);
      const v = buscarVendedor(g.cod, null, g.zona);
      const destWs = resolverDestinoWhatsAppVendedor(v, g.fs, g.cod);
      const esVacante = Boolean(destWs.esEgresado || /\bVACANTE\b/i.test(v?.nombre || g.cod));

      if (sem.nivel === "nocumple") cntRiesgo++;
      else if (sem.nivel === "parcial") cntPrecaucion++;
      else cntEstable++;
      if (esVacante) cntVacantes++;

      return { ...g, avancePct: m.pctCobrado, mRet: m, sem, v, destWs, esVacante };
    });

    const elR = $("count-sem-riesgo"), elP = $("count-sem-precaucion"), elE = $("count-sem-estable"), elV = $("count-sem-vacantes");
    if (elR) elR.textContent = cntRiesgo;
    if (elP) elP.textContent = cntPrecaucion;
    if (elE) elE.textContent = cntEstable;
    if (elV) elV.textContent = cntVacantes;

    const semFiltro = estado.filtroSemaforo || "todos";
    const qVend = claveDirectorio($("filtro-vend-tabla")?.value || "");
    const listaMostrada = listaConSemaforo.filter((g) => {
      if (semFiltro === "vacantes") {
        if (!g.esVacante) return false;
      } else if (semFiltro !== "todos" && g.sem.nivel !== semFiltro) {
        return false;
      }
      if (qVend) {
        const txt = claveDirectorio(`${g.zona} ${g.cod} ${g.v?.nombre || ""} ${g.destWs?.etiquetaCorta || ""} ${g.destWs?.telefono || ""}`);
        if (!txt.includes(qVend)) return false;
      }
      return true;
    });

    const tbody = $("tabla-vendedores")?.querySelector("tbody");
    if (!tbody) return;

    tbody.innerHTML = listaMostrada.map(({ cod, fs, r, avancePct, mRet, zona, sem, v, destWs }) => {
      const codIdent = v.codigo || (zona ? zona.replace(/^Z0*/, "") : cod);
      const yaEnviado = estado.wsEnviados.has(codIdent) || estado.wsEnviados.has(cod);
      const statusBadge = yaEnviado
        ? `<span class="badge-ws enviado">Enviado</span>`
        : `<span class="badge-ws espera">⏳ En espera</span>`;

      const colorAvance = sem.nivel === "cumple" ? "#16a34a" : sem.nivel === "parcial" ? "#d97706" : "#dc2626";
      const tooltipAvance = `Cobrado: ${mRet.pctCobrado}% | Al día: ${mRet.pctAlDia}% | Vencido: ${mRet.pctVencido}% (${sem.detalle})`;

      const avanceHtml = `
        <div class="avance-cell" title="${esc(tooltipAvance)}">
          <div class="avance-mini-gauge">
            <div class="avance-mini-fill" style="width: ${avancePct}%; background: ${colorAvance};"></div>
          </div>
          <span class="avance-mini-txt" style="color: ${colorAvance};">${avancePct}%</span>
        </div>`;

      const nombreLimpio = v.nombre || cod;
      const badgeEgresoHtml = destWs.esEgresado
        ? `<span class="badge-egresado ${destWs.puedeEnviar ? "derivado" : ""}" title="${esc(destWs.motivoBloqueo || destWs.notaEgreso || "Asesor egresado")}">${esc(destWs.etiquetaCorta)}</span>`
        : "";
      const tieneTel = !!destWs.telefono;
      const telBtnHtml = destWs.esEgresado && !destWs.puedeEnviar
        ? `<span style="font-size:11px; color: var(--rojo); font-weight:600;">Envío bloqueado</span>`
        : (tieneTel
          ? `<button type="button" class="btn-editar-tel" data-editar-tel="${esc(cod)}" title="Clic para editar número de WhatsApp">${esc(destWs.telefono)}</button>`
          : `<button type="button" class="btn-editar-tel sin-tel" data-editar-tel="${esc(cod)}" title="Clic para registrar número de WhatsApp">Sin tel. [+ Tel]</button>`);

      const cred = obtenerCredencialVendedor(cod, zona);
      const credBtnHtml = `
        <button type="button" class="btn-editar-cred ${cred.esPersonalizada ? 'personalizada' : ''}" data-editar-cred="${esc(cod)}" title="Clic para ver o cambiar el usuario y la contraseña de este asesor">
          <span class="icono-llave"></span>
          <span class="cred-detalle">User: <strong>${esc(cred.usuario)}</strong> &bull; Clave: <strong>${esc(cred.clave)}</strong></span>
          ${cred.esPersonalizada ? '<span class="badge-personalizado" title="Clave personalizada"></span>' : ''}
          <span class="cred-lapiz"></span>
        </button>`;

      const celdaVendedor = `
        <div style="display: flex; flex-direction: column;">
          <strong style="color: var(--texto);">${esc(nombreLimpio)}</strong>
          <small style="color: var(--suave); font-size: 11px;">Código: ${esc(codIdent)}</small>
          ${badgeEgresoHtml}
          ${telBtnHtml}
          ${credBtnHtml}
        </div>`;

      const disAttr = destWs.puedeEnviar ? "" : "disabled title=\"Asesor egresado (envío omitido)\"";
      const waButtonsHtml = `
        <div class="acciones-wa-grupo">
          <button type="button" class="btn btn-wa-pill btn-wa-vencidas" data-wa="${esc(cod)}" data-modo="vencidas" ${disAttr}>
            Vencidas (${r.vencidas})
          </button>
          <button type="button" class="btn btn-wa-pill btn-wa-todas" data-wa="${esc(cod)}" data-modo="todas" ${disAttr}>
            Todas (${r.facturas})
          </button>
        </div>`;

      return `<tr>
        <td style="text-align: center;">
          <span class="badge-semaforo ${sem.clase}" title="${esc(sem.detalle)}">${esc(sem.label)}</span>
        </td>
        <td style="font-weight: 700; color: var(--suave);">${esc(zona || codIdent)}</td>
        <td>${celdaVendedor}</td>
        <td class="num">${ent(r.facturas)}</td>
        <td class="num">${r.vencidas > 0 ? `<span class="vencida">${ent(r.vencidas)}</span>` : "0"}</td>
        <td class="num celda-estimado">$${usd(r.estimado)}</td>
        <td>${avanceHtml}</td>
        <td style="text-align: center;">${statusBadge}</td>
        <td style="text-align: center;">
          ${waButtonsHtml}
        </td>
      </tr>`;
    }).join("") || `<tr><td colspan="9" style="text-align: center; padding: 24px;">No hay asesores en esta categoría del semáforo.</td></tr>`;

    $("vendedores-conteo").textContent = `${ent(listaMostrada.length)} asesores comerciales`;
    if ($("count-subvista-vendedores")) $("count-subvista-vendedores").textContent = listaGrupos.length;
    renderizarVistaAnalistas();
    actualizarModalMasivo();
  }

  // ---------- GESTIÓN Y REPORTES DE ANALISTAS DE COBRANZA ----------
  function obtenerResumenAnalistas() {
    const setLocal = obtenerSetComprobantesLocales();
    const analistasMap = new Map();
    const claveANombre = new Map();
    const nombresBase = [
      "Carolina Ache",
      "Lolimar Oropeza",
      "Wilson Perez",
      "Myrlanyelis Palencia",
      "Yurisnelith Perez",
      "Ambar Garcia",
      "Luis Cardozo"
    ];

    const crearRegistroAnalista = (nom) => ({
      nombre: nom,
      zonas: new Set(),
      vendedores: new Set(),
      facturas: [],
    });

    nombresBase.forEach((nom) => {
      analistasMap.set(nom, crearRegistroAnalista(nom));
      claveANombre.set(nom.toUpperCase(), nom);
    });

    obtenerFacturasActivas().forEach((f) => {
      if (!coincideFiltroPeriodo(f)) return;
      const aNomRaw = (f.analista || "").trim();
      if (!aNomRaw || aNomRaw.toUpperCase() === "SIN ANALISTA") return;
      const aKey = claveANombre.get(aNomRaw.toUpperCase()) || aNomRaw;
      if (!analistasMap.has(aKey)) {
        analistasMap.set(aKey, crearRegistroAnalista(aKey));
        claveANombre.set(aKey.toUpperCase(), aKey);
      }
      const a = analistasMap.get(aKey);
      if (f.zona) a.zonas.add(f.zona);
      if (f.vendedor) a.vendedores.add(f.vendedor);
      a.facturas.push(f);
    });

    const lista = Array.from(analistasMap.values()).map((a) => {
      const m = calcularMetricasRetencion(a.facturas, setLocal);
      const tel = obtenerTelefonoAnalista(a.nombre);
      return {
        nombre: a.nombre,
        zonas: Array.from(a.zonas).sort(),
        vendedores: Array.from(a.vendedores).sort(),
        facturasTotal: m.facturasTotal,
        facturasSinRet: m.facturasSinRet,
        vencidasSinRet: m.facturasSinRetVencidas,
        estimadoSinRet: m.retPendiente,
        estimadoVencidasSinRet: m.retPendienteVencida,
        cobradoRet: m.retCobrada,
        facturasCobrado: m.facturasConRet,
        pctCobrado: m.pctCobrado,
        telefono: tel,
        enviadoHoy: estado.wsAnalistasEnviados?.has(a.nombre) || false
      };
    });

    lista.sort((a, b) => b.estimadoSinRet - a.estimadoSinRet);
    return lista;
  }

  function normalizarTelefonoWs(tel) {
    const raw = String(tel || "").trim();
    if (!raw) return "";
    const segmentos = raw.split(/[/,;|\n]+/);
    for (const seg of segmentos) {
      const d = seg.replace(/\D/g, "");
      if (!d) continue;
      let norm = d;
      if (d.startsWith("58")) norm = d;
      else if (d.startsWith("0")) norm = "58" + d.slice(1);
      else if (d.length >= 10) norm = "58" + d;
      else continue;
      if (norm.length >= 11 && norm.length <= 13) return norm;
    }
    return "";
  }

  function construirUrlWhatsApp(tel, textoUrl) {
    const telWs = normalizarTelefonoWs(tel);
    const enc = encodeURIComponent(textoUrl);
    if (estado.canalWa === "web_whatsapp") {
      return telWs
        ? `https://web.whatsapp.com/send?phone=${telWs}&text=${enc}`
        : `https://web.whatsapp.com/send?text=${enc}`;
    }
    return telWs ? `https://wa.me/${telWs}?text=${enc}` : `https://wa.me/?text=${enc}`;
  }

  function sincronizarBotonesCanalWa() {
    document.querySelectorAll("[data-wa-canal]").forEach((btn) => {
      btn.classList.toggle("activa", btn.dataset.waCanal === estado.canalWa);
    });
  }

  document.addEventListener("click", (e) => {
    const btnCanal = e.target.closest("[data-wa-canal]");
    if (!btnCanal) return;
    const nuevo = btnCanal.dataset.waCanal === "web_whatsapp" ? "web_whatsapp" : "wa_me";
    estado.canalWa = nuevo;
    guardarCanalWa(nuevo);
    sincronizarBotonesCanalWa();
    actualizarBarraEnvioRapido();
    aviso(nuevo === "web_whatsapp"
      ? "Canal cambiado a WhatsApp Web (abrirá directamente en el navegador)"
      : "Canal cambiado a App / wa.me");
  });

  function generarReporteAnalista(analistaNombre, listaPersonalizada = null) {
    const corp = (C.WHATSAPP_CORPORATIVO || "").trim();
    const empresa = (C.EMPRESA || "BEVAL").toUpperCase();
    const sinRet = Array.isArray(listaPersonalizada)
      ? listaPersonalizada.filter((f) => f.estado === "SIN RETENCION" && (!analistaNombre || f.analista === analistaNombre))
      : obtenerFacturasActivas().filter((f) => f.estado === "SIN RETENCION" && f.analista === analistaNombre);
    const zonasMap = new Map();
    sinRet.forEach((f) => {
      const z = f.zona || "S/Z";
      if (!zonasMap.has(z)) {
        zonasMap.set(z, {
          zona: z,
          vendedores: new Set(),
          facturas: 0,
          vencidas: 0,
          estimado: 0,
          estimadoVencidas: 0
        });
      }
      const zm = zonasMap.get(z);
      if (f.vendedor) zm.vendedores.add(f.vendedor);
      zm.facturas++;
      const est = obtenerMontoRetencionFactura(f);
      zm.estimado += est;
      if (Number(f.dias_vencida) > 0) {
        zm.vencidas++;
        zm.estimadoVencidas += est;
      }
    });

    const totalFacturas = sinRet.length;
    const totalVencidas = sinRet.filter((f) => Number(f.dias_vencida) > 0).length;
    const totalEstimado = sinRet.reduce((s, f) => s + obtenerMontoRetencionFactura(f), 0);
    const totalVencido = sinRet.filter((f) => Number(f.dias_vencida) > 0).reduce((s, f) => s + obtenerMontoRetencionFactura(f), 0);
    const zonasOrdenadas = Array.from(zonasMap.values()).sort((a, b) => a.zona.localeCompare(b.zona));
    const fechaHoy = new Date().toLocaleDateString("es-VE");

    let lineas = [];
    lineas.push(`*${empresa}*`);
    lineas.push(`*CONTROL DE RETENCIONES DE IVA (75%)*`);
    lineas.push(`Fecha de corte: ${fechaHoy}`);
    lineas.push(``);
    lineas.push(`Estimada(o) *${analistaNombre}*, te compartimos el resumen de retenciones pendientes (${zonasOrdenadas.length} zona(s)):`);
    lineas.push(``);
    lineas.push(`*RESUMEN GENERAL:*`);
    lineas.push(`• Facturas pendientes por retención: *${totalFacturas}*`);
    lineas.push(`• Facturas vencidas: *${totalVencidas}*`);
    lineas.push(`• Retención 75% estimada por cobrar: *$${usd(totalEstimado)} USD*`);
    if (totalVencido > 0) {
      lineas.push(`• Monto en mora vencida: *$${usd(totalVencido)} USD*`);
    }
    lineas.push(``);
    lineas.push(`*DESGLOSE POR ZONA Y ASESOR:*`);
    zonasOrdenadas.forEach((zm) => {
      const vendsStr = Array.from(zm.vendedores).join(", ") || "Asesor";
      lineas.push(`• *${zm.zona}* (${vendsStr}): ${zm.facturas} factura(s) | Ret. *$${usd(zm.estimado)} USD*${zm.vencidas > 0 ? ` (${zm.vencidas} vencida(s))` : ""}`);
    });
    if (Array.isArray(listaPersonalizada) && totalFacturas > 0) {
      lineas.push(``);
      lineas.push(`*DETALLE COMPLETO DE FACTURAS (${totalFacturas}):*`);
      sinRet.forEach((f) => {
        const dv = Number(f.dias_vencida) || 0;
        const estTxt = dv > 0 ? `*Vencida (${dv}d)*` : "Al día";
        lineas.push(`• *Fact. ${f.factura}* | ${f.razon_social} | Est. Ret: *$${usd(obtenerMontoRetencionFactura(f))} USD* — ${estTxt}`);
      });
    }
    lineas.push(``);
    lineas.push(`Por favor coordinar con los asesores el seguimiento y la carga de comprobantes pendientes.`);
    lineas.push(``);
    lineas.push(`Atentamente,`);
    lineas.push(`*${empresa}* · Dpto. de Cobranzas${corp ? ` | ${corp}` : ""}`);

    return lineas.join("\n");
  }

  function generarMacroReporteAnalistas() {
    const corp = (C.WHATSAPP_CORPORATIVO || "").trim();
    const empresa = (C.EMPRESA || "BEVAL").toUpperCase();
    const lista = obtenerResumenAnalistas();
    const fechaHoy = new Date().toLocaleDateString("es-VE");
    const totalFacturas = lista.reduce((s, a) => s + a.facturasSinRet, 0);
    const totalVencidas = lista.reduce((s, a) => s + a.vencidasSinRet, 0);
    const totalEstimado = lista.reduce((s, a) => s + a.estimadoSinRet, 0);

    let lineas = [];
    lineas.push(`*${empresa}*`);
    lineas.push(`*MACRO-REPORTE GERENCIAL: RETENCIONES IVA (75%)*`);
    lineas.push(`Fecha de corte: ${fechaHoy}`);
    lineas.push(``);
    lineas.push(`*TOTALES GENERALES:*`);
    lineas.push(`• Facturas pendientes por retención: *${totalFacturas}*`);
    lineas.push(`• Facturas vencidas en mora: *${totalVencidas}*`);
    lineas.push(`• Cartera retención 75% objetivo: *$${usd(totalEstimado)} USD*`);
    lineas.push(``);
    lineas.push(`*CONSOLIDADO POR ANALISTA DE COBRANZAS:*`);
    lista.forEach((a) => {
      lineas.push(`• *${a.nombre}* (${a.zonas.length} zonas): ${a.facturasSinRet} facturas | Ret. *$${usd(a.estimadoSinRet)} USD* | ${a.vencidasSinRet} vencidas | Cobrado: ${a.pctCobrado}%`);
    });
    lineas.push(``);
    lineas.push(`_${empresa} · Gerencia de Cobranzas y Finanzas${corp ? ` | ${corp}` : ""}_`);
    return lineas.join("\n");
  }

  async function enviarWhatsAppAnalista(analistaNombre, listaPersonalizada = null) {
    const texto = generarReporteAnalista(analistaNombre, listaPersonalizada);
    const tel = obtenerTelefonoAnalista(analistaNombre);

    try {
      await navigator.clipboard.writeText(texto);
    } catch {}

    const url = construirUrlWhatsApp(tel, texto);

    window.open(url, "_blank", "noopener");
    estado.wsAnalistasEnviados.add(analistaNombre);
    guardarWsAnalistasEnviados(estado.wsAnalistasEnviados);
    actualizarModalAnalistas();
    renderizarVistaAnalistas();
    aviso(`Reporte completo de ${analistaNombre} abierto en WhatsApp`);
  }

  function renderizarVistaAnalistas() {
    const tbody = $("tbody-analistas-vista");
    if (!tbody) return;
    const lista = obtenerResumenAnalistas();
    if ($("count-subvista-analistas")) $("count-subvista-analistas").textContent = lista.length;
    if ($("analistas-conteo-vista")) $("analistas-conteo-vista").textContent = `${lista.length} analistas de cobranza supervisando zonas`;

    tbody.innerHTML = lista.map((a) => {
      const chipsZonasHtml = `<div class="chips-zonas-wrap">${a.zonas.map((z) => `<span class="chip-zona-analista">${esc(z)}</span>`).join("")}</div>`;
      const telHtml = a.telefono
        ? `<button type="button" class="btn-tel-editable" data-editar-tel-analista="${esc(a.nombre)}" title="Hacer clic para editar teléfono">${esc(a.telefono)} ✏️</button>`
        : `<button type="button" class="btn-tel-editable" data-editar-tel-analista="${esc(a.nombre)}" style="color: var(--aviso);" title="Hacer clic para asignar teléfono">+ Asignar Tel</button>`;

      const pct = Math.min(100, Math.max(0, a.pctCobrado));
      const avanceHtml = `
        <div style="display: flex; align-items: center; gap: 8px;">
          <div style="flex: 1; height: 7px; background: var(--sup-hundida); border-radius: 99px; overflow: hidden;">
            <div style="width: ${pct}%; height: 100%; background: ${pct >= 65 ? "#10b981" : (pct >= 40 ? "var(--lima)" : "#f59e0b")}; border-radius: 99px;"></div>
          </div>
          <span style="font-weight: 800; font-size: 11px; min-width: 32px;">${pct}%</span>
        </div>`;

      const enviadoBadge = a.enviadoHoy
        ? `<span class="badge" style="background: rgba(16,185,129,0.15); color: #10b981; font-weight: 700; font-size: 11px;">✓ Enviado hoy</span>`
        : `<span class="badge" style="background: var(--sup-hundida); color: var(--tx-3); font-size: 11px;">Pendiente</span>`;

      return `<tr>
        <td style="font-weight: 800; color: var(--tx); font-size: 13px;">
          ${esc(a.nombre)}
          <div style="font-size: 11px; font-weight: normal; color: var(--tx-3);">${enviadoBadge}</div>
        </td>
        <td>${chipsZonasHtml}</td>
        <td class="num" style="font-weight: 600;">${a.vendedores.length}</td>
        <td class="num">${ent(a.facturasSinRet)}</td>
        <td class="num">${a.vencidasSinRet > 0 ? `<span class="vencida">${ent(a.vencidasSinRet)}</span>` : "0"}</td>
        <td class="num celda-estimado">$${usd(a.estimadoSinRet)}</td>
        <td>${avanceHtml}</td>
        <td style="text-align: center;">${telHtml}</td>
        <td style="text-align: center;">
          <div style="display: inline-flex; gap: 6px;">
            <button type="button" class="btn-mini-ws" data-enviar-ws-analista="${esc(a.nombre)}" title="Enviar reporte consolidado por WhatsApp">
              💬 Enviar WS
            </button>
            <button type="button" class="btn-mini-copy" data-copiar-analista="${esc(a.nombre)}" title="Copiar reporte al portapapeles">
              📋 Copiar
            </button>
          </div>
        </td>
      </tr>`;
    }).join("") || `<tr><td colspan="9" style="text-align: center; padding: 24px;">No hay analistas registrados.</td></tr>`;
  }

  // Event delegation para la tabla de analistas en la vista principal
  $("tbody-analistas-vista")?.addEventListener("click", async (e) => {
    const btnWs = e.target.closest("[data-enviar-ws-analista]");
    if (btnWs) {
      const nom = btnWs.dataset.enviarWsAnalista;
      await enviarWhatsAppAnalista(nom);
      return;
    }
    const btnCopiar = e.target.closest("[data-copiar-analista]");
    if (btnCopiar) {
      const nom = btnCopiar.dataset.copiarAnalista;
      const texto = generarReporteAnalista(nom);
      await navigator.clipboard.writeText(texto);
      aviso(`Reporte de ${nom} copiado al portapapeles`);
      return;
    }
    const btnTel = e.target.closest("[data-editar-tel-analista]");
    if (btnTel) {
      const nom = btnTel.dataset.editarTelAnalista;
      const tels = cargarTelefonosAnalistas();
      const actual = tels[nom.toUpperCase()] || "";
      const nuevo = prompt(`Ingresa o edita el número de WhatsApp para el analista:\n\n${nom}\n\nEjemplo: 04141234567 o 584141234567\n(Deja en blanco para borrar):`, actual);
      if (nuevo === null) return;
      const limpio = nuevo.trim();
      guardarTelefonoAnalista(nom, limpio);
      renderizarVistaAnalistas();
      actualizarModalAnalistas();
      aviso(limpio ? `Teléfono guardado para ${nom}: ${limpio}` : `Teléfono eliminado para ${nom}`);
      return;
    }
  });

  // Toggle de subvistas: Por Asesores vs Por Analistas de Cobranza
  function activarSubvistaEquipo(vista) {
    estado.subvistaEquipo = vista;
    const btnV = $("subvista-vendedores"), btnA = $("subvista-analistas");
    const pnlV = $("subvista-panel-vendedores"), pnlA = $("subvista-panel-analistas");
    if (btnV) btnV.classList.toggle("activa", vista === "vendedores");
    if (btnA) btnA.classList.toggle("activa", vista === "analistas");
    if (pnlV) pnlV.hidden = vista !== "vendedores";
    if (pnlA) pnlA.hidden = vista !== "analistas";
    if (vista === "analistas") {
      renderizarVistaAnalistas();
    }
  }

  $("subvista-vendedores")?.addEventListener("click", () => activarSubvistaEquipo("vendedores"));
  $("subvista-analistas")?.addEventListener("click", () => activarSubvistaEquipo("analistas"));

  $("btn-masivo-analistas-vista")?.addEventListener("click", () => {
    abrirModalMasivo("analistas");
  });

  $("btn-copiar-macro-analistas")?.addEventListener("click", async () => {
    const texto = generarMacroReporteAnalistas();
    await navigator.clipboard.writeText(texto);
    aviso("Macro-Reporte Gerencial copiado al portapapeles");
  });

  $("filtro-semaforo")?.addEventListener("click", (e) => {
    const btn = e.target.closest(".btn-sem-filtro");
    if (!btn) return;
    estado.filtroSemaforo = btn.dataset.sem;
    document.querySelectorAll("#filtro-semaforo .btn-sem-filtro").forEach((b) => {
      b.classList.toggle("activa", b === btn);
    });
    pintarVendedores();
    aviso(`Filtro semáforo: ${btn.textContent.trim()}`);
  });

  $("filtro-vend-tabla")?.addEventListener("input", () => {
    pintarVendedores();
  });

  $("btn-reset-ws")?.addEventListener("click", () => {
    reiniciarEstadosWsHoy();
    aviso("Estados de WhatsApp reiniciados para hoy");
  });

  // ---------- GENERADOR DE IMAGEN / TARJETA VISUAL DE COBRANZA (CANVAS PNG) ----------
  async function generarImagenReporteCobranza(vendedorNom, listaFacturas, esSoloVencidas, opciones = {}) {
    const width = 840;
    const padding = 28;
    const rowHeight = 28;
    const headerHeight = 150;
    const totalRows = listaFacturas.length;
    const height = Math.max(380, headerHeight + (totalRows * rowHeight) + 90);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    // Fondo general blanco
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);

    // Cabecera superior Beval Blue (#1d1d1b)
    ctx.fillStyle = "#1d1d1b";
    ctx.fillRect(0, 0, width, 125);

    // Línea de acento verde Beval (#ccdb2a)
    ctx.fillStyle = "#ccdb2a";
    ctx.fillRect(0, 125, width, 5);

    // Título Principal
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 20px 'Inter', sans-serif, Arial";
    ctx.fillText((C.EMPRESA || "BEVAL").toUpperCase(), padding, 38);

    // Subtítulo según modo
    ctx.fillStyle = esSoloVencidas ? "#f87171" : "#a3b018";
    ctx.font = "bold 13px 'Inter', sans-serif, Arial";
    const subTit = opciones.subtitulo || (esSoloVencidas
      ? "REPORTE DE RETENCIONES DE IVA · SOLO FACTURAS VENCIDAS"
      : "ESTADO DE CUENTA DE RETENCIONES · CARTERA COMPLETA");
    ctx.fillText(subTit, padding, 62);

    // Datos del Asesor o Analista y Fecha
    ctx.fillStyle = "#e5e5e5";
    ctx.font = "13px 'Inter', sans-serif, Arial";
    const hoyStr = new Date().toLocaleDateString("es-VE", { year: "numeric", month: "short", day: "numeric" });
    const etiquetaRol = opciones.etiquetaRol || "Asesor Comercial";
    const zonaVal = opciones.zonaTxt || listaFacturas[0]?.zona || "";
    const zonaTxt = zonaVal ? `Zona: ${zonaVal}   |   ` : "";
    ctx.fillText(`${etiquetaRol}: ${vendedorNom}   |   ${zonaTxt}Fecha de Corte: ${hoyStr}`, padding, 88);
    ctx.fillText(`Total Facturas: ${totalRows} documento(s) en seguimiento`, padding, 108);

    // Cabecera de la tabla
    const tableY = 145;
    ctx.fillStyle = "#f4f4f4";
    ctx.fillRect(padding, tableY, width - (padding * 2), 30);

    ctx.fillStyle = "#2a2a2a";
    ctx.font = "bold 11px 'Inter', sans-serif, Arial";
    ctx.fillText("FACTURA", padding + 10, tableY + 19);
    ctx.fillText("CLIENTE / RAZÓN SOCIAL", padding + 95, tableY + 19);
    ctx.fillText("VENCE", padding + 460, tableY + 19);
    ctx.fillText("DÍAS", padding + 550, tableY + 19);
    ctx.fillText("ESTIMADO RET.", width - padding - 115, tableY + 19);

    // Filas de facturas
    let curY = tableY + 30;
    ctx.font = "11px 'Inter', sans-serif, Arial";

    for (let i = 0; i < totalRows; i++) {
      const f = listaFacturas[i];
      if (i % 2 === 1) {
        ctx.fillStyle = "#fafafa";
        ctx.fillRect(padding, curY, width - (padding * 2), rowHeight);
      }

      // Línea divisoria
      ctx.fillStyle = "#e5e5e5";
      ctx.fillRect(padding, curY + rowHeight - 1, width - (padding * 2), 1);

      // Factura
      ctx.fillStyle = "#171717";
      ctx.font = "bold 11px 'Inter', sans-serif, Arial";
      ctx.fillText(String(f.factura || ""), padding + 10, curY + 18);

      // Cliente (truncado suave si es muy largo)
      ctx.font = "11px 'Inter', sans-serif, Arial";
      ctx.fillStyle = "#404040";
      const nomCliente = (f.razon_social || f.codigo_cliente || "").substring(0, 48);
      ctx.fillText(nomCliente, padding + 95, curY + 18);

      // Vence
      ctx.fillStyle = "#6b6b6b";
      ctx.fillText(fecha(f.fecha_vence) || "—", padding + 460, curY + 18);

      // Días Vencida
      const dias = Number(f.dias_vencida) || 0;
      if (dias > 0) {
        ctx.fillStyle = "#dc2626";
        ctx.font = "bold 11px 'Inter', sans-serif, Arial";
        ctx.fillText(`${dias}d`, padding + 550, curY + 18);
      } else {
        ctx.fillStyle = "#16a34a";
        ctx.font = "11px 'Inter', sans-serif, Arial";
        ctx.fillText("Al día", padding + 550, curY + 18);
      }

      // Estimado
      ctx.fillStyle = "#15803d";
      ctx.font = "bold 11px 'Inter', sans-serif, Arial";
      const estTxt = `$${usd(obtenerMontoRetencionFactura(f))}`;
      ctx.fillText(estTxt, width - padding - 115, curY + 18);

      curY += rowHeight;
    }

    // Pie con totales y marca Beval
    curY += 12;
    ctx.fillStyle = "#1d1d1b";
    ctx.fillRect(padding, curY, width - (padding * 2), 44);

    const totalEstimado = listaFacturas.reduce((s, f) => s + obtenerMontoRetencionFactura(f), 0);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 12px 'Inter', sans-serif, Arial";
    ctx.fillText(`TOTAL: ${totalRows} FACTURAS`, padding + 16, curY + 27);

    ctx.fillStyle = "#ccdb2a";
    ctx.font = "bold 15px 'Inter', sans-serif, Arial";
    ctx.fillText(`ESTIMADO TOTAL: $${usd(totalEstimado)} USD`, width - padding - 310, curY + 27);

    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), "image/png");
    });
  }

  // ---------- MENSAJES & WHATSAPP ----------
  function resolverDestinoWhatsAppVendedor(v, listaFacturas = [], fallbackCod = "") {
    const nombreOrig = v?.nombre || fallbackCod || "Asesor Comercial";
    const zonaV = v?.zona || listaFacturas?.[0]?.zona || "";
    if (!v || v.activo !== false) {
      let tel = String(v?.telefono || "").trim();
      if (!tel && zonaV) {
        const zMatch = (C.VENDEDORES_DEFAULT || []).find((d) => String(d.zona || "").toUpperCase() === zonaV.toUpperCase() && d.activo !== false && d.telefono);
        if (zMatch) tel = zMatch.telefono;
      }
      return {
        esEgresado: false,
        puedeEnviar: true,
        telefono: tel,
        saludoAsesor: nombreOrig,
        destinatarioLabel: nombreOrig,
        notaEgreso: "",
        etiquetaCorta: "",
        motivoBloqueo: ""
      };
    }

    const destino = v.destinoEgreso || "analista";
    if (destino === "omitir") {
      return {
        esEgresado: true,
        puedeEnviar: false,
        telefono: "",
        saludoAsesor: nombreOrig,
        destinatarioLabel: `${nombreOrig} (Egresado)`,
        notaEgreso: `Asesor egresado (${nombreOrig}) marcado sin envío WhatsApp.`,
        etiquetaCorta: "EGRESADO · Omitido",
        motivoBloqueo: `${nombreOrig} ya no trabaja en la empresa y está configurado como Omitir envío.`
      };
    }

    if (destino === "reemplazo") {
      const telReemp = String(v.reemplazoTelefono || v.telefono || "").trim();
      const nomReemp = v.reemplazoNombre || "Asesor Asignado";
      const esVacSup = Boolean(v.esVacante || /vacante|supervisor/i.test(v.motivoEgreso || nomReemp));
      return {
        esEgresado: true,
        puedeEnviar: Boolean(telReemp),
        telefono: telReemp,
        saludoAsesor: nomReemp,
        destinatarioLabel: `${nomReemp} (${esVacSup ? "Zona" : "Reemplazo de"} ${nombreOrig})`,
        notaEgreso: esVacSup
          ? `Nota: La Zona ${zonaV || ""} figura actualmente como *VACANTE* (cartera de ${nombreOrig}); se remite a tu gestión como responsable.`
          : `Nota: Cartera de *${nombreOrig}* (egresado) asignada a tu gestión.`,
        etiquetaCorta: esVacSup ? `VACANTE → ${nomReemp}` : `EGRESADO → Reemplazo: ${nomReemp}`,
        motivoBloqueo: telReemp ? "" : `Sin teléfono configurado para ${nomReemp}.`
      };
    }

    const analistaNom = v.analistaAsignado || listaFacturas?.[0]?.analista || "";
    const telAna = (analistaNom ? obtenerTelefonoAnalista(analistaNom) : "") || String(v.telefono || "").trim();
    const labelAna = analistaNom ? `${analistaNom} (Analista de Zona)` : "Analista de Cobranzas";
    const esVac = Boolean(v.esVacante || /vacante/i.test(v.motivoEgreso || ""));
    return {
      esEgresado: true,
      puedeEnviar: true,
      telefono: telAna,
      saludoAsesor: labelAna,
      destinatarioLabel: `${analistaNom || "Analista"} (ex-asesor ${nombreOrig})`,
      notaEgreso: `Nota: El asesor *${nombreOrig}* egresó de la empresa; te corresponde el seguimiento de su Zona ${zonaV || "asignada"}.`,
      etiquetaCorta: `${esVac ? "VACANTE" : "EGRESADO"} → Analista: ${analistaNom || "Zona"}`,
      motivoBloqueo: ""
    };
  }

  function mensaje(cod, listaTotal, soloVencidas = false) {
    const zonaAsesor = listaTotal[0]?.zona || "";
    const v = buscarVendedor(cod, null, zonaAsesor);
    const dest = resolverDestinoWhatsAppVendedor(v, listaTotal, cod);
    const nombreAsesor = dest.saludoAsesor || v?.nombre || cod || "Asesor Comercial";
    const bloqueEgreso = dest.notaEgreso ? `\n_${dest.notaEgreso}_\n` : "";
    const empresa = (C.EMPRESA || "BEVAL").toUpperCase();
    const corp = (C.WHATSAPP_CORPORATIVO || "").trim();
    const firma = `\n\nAtentamente,\n*${empresa}* · Dpto. de Cobranzas${corp ? ` | ${corp}` : ""}`;

    if (soloVencidas) {
      // Filtrar estricto: ÚNICAMENTE facturas vencidas (dias_vencida > 0)
      const facturasVencidas = listaTotal.filter((f) => f.dias_vencida > 0);
      const cantVencidas = facturasVencidas.length;
      const totalEstimado = facturasVencidas.reduce((s, f) => s + obtenerMontoRetencionFactura(f), 0);

      // Detalle completo de vencidas con formato ejecutivo limpio
      const lineasDetalle = facturasVencidas.map((f) => {
        const diasV = Number(f.dias_vencida) || 0;
        return `• *Fact. ${f.factura}* | ${f.razon_social} | Est. Ret: *$${usd(obtenerMontoRetencionFactura(f))} USD* — Vencida (${diasV}d)`;
      });

      return `*${empresa}*\n` +
        `*RECORDATORIO DE RETENCIÓN DE IVA — FACTURAS VENCIDAS*\n\n` +
        `Estimado(a) *${nombreAsesor}*${zonaAsesor ? ` (Zona ${zonaAsesor})` : ""}:` +
        `${bloqueEgreso}\n` +
        `Reciba un cordial saludo. Presenta un total de *${cantVencidas} factura(s) vencida(s)* pendientes por entrega de comprobante de retención de IVA, por un monto estimado de *$${usd(totalEstimado)} USD*.\n\n` +
        `*DETALLE DE FACTURAS VENCIDAS (${cantVencidas}):*\n` +
        `${lineasDetalle.join("\n")}\n\n` +
        `Agradecemos gestionar los comprobantes con sus clientes a la brevedad posible.` +
        firma;
    } else {
      const cantFacturas = listaTotal.length;
      const totalEstimado = listaTotal.reduce((s, f) => s + obtenerMontoRetencionFactura(f), 0);
      const cantVencidasTotal = listaTotal.filter((f) => f.dias_vencida > 0).length;

      const lineasDetalle = listaTotal.map((f) => {
        const diasV = Number(f.dias_vencida) || 0;
        const estadoV = diasV > 0 ? ` — *Vencida (${diasV}d)*` : ` — Al día`;
        return `• *Fact. ${f.factura}* | ${f.razon_social} | Est. Ret: *$${usd(obtenerMontoRetencionFactura(f))} USD*${estadoV}`;
      });

      return `*${empresa}*\n` +
        `*ESTADO DE CUENTA DE RETENCIONES DE IVA — CARTERA COMPLETA*\n\n` +
        `Estimado(a) *${nombreAsesor}*${zonaAsesor ? ` (Zona ${zonaAsesor})` : ""}:` +
        `${bloqueEgreso}\n` +
        `Reciba un cordial saludo. Compartimos el resumen completo de su cartera de retenciones de IVA pendientes:\n` +
        `• Facturas pendientes: *${cantFacturas}*\n` +
        `• De las cuales vencidas: *${cantVencidasTotal}*\n` +
        `• Monto estimado retención: *$${usd(totalEstimado)} USD*\n\n` +
        `*DETALLE COMPLETO DE FACTURAS (${cantFacturas}):*\n` +
        `${lineasDetalle.join("\n")}\n\n` +
        `Agradecemos su oportuna gestión con cada cliente.` +
        firma;
    }
  }

  function marcarWsEnviado(cod) {
    const v = buscarVendedor(cod);
    const codIdent = v.codigo || cod;
    estado.wsEnviados.add(codIdent);
    estado.wsEnviados.add(cod);
    guardarWsEnviados(estado.wsEnviados);
    pintarVendedores();
  }

  async function copiarODescargarImagenCobranza(nombreVend, lista, soloVencidas, forzarDescarga = false) {
    let copiadaAlPortapapeles = false;
    let descargada = false;
    try {
      const blob = await generarImagenReporteCobranza(nombreVend, lista, soloVencidas);
      if (!blob) return { copiadaAlPortapapeles, descargada };

      if (!forzarDescarga && navigator.clipboard && window.ClipboardItem) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
          copiadaAlPortapapeles = true;
        } catch (eClip) {
          copiadaAlPortapapeles = false;
        }
      }

      if (forzarDescarga || !copiadaAlPortapapeles) {
        const nombreLimpio = (nombreVend || "Asesor").replace(/[^a-zA-Z0-9_-]/g, "_");
        const urlImg = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = urlImg;
        a.download = `Reporte_${nombreLimpio}_${soloVencidas ? "Vencidas" : "Todas"}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(urlImg), 25000);
        descargada = true;
      }
    } catch (errImg) {
      console.warn("Error al generar imagen de cobranza:", errImg);
    }
    return { copiadaAlPortapapeles, descargada };
  }

  // Envío individual de WhatsApp con mensaje limpio (respeta filtro/selección si se pasa listaPersonalizada)
  async function enviarWhatsAppVendedor(cod, soloVencidas = false, listaPersonalizada = null) {
    const baseVendedor = Array.isArray(listaPersonalizada)
      ? listaPersonalizada.filter((f) => f.estado === "SIN RETENCION")
      : obtenerFacturasActivas().filter((f) => {
          const nomVend = (f.vendedor || "").trim().toUpperCase();
          const objVend = buscarVendedor(nomVend);
          return (f.vendedor === cod || nomVend === cod.toUpperCase() || objVend?.codigo === cod) && f.estado === "SIN RETENCION";
        });

    const zonaV = baseVendedor[0]?.zona || "";
    const v = buscarVendedor(cod, null, zonaV);
    const lista = soloVencidas
      ? baseVendedor.filter((f) => Number(f.dias_vencida) > 0)
      : baseVendedor;

    if (lista.length === 0) {
      aviso(soloVencidas ? `${v.nombre || cod} no tiene facturas vencidas en este alcance` : `${v.nombre || cod} no tiene facturas pendientes en este alcance`);
      return;
    }

    const dest = resolverDestinoWhatsAppVendedor(v, lista, cod);
    if (!dest.puedeEnviar) {
      aviso(dest.motivoBloqueo || `${v.nombre || cod} es egresado y no se le enviarán mensajes.`);
      return;
    }

    const textoMsg = mensaje(cod, lista, soloVencidas);

    // 1. Copiar imagen al portapapeles (y solo descargar PNG si el navegador no soporta copiar imagen)
    const { copiadaAlPortapapeles } = await copiarODescargarImagenCobranza(dest.destinatarioLabel || v.nombre || cod, lista, soloVencidas, false);
    if (!copiadaAlPortapapeles) {
      try {
        await navigator.clipboard.writeText(textoMsg);
      } catch (err) {}
    }

    // 2. Enviar el mensaje completo con TODAS las facturas en la URL (respetando destino si es egresado)
    const tel = String(dest.telefono || "").replace(/\D/g, "");
    const url = construirUrlWhatsApp(tel, textoMsg);
    window.open(url, "_blank", "noopener");
    marcarWsEnviado(cod);

    if (tel) {
      aviso(copiadaAlPortapapeles
        ? `WhatsApp abierto para ${dest.destinatarioLabel} con las ${lista.length} facturas. Pega la imagen con Ctrl+V si deseas adjuntarla.`
        : `WhatsApp abierto para ${dest.destinatarioLabel} con las ${lista.length} facturas. Imagen descargada.`);
    } else {
      aviso(`WhatsApp abierto para elegir contacto de ${dest.destinatarioLabel} (${lista.length} facturas).`);
    }
  }

  // ---------- BARRA CONTEXTUAL DE ENVÍO RÁPIDO EN SIN RETENCIÓN ----------
  function obtenerContextoEnvioRapido() {
    const fVend = $("f-vendedor")?.value || "";
    const fAna = $("f-analista")?.value || "";
    const fZona = $("f-zona")?.value || "";

    const baseLista = (estado.seleccionadas && estado.seleccionadas.size > 0)
      ? estado.filtradas.filter((f) => estado.seleccionadas.has(f.factura))
      : estado.filtradas;

    const vendsUnicos = [...new Set(baseLista.map((f) => f.vendedor).filter(Boolean))];
    const anasUnicos = [...new Set(baseLista.map((f) => f.analista).filter(Boolean))];

    const vendObjetivo = fVend || (vendsUnicos.length === 1 && (fZona || fAna || $("f-buscar")?.value) ? vendsUnicos[0] : "");
    const anaObjetivo = fAna || (anasUnicos.length === 1 && fZona ? anasUnicos[0] : "");

    return { baseLista, vendObjetivo, anaObjetivo, fZona };
  }

  function actualizarBarraEnvioRapido() {
    const barra = $("barra-envio-rapido");
    if (!barra) return;
    if (!esAdmin()) {
      barra.hidden = true;
      return;
    }

    const { baseLista, vendObjetivo, anaObjetivo, fZona } = obtenerContextoEnvioRapido();
    if (!vendObjetivo && !anaObjetivo) {
      barra.hidden = true;
      barra.innerHTML = "";
      return;
    }

    const vencidasLista = baseLista.filter((f) => Number(f.dias_vencida) > 0);
    const totalCount = baseLista.length;
    const vencCount = vencidasLista.length;
    const esSelManual = estado.seleccionadas && estado.seleccionadas.size > 0;
    const partesInfo = [];
    const botones = [];

    if (vendObjetivo) {
      const vObj = buscarVendedor(vendObjetivo, null, fZona || baseLista[0]?.zona);
      const destObj = resolverDestinoWhatsAppVendedor(vObj, baseLista, vendObjetivo);
      const telTxt = destObj.telefono ? ` · ${esc(destObj.telefono)}` : "";
      const egresoTag = destObj.esEgresado ? ` <span class="badge-egresado ${destObj.puedeEnviar ? "derivado" : ""}" style="margin:0 4px;">${esc(destObj.etiquetaCorta)}</span>` : "";
      partesInfo.push(`<strong>${esc(vObj?.nombre || vendObjetivo)}</strong>${egresoTag}${telTxt}`);
      const disRapido = destObj.puedeEnviar ? "" : "disabled";
      botones.push(
        `<button type="button" class="btn btn-wa-pill btn-wa-vencidas" data-rapido-ws="vend-vencidas" ${vencCount === 0 || disRapido ? "disabled" : ""} title="Enviar por WhatsApp solo las facturas vencidas del filtro actual">Asesor · Vencidas (${ent(vencCount)})</button>`,
        `<button type="button" class="btn btn-wa-pill btn-wa-todas" data-rapido-ws="vend-todas" ${totalCount === 0 || disRapido ? "disabled" : ""} title="Enviar por WhatsApp las facturas visibles del filtro actual">Asesor · Todas (${ent(totalCount)})</button>`,
        `<button type="button" class="btn btn-sm" data-rapido-ws="vend-png" ${totalCount === 0 ? "disabled" : ""} title="Descargar imagen PNG de este listado">Imagen PNG</button>`
      );
    }

    if (anaObjetivo) {
      const telAna = obtenerTelefonoAnalista(anaObjetivo);
      const telAnaTxt = telAna ? ` · ${esc(telAna)}` : "";
      partesInfo.push(`Analista: <strong>${esc(anaObjetivo)}</strong>${telAnaTxt}`);
      botones.push(
        `<button type="button" class="btn btn-wa-pill btn-wa-vencidas" data-rapido-ws="ana-vencidas" ${vencCount === 0 ? "disabled" : ""} title="Enviar por WhatsApp solo vencidas de este alcance al analista">Analista · Vencidas (${ent(vencCount)})</button>`,
        `<button type="button" class="btn btn-wa-pill btn-wa-todas" data-rapido-ws="ana-todas" ${totalCount === 0 ? "disabled" : ""} title="Enviar por WhatsApp el listado filtrado al analista">Analista · Filtradas (${ent(totalCount)})</button>`
      );
    }

    const etiquetaAlcance = esSelManual
      ? `Selección manual (${ent(totalCount)})`
      : (fZona ? `Zona ${esc(fZona)} · ${ent(totalCount)} fact.` : `${ent(totalCount)} fact. filtradas`);

    const corp = (C.WHATSAPP_CORPORATIVO || "").trim();
    const corpTxt = corp ? ` · Emisor: ${esc(corp)}` : "";
    barra.innerHTML = `
      <div class="envio-rapido-info">
        <span class="envio-rapido-tag">Envío directo</span>
        <span>${partesInfo.join(" &bull; ")}</span>
        <span style="color: var(--tx-3);">(${etiquetaAlcance}${corpTxt})</span>
      </div>
      <div class="envio-rapido-acciones">
        ${botones.join("")}
        <button type="button" class="btn btn-sm" data-wa-canal="${estado.canalWa === "web_whatsapp" ? "wa_me" : "web_whatsapp"}" title="WhatsApp Web abre en tu navegador donde tienes la línea corporativa ${esc(corp)}">
          ${estado.canalWa === "web_whatsapp" ? "Vía: WhatsApp Web" : "Vía: wa.me"}
        </button>
      </div>`;
    barra.hidden = false;
    sincronizarBotonesCanalWa();
  }

  $("barra-envio-rapido")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-rapido-ws]");
    if (!btn) return;
    const accion = btn.dataset.rapidoWs;
    const { baseLista, vendObjetivo, anaObjetivo, fZona } = obtenerContextoEnvioRapido();

    if (accion === "vend-vencidas" && vendObjetivo) {
      await enviarWhatsAppVendedor(vendObjetivo, true, baseLista);
    } else if (accion === "vend-todas" && vendObjetivo) {
      await enviarWhatsAppVendedor(vendObjetivo, false, baseLista);
    } else if (accion === "vend-png" && vendObjetivo) {
      const vObj = buscarVendedor(vendObjetivo, null, fZona || baseLista[0]?.zona);
      const soloV = $("f-estado")?.value === "vencidas";
      await copiarODescargarImagenCobranza(vObj?.nombre || vendObjetivo, baseLista, soloV, true);
      aviso("Imagen PNG descargada");
    } else if (accion === "ana-vencidas" && anaObjetivo) {
      const soloVenc = baseLista.filter((f) => Number(f.dias_vencida) > 0);
      await enviarWhatsAppAnalista(anaObjetivo, soloVenc);
    } else if (accion === "ana-todas" && anaObjetivo) {
      await enviarWhatsAppAnalista(anaObjetivo, baseLista);
    }
  });

  // Delegación de clic para botones WhatsApp de cada fila
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-wa]");
    if (!b) return;
    const cod = b.dataset.wa;
    const modo = b.dataset.modo || "vencidas";
    const soloVencidas = modo === "vencidas";
    await enviarWhatsAppVendedor(cod, soloVencidas);
  });

  $("btn-mensaje")?.addEventListener("click", async () => {
    const listaBase = (estado.seleccionadas && estado.seleccionadas.size > 0)
      ? estado.filtradas.filter((f) => estado.seleccionadas.has(f.factura))
      : estado.filtradas;
    const fAna = $("f-analista")?.value || "";
    const fVend = $("f-vendedor")?.value || "";
    if (!fVend && fAna) {
      await navigator.clipboard.writeText(generarReporteAnalista(fAna, listaBase));
      aviso(`Reporte de ${fAna} copiado al portapapeles`);
      return;
    }
    const cod = fVend || (esAdmin() ? "" : estado.perfil?.codigo_vendedor);
    const soloVencidas = $("f-estado")?.value === "vencidas";
    await navigator.clipboard.writeText(mensaje(cod, listaBase, soloVencidas));
    aviso("Mensaje copiado al portapapeles");
  });

  // ---------- MENSAJERÍA MASIVA ----------
  const modalMasivo = $("modal-masivo");

  function abrirModalMasivo(tabInicial = "vendedores") {
    if (!esAdmin()) {
      aviso("Función exclusiva de administradores");
      return;
    }
    if (!modalMasivo) return;
    modalMasivo.hidden = false;
    sincronizarBotonesCanalWa();
    activarTabModal(tabInicial);
    actualizarModalMasivo();
  }

  function cerrarModalMasivo() {
    if (modalMasivo) modalMasivo.hidden = true;
  }

  $("btn-abrir-masivo")?.addEventListener("click", () => abrirModalMasivo("vendedores"));
  $("btn-masivo-vendedores")?.addEventListener("click", () => abrirModalMasivo("vendedores"));
  $("btn-cerrar-modal")?.addEventListener("click", cerrarModalMasivo);

  modalMasivo?.addEventListener("click", (e) => {
    if (e.target === modalMasivo) cerrarModalMasivo();
  });

  function activarTabModal(tab) {
    const btnV = $("mtab-vendedores"), btnA = $("mtab-analistas"), btnC = $("mtab-clientes");
    const pnlV = $("mpanel-vendedores"), pnlA = $("mpanel-analistas"), pnlC = $("mpanel-clientes");
    if (btnV) btnV.classList.toggle("activa", tab === "vendedores");
    if (btnA) btnA.classList.toggle("activa", tab === "analistas");
    if (btnC) btnC.classList.toggle("activa", tab === "clientes");
    if (pnlV) pnlV.hidden = tab !== "vendedores";
    if (pnlA) pnlA.hidden = tab !== "analistas";
    if (pnlC) pnlC.hidden = tab !== "clientes";
    if (tab === "analistas") {
      actualizarModalAnalistas();
    } else if (tab === "vendedores") {
      actualizarModalMasivo();
    }
  }

  $("mtab-vendedores")?.addEventListener("click", () => activarTabModal("vendedores"));
  $("mtab-analistas")?.addEventListener("click", () => activarTabModal("analistas"));
  $("mtab-clientes")?.addEventListener("click", () => activarTabModal("clientes"));

  // Selector de Modalidad en el Modal Masivo (Solo Vencidas vs Cartera Completa)
  $("btn-modo-vencidas")?.addEventListener("click", () => {
    estado.modoMasivo = "vencidas";
    $("btn-modo-vencidas")?.classList.add("activa");
    $("btn-modo-todas")?.classList.remove("activa");
    actualizarModalMasivo();
    aviso("Modo de envío masivo: Solo Facturas Vencidas");
  });

  $("btn-modo-todas")?.addEventListener("click", () => {
    estado.modoMasivo = "todas";
    $("btn-modo-todas")?.classList.add("activa");
    $("btn-modo-vencidas")?.classList.remove("activa");
    actualizarModalMasivo();
    aviso("Modo de envío masivo: Cartera Completa");
  });

  // Filtros rápidos dentro de la lista de vendedores de masivo
  $("filtro-masivo-vend")?.addEventListener("input", (e) => {
    estado.filtroMasivoVend = (e.target.value || "").trim().toLowerCase();
    actualizarModalMasivo();
  });

  $("btn-filtro-con-vencidas")?.addEventListener("click", () => {
    estado.filtroSoloVencidasMasivo = !estado.filtroSoloVencidasMasivo;
    $("btn-filtro-con-vencidas")?.classList.toggle("activa", estado.filtroSoloVencidasMasivo);
    actualizarModalMasivo();
  });

  $("btn-filtro-pendientes-ws")?.addEventListener("click", () => {
    estado.filtroSoloPendientesMasivo = !estado.filtroSoloPendientesMasivo;
    $("btn-filtro-pendientes-ws")?.classList.toggle("activa", estado.filtroSoloPendientesMasivo);
    actualizarModalMasivo();
  });

  function obtenerGruposMasivoFiltrados(listaGrupos) {
    const q = estado.filtroMasivoVend || "";
    return listaGrupos.filter((g) => {
      const v = buscarVendedor(g.cod, null, g.zona);
      const nom = (v?.nombre || g.cod).toLowerCase();
      const z = (g.zona || "").toLowerCase();
      if (q && !nom.includes(q) && !z.includes(q)) return false;
      if (estado.filtroSoloVencidasMasivo && g.r.vencidas <= 0) return false;
      const enviado = estado.wsEnviados.has(g.cod) || (v?.codigo && estado.wsEnviados.has(v.codigo));
      if (estado.filtroSoloPendientesMasivo && enviado) return false;
      return true;
    });
  }

  // Checkbox maestro: Marcar / Desmarcar todos los Asesores (respeta filtros visibles y no se auto-remarca al destildar)
  $("chk-todos-masivo-vend")?.addEventListener("change", (e) => {
    const checkTodos = e.target.checked;
    const sinRet = obtenerFacturasActivas().filter((f) => f.estado === "SIN RETENCION");
    const listaGrupos = grupos(sinRet);
    const listaFiltrada = obtenerGruposMasivoFiltrados(listaGrupos);
    const tieneFiltroModal = Boolean(estado.filtroMasivoVend || estado.filtroSoloVencidasMasivo || estado.filtroSoloPendientesMasivo);
    const objetivo = tieneFiltroModal ? listaFiltrada : listaGrupos;

    if (checkTodos) {
      estado._masivoVendDesmarcadoManual = false;
      objetivo.forEach((g) => estado.masivoVendedoresSel.add(g.cod));
    } else {
      estado._masivoVendDesmarcadoManual = true;
      if (tieneFiltroModal) {
        objetivo.forEach((g) => estado.masivoVendedoresSel.delete(g.cod));
      } else {
        estado.masivoVendedoresSel.clear();
      }
    }
    actualizarModalMasivo();
  });

  // Checkbox maestro: Marcar / Desmarcar todos los Analistas
  $("chk-todos-masivo-analistas")?.addEventListener("change", (e) => {
    const checkTodos = e.target.checked;
    const lista = obtenerResumenAnalistas();
    if (checkTodos) {
      estado._masivoAnalistasDesmarcadoManual = false;
      lista.forEach((a) => estado.masivoAnalistasSel.add(a.nombre));
    } else {
      estado._masivoAnalistasDesmarcadoManual = true;
      estado.masivoAnalistasSel.clear();
    }
    actualizarModalAnalistas();
  });

  // Renderizar y actualizar panel de vendedores masivo
  function actualizarModalMasivo() {
    const sinRet = obtenerFacturasActivas().filter((f) => f.estado === "SIN RETENCION");
    const esModoVencidas = estado.modoMasivo !== "todas";
    const listaGrupos = grupos(sinRet);
    const total = listaGrupos.length;
    const codsValidos = new Set(listaGrupos.map((g) => g.cod));
    for (const c of [...estado.masivoVendedoresSel]) {
      if (!codsValidos.has(c)) estado.masivoVendedoresSel.delete(c);
    }

    // Inicializar masivoVendedoresSel si es la primera vez que se abre (omitiendo egresados bloqueados)
    if (estado.masivoVendedoresSel.size === 0 && !estado._masivoVendDesmarcadoManual) {
      listaGrupos.forEach((g) => {
        const vTmp = buscarVendedor(g.cod, null, g.zona);
        const destTmp = resolverDestinoWhatsAppVendedor(vTmp, g.fs, g.cod);
        if (destTmp.puedeEnviar) estado.masivoVendedoresSel.add(g.cod);
      });
    }

    const tbody = $("tbody-masivo-vendedores");

    // Filtrar la lista que se muestra en la tabla
    const listaFiltrada = obtenerGruposMasivoFiltrados(listaGrupos);

    if (tbody) {
      tbody.innerHTML = listaFiltrada.map((g) => {
        const v = buscarVendedor(g.cod, null, g.zona);
        const destWs = resolverDestinoWhatsAppVendedor(v, g.fs, g.cod);
        const estaSel = estado.masivoVendedoresSel.has(g.cod);
        const enviado = estado.wsEnviados.has(g.cod) || (v?.codigo && estado.wsEnviados.has(v.codigo));
        const cantFact = esModoVencidas ? g.r.vencidas : g.r.facturas;
        const montoEst = esModoVencidas ? g.r.estimadoVencidas : g.r.estimado;
        const tel = destWs.telefono || "";
        const badgeEg = destWs.esEgresado
          ? `<div><span class="badge-egresado ${destWs.puedeEnviar ? "derivado" : ""}">${esc(destWs.etiquetaCorta)}</span></div>`
          : "";

        return `<tr class="${estaSel ? "" : "fila-desmarcada"}">
          <td style="text-align: center;">
            <input type="checkbox" class="chk-masivo-vend-item" data-cod="${esc(g.cod)}" ${estaSel ? "checked" : ""} style="accent-color: var(--lima-honda); cursor: pointer;" />
          </td>
          <td><span class="chip-zona-analista">${esc(g.zona || "—")}</span></td>
          <td style="font-weight: 700; color: var(--tx);">${esc(v?.nombre || g.cod)}${badgeEg}</td>
          <td class="num">${ent(cantFact)}</td>
          <td class="num celda-estimado">$${usd(montoEst)}</td>
          <td style="font-size: 11px; color: ${tel ? "var(--tx-2)" : "var(--aviso)"};">${destWs.esEgresado && !destWs.puedeEnviar ? "Omitido" : (tel ? esc(tel) : "Sin teléfono")}</td>
          <td style="text-align: center;">
            ${enviado ? `<span class="badge" style="background: rgba(16,185,129,0.15); color: #10b981; font-weight: 700; font-size: 11px;">✓ Enviado</span>` : `<span class="badge" style="background: var(--sup-hundida); color: var(--tx-3); font-size: 11px;">Pendiente</span>`}
          </td>
          <td style="text-align: center;">
            <button type="button" class="btn-mini-ws" data-masivo-enviar-cod="${esc(g.cod)}" ${destWs.puedeEnviar ? "" : "disabled"} title="${destWs.puedeEnviar ? "Enviar mensaje por WhatsApp a este asesor" : "Egresado sin envío"}">
              💬 Enviar
            </button>
          </td>
        </tr>`;
      }).join("") || `<tr><td colspan="8" style="text-align: center; padding: 20px;">No hay asesores comerciales que coincidan con el filtro.</td></tr>`;
    }

    // Actualizar contadores de selección (y estado exacto del checkbox maestro frente a la vista)
    const selCount = estado.masivoVendedoresSel.size;
    const visSelCount = listaFiltrada.filter((g) => estado.masivoVendedoresSel.has(g.cod)).length;
    if ($("txt-total-asesores-masivo")) $("txt-total-asesores-masivo").textContent = total;
    if ($("badge-sel-conteo-vend")) $("badge-sel-conteo-vend").textContent = `${selCount} seleccionados`;
    const chkMaster = $("chk-todos-masivo-vend");
    if (chkMaster) {
      chkMaster.checked = listaFiltrada.length > 0 && visSelCount === listaFiltrada.length;
      chkMaster.indeterminate = visSelCount > 0 && visSelCount < listaFiltrada.length;
    }

    // Progreso general de envíos
    const enviados = listaGrupos.filter((g) => {
      const v = buscarVendedor(g.cod, null, g.zona);
      return estado.wsEnviados.has(g.cod) || (v?.codigo && estado.wsEnviados.has(v.codigo));
    }).length;
    const pct = total > 0 ? Math.round((enviados / total) * 100) : 0;

    const progTxt = $("masivo-progreso-txt");
    const progBar = $("masivo-progreso-bar");
    if (progTxt) progTxt.textContent = `${enviados} de ${total} asesores (${pct}%)`;
    if (progBar) progBar.style.width = `${pct}%`;

    // Próximo asesor en cola: debe estar SELECCIONADO, habilitado para envío y no enviado hoy
    const proximo = listaGrupos.find((g) => {
      if (!estado.masivoVendedoresSel.has(g.cod)) return false;
      const v = buscarVendedor(g.cod, null, g.zona);
      const destWs = resolverDestinoWhatsAppVendedor(v, g.fs, g.cod);
      if (!destWs.puedeEnviar) return false;
      return !estado.wsEnviados.has(g.cod) && (!v?.codigo || !estado.wsEnviados.has(v.codigo));
    });

    const btnSiguiente = $("btn-enviar-siguiente");
    if (proximo) {
      const v = buscarVendedor(proximo.cod, null, proximo.zona);
      const destWs = resolverDestinoWhatsAppVendedor(v, proximo.fs, proximo.cod);
      const tel = destWs.telefono;
      const cantFact = esModoVencidas ? proximo.r.vencidas : proximo.r.facturas;
      const montoEst = esModoVencidas ? proximo.r.estimadoVencidas : proximo.r.estimado;
      const modoLabel = esModoVencidas ? "vencidas" : "totales";

      $("masivo-proximo-nombre").textContent = destWs.destinatarioLabel || v.nombre || proximo.cod;
      $("masivo-proximo-detalles").textContent = `Zona ${proximo.zona || "—"} · ${ent(cantFact)} facturas ${modoLabel} · $${usd(montoEst)} USD ${tel ? `· ${tel}` : "· ℹ️ Se abrirá WhatsApp para seleccionar contacto"}`;
      if (btnSiguiente) {
        btnSiguiente.disabled = false;
        btnSiguiente.dataset.codProximo = proximo.cod;
        btnSiguiente.innerHTML = tel
          ? `<span>▶ Enviar a WhatsApp de ${esc(destWs.destinatarioLabel || v.nombre || proximo.cod)} (${cantFact} ${modoLabel})</span>`
          : `<span>▶ Abrir WhatsApp para ${esc(destWs.destinatarioLabel || v.nombre || proximo.cod)} (${cantFact} ${modoLabel})</span>`;
      }
    } else {
      if (selCount === 0) {
        $("masivo-proximo-nombre").textContent = "No hay asesores seleccionados";
        $("masivo-proximo-detalles").textContent = "Marca la casilla de los asesores a los que deseas enviar recordatorios de cobranza.";
      } else {
        $("masivo-proximo-nombre").textContent = "¡Todos los asesores seleccionados han sido contactados hoy!";
        $("masivo-proximo-detalles").textContent = "Puedes reiniciar los estados en cualquier momento si deseas enviar nuevamente.";
      }
      if (btnSiguiente) {
        btnSiguiente.disabled = true;
        btnSiguiente.innerHTML = "<span>Sin envíos pendientes</span>";
        delete btnSiguiente.dataset.codProximo;
      }
    }
    actualizarContadorSeleccionados();
  }

  // Delegación de eventos para checkboxes y envíos individuales en la tabla de masivo vendedores
  $("tbody-masivo-vendedores")?.addEventListener("change", (e) => {
    const chk = e.target.closest(".chk-masivo-vend-item");
    if (!chk) return;
    const cod = chk.dataset.cod;
    if (chk.checked) {
      estado.masivoVendedoresSel.add(cod);
    } else {
      estado.masivoVendedoresSel.delete(cod);
      estado._masivoVendDesmarcadoManual = true;
    }
    actualizarModalMasivo();
  });

  $("tbody-masivo-vendedores")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-masivo-enviar-cod]");
    if (!btn) return;
    const cod = btn.dataset.masivoEnviarCod;
    const esModoVencidas = estado.modoMasivo !== "todas";
    await enviarWhatsAppVendedor(cod, esModoVencidas);
    actualizarModalMasivo();
  });

  // Renderizar y actualizar panel de analistas masivo
  function actualizarModalAnalistas() {
    const lista = obtenerResumenAnalistas();
    const total = lista.length;

    // Inicializar selección si está vacía
    if (estado.masivoAnalistasSel.size === 0 && !estado._masivoAnalistasDesmarcadoManual) {
      lista.forEach((a) => estado.masivoAnalistasSel.add(a.nombre));
    }

    const tbody = $("tbody-masivo-analistas");
    if (tbody) {
      tbody.innerHTML = lista.map((a) => {
        const estaSel = estado.masivoAnalistasSel.has(a.nombre);
        const chipsZonasHtml = `<div class="chips-zonas-wrap">${a.zonas.map((z) => `<span class="chip-zona-analista">${esc(z)}</span>`).join("")}</div>`;
        const telHtml = a.telefono
          ? `<span style="font-size: 11px; font-weight: 600;">${esc(a.telefono)}</span>`
          : `<button type="button" class="btn-tel-editable" data-editar-tel-modal="${esc(a.nombre)}" style="color: var(--aviso);">+ Asignar Tel</button>`;

        return `<tr class="${estaSel ? "" : "fila-desmarcada"}">
          <td style="text-align: center;">
            <input type="checkbox" class="chk-masivo-analista-item" data-nom="${esc(a.nombre)}" ${estaSel ? "checked" : ""} style="accent-color: var(--lima-honda); cursor: pointer;" />
          </td>
          <td style="font-weight: 800; color: var(--tx);">
            ${esc(a.nombre)}
            <div style="font-size: 11px; font-weight: normal; color: var(--tx-3);">${a.zonas.length} zonas asignadas</div>
          </td>
          <td>${chipsZonasHtml}</td>
          <td class="num">${ent(a.facturasSinRet)}</td>
          <td class="num">${a.vencidasSinRet > 0 ? `<span class="vencida">${ent(a.vencidasSinRet)}</span>` : "0"}</td>
          <td class="num celda-estimado">$${usd(a.estimadoSinRet)}</td>
          <td style="text-align: center;">${telHtml}</td>
          <td style="text-align: center;">
            <div style="display: inline-flex; gap: 4px;">
              <button type="button" class="btn-mini-ws" data-masivo-enviar-analista="${esc(a.nombre)}" title="Enviar reporte por WhatsApp">
                💬 WS
              </button>
              <button type="button" class="btn-mini-copy" data-masivo-copiar-analista="${esc(a.nombre)}" title="Copiar reporte al portapapeles">
                📋
              </button>
            </div>
          </td>
        </tr>`;
      }).join("") || `<tr><td colspan="8" style="text-align: center; padding: 20px;">No hay analistas registrados.</td></tr>`;
    }

    // Actualizar contadores de selección
    const selCount = estado.masivoAnalistasSel.size;
    if ($("txt-total-analistas-masivo")) $("txt-total-analistas-masivo").textContent = total;
    if ($("badge-sel-conteo-analistas")) $("badge-sel-conteo-analistas").textContent = `${selCount} seleccionados`;
    const chkMaster = $("chk-todos-masivo-analistas");
    if (chkMaster) {
      chkMaster.checked = total > 0 && selCount === total;
      chkMaster.indeterminate = selCount > 0 && selCount < total;
    }

    // Próximo analista en cola: debe estar SELECCIONADO y no haber sido enviado hoy
    const proximo = lista.find((a) => {
      return estado.masivoAnalistasSel.has(a.nombre) && !a.enviadoHoy;
    });

    const btnSiguiente = $("btn-enviar-siguiente-analista");
    if (proximo) {
      $("masivo-proximo-analista-nombre").textContent = proximo.nombre;
      $("masivo-proximo-analista-detalles").textContent = `${proximo.zonas.length} zonas asignadas · ${ent(proximo.facturasSinRet)} facturas pendientes · $${usd(proximo.estimadoSinRet)} USD ${proximo.telefono ? `· ${proximo.telefono}` : "· ℹ️ Se abrirá WhatsApp para seleccionar contacto"}`;
      if (btnSiguiente) {
        btnSiguiente.disabled = false;
        btnSiguiente.dataset.analistaProximo = proximo.nombre;
        btnSiguiente.innerHTML = proximo.telefono
          ? `<span>▶ Enviar reporte por WhatsApp a ${esc(proximo.nombre)}</span>`
          : `<span>▶ Abrir WhatsApp con reporte de ${esc(proximo.nombre)}</span>`;
      }
    } else {
      if (selCount === 0) {
        $("masivo-proximo-analista-nombre").textContent = "No hay analistas seleccionados";
        $("masivo-proximo-analista-detalles").textContent = "Marca las casillas de los analistas que deseas notificar.";
      } else {
        $("masivo-proximo-analista-nombre").textContent = "¡Todos los analistas seleccionados han sido notificados hoy!";
        $("masivo-proximo-analista-detalles").textContent = "Puedes enviar de nuevo o copiar los reportes individuales en cualquier momento.";
      }
      if (btnSiguiente) {
        btnSiguiente.disabled = true;
        btnSiguiente.innerHTML = "<span>Todo enviado por hoy</span>";
        delete btnSiguiente.dataset.analistaProximo;
      }
    }
  }

  // Delegación de eventos para la tabla de analistas en el modal masivo
  $("tbody-masivo-analistas")?.addEventListener("change", (e) => {
    const chk = e.target.closest(".chk-masivo-analista-item");
    if (!chk) return;
    const nom = chk.dataset.nom;
    if (chk.checked) {
      estado.masivoAnalistasSel.add(nom);
    } else {
      estado.masivoAnalistasSel.delete(nom);
      estado._masivoAnalistasDesmarcadoManual = true;
    }
    actualizarModalAnalistas();
  });

  $("tbody-masivo-analistas")?.addEventListener("click", async (e) => {
    const btnWs = e.target.closest("[data-masivo-enviar-analista]");
    if (btnWs) {
      const nom = btnWs.dataset.masivoEnviarAnalista;
      await enviarWhatsAppAnalista(nom);
      return;
    }
    const btnCopy = e.target.closest("[data-masivo-copiar-analista]");
    if (btnCopy) {
      const nom = btnCopy.dataset.masivoCopiarAnalista;
      const texto = generarReporteAnalista(nom);
      await navigator.clipboard.writeText(texto);
      aviso(`Reporte de ${nom} copiado al portapapeles`);
      return;
    }
    const btnTel = e.target.closest("[data-editar-tel-modal]");
    if (btnTel) {
      const nom = btnTel.dataset.editarTelModal;
      const tels = cargarTelefonosAnalistas();
      const actual = tels[nom.toUpperCase()] || "";
      const nuevo = prompt(`Ingresa o edita el número de WhatsApp para el analista:\n\n${nom}\n\nEjemplo: 04141234567 o 584141234567\n(Deja en blanco para borrar):`, actual);
      if (nuevo === null) return;
      const limpio = nuevo.trim();
      guardarTelefonoAnalista(nom, limpio);
      actualizarModalAnalistas();
      renderizarVistaAnalistas();
      aviso(limpio ? `Teléfono guardado para ${nom}: ${limpio}` : `Teléfono eliminado para ${nom}`);
      return;
    }
  });

  // Botón Siguiente Asesor
  $("btn-enviar-siguiente")?.addEventListener("click", async () => {
    const cod = $("btn-enviar-siguiente")?.dataset.codProximo;
    if (!cod) return;
    const esModoVencidas = estado.modoMasivo !== "todas";
    await enviarWhatsAppVendedor(cod, esModoVencidas);
    actualizarModalMasivo();
  });

  // Botón Siguiente Analista
  $("btn-enviar-siguiente-analista")?.addEventListener("click", async () => {
    const nom = $("btn-enviar-siguiente-analista")?.dataset.analistaProximo;
    if (!nom) return;
    await enviarWhatsAppAnalista(nom);
  });

  function estaVendorEnviadoHoy(cod, vObj) {
    if (!estado.wsEnviados) return false;
    if (estado.wsEnviados.has(cod)) return true;
    if (vObj?.codigo && estado.wsEnviados.has(vObj.codigo)) return true;
    const norm = normalizarTexto(vObj?.nombre || cod);
    for (const k of estado.wsEnviados) {
      if (normalizarTexto(k) === norm) return true;
    }
    return false;
  }

  function construirCatalogoColaBot(tipo = "asesores", modo = "vencidas") {
    const esModoVencidas = modo !== "todas";
    if (tipo === "analistas") {
      const sinRet = obtenerFacturasActivas().filter((f) => f.estado === "SIN RETENCION");
      return obtenerResumenAnalistas().map((a) => {
        const telWa = normalizarTelefonoWs(a.telefono);
        const cantFact = a.facturasSinRet;
        let motivoOmitido = "";
        if (!telWa) motivoOmitido = "Sin teléfono";
        else if (cantFact <= 0) motivoOmitido = "0 facturas pendientes";
        const enviadoHoy = estado.wsAnalistasEnviados?.has(a.nombre) || false;
        const aNorm = normalizarTexto(a.nombre);
        const facturasAnalista = sinRet
          .filter((f) => normalizarTexto(f.analista || "") === aNorm)
          .sort((x, y) => (Number(y.dias_vencida) || 0) - (Number(x.dias_vencida) || 0));
        return {
          id: a.nombre,
          zona: a.zonas.join(", ") || "—",
          destinatario: a.nombre,
          etiqueta_egreso: "",
          es_egresado: false,
          rol: "Analista de Cobranzas",
          telefono_raw: a.telefono || "",
          telefono_wa: telWa,
          cant_facturas: cantFact,
          facturas_lista: facturasAnalista,
          enviado_hoy: enviadoHoy,
          valido: !motivoOmitido,
          motivo_omitido: motivoOmitido,
          mensaje: cantFact > 0 ? generarReporteAnalista(a.nombre) : "",
        };
      });
    }

    const sinRet = obtenerFacturasActivas().filter((f) => f.estado === "SIN RETENCION");
    return grupos(sinRet).map(({ cod, fs, zona }) => {
      const facturasEnvio = (esModoVencidas ? fs.filter((f) => Number(f.dias_vencida) > 0) : fs)
        .slice()
        .sort((x, y) => (Number(y.dias_vencida) || 0) - (Number(x.dias_vencida) || 0));
      const v = buscarVendedor(cod, null, zona);
      const dest = resolverDestinoWhatsAppVendedor(v, facturasEnvio, cod);
      const telWa = dest.puedeEnviar ? normalizarTelefonoWs(dest.telefono) : "";
      let motivoOmitido = "";
      if (facturasEnvio.length === 0) motivoOmitido = "0 facturas en alcance";
      else if (!dest.puedeEnviar) motivoOmitido = dest.motivoBloqueo || "Egresado omitido";
      else if (!telWa) motivoOmitido = "Sin teléfono";
      const enviadoHoy = estaVendorEnviadoHoy(cod, v);

      return {
        id: cod,
        zona: zona || v.zona || "—",
        destinatario: dest.destinatarioLabel || v.nombre || cod,
        etiqueta_egreso: dest.esEgresado ? dest.etiquetaCorta : "",
        es_egresado: Boolean(dest.esEgresado),
        rol: dest.esEgresado ? "Reasignado por egreso" : "Asesor Comercial",
        telefono_raw: dest.telefono || "",
        telefono_wa: telWa,
        cant_facturas: facturasEnvio.length,
        facturas_lista: facturasEnvio,
        enviado_hoy: enviadoHoy,
        valido: !motivoOmitido,
        motivo_omitido: motivoOmitido,
        mensaje: facturasEnvio.length > 0 ? mensaje(cod, facturasEnvio, esModoVencidas) : "",
      };
    });
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ""));
      fr.onerror = () => reject(fr.error || new Error("Error leyendo blob PNG"));
      fr.readAsDataURL(blob);
    });
  }

  async function prepararEnviosBot(itemsValidos, tipo = "asesores", modo = "vencidas", incluirImagen = true) {
    const esModoVencidas = modo !== "todas";
    const out = [];
    for (const it of itemsValidos) {
      let imagenB64 = "";
      if (incluirImagen && Array.isArray(it.facturas_lista) && it.facturas_lista.length > 0) {
        try {
          const ops = tipo === "analistas"
            ? {
                etiquetaRol: "Analista de Cobranzas",
                zonaTxt: it.zona,
                subtitulo: "REPORTE CONSOLIDADO DE RETENCIONES PENDIENTES POR ZONA",
              }
            : {};
          const blob = await generarImagenReporteCobranza(it.destinatario, it.facturas_lista, esModoVencidas, ops);
          if (blob) imagenB64 = await blobToDataUrl(blob);
        } catch (errImg) {
          console.warn("No se pudo generar PNG para", it.destinatario, errImg);
        }
      }
      out.push({
        id: it.id,
        zona: it.zona,
        destinatario: it.destinatario,
        rol: it.rol,
        es_egresado: it.es_egresado,
        telefono_raw: it.telefono_raw,
        telefono_wa: it.telefono_wa,
        mensaje: it.mensaje,
        imagen_b64: imagenB64,
      });
    }
    return out;
  }

  async function descargarPayloadColaBot(itemsValidos, tipo = "asesores", modo = "vencidas", omitidos = [], incluirImagen = false) {
    if (!itemsValidos || itemsValidos.length === 0) {
      aviso("No hay envíos válidos con teléfono para exportar al Bot .BAT");
      return;
    }
    const envios = await prepararEnviosBot(itemsValidos, tipo, modo, incluirImagen);
    const payload = {
      generado_en: new Date().toISOString(),
      empresa: (C.EMPRESA || "BEVAL").toUpperCase(),
      emisor_corporativo: (C.WHATSAPP_CORPORATIVO || "").trim(),
      tipo,
      modo: tipo === "analistas" ? "consolidado" : (modo !== "todas" ? "vencidas" : "todas"),
      incluye_imagen: Boolean(incluirImagen),
      total: envios.length,
      omitidos,
      envios,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cola_whatsapp_beval_${tipo}_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 15000);

    const extra = omitidos.length > 0 ? ` (${omitidos.length} omitidos sin teléfono o egresados)` : "";
    aviso(`Cola del Bot .BAT exportada: ${itemsValidos.length} envíos listos${extra}`);
  }

  function exportarColaBotWhatsApp(tipo = "asesores") {
    const modo = tipo === "analistas" ? "consolidado" : (estado.modoMasivo !== "todas" ? "vencidas" : "todas");
    const selSet = tipo === "analistas" ? estado.masivoAnalistasSel : estado.masivoVendedoresSel;
    if (!selSet || selSet.size === 0) {
      aviso(tipo === "analistas" ? "No hay analistas de cobranza seleccionados" : "No hay asesores comerciales seleccionados");
      return;
    }
    const todos = construirCatalogoColaBot(tipo, modo).filter((it) => selSet.has(it.id));
    const validos = todos.filter((it) => it.valido);
    const omitidos = todos.filter((it) => !it.valido).map((it) => `${it.destinatario} (${it.motivo_omitido})`);
    descargarPayloadColaBot(validos, tipo, modo, omitidos, true);
  }

  $("btn-exportar-cola-bot-vend")?.addEventListener("click", () => exportarColaBotWhatsApp("asesores"));
  $("btn-exportar-cola-bot-analistas")?.addEventListener("click", () => exportarColaBotWhatsApp("analistas"));

  // Botón: Copiar todos los mensajes de asesores seleccionados
  $("btn-copiar-todos-ws")?.addEventListener("click", async () => {
    const sinRet = obtenerFacturasActivas().filter((f) => f.estado === "SIN RETENCION");
    const esModoVencidas = estado.modoMasivo !== "todas";
    const listaGrupos = grupos(sinRet).filter((g) => estado.masivoVendedoresSel.has(g.cod));

    if (listaGrupos.length === 0) {
      aviso("No hay asesores comerciales seleccionados");
      return;
    }

    const separador = "\n" + "=".repeat(45) + "\n\n";
    const textoCompleto = listaGrupos.map(({ cod, fs }) => mensaje(cod, fs, esModoVencidas)).join(separador);
    await navigator.clipboard.writeText(textoCompleto);
    aviso(`Se han copiado ${listaGrupos.length} mensajes de asesores seleccionados (${esModoVencidas ? "Solo Vencidas" : "Cartera Completa"}) al portapapeles`);
  });

  // Botón: Copiar reportes de analistas seleccionados
  $("btn-copiar-reportes-analistas-sel")?.addEventListener("click", async () => {
    const lista = obtenerResumenAnalistas().filter((a) => estado.masivoAnalistasSel.has(a.nombre));
    if (lista.length === 0) {
      aviso("No hay analistas de cobranza seleccionados");
      return;
    }
    const separador = "\n" + "=".repeat(45) + "\n\n";
    const textoCompleto = lista.map((a) => generarReporteAnalista(a.nombre)).join(separador);
    await navigator.clipboard.writeText(textoCompleto);
    aviso(`Se han copiado los reportes de los ${lista.length} analistas seleccionados al portapapeles`);
  });

  // Botón: Copiar Macro-Reporte General de Analistas desde el Modal
  $("btn-copiar-macro-analistas-modal")?.addEventListener("click", async () => {
    const texto = generarMacroReporteAnalistas();
    await navigator.clipboard.writeText(texto);
    aviso("Macro-Reporte Gerencial copiado al portapapeles");
  });

  // Reiniciar estados de WhatsApp hoy desde el modal
  $("btn-reset-ws-modal")?.addEventListener("click", () => {
    reiniciarEstadosWsHoy();
    aviso("Estados de WhatsApp reiniciados para hoy");
  });

  $("btn-copiar-clientes-sel")?.addEventListener("click", async () => {
    if (estado.seleccionadas.size === 0) {
      aviso("Primero marca al menos una factura en la tabla");
      return;
    }
    const listaSel = obtenerFacturasActivas().filter((f) => estado.seleccionadas.has(f.factura));
    const lineas = listaSel.map((f) => `• Factura: ${f.factura} | Cliente: ${f.razon_social} | Estimado Ret. 75%: $${usd(f.monto_estimado)} USD | Vence: ${fecha(f.fecha_vence)}`);
    const texto = `*RECORDATORIO DE FACTURAS PENDIENTES DE RETENCIÓN DE IVA*\n\n` + lineas.join("\n") + `\n\nTotal estimado: $${usd(listaSel.reduce((s, f) => s + (Number(f.monto_estimado) || 0), 0))} USD`;
    await navigator.clipboard.writeText(texto);
    aviso(`Mensaje copiado con ${listaSel.length} facturas`);
  });

  // ---------- CSV EXPORT (SIN RETENCIÓN) ----------
  $("btn-csv")?.addEventListener("click", () => {
    const colsExp = [];
    COLUMNAS.filter((c) => c.campo !== "sel").forEach((c) => {
      if (c.campo === "fecha_emision") {
        colsExp.push({ campo: "fecha_emision", titulo: "Fecha Emisión" });
        colsExp.push({ campo: "fecha_vence", titulo: "Fecha Vencimiento" });
      } else {
        colsExp.push(c);
      }
    });
    const cab = colsExp.map((c) => c.titulo);
    const filas = estado.filtradas.map((f) => colsExp.map((c) => {
      let val = f[c.campo];
      if (c.campo === "fecha_emision" || c.campo === "fecha_vence") val = fecha(val);
      if (c.campo === "monto_dolar" || c.campo === "monto_estimado") val = (Number(val) || 0).toFixed(2).replace(".", ",");
      if (c.campo === "cliente_consolidado") val = `${f.razon_social || ""} (${f.codigo_cliente || ""})`;
      return `"${String(val ?? "").replace(/"/g, '""')}"`;
    }).join(";"));

    const blob = new Blob(["\uFEFF" + [cab.join(";"), ...filas].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `facturas_sin_retencion_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  });

  // ---------- PAPELERA INTERNA (RENDER Y ACCIONES) ----------
  function pintarPapelera() {
    actualizarBadgePapelera();
    const tbody = $("tabla-papelera")?.querySelector("tbody");
    const todasPapelera = obtenerFacturasPapelera();
    const q = ($("filtro-papelera")?.value || "").trim().toLowerCase();
    const filtradasPap = todasPapelera.filter((f) => {
      if (!q) return true;
      return [f.factura, f.razon_social, f.codigo_cliente, f.vendedor, f.analista, f.zona]
        .some((x) => String(x || "").toLowerCase().includes(q));
    });

    const idsEnPapelera = new Set(todasPapelera.map((f) => String(f.factura).trim()));
    for (const id of [...estado.seleccionadasPapelera]) {
      if (!idsEnPapelera.has(id)) estado.seleccionadasPapelera.delete(id);
    }

    if ($("conteo-papelera")) {
      $("conteo-papelera").textContent = `${ent(todasPapelera.length)} factura(s) en papelera`;
    }

    const selCount = estado.seleccionadasPapelera.size;
    const btnRestSel = $("btn-restaurar-sel-papelera");
    if (btnRestSel) btnRestSel.hidden = selCount === 0;
    if ($("count-papelera-sel")) $("count-papelera-sel").textContent = ent(selCount);
    const btnVaciar = $("btn-vaciar-papelera");
    if (btnVaciar) btnVaciar.hidden = todasPapelera.length === 0;

    const thCheckPap = $("th-check-papelera");
    if (thCheckPap) {
      const visSel = filtradasPap.filter((f) => estado.seleccionadasPapelera.has(String(f.factura).trim())).length;
      thCheckPap.checked = filtradasPap.length > 0 && visSel === filtradasPap.length;
      thCheckPap.indeterminate = visSel > 0 && visSel < filtradasPap.length;
    }

    if (!tbody) return;
    tbody.innerHTML = filtradasPap.map((f) => {
      const facId = String(f.factura || "").trim();
      const checked = estado.seleccionadasPapelera.has(facId);
      const origenLabel = f.estado === "RETENCION CARGADA NO APLICADA" ? "Por procesar" : "Sin retención";
      return `<tr data-fac-papelera="${esc(facId)}">
        <td style="width: 34px; text-align: center;">
          <input type="checkbox" class="chk-papelera" data-factura="${esc(facId)}" ${checked ? "checked" : ""}>
        </td>
        <td style="width: 105px;"><strong>#${esc(facId)}</strong></td>
        <td class="celda-fecha" style="width: 94px;">${fecha(f.fecha_vence)}</td>
        <td>
          <strong>${esc(f.razon_social || "Sin nombre")}</strong><br>
          <small style="color: var(--suave);">${esc(f.codigo_cliente || "")}</small>
        </td>
        <td style="width: 125px; font-size: 11.5px;">${esc(f.analista)}</td>
        <td style="width: 135px; font-size: 11.5px;">${esc(f.vendedor)}</td>
        <td style="width: 60px; text-align: center;">${esc(f.zona)}</td>
        <td style="width: 130px; font-size: 11.5px;">${origenLabel}</td>
        <td class="num celda-estimado" style="width: 92px;">$${usd(obtenerMontoRetencionFactura(f))}</td>
        <td style="width: 115px; text-align: center;">
          <button type="button" class="btn btn-sm btn-secundario" data-restaurar-papelera="${esc(facId)}">Restaurar</button>
        </td>
      </tr>`;
    }).join("") || `<tr><td colspan="10" style="text-align: center; padding: 32px; color: var(--suave);">
      ${todasPapelera.length === 0 ? "La papelera está vacía. Puedes apartar facturas con el ícono de papelera al inicio de cada fila." : "No hay facturas en papelera que coincidan con la búsqueda."}
    </td></tr>`;
  }

  $("filtro-papelera")?.addEventListener("input", pintarPapelera);
  $("th-check-papelera")?.addEventListener("change", (e) => {
    const marcar = e.target.checked;
    const q = ($("filtro-papelera")?.value || "").trim().toLowerCase();
    obtenerFacturasPapelera().forEach((f) => {
      const match = !q || [f.factura, f.razon_social, f.codigo_cliente, f.vendedor, f.analista, f.zona]
        .some((x) => String(x || "").toLowerCase().includes(q));
      if (!match) return;
      const facId = String(f.factura || "").trim();
      if (marcar) estado.seleccionadasPapelera.add(facId);
      else estado.seleccionadasPapelera.delete(facId);
    });
    pintarPapelera();
  });
  $("tabla-papelera")?.addEventListener("change", (e) => {
    if (e.target.classList.contains("chk-papelera")) {
      const fac = String(e.target.dataset.factura || "").trim();
      if (e.target.checked) estado.seleccionadasPapelera.add(fac);
      else estado.seleccionadasPapelera.delete(fac);
      pintarPapelera();
    }
  });
  $("btn-papelera-accion")?.addEventListener("click", () => {
    moverAFacturasPapelera([...estado.seleccionadas]);
  });
  $("btn-papelera-accion-proc")?.addEventListener("click", () => {
    moverAFacturasPapelera([...estado.seleccionadasProc]);
  });
  $("btn-restaurar-sel-papelera")?.addEventListener("click", () => {
    restaurarDesdePapelera([...estado.seleccionadasPapelera]);
  });
  $("btn-vaciar-papelera")?.addEventListener("click", () => {
    const todas = obtenerFacturasPapelera().map((f) => f.factura);
    if (todas.length === 0) return;
    if (confirm(`¿Restaurar las ${todas.length} factura(s) de la papelera al sistema?`)) {
      restaurarDesdePapelera(todas);
    }
  });
  document.addEventListener("click", (e) => {
    const btnMover = e.target.closest("[data-mover-papelera]");
    if (btnMover) {
      e.stopPropagation();
      e.preventDefault();
      moverAFacturasPapelera(btnMover.dataset.moverPapelera);
      return;
    }
    const btnRest = e.target.closest("[data-restaurar-papelera]");
    if (btnRest) {
      e.stopPropagation();
      e.preventDefault();
      restaurarDesdePapelera(btnRest.dataset.restaurarPapelera);
    }
  });

  // ---------- NAVEGACIÓN ENTRE PESTAÑAS ----------
  $("pestanas")?.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tab]");
    if (!b) return;
    const tab = b.dataset.tab;
    if ((tab === "vendedores" || tab === "papelera" || tab === "calculadora") && !esAdmin()) return;
    estado.tabActiva = tab;
    document.querySelectorAll("#pestanas button").forEach((x) => x.classList.toggle("activa", x === b));
    document.querySelectorAll(".tab").forEach((t) => (t.hidden = t.id !== "tab-" + tab));

    const esCalc = tab === "calculadora";
    const secKpis = document.querySelector("#vista-app section.kpis");
    const secFiltros = document.querySelector("#vista-app section.filtros");
    if (secKpis) secKpis.hidden = esCalc;
    if (secFiltros) secFiltros.hidden = esCalc;
    if (esCalc) {
      if ($("vendor-hero")) $("vendor-hero").hidden = true;
      iniciarModuloCalculadora();
    } else {
      pintarHeroCard();
    }

    if (tab === "comprobantes") {
      pintarComprobantesMontados();
    } else if (tab === "papelera") {
      pintarPapelera();
    }
  });

  // ========================================================
  // CARGA DE COMPROBANTE Y ASOCIACIÓN INTELIGENTE (OCR / IA)
  // ========================================================
  const modalComp = $("modal-comprobante");
  const dropzoneComp = $("dropzone-comprobante");
  const fileInputComp = $("input-file-comprobante");
  const procesandoComp = $("comprobante-procesando");
  const resultadosComp = $("comprobante-resultados");

  function abrirModalComprobante() {
    if (!modalComp) return;
    modalComp.hidden = false;
    if (estado.comprobanteActivo.facturas.size === 0) {
      limpiarModalComprobante();
    }
  }

  function cerrarModalComprobante() {
    if (modalComp) modalComp.hidden = true;
  }

  function limpiarModalComprobante() {
    estado.comprobanteActivo = {
      numero: "",
      fecha: "",
      cliente: "",
      facturas: new Map(),
    };
    if (fileInputComp) fileInputComp.value = "";
    if (dropzoneComp) dropzoneComp.hidden = false;
    if (procesandoComp) procesandoComp.hidden = true;
    if (resultadosComp) resultadosComp.hidden = true;
    if ($("comp-input-numero")) $("comp-input-numero").value = "";
    if ($("comp-input-fecha")) $("comp-input-fecha").value = "";
    if ($("comp-input-cliente")) $("comp-input-cliente").value = "";
    if ($("comp-buscador-asistente")) $("comp-buscador-asistente").value = "";
    if ($("comp-sugerencias-dropdown")) $("comp-sugerencias-dropdown").hidden = true;
    if ($("comp-otras-facturas-cliente")) $("comp-otras-facturas-cliente").hidden = true;
    if ($("comp-lista-facturas")) $("comp-lista-facturas").innerHTML = "";
    actualizarTotalesComprobante();
  }

  $("btn-abrir-comprobante-nav")?.addEventListener("click", abrirModalComprobante);
  $("btn-comprobante-accion")?.addEventListener("click", abrirModalComprobante);
  $("btn-comprobante-accion-proc")?.addEventListener("click", abrirModalComprobante);
  $("btn-cerrar-modal-comp")?.addEventListener("click", cerrarModalComprobante);
  $("btn-comp-limpiar")?.addEventListener("click", limpiarModalComprobante);

  modalComp?.addEventListener("click", (e) => {
    if (e.target === modalComp) cerrarModalComprobante();
  });

  // Drag and Drop
  $("btn-seleccionar-archivo")?.addEventListener("click", () => fileInputComp?.click());
  dropzoneComp?.addEventListener("click", (e) => {
    if (e.target !== $("btn-seleccionar-archivo")) fileInputComp?.click();
  });

  dropzoneComp?.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzoneComp.classList.add("dragover");
  });

  dropzoneComp?.addEventListener("dragleave", () => {
    dropzoneComp.classList.remove("dragover");
  });

  dropzoneComp?.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzoneComp.classList.remove("dragover");
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      procesarArchivoComprobante(e.dataTransfer.files[0]);
    }
  });

  fileInputComp?.addEventListener("change", (e) => {
    if (e.target.files && e.target.files.length > 0) {
      procesarArchivoComprobante(e.target.files[0]);
    }
  });

  async function procesarArchivoComprobante(file) {
    if (!file) return;
    if (dropzoneComp) dropzoneComp.hidden = true;
    if (procesandoComp) procesandoComp.hidden = false;
    if (resultadosComp) resultadosComp.hidden = true;

    const textoProgreso = procesandoComp?.querySelector("p") || $("comp-ocr-progreso");
    if (textoProgreso) textoProgreso.textContent = "Extrayendo texto del comprobante...";

    let textoExtraido = "";
    const imagenesParaOcr = [];

    // 1. Si es archivo PDF
    if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
      if (window.pdfjsLib) {
        try {
          pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
          const buffer = await file.arrayBuffer();
          const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
          
          for (let i = 1; i <= Math.min(pdf.numPages, 4); i++) {
            const page = await pdf.getPage(i);
            const content = await page.getTextContent();
            
            // Unir texto estructurado preservando saltos de línea por coordenadas verticales
            let pageText = "";
            let lastY = null;
            content.items.forEach((item) => {
              const y = item.transform ? Math.round(item.transform[5]) : null;
              if (lastY !== null && y !== null && Math.abs(y - lastY) > 5) {
                pageText += "\n";
              } else if (pageText && !pageText.endsWith(" ") && !pageText.endsWith("\n")) {
                pageText += " ";
              }
              pageText += item.str;
              lastY = y;
            });
            textoExtraido += pageText + "\n";

            // Si la página tiene poco texto (< 35 caracteres), es un PDF escaneado (imagen)
            if (pageText.trim().length < 35) {
              const viewport = page.getViewport({ scale: 2.0 });
              const canvas = document.createElement("canvas");
              canvas.width = viewport.width;
              canvas.height = viewport.height;
              const ctx = canvas.getContext("2d");
              await page.render({ canvasContext: ctx, viewport }).promise;
              imagenesParaOcr.push(canvas);
            }
          }
        } catch (err) {
          console.warn("No se pudo extraer texto directo del PDF con pdf.js:", err);
        }
      }
    } 
    // 2. Si es imagen directa (JPG, PNG, WEBP)
    else if (file.type.startsWith("image/") || /\.(jpg|jpeg|png|webp|bmp)$/i.test(file.name)) {
      try {
        const img = new Image();
        const imgLoaded = new Promise((resolve, reject) => {
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = URL.createObjectURL(file);
        });
        await imgLoaded;
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        imagenesParaOcr.push(canvas);
      } catch (errImg) {
        console.warn("No se pudo cargar imagen para análisis:", errImg);
      }
    }

    // 3. Procesamiento OCR óptico si hay imágenes escaneadas y Tesseract está disponible
    if (imagenesParaOcr.length > 0 && window.Tesseract) {
      for (let idx = 0; idx < imagenesParaOcr.length; idx++) {
        if (textoProgreso) {
          textoProgreso.textContent = `Analizando imagen con OCR óptico de alta precisión (página ${idx + 1}/${imagenesParaOcr.length})...`;
        }
        try {
          const resOcr = await Tesseract.recognize(imagenesParaOcr[idx], "spa", {
            logger: (m) => {
              if (m.status === "recognizing text" && textoProgreso) {
                textoProgreso.textContent = `Reconociendo texto óptico... ${Math.round((m.progress || 0) * 100)}%`;
              }
            }
          });
          if (resOcr?.data?.text) {
            textoExtraido += "\n" + resOcr.data.text;
          }
        } catch (errOcr) {
          console.warn("Fallo OCR Tesseract:", errOcr);
        }
      }
    }

    analizarTextoComprobante(textoExtraido, file.name);
  }

  function analizarTextoComprobante(texto, fileName) {
    if (procesandoComp) procesandoComp.hidden = true;
    if (resultadosComp) resultadosComp.hidden = false;

    const textoLimpio = String(texto || "").replace(/\r/g, " ");

    // 1. Extraer número correlativo del comprobante
    // En Venezuela suelen ser de 14 dígitos (ej: 20261100012345), con o sin espacios/guiones,
    // o con etiquetas como N° Comprobante, Correlativo, Retención N°, etc.
    let numComp = "";

    // 1.1) 14 dígitos continuos SENIAT (2020 al 2029)
    const mSeniat = textoLimpio.match(/\b(202[0-9]{11})\b/);
    if (mSeniat) {
      numComp = mSeniat[1];
    }

    // 1.2) 14 dígitos separados por guiones o espacios (ej. 2026-11-00012345 o 2026 11 00012345)
    if (!numComp) {
      const mSeniatSep = textoLimpio.match(/\b(202[0-9])[\s\-_]?([0-9]{2})[\s\-_]?([0-9]{8})\b/);
      if (mSeniatSep) {
        numComp = `${mSeniatSep[1]}${mSeniatSep[2]}${mSeniatSep[3]}`;
      }
    }

    // 1.3) Por etiqueta explícita (N° Comprobante, Correlativo, etc.)
    if (!numComp) {
      const mEtiqueta = textoLimpio.match(/(?:comprobante[\s]+(?:n[°º.o\s]*|de[\s]+retenci[oó]n[\s]+n[°º.o\s]*)?|n[°º.o\s]*comprobante|correlativo[\s:]*|retenci[oó]n[\s]+n[°º.o\s]*)[\s:#]*([a-z0-9\-_/]{4,25})/i);
      if (mEtiqueta && mEtiqueta[1]) {
        numComp = mEtiqueta[1].replace(/^[#№Nn°º.:\s]+/, "").trim();
      }
    }

    // 1.4) Números largos con ceros a la izquierda (ej. 0000012345)
    if (!numComp) {
      const mCeros = textoLimpio.match(/\b(0000[0-9]{4,10})\b/);
      if (mCeros) numComp = mCeros[1];
    }

    // 1.5) A partir del nombre del archivo
    if (!numComp && fileName) {
      const mFile = fileName.match(/(202\d{11}|\d{6,14})/);
      if (mFile) numComp = mFile[1];
    }

    // 2. Extraer fecha del comprobante (opcional)
    let fechaComp = "";
    const mFecha = textoLimpio.match(/\b([0-3]?[0-9][\/\-][0-1]?[0-9][\/\-]202[0-9])\b/);
    if (mFecha) fechaComp = mFecha[1].replace(/-/g, "/");
    else fechaComp = new Date().toLocaleDateString("es-VE");

    // 3. Extraer RIF del Agente de Retención / Cliente (opcional)
    let rifComp = "";
    const mRif = textoLimpio.match(/\b([JVEGP][\- ]?[0-9]{7,9}[\- ]?[0-9]?)\b/i);
    if (mRif) rifComp = mRif[1].replace(/\s+/g, "-").toUpperCase();

    // 4. Búsqueda inteligente de Facturas de Beval presentes en el comprobante
    const facturasDetectadas = new Map();
    const mapaFacturas = new Map();

    estado.facturas.forEach((f) => {
      const facLimpia = String(f.factura).trim();
      mapaFacturas.set(facLimpia, f);
      mapaFacturas.set(facLimpia.padStart(8, "0"), f);
      mapaFacturas.set(facLimpia.replace(/^0+/, ""), f);
    });

    if (textoLimpio) {
      // 4.1 Facturas de 7 dígitos estándar de Beval (3XXXXXX)
      const facs7Digitos = textoLimpio.match(/\b(3\d{6})\b/g) || [];
      // 4.2 Facturas con formato con puntos (ej. 3.394.686)
      const facsPuntos = (textoLimpio.match(/\b3\.\d{3}\.\d{3}\b/g) || []).map((x) => x.replace(/\./g, ""));
      // 4.3 Números generales de 5 a 9 dígitos
      const otrosNums = textoLimpio.match(/\b\d{5,9}\b/g) || [];
      // 4.4 Números tras palabras clave como Factura, Fact, Doc, Control
      const mNear = [...textoLimpio.matchAll(/(?:factura|fact\.?|doc\.?|control|afectad[ao]|n[°º.]?)[\s:#]*([0-9]{5,9})/gi)].map((m) => m[1]);

      const todosCandidatos = [...new Set([...facs7Digitos, ...facsPuntos, ...mNear, ...otrosNums])];

      for (const num of todosCandidatos) {
        const sinCeros = num.replace(/^0+/, "");
        if (mapaFacturas.has(num)) {
          const f = mapaFacturas.get(num);
          facturasDetectadas.set(String(f.factura).trim(), f);
        } else if (mapaFacturas.has(sinCeros)) {
          const f = mapaFacturas.get(sinCeros);
          facturasDetectadas.set(String(f.factura).trim(), f);
        }
      }
    }

    // 5. Detectar Cliente y sugerir facturas del mismo cliente
    let clienteNombre = "";
    if (facturasDetectadas.size > 0) {
      const primera = [...facturasDetectadas.values()][0];
      clienteNombre = primera.razon_social || primera.codigo_cliente;
    } else if (rifComp) {
      const rifDigitos = rifComp.replace(/\D/g, "");
      const matchRif = estado.facturas.find((f) => (f.rif || f.codigo_cliente || "").replace(/\D/g, "") === rifDigitos);
      if (matchRif) {
        clienteNombre = matchRif.razon_social || matchRif.codigo_cliente;
        // Si encontramos el cliente por RIF, buscar si alguna de sus facturas aparece en el comprobante
        estado.facturas.filter((f) => (f.rif || f.codigo_cliente || "").replace(/\D/g, "") === rifDigitos).forEach((fCli) => {
          if (textoLimpio.includes(String(fCli.factura))) {
            facturasDetectadas.set(String(fCli.factura).trim(), fCli);
          }
        });
      }
    }

    estado.comprobanteActivo = {
      numero: numComp,
      fecha: fechaComp,
      cliente: clienteNombre || rifComp,
      facturas: facturasDetectadas,
    };

    if ($("comp-input-numero")) $("comp-input-numero").value = numComp;
    if ($("comp-input-fecha")) $("comp-input-fecha").value = fechaComp;
    if ($("comp-input-cliente")) $("comp-input-cliente").value = clienteNombre || rifComp;

    pintarListaFacturasComprobante();
    actualizarOtrasFacturasCliente();

    if (facturasDetectadas.size > 0) {
      aviso(`¡Lectura exitosa! Se detectaron ${facturasDetectadas.size} factura(s) automáticamente.`);
    } else {
      aviso("ℹ️ Documento leído. Puedes ingresar el correlativo y asociar tus facturas abajo.");
    }
  }

  function pintarListaFacturasComprobante() {
    const contenedor = $("comp-lista-facturas");
    if (!contenedor) return;
    const lista = [...estado.comprobanteActivo.facturas.values()];

    if (lista.length === 0) {
      contenedor.innerHTML = `<div style="text-align: center; padding: 18px; color: var(--suave); font-size: 13px;">
        Aún no hay facturas asociadas a este comprobante.<br>
        Usa el buscador del asistente abajo para agregar las facturas correspondientes.
      </div>`;
    } else {
      contenedor.innerHTML = lista.map((f) => `
        <div class="comp-fac-item" data-fac="${esc(f.factura)}">
          <div class="comp-fac-left">
            <span class="badge-fac-num">#${esc(f.factura)}</span>
            <div>
              <div class="comp-fac-cliente">${esc(f.razon_social || "Sin cliente")}</div>
              <small style="color: var(--suave);">Zona: ${esc(f.zona || "—")} · Asesor: ${esc(f.vendedor || "—")}</small>
            </div>
          </div>
          <div class="comp-fac-right">
            <div class="comp-fac-montos">
              <strong>$${usd(f.monto_dolar)} USD</strong>
              <small>Ret. Est.: $${usd(f.monto_estimado)}</small>
            </div>
            <button type="button" class="btn-quitar-fac" data-quitar-fac="${esc(f.factura)}" title="Quitar de este comprobante"></button>
          </div>
        </div>
      `).join("");
    }

    actualizarTotalesComprobante();
  }

  function actualizarTotalesComprobante() {
    const lista = [...estado.comprobanteActivo.facturas.values()];
    const totalFacturado = lista.reduce((s, f) => s + (Number(f.monto_dolar) || 0), 0);
    const totalRetenido = lista.reduce((s, f) => s + (Number(f.monto_estimado) || 0), 0);

    const txtCont = $("comp-conteo-facturas");
    const txtTot = $("comp-totales-txt");
    if (txtCont) txtCont.textContent = lista.length;
    if (txtTot) txtTot.textContent = `Total: $${usd(totalFacturado)} USD · Retención Est.: $${usd(totalRetenido)} USD`;
  }

  // Quitar factura del comprobante
  $("comp-lista-facturas")?.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-quitar-fac]");
    if (!btn) return;
    const facNum = btn.dataset.quitarFac;
    estado.comprobanteActivo.facturas.delete(facNum);
    pintarListaFacturasComprobante();
    actualizarOtrasFacturasCliente();
  });

  // Asistente Inteligente: Buscador y sugerencias interactivas
  const inputAsistente = $("comp-buscador-asistente");
  const dropdownSugerencias = $("comp-sugerencias-dropdown");

  inputAsistente?.addEventListener("input", () => {
    const query = inputAsistente.value.trim().toLowerCase();
    if (!query || query.length < 2) {
      if (dropdownSugerencias) dropdownSugerencias.hidden = true;
      return;
    }

    const coincidencias = estado.facturas.filter((f) => {
      if (estado.comprobanteActivo.facturas.has(String(f.factura).trim())) return false;
      const numFac = String(f.factura || "").toLowerCase();
      const cliNom = String(f.razon_social || "").toLowerCase();
      const cliCod = String(f.codigo_cliente || "").toLowerCase();
      return numFac.includes(query) || cliNom.includes(query) || cliCod.includes(query);
    }).slice(0, 8);

    if (coincidencias.length === 0) {
      dropdownSugerencias.innerHTML = `<div style="padding: 10px 14px; color: var(--suave); font-size: 12px;">No se encontraron facturas pendientes con "${esc(query)}"</div>`;
      dropdownSugerencias.hidden = false;
      return;
    }

    dropdownSugerencias.innerHTML = coincidencias.map((f) => `
      <div class="sugerencia-item" data-agregar-fac="${esc(f.factura)}">
        <div>
          <strong>#${esc(f.factura)}</strong> · ${esc(f.razon_social)}
          <div style="font-size: 11px; color: var(--suave);">Zona: ${esc(f.zona)} · Vence: ${fecha(f.fecha_vence)}</div>
        </div>
        <div style="text-align: right;">
          <strong style="color: var(--beval-blue);">$${usd(f.monto_dolar)}</strong>
          <button type="button" class="btn" style="padding: 2px 8px; font-size: 11px; margin-left: 8px;">+ Asociar</button>
        </div>
      </div>
    `).join("");
    dropdownSugerencias.hidden = false;
  });

  dropdownSugerencias?.addEventListener("click", (e) => {
    const item = e.target.closest("[data-agregar-fac]");
    if (!item) return;
    const facNum = item.dataset.agregarFac;
    const f = estado.facturas.find((x) => String(x.factura).trim() === facNum);
    if (f) {
      estado.comprobanteActivo.facturas.set(facNum, f);
      if (!$("comp-input-cliente")?.value) {
        $("comp-input-cliente").value = f.razon_social || f.codigo_cliente;
        estado.comprobanteActivo.cliente = f.razon_social || f.codigo_cliente;
      }
      pintarListaFacturasComprobante();
      actualizarOtrasFacturasCliente();
    }
    inputAsistente.value = "";
    dropdownSugerencias.hidden = true;
  });

  function actualizarOtrasFacturasCliente() {
    const contenedorOtras = $("comp-otras-facturas-cliente");
    const listaOtras = $("comp-otras-cliente-lista");
    if (!contenedorOtras || !listaOtras) return;

    let clienteRef = "";
    if (estado.comprobanteActivo.facturas.size > 0) {
      const primera = [...estado.comprobanteActivo.facturas.values()][0];
      clienteRef = primera.codigo_cliente || primera.razon_social;
    } else {
      clienteRef = $("comp-input-cliente")?.value.trim();
    }

    if (!clienteRef) {
      contenedorOtras.hidden = true;
      return;
    }

    const otras = estado.facturas.filter((f) => {
      if (estado.comprobanteActivo.facturas.has(String(f.factura).trim())) return false;
      if (!esAdmin() && !esFacturaDeAsesor(f, estado.perfil)) return false;
      const matchCod = f.codigo_cliente && clienteRef.includes(f.codigo_cliente);
      const matchNom = f.razon_social && clienteRef.toUpperCase().includes(normalizarTexto(f.razon_social));
      const matchInv = f.razon_social && normalizarTexto(f.razon_social).includes(normalizarTexto(clienteRef));
      return matchCod || matchNom || matchInv;
    }).slice(0, 10);

    if (otras.length === 0) {
      contenedorOtras.hidden = true;
      return;
    }

    contenedorOtras.hidden = false;
    listaOtras.innerHTML = otras.map((f) => `
      <button type="button" class="btn-asociar-chip" data-chip-fac="${esc(f.factura)}" title="Monto: $${usd(f.monto_dolar)} USD · Ret: $${usd(f.monto_estimado)}">
        + #${esc(f.factura)} ($${usd(f.monto_dolar)})
      </button>
    `).join("");
  }

  $("comp-otras-cliente-lista")?.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-chip-fac]");
    if (!btn) return;
    const facNum = btn.dataset.chipFac;
    const f = estado.facturas.find((x) => String(x.factura).trim() === facNum);
    if (f) {
      estado.comprobanteActivo.facturas.set(facNum, f);
      pintarListaFacturasComprobante();
      actualizarOtrasFacturasCliente();
      aviso(`Factura #${facNum} asociada al comprobante`);
    }
  });

  // Acciones finales:
  // 1. Filtrar en la tabla principal
  $("btn-comp-filtrar-tabla")?.addEventListener("click", () => {
    const numComp = $("comp-input-numero")?.value.trim() || "Comprobante Digital";
    const facs = [...estado.comprobanteActivo.facturas.keys()];
    if (facs.length === 0) {
      aviso("Agrega al menos una factura para filtrar");
      return;
    }

    estado.filtroComprobante = {
      numero: numComp,
      facturas: facs,
    };

    const bNum = $("banner-comp-num"), bCant = $("banner-comp-cant");
    const bNumP = $("banner-comp-num-proc"), bCantP = $("banner-comp-cant-proc");
    if (bNum) bNum.textContent = numComp;
    if (bCant) bCant.textContent = `(${facs.length} facturas)`;
    if (bNumP) bNumP.textContent = numComp;
    if (bCantP) bCantP.textContent = `(${facs.length} facturas)`;

    const banFac = $("banner-filtro-comp-facturas");
    const banProc = $("banner-filtro-comp-proc");
    if (banFac) banFac.hidden = false;
    if (banProc) banProc.hidden = false;

    aplicarFiltros();
    cerrarModalComprobante();
    aviso(`Tabla filtrada con las ${facs.length} facturas del comprobante`);
  });

  function quitarFiltroComprobante() {
    estado.filtroComprobante = null;
    const banFac = $("banner-filtro-comp-facturas");
    const banProc = $("banner-filtro-comp-proc");
    if (banFac) banFac.hidden = true;
    if (banProc) banProc.hidden = true;
    aplicarFiltros();
    aviso("Se ha quitado el filtro de comprobante y se muestran todas las facturas");
  }

  $("btn-quitar-filtro-comp")?.addEventListener("click", quitarFiltroComprobante);
  $("btn-quitar-filtro-comp-proc")?.addEventListener("click", quitarFiltroComprobante);

  // 2. Copiar resumen para WhatsApp
  $("btn-comp-copiar-ws")?.addEventListener("click", async () => {
    const numComp = $("comp-input-numero")?.value.trim() || "Sin número";
    const fechaComp = $("comp-input-fecha")?.value.trim() || fecha(new Date().toISOString().slice(0, 10));
    const cliNom = $("comp-input-cliente")?.value.trim() || "Cliente Beval";
    const lista = [...estado.comprobanteActivo.facturas.values()];

    if (lista.length === 0) {
      aviso("Asocia al menos una factura antes de copiar el resumen");
      return;
    }

    const totalFac = lista.reduce((s, f) => s + (Number(f.monto_dolar) || 0), 0);
    const totalRet = lista.reduce((s, f) => s + (Number(f.monto_estimado) || 0), 0);

    const lineas = lista.map((f) => `• Factura *#${f.factura}* | Monto: $${usd(f.monto_dolar)} | Ret. Est.: $${usd(f.monto_estimado)}`);

    const texto = `*COMPROBANTE DE RETENCIÓN RECIBIDO*\n\n` +
      `*N° Comprobante:* ${numComp}\n` +
      `*Fecha:* ${fechaComp}\n` +
      `*Cliente:* ${cliNom}\n\n` +
      `*Facturas amparadas (${lista.length}):*\n` +
      lineas.join("\n") +
      `\n\n*Total Facturado:* $${usd(totalFac)} USD\n` +
      `*Total Retención:* $${usd(totalRet)} USD\n` +
      `Estatus: En verificación / Conciliación`;

    await navigator.clipboard.writeText(texto);
    aviso("Resumen para WhatsApp copiado al portapapeles con éxito");
  });

  // Permitir agregar factura pulsando Enter en el buscador del asistente
  inputAsistente?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const val = (inputAsistente.value || "").trim();
      if (!val) return;
      const valLimpio = val.replace(/\D/g, "");
      const f = estado.facturas.find((x) => String(x.factura).trim() === val || (valLimpio && String(x.factura).trim() === valLimpio));
      if (f) {
        if (!esAdmin() && !esFacturaDeAsesor(f, estado.perfil)) {
          aviso("Esta factura no pertenece a tu cartera");
          return;
        }
        estado.comprobanteActivo.facturas.set(String(f.factura).trim(), f);
        if (!$("comp-input-cliente")?.value) {
          $("comp-input-cliente").value = f.razon_social || f.codigo_cliente;
          estado.comprobanteActivo.cliente = f.razon_social || f.codigo_cliente;
        }
      } else {
        // Permitir asociar la factura manual directamente sin bloqueos
        const facManual = {
          factura: val,
          razon_social: $("comp-input-cliente")?.value || "Factura asociada manualmente",
          codigo_cliente: "COMPROBANTE",
          monto_dolar: 0,
          monto_estimado: 0,
          zona: "N/A",
          vendedor: "N/A",
          fecha_vence: new Date().toISOString().slice(0, 10)
        };
        estado.comprobanteActivo.facturas.set(val, facManual);
      }
      pintarListaFacturasComprobante();
      actualizarOtrasFacturasCliente();
      inputAsistente.value = "";
      if (dropdownSugerencias) dropdownSugerencias.hidden = true;
    }
  });

  // 3. Guardar Comprobante Asociado (Requisitos únicos: correlativo del comprobante y al menos una factura)
  $("btn-comp-guardar")?.addEventListener("click", () => {
    const numComp = ($("comp-input-numero")?.value || "").trim();
    if (!numComp) {
      aviso("El único requisito obligatorio es el número correlativo del comprobante");
      $("comp-input-numero")?.focus();
      return;
    }

    const facs = [...estado.comprobanteActivo.facturas.keys()];
    if (facs.length === 0) {
      aviso("Debe asociar al menos una factura al comprobante");
      $("comp-buscador-asistente")?.focus();
      return;
    }

    const fechaComp = ($("comp-input-fecha")?.value || "").trim() || fecha(new Date().toISOString().slice(0, 10));
    const primeraFac = estado.comprobanteActivo.facturas.values().next().value;
    const clienteComp = ($("comp-input-cliente")?.value || "").trim() || (primeraFac?.razon_social || primeraFac?.codigo_cliente || "Cliente asociado");

    const dataComp = {
      numero: numComp,
      fecha: fechaComp,
      cliente: clienteComp,
      facturas: facs,
      timestamp: new Date().toISOString(),
    };

    guardarComprobanteEnStorage(dataComp);
    estado.comprobantesAsociados[numComp] = dataComp;

    actualizarBadgesComprobantes();
    pintarHeroCard();
    pintarFacturas();
    pintarPorProcesar();
    pintarVendedores();
    pintarComprobantesMontados();
    cerrarModalComprobante();
    aviso(`Comprobante #${numComp} guardado con éxito (${facs.length} factura(s) asociadas)`);
  });

  // ==============================================
  // GESTIÓN Y FILTRADO DE COMPROBANTES MONTADOS
  // ==============================================
  function obtenerComprobantesVisibles() {
    const todos = Object.values(estado.comprobantesAsociados || {});
    if (esAdmin()) return todos;
    return todos.filter((c) => {
      if (!c) return false;
      if (c.creadoPor && String(c.creadoPor).toLowerCase() === String(estado.perfil?.nombre || "").toLowerCase()) return true;
      const facs = Array.isArray(c.facturas) ? c.facturas : [];
      return facs.some((numFac) => {
        const facObj = estado.facturas.find((item) => String(item.factura).trim() === String(numFac).trim());
        return facObj && esFacturaDeAsesor(facObj, estado.perfil);
      });
    });
  }

  function actualizarBadgesComprobantes() {
    const total = obtenerComprobantesVisibles().length;
    const elBadge = $("badge-comprobantes-montados");
    if (elBadge) elBadge.textContent = total;
    const elKpi = $("k-comprobantes-montados");
    if (elKpi) elKpi.textContent = total;
    const elConteo = $("conteo-comprobantes");
    if (elConteo) elConteo.textContent = `${total} comprobante(s) montado(s)`;
  }

  function pintarComprobantesMontados() {
    actualizarBadgesComprobantes();
    const tbody = $("tabla-comprobantes-guardados")?.querySelector("tbody");
    if (!tbody) return;

    const filtro = ($("filtro-comprobantes")?.value || "").trim().toLowerCase();
    const comps = obtenerComprobantesVisibles();

    // Filtrado ágil por correlativo, por número de factura asociada, por cliente o por fecha
    const filtrados = comps.filter((c) => {
      if (!filtro) return true;
      const numC = String(c.numero || "").toLowerCase();
      const cli = String(c.cliente || "").toLowerCase();
      const facsStr = (c.facturas || []).join(" ").toLowerCase();
      const fechaC = String(c.fecha || "").toLowerCase();
      return numC.includes(filtro) || cli.includes(filtro) || facsStr.includes(filtro) || fechaC.includes(filtro);
    });

    if (filtrados.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; padding: 36px 16px; color: var(--suave);">
        ${comps.length === 0
          ? "No has montado ningún comprobante todavía.<br><br><button type='button' class='btn primario btn-exito-beval' onclick='document.getElementById(\"btn-nuevo-comprobante-tab\")?.click()'>+ Montar Primer Comprobante</button>"
          : "No se encontraron comprobantes que coincidan con la búsqueda."}
      </td></tr>`;
      return;
    }

    filtrados.sort((a, b) => (b.timestamp || b.numero || "").localeCompare(a.timestamp || a.numero || ""));

    tbody.innerHTML = filtrados.map((c) => {
      let montoTotalFacturas = 0;
      let montoTotalRetenido = 0;
      const chipsFacturas = (c.facturas || []).map((facNum) => {
        const f = estado.facturas.find((item) => String(item.factura).trim() === String(facNum).trim());
        if (f) {
          montoTotalFacturas += Number(f.monto_dolar) || 0;
          montoTotalRetenido += Number(f.monto_estimado) || 0;
        }
        return `<span class="chip-fac-link" data-filtrar-fac="${esc(facNum)}" title="Ver factura #${esc(facNum)} en la tabla">#${esc(facNum)}</span>`;
      }).join(" ");

      return `<tr>
        <td>
          <div style="display: flex; align-items: center; gap: 6px;">
            <strong style="font-family: monospace; font-size: 13.5px; color: var(--texto);">${esc(c.numero)}</strong>
            <button type="button" class="btn-copiar-mini" data-copiar-txt="${esc(c.numero)}" title="Copiar correlativo"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></button>
          </div>
          <small style="color: var(--suave); font-size: 10px;">${c.timestamp ? new Date(c.timestamp).toLocaleDateString("es-VE") : ""}</small>
        </td>
        <td>${esc(c.fecha || "-")}</td>
        <td>
          <strong style="color: var(--texto);">${esc(c.cliente || "Cliente no especificado")}</strong>
        </td>
        <td>
          <div style="display: flex; flex-wrap: wrap; gap: 4px;">
            ${chipsFacturas || '<em style="color: var(--suave); font-size: 11px;">Sin facturas</em>'}
          </div>
        </td>
        <td class="num" style="font-weight: 700;">${(c.facturas || []).length}</td>
        <td class="num celda-estimado">$${usd(montoTotalFacturas)}</td>
        <td style="text-align: center;">
          <div style="display: flex; justify-content: center; gap: 6px;">
            <button type="button" class="btn btn-sm btn-secundario" data-ver-detalle-comp="${esc(c.numero)}" title="Ver y editar facturas de este comprobante">
              Ver
            </button>
            <button type="button" class="btn btn-sm btn-secundario" data-eliminar-comp="${esc(c.numero)}" title="Eliminar comprobante" style="color: #dc2626;" aria-label="Eliminar comprobante">
              <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>
            </button>
          </div>
        </td>
      </tr>`;
    }).join("");
  }

  function abrirDetalleComprobante(numComp) {
    const comp = estado.comprobantesAsociados[numComp];
    if (!comp) return;

    limpiarModalComprobante();
    if (dropzoneComp) dropzoneComp.hidden = true;
    if (procesandoComp) procesandoComp.hidden = true;
    if (resultadosComp) resultadosComp.hidden = false;

    estado.comprobanteActivo.numero = comp.numero;
    estado.comprobanteActivo.fecha = comp.fecha || "";
    estado.comprobanteActivo.cliente = comp.cliente || "";

    (comp.facturas || []).forEach((facNum) => {
      const f = estado.facturas.find((item) => String(item.factura).trim() === String(facNum).trim());
      if (f) {
        estado.comprobanteActivo.facturas.set(String(facNum).trim(), f);
      } else {
        estado.comprobanteActivo.facturas.set(String(facNum).trim(), {
          factura: facNum,
          razon_social: comp.cliente || "Factura asociada",
          codigo_cliente: "COMPROBANTE",
          monto_dolar: 0,
          monto_estimado: 0,
          zona: "N/A",
          vendedor: "N/A",
          fecha_vence: new Date().toISOString().slice(0, 10)
        });
      }
    });

    if ($("comp-input-numero")) $("comp-input-numero").value = comp.numero;
    if ($("comp-input-fecha")) $("comp-input-fecha").value = comp.fecha || "";
    if ($("comp-input-cliente")) $("comp-input-cliente").value = comp.cliente || "";

    pintarListaFacturasComprobante();
    actualizarOtrasFacturasCliente();
    abrirModalComprobante();
  }

  // Eventos de gestión de comprobantes montados
  $("filtro-comprobantes")?.addEventListener("input", pintarComprobantesMontados);
  $("btn-nuevo-comprobante-tab")?.addEventListener("click", () => {
    limpiarModalComprobante();
    abrirModalComprobante();
  });
  $("kpi-card-comprobantes")?.addEventListener("click", () => {
    document.querySelector("#pestanas button[data-tab='comprobantes']")?.click();
  });

  // Delegación de eventos para comprobantes
  document.addEventListener("click", (e) => {
    // Ver detalle de comprobante
    const btnVer = e.target.closest("[data-ver-detalle-comp]");
    if (btnVer) {
      e.stopPropagation();
      e.preventDefault();
      abrirDetalleComprobante(btnVer.dataset.verDetalleComp);
      return;
    }

    // Eliminar comprobante
    const btnElim = e.target.closest("[data-eliminar-comp]");
    if (btnElim) {
      e.stopPropagation();
      e.preventDefault();
      const numC = btnElim.dataset.eliminarComp;
      const c = estado.comprobantesAsociados[numC];
      if (confirm(`¿Eliminar el comprobante #${numC} y desasociar sus ${(c?.facturas || []).length} factura(s)?`)) {
        eliminarComprobanteDeStorage(numC);
        delete estado.comprobantesAsociados[numC];
        actualizarBadgesComprobantes();
        pintarHeroCard();
        pintarFacturas();
        pintarPorProcesar();
        pintarVendedores();
        pintarComprobantesMontados();
        aviso(`Comprobante #${numC} eliminado`);
      }
      return;
    }

    // Filtrar factura en la tabla principal
    const chipFac = e.target.closest("[data-filtrar-fac]");
    if (chipFac) {
      e.stopPropagation();
      e.preventDefault();
      const facNum = chipFac.dataset.filtrarFac;
      const btnTab = document.querySelector("#pestanas button[data-tab='facturas']");
      if (btnTab) btnTab.click();
      const buscadorFac = $("buscar-factura");
      if (buscadorFac) {
        buscadorFac.value = facNum;
        buscadorFac.dispatchEvent(new Event("input"));
      }
      return;
    }

    // Copiar texto genérico (ej: correlativo comprobante)
    const btnCopiar = e.target.closest("[data-copiar-txt]");
    if (btnCopiar) {
      e.stopPropagation();
      e.preventDefault();
      const txt = btnCopiar.dataset.copiarTxt;
      if (txt && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(() => {
          aviso(`Correlativo #${txt} copiado al portapapeles`);
        }).catch(() => {
          aviso(`${txt}`);
        });
      }
      return;
    }
  });

  // ==========================================
  // GESTIÓN DE ACCESOS Y CONTRASEÑAS DE ASESORES
  // ==========================================
  let asesorEditandoCred = null;

  function abrirModalCredencial(cod) {
    if (!esAdmin()) return;
    if (!cod) return;
    const v = buscarVendedor(cod);
    const zonaV = v.zona || (estado.facturas.find((f) => f.vendedor === cod || f.vendedor_original === cod)?.zona) || "";
    const cred = obtenerCredencialVendedor(cod, zonaV);

    asesorEditandoCred = { cod, v, cred, zona: zonaV };

    $("mc-asesor-nombre").textContent = v.nombre || cod;
    $("mc-asesor-zona").textContent = `Zona: ${zonaV || "S/Z"} · Código: ${v.codigo || "S/C"} · Tel: ${v.telefono || "Sin tel."}`;
    $("mc-input-usuario").value = cred.usuario;
    $("mc-input-clave").value = cred.clave;
    $("mc-input-clave").type = "text";
    $("modal-credencial").hidden = false;
    $("mc-input-usuario").focus();
  }

  function cerrarModalCredencial() {
    $("modal-credencial").hidden = true;
    asesorEditandoCred = null;
  }

  // Sugerencias rápidas de usuario
  $("mc-sug-pnombre")?.addEventListener("click", () => {
    if (asesorEditandoCred?.cred?.primerNombre) {
      $("mc-input-usuario").value = asesorEditandoCred.cred.primerNombre;
    }
  });

  $("mc-sug-zona")?.addEventListener("click", () => {
    const z = asesorEditandoCred?.zona || asesorEditandoCred?.v?.zona;
    if (z) $("mc-input-usuario").value = z.toLowerCase();
  });

  $("mc-sug-cod")?.addEventListener("click", () => {
    const c = asesorEditandoCred?.v?.codigo || asesorEditandoCred?.cred?.codigo;
    if (c) $("mc-input-usuario").value = String(c).toLowerCase();
  });

  // Sugerencias rápidas de clave
  $("mc-sug-clave-user")?.addEventListener("click", () => {
    $("mc-input-clave").value = ($("mc-input-usuario").value || "").trim();
  });

  $("mc-sug-clave-beval")?.addEventListener("click", () => {
    $("mc-input-clave").value = "beval2026";
  });

  $("mc-sug-clave-123")?.addEventListener("click", () => {
    $("mc-input-clave").value = "123456";
  });

  // Toggle visibilidad de clave
  $("mc-btn-ver-clave")?.addEventListener("click", () => {
    const inp = $("mc-input-clave");
    if (!inp) return;
    if (inp.type === "password") {
      inp.type = "text";
    } else {
      inp.type = "password";
    }
  });

  // Guardar credencial
  $("mc-btn-guardar")?.addEventListener("click", () => {
    if (!asesorEditandoCred) return;
    const u = ($("mc-input-usuario").value || "").trim();
    const c = ($("mc-input-clave").value || "").trim();

    if (!u || !c) {
      aviso("El usuario y la contraseña no pueden estar vacíos");
      return;
    }

    guardarCredencialCustom(asesorEditandoCred.cod, u, c, asesorEditandoCred.v.nombre, asesorEditandoCred.zona);
    cerrarModalCredencial();
    pintarVendedores();
    if (!$("modal-todos-accesos")?.hidden) pintarTablaTodosAccesos();
    aviso(`Acceso guardado para ${asesorEditandoCred.v.nombre || asesorEditandoCred.cod}: Usuario "${u}" | Clave "${c}"`);
  });

  // Restablecer por defecto
  $("mc-btn-restablecer")?.addEventListener("click", () => {
    if (!asesorEditandoCred) return;
    const nom = asesorEditandoCred.v.nombre || asesorEditandoCred.cod;
    if (confirm(`¿Restablecer el acceso por defecto para ${nom}?\n\nVolverá al primer nombre como usuario y contraseña.`)) {
      eliminarCredencialCustom(asesorEditandoCred.cod, asesorEditandoCred.v.nombre);
      cerrarModalCredencial();
      pintarVendedores();
      if (!$("modal-todos-accesos")?.hidden) pintarTablaTodosAccesos();
      aviso(`Acceso restablecido por defecto para ${nom}`);
    }
  });

  // Copiar mensaje listo para WhatsApp
  $("mc-btn-copiar-ws")?.addEventListener("click", () => {
    if (!asesorEditandoCred) return;
    const u = ($("mc-input-usuario").value || "").trim();
    const c = ($("mc-input-clave").value || "").trim();
    const v = asesorEditandoCred.v;
    const urlApp = window.location.href.split("?")[0].split("#")[0];

    const empresa = (C.EMPRESA || "BEVAL").toUpperCase();
    const texto = `*${empresa}*
Hola *${v.nombre || asesorEditandoCred.cod}*, aquí tienes tus datos de acceso al sistema de cobranzas y retenciones:

*Enlace:* ${urlApp}
*Usuario:* ${u}
*Contraseña:* ${c}

_Al ingresar podrás consultar tus clientes asignados y gestionar las facturas pendientes._`;

    navigator.clipboard.writeText(texto).then(() => {
      aviso("Mensaje de acceso copiado al portapapeles listo para enviar por WhatsApp");
    }).catch(() => {
      prompt("Copia este mensaje para el asesor:", texto);
    });
  });

  $("btn-cerrar-mc")?.addEventListener("click", cerrarModalCredencial);
  $("mc-btn-cancelar")?.addEventListener("click", cerrarModalCredencial);
  $("modal-credencial")?.addEventListener("click", (e) => {
    if (e.target.id === "modal-credencial") cerrarModalCredencial();
  });

  // Listener delegado para los botones de editar credencial en la tabla
  document.addEventListener("click", (e) => {
    const btnCred = e.target.closest("[data-editar-cred]");
    if (btnCred) {
      e.stopPropagation();
      e.preventDefault();
      abrirModalCredencial(btnCred.dataset.editarCred);
    }
  });

  // ------------------------------------------
  // MODAL DE TODOS LOS ACCESOS Y CREDENCIALES
  // ------------------------------------------
  function abrirModalTodosAccesos() {
    if (!esAdmin()) return;
    pintarTablaTodosAccesos();
    $("modal-todos-accesos").hidden = false;
  }

  function cerrarModalTodosAccesos() {
    $("modal-todos-accesos").hidden = true;
  }

  function pintarTablaTodosAccesos() {
    const tbody = $("tabla-todos-accesos")?.querySelector("tbody");
    if (!tbody) return;

    const filtro = ($("mta-filtro")?.value || "").trim().toUpperCase();
    const listaG = grupos(estado.facturas);

    const filas = listaG.map((g) => {
      const v = buscarVendedor(g.cod, null, g.zona);
      const cred = obtenerCredencialVendedor(g.cod, g.zona);
      return { g, v, cred };
    }).filter(({ v, cred, g }) => {
      if (!filtro) return true;
      const s = `${v.nombre} ${v.zona} ${g.cod} ${cred.usuario} ${cred.clave}`.toUpperCase();
      return s.includes(filtro);
    });

    tbody.innerHTML = filas.map(({ g, v, cred }) => {
      return `<tr>
        <td style="font-weight: 700; color: var(--suave);">${esc(g.zona || v.zona || "S/Z")}</td>
        <td>
          <strong>${esc(v.nombre || g.cod)}</strong><br>
          <small style="color: var(--suave); font-size: 11px;">Tel: ${esc(v.telefono || "Sin tel.")}</small>
        </td>
        <td><strong style="color: var(--texto); font-family: monospace; font-size: 13px;">${esc(cred.usuario)}</strong></td>
        <td>
          <strong style="color: var(--primario); font-family: monospace; font-size: 13px;">${esc(cred.clave)}</strong>
          ${cred.esPersonalizada ? '<span class="badge-personalizado" style="margin-left: 6px;">Personalizada</span>' : ''}
        </td>
        <td style="text-align: center;">
          <button type="button" class="btn btn-sm btn-secundario" data-editar-cred="${esc(g.cod)}" title="Editar usuario y clave">
            Cambiar
          </button>
        </td>
      </tr>`;
    }).join("") || `<tr><td colspan="5" style="text-align: center; padding: 20px; color: var(--suave);">No se encontraron asesores con ese filtro.</td></tr>`;
  }

  $("btn-gestionar-credenciales")?.addEventListener("click", abrirModalTodosAccesos);
  $("btn-cerrar-mta")?.addEventListener("click", cerrarModalTodosAccesos);
  $("modal-todos-accesos")?.addEventListener("click", (e) => {
    if (e.target.id === "modal-todos-accesos") cerrarModalTodosAccesos();
  });

  $("mta-filtro")?.addEventListener("input", pintarTablaTodosAccesos);

  // Exportar credenciales a CSV
  $("mta-btn-exportar")?.addEventListener("click", () => {
    const listaG = grupos(estado.facturas);
    const lineas = ["Zona,Asesor Comercial,Telefono,Usuario Login,Contrasena,Tipo"];
    listaG.forEach((g) => {
      const v = buscarVendedor(g.cod, null, g.zona);
      const cred = obtenerCredencialVendedor(g.cod, g.zona);
      lineas.push(`"${g.zona || v.zona || ""}","${(v.nombre || g.cod).replace(/"/g, '""')}","${v.telefono || ""}","${cred.usuario}","${cred.clave}","${cred.esPersonalizada ? "Personalizada" : "Por defecto"}"`);
    });
    const blob = new Blob([lineas.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `credenciales_asesores_beval_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    aviso("Archivo CSV con los accesos descargado");
  });

  // ------------------------------------------
  // ACTUALIZADOR DE VENDEDORES (INGRESOS Y EGRESOS EXCEL + SUPABASE)
  // ------------------------------------------
  let previewExcelVendedores = [];

  function obtenerCatalogoCompletoDirectorio() {
    const mapa = new Map();
    const agregar = (raw) => {
      const reg = normalizarRegistroDirectorio(raw);
      if (!reg.clave) return;
      const prev = mapa.get(reg.clave) || {};
      mapa.set(reg.clave, {
        ...prev,
        ...reg,
        codigo: reg.codigo || prev.codigo || "",
        zona: reg.zona || prev.zona || "",
        telefono: reg.telefono || prev.telefono || "",
        analistaAsignado: reg.analistaAsignado || prev.analistaAsignado || "",
      });
    };
    (C.VENDEDORES_DEFAULT || []).forEach(agregar);
    if (estado.vendedores) {
      for (const v of estado.vendedores.values()) agregar(v);
    }
    if (estado.directorioOverrides) {
      for (const ov of estado.directorioOverrides.values()) agregar(ov);
    }
    const facAnalistaPorZona = new Map();
    (estado.facturas || []).forEach((f) => {
      if (f.zona && f.analista) facAnalistaPorZona.set(String(f.zona).toUpperCase(), f.analista);
    });
    return [...mapa.values()]
      .map((reg) => ({
        ...reg,
        analistaAsignado: reg.analistaAsignado || facAnalistaPorZona.get(String(reg.zona || "").toUpperCase()) || ""
      }))
      .sort((a, b) => (a.zona || a.nombre).localeCompare(b.zona || b.nombre, "es", { numeric: true }));
  }

  function actualizarEstadoNubeDirectorioUI() {
    const st = $("excel-vend-sync-estado");
    const btnSql = $("btn-copiar-sql-directorio");
    const btnCon = $("btn-conectar-nube-vend");
    if (st) {
      st.textContent = estado.directorioNubeActiva
        ? "Sincronizado en la nube (Supabase · tabla directorio_vendedores): visible para todo el equipo."
        : "Guardado en este navegador (si creas 'directorio_vendedores' en Supabase o subes el config.js descargado se sincroniza a todo el equipo).";
    }
    if (btnSql) btnSql.hidden = Boolean(estado.directorioNubeActiva);
    if (btnCon) btnCon.hidden = Boolean(estado.directorioNubeActiva);
  }

  function pintarTablaDirectorioActual() {
    const tbody = $("tabla-directorio-actual-vend")?.querySelector("tbody");
    const filtro = claveDirectorio($("filtro-dir-vend")?.value || "");
    const lista = obtenerCatalogoCompletoDirectorio().filter((r) => {
      if (!filtro) return true;
      return claveDirectorio(`${r.zona} ${r.codigo} ${r.nombre} ${r.telefono} ${r.activo ? "ACTIVO" : "EGRESADO"}`).includes(filtro);
    });
    if ($("dir-vend-conteo")) $("dir-vend-conteo").textContent = ent(lista.length);
    if (!tbody) return;

    tbody.innerHTML = lista.map((r) => {
      const dest = resolverDestinoWhatsAppVendedor(r, r.analistaAsignado ? [{ analista: r.analistaAsignado, zona: r.zona }] : [], r.nombre);
      const esVac = r.esVacante || esValorVacante(r.nombre);
      const badge = r.activo !== false
        ? `<span class="badge-estado-activo">Activo</span>`
        : `<span class="badge-estado-egresado">${esVac ? "Vacante" : "Egresado"}</span>`;
      const destHtml = r.activo !== false
        ? `<span style="font-size:12px;">${esc(r.telefono || "Sin teléfono")}</span>`
        : `<span style="font-size:11.5px; color:#b45309; font-weight:600;">${esc(dest.etiquetaCorta)}${dest.telefono ? ` (${esc(dest.telefono)})` : ""}</span>`;
      const btnToggle = r.activo !== false
        ? `<button type="button" class="btn btn-sm" data-dir-toggle-egreso="${esc(r.clave)}" style="font-size:11px;">Egreso / Vacante</button>`
        : `<button type="button" class="btn btn-sm btn-secundario" data-dir-reactivar="${esc(r.clave)}" style="font-size:11px;">Reactivar</button>`;
      const btnEditar = `<button type="button" class="btn btn-sm" data-dir-editar="${esc(r.clave)}" style="font-size:11px;">Editar</button>`;

      return `<tr>
        <td style="font-weight:700; color:var(--suave);">${esc(r.zona || r.codigo || "—")}</td>
        <td><strong>${esc(r.nombre)}</strong><br><small style="color:var(--suave); font-size:11px;">Cód: ${esc(r.codigo || "—")}</small></td>
        <td>${badge}</td>
        <td>${destHtml}</td>
        <td style="text-align:center;"><div style="display:inline-flex; gap:5px;">${btnEditar}${btnToggle}</div></td>
      </tr>`;
    }).join("") || `<tr><td colspan="5" style="text-align:center; padding:18px; color:var(--suave);">Sin resultados.</td></tr>`;
  }

  function pintarTablaSupervisores() {
    const tbody = $("tabla-supervisores-dir")?.querySelector("tbody");
    if (!tbody) return;
    const lista = obtenerListaSupervisores();
    tbody.innerHTML = lista.map((s) => `<tr>
      <td><strong>${esc(s.nombre)}</strong></td>
      <td>${esc(s.telefono || "Sin teléfono")}</td>
      <td style="text-align:center;">
        <button type="button" class="btn btn-sm btn-secundario" data-sup-editar="${esc(s.nombre)}" style="font-size:11px;">Editar Tel</button>
      </td>
    </tr>`).join("") || `<tr><td colspan="3" style="text-align:center; padding:14px; color:var(--suave);">Sin supervisores registrados.</td></tr>`;
  }

  function pintarPreviewExcelVendedores() {
    const wrap = $("preview-excel-vend-wrap");
    const tbody = $("tabla-preview-excel-vend")?.querySelector("tbody");
    const resEl = $("preview-excel-vend-resumen");
    if (!wrap || !tbody) return;

    if (previewExcelVendedores.length === 0) {
      wrap.hidden = true;
      tbody.innerHTML = "";
      return;
    }

    const catalogoActual = obtenerCatalogoCompletoDirectorio();
    const activosPorZona = new Map();
    catalogoActual.forEach((x) => {
      const zn = String(x.zona || "").replace(/^Z0*/, "").toUpperCase();
      if (zn && !esValorVacante(x.nombre) && x.activo !== false) {
        if (!activosPorZona.has(zn)) activosPorZona.set(zn, []);
        activosPorZona.get(zn).push(x);
      }
    });

    let cantIng = 0, cantEgr = 0, cantAct = 0, cantVac = 0;

    tbody.innerHTML = previewExcelVendedores.map((r) => {
      const zn = String(r.zona || "").replace(/^Z0*/, "").toUpperCase();
      const prevZona = zn ? (activosPorZona.get(zn) || []) : [];
      const esMismoEnZona = prevZona.some((oldObj) => sonMismoAsesor(oldObj, r));
      const existeEnCatalogo = catalogoActual.some((x) => sonMismoAsesor(x, r));
      let movLabel = "Actualización";
      let badgeCls = "badge-estado-activo";

      if (r.esVacante) {
        cantVac++;
        movLabel = r.destinoEgreso === "reemplazo" ? "Vacante → Supervisor" : "Vacante → Analista";
        badgeCls = "badge-estado-egresado";
      } else if (r.activo === false) {
        cantEgr++;
        movLabel = "Egreso";
        badgeCls = "badge-estado-egresado";
      } else if (esMismoEnZona) {
        cantAct++;
        movLabel = "Actualizado";
      } else if (prevZona.length > 0) {
        cantIng++;
        movLabel = "Reemplazo en Zona";
      } else if (existeEnCatalogo) {
        cantAct++;
        movLabel = "Actualizado";
      } else {
        cantIng++;
        movLabel = "Nuevo Ingreso";
      }

      const destDesc = r.activo === false
        ? (r.destinoEgreso === "reemplazo"
            ? `${r.reemplazoNombre || "Supervisor"} (${r.reemplazoTelefono || r.telefono || "Sin tel."})`
            : r.destinoEgreso === "omitir"
              ? "Omitir envío"
              : `Analista: ${r.analistaAsignado || "Según zona"}`)
        : "Envío directo al representante";

      return `<tr>
        <td><span class="${badgeCls}">${esc(movLabel)}</span></td>
        <td>${esc(r.zona || r.codigo || "—")}</td>
        <td><strong>${esc(r.nombre)}</strong></td>
        <td>${esc((r.activo === false ? (r.reemplazoTelefono || r.telefono) : r.telefono) || "Sin tel.")}</td>
        <td>${esc(destDesc)}</td>
        <td style="font-size:11px; color:var(--tx-2);">${esc(r.motivoEgreso || "—")}</td>
      </tr>`;
    }).join("");

    if (resEl) {
      resEl.textContent = `${previewExcelVendedores.length} registros leídos: ${cantIng} ingreso/reemplazo(s), ${cantVac} vacante(s), ${cantEgr} egreso(s), ${cantAct} sin cambio/actualizados.`;
    }
    wrap.hidden = false;
  }

  function mapearFilaExcelVendedor(rawObj) {
    const normObj = {};
    Object.entries(rawObj || {}).forEach(([k, val]) => {
      const ck = claveDirectorio(k).replace(/\s+/g, "_");
      normObj[ck] = val;
    });
    const pick = (...keys) => {
      for (const k of keys) {
        if (normObj[k] !== undefined && normObj[k] !== null && String(normObj[k]).trim() !== "") {
          return String(normObj[k]).trim();
        }
      }
      return "";
    };

    const zonaRaw = pick("ZONA", "ZONA_ASIGNADA");
    const codigo = pick("CODIGO_VENDEDOR", "CODIGO", "COD", "COD_VENDEDOR", "ID");
    const nombreRaw = pick("REPRESENTANTE_DE_VENTAS", "REPRESENTANTE", "NOMBRE", "ASESOR", "ASESOR_COMERCIAL", "VENDEDOR", "NOMBRE_COMPLETO");
    const supervisor = pick("SUPERVISOR_DE_VENTAS", "SUPERVISOR", "SUPERVISOR_ZONA");
    const analista = pick("EJECUTIVO_DE_CREDITO_Y_COBRANZA", "EJECUTIVO_DE_CREDITO", "EJECUTIVO_CREDITO", "ANALISTA_ASIGNADO", "ANALISTA", "ANALISTA_ZONA");
    const tel1 = normalizarTelefonoMostrar(pick("TELEFONO_1", "TELEFONO", "WHATSAPP", "CELULAR", "TEL_1", "TEL", "NUMERO"));
    const tel2 = normalizarTelefonoMostrar(pick("TELEFONO_2", "TEL_2", "WHATSAPP_2"));
    const telefono = tel1 || tel2;
    const estadoRaw = pick("ESTADO", "ESTATUS", "MOVIMIENTO", "TIPO", "ACTIVO", "SITUACION");
    const destRaw = pick("DESTINO_EGRESO", "DESTINO", "REASIGNAR_A", "DERIVAR_A");

    if (!nombreRaw && !codigo && !zonaRaw && !supervisor) return null;

    if (supervisor && !esValorVacante(supervisor) && !/^oficina$/i.test(supervisor)) {
      const supActual = obtenerListaSupervisores().find((s) => normalizarTexto(s.nombre) === normalizarTexto(supervisor));
      if (!supActual) guardarTelefonoSupervisor(supervisor, "");
    }

    const zonaNorm = zonaRaw
      ? (/^z/i.test(zonaRaw) || !/^\d+$/.test(zonaRaw) ? zonaRaw.toUpperCase() : `Z${zonaRaw.padStart(3, "0")}`)
      : "";
    const esVac = esValorVacante(nombreRaw) || /vacante/i.test(estadoRaw);

    if (esVac) {
      const supValido = supervisor && !esValorVacante(supervisor) && !/^oficina$/i.test(supervisor);
      const telSup = supValido ? obtenerTelefonoSupervisor(supervisor) : "";
      const telAna = analista ? obtenerTelefonoAnalista(analista) : "";
      if (supValido && telSup && !destRaw.toUpperCase().includes("ANALISTA")) {
        return {
          ...normalizarRegistroDirectorio({
            codigo: codigo || (zonaNorm ? zonaNorm.replace(/^Z0*/, "") : ""),
            zona: zonaNorm,
            nombre: zonaNorm ? `VACANTE (${zonaNorm})` : "VACANTE",
            telefono: telSup,
            estado: "EGRESADO",
            destino_egreso: "reemplazo",
            reemplazo_nombre: `${supervisor} (Supervisor)`,
            reemplazo_telefono: telSup,
            analista_asignado: analista,
            observacion: `Zona vacante · Supervisor ${supervisor}`,
          }),
          esVacante: true,
          supervisorVacante: supervisor,
        };
      }
      const motivoFallback = supValido && !telSup
        ? `Zona vacante · Sup. ${supervisor} sin tel., derivado a Analista ${analista || "Zona"}`
        : `Zona vacante · Derivado a Analista ${analista || "Zona"}`;
      return {
        ...normalizarRegistroDirectorio({
          codigo: codigo || (zonaNorm ? zonaNorm.replace(/^Z0*/, "") : ""),
          zona: zonaNorm,
          nombre: zonaNorm ? `VACANTE (${zonaNorm})` : "VACANTE",
          telefono: telAna,
          estado: "EGRESADO",
          destino_egreso: "analista",
          analista_asignado: analista,
          observacion: motivoFallback,
        }),
        esVacante: true,
        supervisorVacante: supValido ? supervisor : "",
      };
    }

    return {
      ...normalizarRegistroDirectorio({
        codigo,
        zona: zonaNorm,
        nombre: nombreRaw || codigo || zonaNorm,
        telefono,
        estado: estadoRaw || "ACTIVO",
        destino_egreso: destRaw || "ANALISTA",
        reemplazo_nombre: pick("REEMPLAZO_NOMBRE", "REEMPLAZO", "NOMBRE_REEMPLAZO", "NUEVO_ASESOR"),
        reemplazo_telefono: normalizarTelefonoMostrar(pick("REEMPLAZO_TELEFONO", "TEL_REEMPLAZO", "TELEFONO_REEMPLAZO", "WHATSAPP_REEMPLAZO")),
        analista_asignado: analista,
        observacion: pick("OBSERVACION", "MOTIVO", "MOTIVO_EGRESO", "NOTA", "COMENTARIO"),
      }),
      esVacante: false,
      supervisorVacante: "",
    };
  }

  function parsearMatrizCsv(texto) {
    const s = String(texto || "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    if (!s.trim()) return [];
    const primeraLinea = s.split("\n")[0] || "";
    const sep = (primeraLinea.match(/;/g) || []).length > (primeraLinea.match(/,/g) || []).length ? ";" : ",";
    const filas = [];
    let fila = [];
    let cur = "";
    let enCom = false;

    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '"') {
        if (enCom && s[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          enCom = !enCom;
        }
      } else if (ch === sep && !enCom) {
        fila.push(cur.trim());
        cur = "";
      } else if (ch === "\n" && !enCom) {
        fila.push(cur.trim());
        if (fila.some((c) => c !== "")) filas.push(fila);
        fila = [];
        cur = "";
      } else {
        cur += ch;
      }
    }
    fila.push(cur.trim());
    if (fila.some((c) => c !== "")) filas.push(fila);
    return filas;
  }

  function convertirMatrizAObjetosConDeteccion(matriz) {
    if (!Array.isArray(matriz) || matriz.length < 2) return [];
    let idxCab = 0;
    const limite = Math.min(15, matriz.length);
    for (let i = 0; i < limite; i++) {
      const filaTxt = (matriz[i] || []).map((c) => claveDirectorio(c)).join(" | ");
      if (filaTxt.includes("ZONA") && (filaTxt.includes("REPRESENTANTE") || filaTxt.includes("ASESOR") || filaTxt.includes("NOMBRE") || filaTxt.includes("VENDEDOR") || filaTxt.includes("SUPERVISOR"))) {
        idxCab = i;
        break;
      }
    }
    const headers = (matriz[idxCab] || []).map((h, i) => String(h || `COL_${i}`).trim());
    return matriz.slice(idxCab + 1).map((fila) => {
      const obj = {};
      headers.forEach((h, i) => { obj[h] = fila?.[i] ?? ""; });
      return obj;
    });
  }

  async function procesarArchivoExcelVendedores(file) {
    if (!file) return;
    try {
      let matriz = [];
      if (window.XLSX && !/\.csv$/i.test(file.name)) {
        const buf = await file.arrayBuffer();
        const wb = window.XLSX.read(buf, { type: "array" });
        const primeraHoja = wb.SheetNames[0];
        if (primeraHoja) {
          matriz = window.XLSX.utils.sheet_to_json(wb.Sheets[primeraHoja], { header: 1, defval: "" });
        }
      } else {
        const txt = await file.text();
        matriz = parsearMatrizCsv(txt);
      }

      const filasRaw = convertirMatrizAObjetosConDeteccion(matriz);
      previewExcelVendedores = filasRaw.map(mapearFilaExcelVendedor).filter(Boolean);
      if (previewExcelVendedores.length === 0) {
        aviso("No se encontraron filas válidas en el archivo. Revisa que tenga columnas Zona / Representante / Teléfono.");
        return;
      }
      pintarTablaSupervisores();
      pintarPreviewExcelVendedores();
      aviso(`${previewExcelVendedores.length} registros leídos de ${file.name}. Revisa la vista previa y presiona Aplicar Cambios.`);
    } catch (err) {
      console.error("Error leyendo Excel de vendedores:", err);
      aviso("No se pudo leer el archivo Excel/CSV: " + (err?.message || err));
    }
  }

  async function aplicarRegistrosDirectorio(registros) {
    if (!Array.isArray(registros) || registros.length === 0) return;

    // 1. Mapa actual de vendedores por Zona para detectar reemplazos o vacantes en zonas con facturas viejas
    const porZonaActual = new Map();
    const registrarEnZona = (z, obj) => {
      const zn = String(z || "").replace(/^Z0*/, "").toUpperCase();
      if (!zn || !obj?.nombre) return;
      if (!porZonaActual.has(zn)) porZonaActual.set(zn, new Map());
      porZonaActual.get(zn).set(claveDirectorio(obj.nombre), obj);
    };
    (C.VENDEDORES_DEFAULT || []).forEach((v) => registrarEnZona(v.zona, v));
    if (estado.vendedores) {
      for (const v of estado.vendedores.values()) registrarEnZona(v.zona, v);
    }
    if (estado.directorioOverrides) {
      for (const v of estado.directorioOverrides.values()) registrarEnZona(v.zona, v);
    }

    const todosAAplicar = [];

    registros.forEach((raw) => {
      const reg = normalizarRegistroDirectorio(raw);
      if (!reg.clave) return;
      const regFinal = { ...reg, esVacante: Boolean(raw.esVacante), supervisorVacante: raw.supervisorVacante || "" };
      todosAAplicar.push(regFinal);

      // Si el registro tiene una Zona específica, comparar con representantes previos de esa Zona
      const zn = String(regFinal.zona || "").replace(/^Z0*/, "").toUpperCase();
      if (zn && porZonaActual.has(zn)) {
        for (const [oldClave, oldObj] of porZonaActual.get(zn).entries()) {
          const mismoAsesor = regFinal.activo !== false && sonMismoAsesor(oldObj, regFinal);
          if (oldClave === regFinal.clave) continue;

          if (mismoAsesor) {
            // Es la misma persona con nombre corto/largo (ej. FAYNES CAROLINA MALAVE FE <-> FAYNES MALAVE): mantener ACTIVO y actualizar teléfono
            todosAAplicar.push(normalizarRegistroDirectorio({
              codigo: regFinal.codigo || oldObj.codigo || zn,
              zona: regFinal.zona || oldObj.zona,
              nombre: oldObj.nombre,
              telefono: regFinal.telefono || oldObj.telefono || "",
              estado: "ACTIVO",
              analista_asignado: regFinal.analistaAsignado || oldObj.analistaAsignado || "",
              observacion: regFinal.motivoEgreso || "",
            }));
          } else if (regFinal.activo !== false) {
            // Persona realmente distinta en la misma Zona -> marcar anterior como reemplazado
            todosAAplicar.push(normalizarRegistroDirectorio({
              codigo: oldObj.codigo || zn,
              zona: regFinal.zona,
              nombre: oldObj.nombre,
              telefono: regFinal.telefono || "",
              estado: "EGRESADO",
              destino_egreso: "reemplazo",
              reemplazo_nombre: regFinal.nombre,
              reemplazo_telefono: regFinal.telefono || "",
              analista_asignado: regFinal.analistaAsignado || oldObj.analistaAsignado || "",
              observacion: `Zona ${regFinal.zona} reasignada a ${regFinal.nombre}`,
            }));
          } else {
            // La zona quedó Vacante o Egresada -> heredar Supervisor / Analista asignado
            todosAAplicar.push({
              ...normalizarRegistroDirectorio({
                codigo: oldObj.codigo || zn,
                zona: regFinal.zona,
                nombre: oldObj.nombre,
                telefono: regFinal.reemplazoTelefono || regFinal.telefono || "",
                estado: "EGRESADO",
                destino_egreso: regFinal.destinoEgreso,
                reemplazo_nombre: regFinal.reemplazoNombre,
                reemplazo_telefono: regFinal.reemplazoTelefono,
                analista_asignado: regFinal.analistaAsignado || oldObj.analistaAsignado || "",
                observacion: regFinal.motivoEgreso || `Zona ${regFinal.zona} vacante`,
              }),
              esVacante: Boolean(regFinal.esVacante),
            });
          }
        }
      }
    });

    todosAAplicar.forEach((reg) => {
      estado.directorioOverrides.set(reg.clave, reg);
      if (reg.activo === false && reg.destinoEgreso === "omitir") {
        guardarTelefonoCustom(reg.nombre, "");
      } else if (reg.activo === false && (reg.reemplazoTelefono || reg.telefono)) {
        guardarTelefonoCustom(reg.nombre, reg.reemplazoTelefono || reg.telefono);
      } else if (reg.telefono && reg.activo !== false) {
        guardarTelefonoCustom(reg.nombre, reg.telefono);
      }
      if (estado.vendedores) {
        const prev = estado.vendedores.get(reg.clave) || estado.vendedores.get(reg.nombre.toUpperCase()) || {};
        const merged = { ...prev, ...reg };
        estado.vendedores.set(reg.nombre.toUpperCase(), merged);
        if (reg.codigo) estado.vendedores.set(String(reg.codigo), merged);
      }
    });
    guardarDirectorioOverrides(estado.directorioOverrides);

    const sincronizadoNube = await sincronizarDirectorioRemoto(todosAAplicar);

    pintarVendedores();
    actualizarBarraEnvioRapido();
    actualizarModalMasivo();
    pintarTablaDirectorioActual();
    pintarTablaSupervisores();
    actualizarEstadoNubeDirectorioUI();
    aviso(
      sincronizadoNube
        ? `${registros.length} actualización(es) aplicadas y sincronizadas en Supabase para todo el equipo.`
        : `${registros.length} actualización(es) aplicadas en el navegador. Descarga config.js o conecta Supabase para compartirlas.`
    );
  }

  function abrirModalExcelVendedores() {
    if (!esAdmin()) return;
    actualizarEstadoNubeDirectorioUI();
    pintarPreviewExcelVendedores();
    pintarTablaSupervisores();
    pintarTablaDirectorioActual();
    $("modal-excel-vendedores").hidden = false;
  }

  function cerrarModalExcelVendedores() {
    $("modal-excel-vendedores").hidden = true;
  }

  $("btn-abrir-excel-vendedores")?.addEventListener("click", abrirModalExcelVendedores);
  $("btn-cerrar-excel-vend")?.addEventListener("click", cerrarModalExcelVendedores);
  $("modal-excel-vendedores")?.addEventListener("click", (e) => {
    if (e.target.id === "modal-excel-vendedores") cerrarModalExcelVendedores();
  });

  $("filtro-dir-vend")?.addEventListener("input", pintarTablaDirectorioActual);

  $("input-excel-vendedores")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) procesarArchivoExcelVendedores(file);
    e.target.value = "";
  });

  const dropExcel = $("drop-excel-vend");
  if (dropExcel) {
    dropExcel.addEventListener("dragover", (e) => { e.preventDefault(); dropExcel.classList.add("arrastrando"); });
    dropExcel.addEventListener("dragleave", () => dropExcel.classList.remove("arrastrando"));
    dropExcel.addEventListener("drop", (e) => {
      e.preventDefault();
      dropExcel.classList.remove("arrastrando");
      const file = e.dataTransfer?.files?.[0];
      if (file) procesarArchivoExcelVendedores(file);
    });
  }

  $("btn-aplicar-excel-vend")?.addEventListener("click", async () => {
    if (previewExcelVendedores.length === 0) return;
    const lista = [...previewExcelVendedores];
    previewExcelVendedores = [];
    pintarPreviewExcelVendedores();
    await aplicarRegistrosDirectorio(lista);
  });

  $("btn-descartar-preview-vend")?.addEventListener("click", () => {
    previewExcelVendedores = [];
    pintarPreviewExcelVendedores();
  });

  $("btn-descargar-plantilla-vend")?.addEventListener("click", () => {
    const filas = obtenerCatalogoCompletoDirectorio().map((r) => ({
      Codigo: r.codigo || "",
      Zona: r.zona || "",
      Nombre: r.nombre || "",
      Telefono: r.telefono || "",
      Estado: r.activo === false ? "EGRESADO" : "ACTIVO",
      Destino_Egreso: r.activo === false ? String(r.destinoEgreso || "ANALISTA").toUpperCase() : "ANALISTA",
      Reemplazo_Nombre: r.reemplazoNombre || "",
      Reemplazo_Telefono: r.reemplazoTelefono || "",
      Analista_Asignado: r.analistaAsignado || "",
      Observacion: r.motivoEgreso || ""
    }));
    if (window.XLSX) {
      const ws = window.XLSX.utils.json_to_sheet(filas);
      const wb = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(wb, ws, "Ingresos_y_Egresos");
      window.XLSX.writeFile(wb, `plantilla_ingresos_egresos_beval_${new Date().toISOString().slice(0, 10)}.xlsx`);
      aviso("Plantilla Excel (.xlsx) descargada");
    } else {
      const cab = Object.keys(filas[0] || { Codigo: "", Zona: "", Nombre: "", Telefono: "", Estado: "" });
      const csv = [cab.join(";"), ...filas.map((f) => cab.map((c) => `"${String(f[c] ?? "").replace(/"/g, '""')}"`).join(";"))].join("\r\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `plantilla_ingresos_egresos_beval_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      aviso("Plantilla CSV descargada");
    }
  });

  let excelEditBase = null;

  function abrirInlineEditorExcel(modo, base = null) {
    const card = $("excel-inline-editor");
    if (!card) return;
    excelEditBase = base || null;
    const titulo = $("ex-ed-titulo");
    if (titulo) {
      titulo.textContent = modo === "nuevo"
        ? "Nuevo Asesor / Representante"
        : modo === "egreso"
          ? `Marcar Egreso / Derivación · ${base?.nombre || ""}`
          : modo === "reactivar"
            ? `Reactivar Asesor · ${base?.nombre || ""}`
            : `Editar Representante · ${base?.nombre || ""}`;
    }

    const zonaEl = $("ex-ed-zona");
    const codEl = $("ex-ed-codigo");
    const nomEl = $("ex-ed-nombre");
    const telEl = $("ex-ed-tel");
    const estEl = $("ex-ed-estado");
    const respEl = $("ex-ed-resp");
    const respTelEl = $("ex-ed-resp-tel");

    if (modo === "nuevo" || !base) {
      if (zonaEl) zonaEl.value = "";
      if (codEl) codEl.value = "";
      if (nomEl) nomEl.value = "";
      if (telEl) telEl.value = "";
      if (estEl) estEl.value = "activo";
      if (respEl) respEl.value = "";
      if (respTelEl) respTelEl.value = "";
    } else {
      if (zonaEl) zonaEl.value = base.zona || "";
      if (codEl) codEl.value = base.codigo || "";
      if (nomEl) nomEl.value = base.nombre || "";
      if (telEl) telEl.value = base.telefono || "";
      let estVal = "activo";
      if (modo === "egreso" || (modo !== "reactivar" && base.activo === false)) {
        const dest = String(base.destinoEgreso || "").toLowerCase();
        estVal = dest === "supervisor" ? "vacante_sup"
          : dest === "reemplazo" ? "reemplazo"
          : dest === "omitir" ? "omitir"
          : "analista";
      }
      if (estEl) estEl.value = estVal;
      const supSug = obtenerSupervisorPorZona(base.zona) || base.supervisor || "";
      const respNombre = base.reemplazoNombre || (estVal === "vacante_sup" ? supSug : "") || "";
      const respTel = base.reemplazoTelefono || (estVal === "vacante_sup" ? obtenerTelefonoSupervisor(respNombre) : "") || "";
      if (respEl) respEl.value = respNombre;
      if (respTelEl) respTelEl.value = respTel;
    }

    card.hidden = false;
    card.scrollIntoView({ behavior: "smooth", block: "nearest" });
    (modo === "egreso" ? estEl : nomEl)?.focus();
  }

  $("btn-ex-cancelar-inline")?.addEventListener("click", () => {
    excelEditBase = null;
    if ($("excel-inline-editor")) $("excel-inline-editor").hidden = true;
  });

  $("btn-ex-guardar-inline")?.addEventListener("click", async () => {
    const zona = ($("ex-ed-zona")?.value || "").trim().toUpperCase();
    const codigo = ($("ex-ed-codigo")?.value || "").trim() || zona.replace(/^Z0*/i, "");
    const nombre = ($("ex-ed-nombre")?.value || "").trim().toUpperCase();
    const tel = normalizarTelefonoMostrar($("ex-ed-tel")?.value || "");
    const situacion = $("ex-ed-estado")?.value || "activo";
    const resp = ($("ex-ed-resp")?.value || "").trim().toUpperCase();
    const respTel = normalizarTelefonoMostrar($("ex-ed-resp-tel")?.value || "");

    if (!nombre && !zona) {
      aviso("Indica al menos el nombre del representante o la zona.");
      return;
    }

    let activo = true;
    let destinoEgreso = "analista";
    let telFinal = tel;
    let reemplazoNombre = "";
    let reemplazoTelefono = "";
    let supervisor = "";
    let supervisorTelefono = "";
    let obs = "Editado en directorio";

    if (situacion === "vacante_sup") {
      activo = false;
      destinoEgreso = "supervisor";
      supervisor = resp;
      supervisorTelefono = respTel;
      telFinal = respTel || (resp ? obtenerTelefonoSupervisor(resp) : "") || "";
      if (resp && respTel) guardarTelefonoSupervisor(resp, respTel);
      obs = `Vacante a Supervisor${resp ? `: ${resp}` : ""}`;
    } else if (situacion === "reemplazo") {
      activo = false;
      destinoEgreso = "reemplazo";
      reemplazoNombre = resp;
      reemplazoTelefono = respTel;
      telFinal = respTel;
      obs = `Reemplazo${resp ? `: ${resp}` : ""}`;
    } else if (situacion === "analista") {
      activo = false;
      destinoEgreso = "analista";
      telFinal = excelEditBase?.analistaAsignado ? obtenerTelefonoAnalista(excelEditBase.analistaAsignado) : "";
      obs = "Egresado / Vacante (envía a Analista)";
    } else if (situacion === "omitir") {
      activo = false;
      destinoEgreso = "omitir";
      telFinal = "";
      obs = "Egresado (envío omitido)";
    } else {
      obs = excelEditBase ? "Editado en directorio" : "Ingreso manual";
    }

    const reg = normalizarRegistroDirectorio({
      ...(excelEditBase || {}),
      zona,
      codigo,
      nombre: nombre || `VACANTE ${zona}`,
      telefono: telFinal,
      activo,
      estado: activo ? "ACTIVO" : "EGRESADO",
      destino_egreso: destinoEgreso,
      reemplazo_nombre: reemplazoNombre,
      reemplazo_telefono: reemplazoTelefono,
      supervisor,
      supervisor_telefono: supervisorTelefono,
      observacion: obs,
    });

    excelEditBase = null;
    if ($("excel-inline-editor")) $("excel-inline-editor").hidden = true;
    await aplicarRegistrosDirectorio([reg]);
  });

  $("btn-nuevo-ingreso-manual")?.addEventListener("click", () => {
    abrirInlineEditorExcel("nuevo", null);
  });

  $("tabla-directorio-actual-vend")?.addEventListener("click", (e) => {
    const btnEd = e.target.closest("[data-dir-editar]");
    if (btnEd) {
      const base = obtenerCatalogoCompletoDirectorio().find((x) => x.clave === btnEd.dataset.dirEditar);
      if (base) abrirInlineEditorExcel("editar", base);
      return;
    }
    const btnEg = e.target.closest("[data-dir-toggle-egreso]");
    if (btnEg) {
      const base = obtenerCatalogoCompletoDirectorio().find((x) => x.clave === btnEg.dataset.dirToggleEgreso);
      if (base) abrirInlineEditorExcel("egreso", base);
      return;
    }
    const btnRe = e.target.closest("[data-dir-reactivar]");
    if (btnRe) {
      const base = obtenerCatalogoCompletoDirectorio().find((x) => x.clave === btnRe.dataset.dirReactivar);
      if (base) abrirInlineEditorExcel("reactivar", base);
    }
  });

  $("btn-editar-supervisores")?.addEventListener("click", () => {
    const wrap = $("panel-supervisores-wrap");
    if (!wrap) return;
    pintarTablaSupervisores();
    wrap.hidden = !wrap.hidden;
  });

  $("btn-cerrar-supervisores")?.addEventListener("click", () => {
    if ($("sup-inline-editor")) $("sup-inline-editor").hidden = true;
    if ($("panel-supervisores-wrap")) $("panel-supervisores-wrap").hidden = true;
  });

  function abrirInlineEditorSupervisor(nom = "", tel = "") {
    const card = $("sup-inline-editor");
    if (!card) return;
    if ($("sup-ed-nombre")) $("sup-ed-nombre").value = nom || "";
    if ($("sup-ed-tel")) $("sup-ed-tel").value = tel || "";
    card.hidden = false;
    (nom ? $("sup-ed-tel") : $("sup-ed-nombre"))?.focus();
  }

  $("btn-agregar-supervisor")?.addEventListener("click", () => {
    abrirInlineEditorSupervisor("", "");
  });

  $("btn-sup-cancelar-inline")?.addEventListener("click", () => {
    if ($("sup-inline-editor")) $("sup-inline-editor").hidden = true;
  });

  $("btn-sup-guardar-inline")?.addEventListener("click", () => {
    const nom = ($("sup-ed-nombre")?.value || "").trim().toUpperCase();
    const tel = ($("sup-ed-tel")?.value || "").trim();
    if (!nom) {
      aviso("Escribe el nombre del Supervisor.");
      return;
    }
    guardarTelefonoSupervisor(nom, tel);
    if ($("sup-inline-editor")) $("sup-inline-editor").hidden = true;
    pintarTablaSupervisores();
    pintarVendedores();
    aviso(`Supervisor guardado: ${nom}`);
  });

  $("tabla-supervisores-dir")?.addEventListener("click", (e) => {
    const btnSup = e.target.closest("[data-sup-editar]");
    if (!btnSup) return;
    const nom = btnSup.dataset.supEditar;
    abrirInlineEditorSupervisor(nom, obtenerTelefonoSupervisor(nom));
  });

  $("btn-copiar-sql-directorio")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(SQL_DIRECTORIO_VENDEDORES);
      aviso("SQL copiado. Pégalo en Supabase SQL Editor para sincronizar Ingresos y Egresos en la nube.");
    } catch {
      prompt("Copia este SQL y ejecútalo en Supabase:", SQL_DIRECTORIO_VENDEDORES);
    }
  });

  $("btn-conectar-nube-vend")?.addEventListener("click", async () => {
    const ok = await cargarDirectorioRemoto(true);
    if (ok) {
      const locales = [...estado.directorioOverrides.values()];
      if (locales.length > 0) await sincronizarDirectorioRemoto(locales);
      pintarVendedores();
      pintarTablaDirectorioActual();
      actualizarEstadoNubeDirectorioUI();
      aviso("Tabla directorio_vendedores conectada y sincronizada en Supabase.");
    } else {
      actualizarEstadoNubeDirectorioUI();
      aviso("Aún no existe la tabla 'directorio_vendedores' en Supabase. Copia el SQL y ejecútalo allá primero.");
    }
  });

  $("btn-descargar-config-vend")?.addEventListener("click", () => {
    const lista = obtenerCatalogoCompletoDirectorio().map((r) => {
      const obj = { codigo: r.codigo || "", nombre: r.nombre, telefono: r.telefono || "", zona: r.zona || "" };
      if (r.activo === false) {
        obj.activo = false;
        obj.destinoEgreso = r.destinoEgreso || "analista";
        if (r.analistaAsignado) obj.analistaAsignado = r.analistaAsignado;
        if (r.reemplazoNombre) obj.reemplazoNombre = r.reemplazoNombre;
        if (r.reemplazoTelefono) obj.reemplazoTelefono = r.reemplazoTelefono;
        if (r.motivoEgreso) obj.motivoEgreso = r.motivoEgreso;
      }
      return obj;
    });
    const cloneCfg = { ...C, DIRECTORIO_NUBE_ACTIVO: Boolean(estado.directorioNubeActiva), VENDEDORES_DEFAULT: lista };
    const contenido = `// Datos públicos del proyecto Supabase y Google Sheets maestro\nwindow.APP_CONFIG = ${JSON.stringify(cloneCfg, null, 2)};\n`;
    const blob = new Blob([contenido], { type: "application/javascript;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "config.js";
    a.click();
    URL.revokeObjectURL(url);
    aviso("config.js actualizado descargado");
  });

  // ------------------------------------------
  // EJECUTOR DEL BOT WHATSAPP DENTRO DE LA PÁGINA
  // ------------------------------------------
  const BOT_BRIDGE_URL = "http://127.0.0.1:8765";
  const botUi = {
    tipo: "asesores",
    modo: "vencidas",
    dryRun: false,
    adjuntarImagen: true,
    sel: new Set(),
    inicializado: false,
    filtro: "",
    omitirEnviados: true,
    bridgeOnline: false,
    bridgeEstado: null,
    pollTimer: null,
    itemsActuales: [],
    previewId: "",
  };

  function ocultarConfirmacionBot() {
    if ($("bot-confirm-bar")) $("bot-confirm-bar").hidden = true;
  }

  function actualizarEtiquetaBotonIniciarBot() {
    const btnIni = $("btn-ejecutor-iniciar");
    if (!btnIni || botUi.bridgeEstado?.corriendo) return;
    const cant = botUi.itemsActuales.filter((it) => it.valido && botUi.sel.has(it.id) && (!botUi.omitirEnviados || !it.enviado_hoy)).length;
    btnIni.textContent = botUi.dryRun
      ? `▶ Iniciar Prueba Segura (${cant})`
      : `▶ Iniciar Envío Real (${cant})`;
  }

  function mostrarPreviewBotItem(item) {
    botUi.previewId = item ? item.id : "";
    const tit = $("bot-preview-titulo");
    const meta = $("bot-preview-meta");
    const txt = $("bot-preview-texto");
    if (tit) tit.textContent = item ? `Para: ${item.destinatario}` : "Vista previa del mensaje";
    if (meta) {
      meta.textContent = item
        ? `${item.zona || "—"} · Tel: ${item.telefono_raw || "Sin tel."} · ${ent(item.cant_facturas)} factura(s) · ${botUi.adjuntarImagen ? "Imagen PNG + Texto" : "Solo Texto"}`
        : "Selecciona cualquier fila para revisar el mensaje exacto antes de enviar.";
    }
    if (txt) {
      txt.textContent = item?.mensaje || "No hay texto generado para este destinatario.";
    }
    document.querySelectorAll("#tbody-ejecutor-bot tr[data-bot-row]").forEach((tr) => {
      tr.classList.toggle("fila-bot-activa", tr.dataset.botRow === botUi.previewId);
    });
  }

  function inicializarSeleccionBot() {
    const lista = construirCatalogoColaBot(botUi.tipo, botUi.modo);
    botUi.sel.clear();
    lista.forEach((it) => {
      if (it.valido && (!botUi.omitirEnviados || !it.enviado_hoy)) {
        botUi.sel.add(it.id);
      }
    });
    botUi.inicializado = true;
  }

  function actualizarUIBridgeBot(data) {
    botUi.bridgeEstado = data || null;
    botUi.bridgeOnline = Boolean(data && data.ok);

    const pill = $("bot-bridge-pill");
    const det = $("bot-bridge-detalle");
    const btnWa = $("btn-bot-abrir-wa");
    const btnIni = $("btn-ejecutor-iniciar");
    const btnDet = $("btn-ejecutor-detener");
    const progLbl = $("bot-progreso-lbl");
    const progCnt = $("bot-progreso-cnt");
    const progBar = $("bot-progreso-bar");

    if (!botUi.bridgeOnline) {
      if (pill) { pill.className = "bot-status-pill offline"; pill.textContent = "Puente local desconectado"; }
      if (det) det.innerHTML = 'Abre <strong>BEVAL - Conectar Bot WhatsApp</strong> en tu Escritorio y presiona <strong>Reconectar</strong>.';
      if (btnWa) btnWa.disabled = true;
      if (btnIni) { btnIni.disabled = false; actualizarEtiquetaBotonIniciarBot(); }
      if (btnDet) btnDet.hidden = true;
      return;
    }

    if (btnWa) btnWa.disabled = false;
    const waOk = data.whatsapp_puerto_abierto;
    if (data.corriendo) {
      if (pill) { pill.className = "bot-status-pill running"; pill.textContent = "Bot enviando..."; }
      if (det) det.textContent = `Procesando: ${data.actual || "..."} (${data.procesados} de ${data.total})`;
      if (btnIni) btnIni.disabled = true;
      if (btnDet) btnDet.hidden = false;
    } else {
      if (pill) { pill.className = "bot-status-pill online"; pill.textContent = waOk ? "Bot Conectado · WhatsApp Web Abierto" : "Bot Conectado · Abrir WhatsApp Web"; }
      if (det) det.textContent = data.ultimo_error
        ? `Último aviso: ${data.ultimo_error}`
        : (waOk ? "Listo para enviar usando tu sesión abierta de WhatsApp Web." : "Presiona 'Abrir WhatsApp Web (Bot)' o inicia el bot directamente.");
      if (btnIni) { btnIni.disabled = false; actualizarEtiquetaBotonIniciarBot(); }
      if (btnDet) btnDet.hidden = true;
    }

    const total = data.total || 0;
    const proc = data.procesados || 0;
    const pct = total > 0 ? Math.round((proc / total) * 100) : 0;
    if (progCnt) progCnt.textContent = `${proc} de ${total} (${data.enviados || 0} ok · ${data.omitidos || 0} omit. · ${data.errores || 0} err.)`;
    if (progBar) progBar.style.width = `${pct}%`;
    if (progLbl) progLbl.textContent = data.corriendo ? `Ejecutando (${pct}%)...` : (total > 0 ? "Ejecución finalizada" : "Cola lista para iniciar");

    // Marcar automáticamente en la app los envíos completados en modo real
    if (Array.isArray(data.items) && !data.dry_run) {
      let huboCambio = false;
      data.items.forEach((it) => {
        if (it.estado === "ENVIADO" && it.id) {
          if (botUi.tipo === "analistas") {
            if (!estado.wsAnalistasEnviados.has(it.id)) {
              estado.wsAnalistasEnviados.add(it.id);
              huboCambio = true;
            }
          } else if (!estado.wsEnviados.has(it.id)) {
            estado.wsEnviados.add(it.id);
            const vObj = buscarVendedor(it.id);
            if (vObj?.codigo) estado.wsEnviados.add(vObj.codigo);
            huboCambio = true;
          }
        }
      });
      if (huboCambio) {
        guardarWsEnviados(estado.wsEnviados);
        guardarWsAnalistasEnviados(estado.wsAnalistasEnviados);
        pintarVendedores();
        renderizarVistaAnalistas();
      }
    }
  }

  async function consultarEstadoBridgeBot(silencioso = true) {
    try {
      const resp = await fetch(`${BOT_BRIDGE_URL}/estado`, { method: "GET" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      actualizarUIBridgeBot(data);
      pintarTablaEjecutorBot();
      if (!data.corriendo && botUi.pollTimer) {
        clearInterval(botUi.pollTimer);
        botUi.pollTimer = null;
      }
      return data;
    } catch {
      actualizarUIBridgeBot(null);
      if (botUi.pollTimer) {
        clearInterval(botUi.pollTimer);
        botUi.pollTimer = null;
      }
      if (!silencioso) {
        aviso("No se detectó 0 - CONECTAR BOT EN PAGINA WEB.bat abierto en tu PC (puerto 8765).");
      }
      return null;
    }
  }

  function pintarTablaEjecutorBot() {
    const modoModalidad = $("bot-grupo-modalidad");
    if (modoModalidad) modoModalidad.hidden = botUi.tipo === "analistas";

    document.querySelectorAll("[data-bot-tipo]").forEach((b) => b.classList.toggle("activa", b.dataset.botTipo === botUi.tipo));
    document.querySelectorAll("[data-bot-modo]").forEach((b) => b.classList.toggle("activa", b.dataset.botModo === botUi.modo));
    document.querySelectorAll("[data-bot-dry]").forEach((b) => b.classList.toggle("activa", b.dataset.botDry === String(botUi.dryRun)));
    document.querySelectorAll("[data-bot-img]").forEach((b) => b.classList.toggle("activa", b.dataset.botImg === String(botUi.adjuntarImagen)));

    const catalogo = construirCatalogoColaBot(botUi.tipo, botUi.modo);
    botUi.itemsActuales = catalogo;

    const totalEnviadosHoy = catalogo.filter((it) => it.valido && it.enviado_hoy).length;
    const totalOmitidos = catalogo.filter((it) => !it.valido).length;
    if ($("bot-conteo-enviados-hoy")) $("bot-conteo-enviados-hoy").textContent = ent(totalEnviadosHoy);
    if ($("chk-bot-omitir-enviados")) $("chk-bot-omitir-enviados").checked = Boolean(botUi.omitirEnviados);

    const validos = catalogo.filter((it) => it.valido && (!botUi.omitirEnviados || !it.enviado_hoy));
    const filtroClean = claveDirectorio(botUi.filtro);
    const visibles = catalogo.filter((it) => {
      if (botUi.omitirEnviados && it.enviado_hoy) return false;
      if (!filtroClean) return true;
      return claveDirectorio(`${it.zona} ${it.destinatario} ${it.telefono_raw}`).includes(filtroClean);
    });

    const bridgePorId = new Map();
    if (botUi.bridgeEstado && Array.isArray(botUi.bridgeEstado.items)) {
      botUi.bridgeEstado.items.forEach((bi) => bridgePorId.set(bi.id, bi));
    }

    let itemPreview = visibles.find((x) => x.id === botUi.previewId) || null;
    if (!itemPreview) {
      itemPreview = visibles.find((x) => x.valido) || visibles[0] || null;
      botUi.previewId = itemPreview ? itemPreview.id : "";
    }

    const tbody = $("tbody-ejecutor-bot");
    if (tbody) {
      tbody.innerHTML = visibles.map((it) => {
        const checked = it.valido && botUi.sel.has(it.id);
        const bi = bridgePorId.get(it.id);
        let estadoCls = "pendiente";
        let estadoTxt = it.valido ? (it.enviado_hoy ? "Enviado hoy" : "En espera") : it.motivo_omitido;
        if (bi) {
          estadoCls = String(bi.estado || "pendiente").toLowerCase();
          estadoTxt = bi.estado === "VISTA_PREVIA" ? "Vista previa OK" : (bi.detalle ? `${bi.estado}` : bi.estado);
        }
        const badgeEg = it.etiqueta_egreso ? `<span class="badge-egresado derivado">${esc(it.etiqueta_egreso)}</span>` : "";
        const telCls = it.telefono_raw ? "" : " style=\"color:var(--rojo); font-weight:600;\"";
        const activaCls = it.id === botUi.previewId ? " fila-bot-activa" : "";
        return `<tr data-bot-row="${esc(it.id)}" class="${checked ? "" : "fila-desmarcada"}${activaCls}">
          <td style="text-align:center;">
            <input type="checkbox" class="chk-bot-item" data-bot-id="${esc(it.id)}" ${checked ? "checked" : ""} ${it.valido ? "" : "disabled"} style="accent-color: var(--lima-honda); cursor:pointer;" />
          </td>
          <td><span class="chip-zona-analista">${esc(it.zona)}</span></td>
          <td>
            <div class="celda-apilada">
              <strong>${esc(it.destinatario)}</strong>
              <small${telCls}>${esc(it.telefono_raw || "Sin teléfono válido")} ${badgeEg}</small>
            </div>
          </td>
          <td class="num">${ent(it.cant_facturas)}</td>
          <td style="text-align:center;">
            <button type="button" class="btn btn-sm" data-bot-preview="${esc(it.id)}" ${it.mensaje ? "" : "disabled"} style="font-size:11px; padding:4px 8px;">Ver</button>
          </td>
          <td style="text-align:center;">
            <span class="badge-bot-estado ${esc(estadoCls)}" title="${esc(bi?.detalle || estadoTxt)}">${esc(estadoTxt)}</span>
          </td>
        </tr>`;
      }).join("") || `<tr><td colspan="6" style="text-align:center; padding:18px; color:var(--suave);">No hay destinatarios con este filtro.</td></tr>`;
    }

    const visValidos = visibles.filter((it) => it.valido);
    const visSel = visValidos.filter((it) => botUi.sel.has(it.id)).length;
    const seleccionadosAct = validos.filter((it) => botUi.sel.has(it.id));
    const totalSel = seleccionadosAct.length;
    const totalFactSel = seleccionadosAct.reduce((acc, it) => acc + (it.cant_facturas || 0), 0);

    if ($("bot-kpi-listos")) $("bot-kpi-listos").textContent = ent(totalSel);
    if ($("bot-kpi-facturas")) $("bot-kpi-facturas").textContent = ent(totalFactSel);
    if ($("bot-kpi-enviados")) $("bot-kpi-enviados").textContent = ent(totalEnviadosHoy);
    if ($("bot-kpi-omitidos")) $("bot-kpi-omitidos").textContent = ent(totalOmitidos);

    if ($("bot-total-validos")) $("bot-total-validos").textContent = ent(validos.length);
    if ($("bot-conteo-sel")) $("bot-conteo-sel").textContent = `${ent(totalSel)} seleccionados`;
    const chkTodos = $("chk-bot-todos");
    if (chkTodos) {
      chkTodos.checked = visValidos.length > 0 && visSel === visValidos.length;
      chkTodos.indeterminate = visSel > 0 && visSel < visValidos.length;
    }

    ocultarConfirmacionBot();
    actualizarEtiquetaBotonIniciarBot();
    mostrarPreviewBotItem(itemPreview);
  }

  async function abrirModalEjecutorBot(tipoInicial = null) {
    if (!esAdmin()) return;
    if (tipoInicial === "asesores" || tipoInicial === "analistas") botUi.tipo = tipoInicial;
    botUi.modo = estado.modoMasivo === "todas" ? "todas" : "vencidas";
    botUi.previewId = "";
    inicializarSeleccionBot();
    if ($("bot-msg-preview-box")) $("bot-msg-preview-box").hidden = false;
    pintarTablaEjecutorBot();
    $("modal-ejecutor-bot").hidden = false;
    await consultarEstadoBridgeBot(true);
  }

  function cerrarModalEjecutorBot() {
    ocultarConfirmacionBot();
    $("modal-ejecutor-bot").hidden = true;
    if (botUi.pollTimer && !botUi.bridgeEstado?.corriendo) {
      clearInterval(botUi.pollTimer);
      botUi.pollTimer = null;
    }
  }

  $("btn-abrir-ejecutor-bot")?.addEventListener("click", () => abrirModalEjecutorBot("asesores"));
  $("btn-abrir-ejecutor-bot-masivo")?.addEventListener("click", () => {
    cerrarModalMasivo();
    abrirModalEjecutorBot("asesores");
  });
  $("btn-abrir-ejecutor-bot-analistas")?.addEventListener("click", () => {
    cerrarModalMasivo();
    abrirModalEjecutorBot("analistas");
  });
  $("btn-cerrar-ejecutor-bot")?.addEventListener("click", cerrarModalEjecutorBot);
  $("modal-ejecutor-bot")?.addEventListener("click", (e) => {
    if (e.target.id === "modal-ejecutor-bot") cerrarModalEjecutorBot();
  });

  document.addEventListener("click", (e) => {
    const bt = e.target.closest("[data-bot-tipo]");
    if (bt) {
      botUi.tipo = bt.dataset.botTipo;
      inicializarSeleccionBot();
      pintarTablaEjecutorBot();
      return;
    }
    const bm = e.target.closest("[data-bot-modo]");
    if (bm) {
      botUi.modo = bm.dataset.botModo;
      inicializarSeleccionBot();
      pintarTablaEjecutorBot();
      return;
    }
    const bd = e.target.closest("[data-bot-dry]");
    if (bd) {
      botUi.dryRun = bd.dataset.botDry === "true";
      pintarTablaEjecutorBot();
      if (botUi.bridgeOnline) actualizarUIBridgeBot(botUi.bridgeEstado);
      return;
    }
    const bi = e.target.closest("[data-bot-img]");
    if (bi) {
      botUi.adjuntarImagen = bi.dataset.botImg === "true";
      pintarTablaEjecutorBot();
    }
  });

  $("bot-filtro-txt")?.addEventListener("input", (e) => {
    botUi.filtro = e.target.value || "";
    pintarTablaEjecutorBot();
  });

  $("chk-bot-omitir-enviados")?.addEventListener("change", (e) => {
    botUi.omitirEnviados = e.target.checked;
    inicializarSeleccionBot();
    pintarTablaEjecutorBot();
  });

  $("chk-bot-todos")?.addEventListener("change", (e) => {
    const marcar = e.target.checked;
    const filtroClean = claveDirectorio(botUi.filtro);
    botUi.itemsActuales.forEach((it) => {
      if (!it.valido) return;
      if (botUi.omitirEnviados && it.enviado_hoy) return;
      if (filtroClean && !claveDirectorio(`${it.zona} ${it.destinatario} ${it.telefono_raw}`).includes(filtroClean)) return;
      if (marcar) botUi.sel.add(it.id);
      else botUi.sel.delete(it.id);
    });
    pintarTablaEjecutorBot();
  });

  $("tbody-ejecutor-bot")?.addEventListener("change", (e) => {
    const chk = e.target.closest(".chk-bot-item");
    if (!chk) return;
    const id = chk.dataset.botId;
    if (chk.checked) botUi.sel.add(id);
    else botUi.sel.delete(id);
    pintarTablaEjecutorBot();
  });

  $("tbody-ejecutor-bot")?.addEventListener("click", (e) => {
    if (e.target.closest(".chk-bot-item")) return;
    const btnPrev = e.target.closest("[data-bot-preview]");
    const row = e.target.closest("tr[data-bot-row]");
    const id = btnPrev?.dataset.botPreview || row?.dataset.botRow;
    if (!id) return;
    const item = botUi.itemsActuales.find((x) => x.id === id);
    if (!item) return;
    if ($("bot-msg-preview-box")) $("bot-msg-preview-box").hidden = false;
    mostrarPreviewBotItem(item);
  });

  $("btn-bot-cerrar-preview")?.addEventListener("click", () => {
    $("bot-msg-preview-box").hidden = true;
  });

  $("btn-bot-copiar-preview")?.addEventListener("click", async () => {
    const txt = $("bot-preview-texto")?.textContent || "";
    if (!txt) return;
    await navigator.clipboard.writeText(txt);
    aviso("Mensaje de vista previa copiado al portapapeles");
  });

  $("btn-bot-reconectar")?.addEventListener("click", async () => {
    const d = await consultarEstadoBridgeBot(false);
    if (d) aviso("Puente del Bot conectado y listo.");
  });

  $("btn-bot-abrir-wa")?.addEventListener("click", async () => {
    try {
      const r = await fetch(`${BOT_BRIDGE_URL}/abrir-whatsapp`, { method: "POST" });
      const d = await r.json();
      aviso(d.mensaje || "Abriendo WhatsApp Web para el Bot...");
      setTimeout(() => consultarEstadoBridgeBot(true), 1200);
    } catch {
      aviso("Primero ejecuta 0 - CONECTAR BOT EN PAGINA WEB.bat en tu PC.");
    }
  });

  $("btn-bot-reset-enviados")?.addEventListener("click", () => {
    reiniciarEstadosWsHoy();
    aviso("Ya se incluyen nuevamente todos los destinatarios enviados hoy.");
  });

  $("btn-ejecutor-exportar-json")?.addEventListener("click", async () => {
    const seleccionados = botUi.itemsActuales.filter((it) => it.valido && botUi.sel.has(it.id) && (!botUi.omitirEnviados || !it.enviado_hoy));
    const omitidos = botUi.itemsActuales.filter((it) => !it.valido || (botUi.omitirEnviados && it.enviado_hoy))
      .map((it) => `${it.destinatario} (${it.valido ? "ya enviado hoy" : it.motivo_omitido})`);
    await descargarPayloadColaBot(seleccionados, botUi.tipo, botUi.modo, omitidos, botUi.adjuntarImagen);
  });

  async function ejecutarLanzamientoColaBot(seleccionados) {
    const btnIni = $("btn-ejecutor-iniciar");
    const btnGo = $("btn-bot-confirm-go");
    const txtOriginal = btnIni ? btnIni.textContent : "";
    try {
      ocultarConfirmacionBot();
      if (btnIni) {
        btnIni.disabled = true;
        btnIni.textContent = botUi.adjuntarImagen ? "Generando imágenes PNG..." : "Iniciando Bot...";
      }
      if (btnGo) btnGo.disabled = true;
      const envios = await prepararEnviosBot(seleccionados, botUi.tipo, botUi.modo, botUi.adjuntarImagen);
      const r = await fetch(`${BOT_BRIDGE_URL}/iniciar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ envios, dry_run: botUi.dryRun, min_delay: 7, max_delay: 12 }),
      });
      const data = await r.json();
      if (!r.ok) {
        if (btnIni) { btnIni.disabled = false; btnIni.textContent = txtOriginal; }
        aviso(data.error || "No se pudo iniciar el Bot.");
        return;
      }
      actualizarUIBridgeBot(data);
      pintarTablaEjecutorBot();
      if (botUi.pollTimer) clearInterval(botUi.pollTimer);
      botUi.pollTimer = setInterval(() => consultarEstadoBridgeBot(true), 1000);
      aviso(`Bot iniciado para ${envios.length} destinatario(s)${botUi.adjuntarImagen ? " con imagen PNG" : ""}.`);
    } catch {
      if (btnIni) { btnIni.disabled = false; btnIni.textContent = txtOriginal; }
      aviso("Conecta primero BEVAL - Conectar Bot WhatsApp en tu Escritorio (puerto 8765).");
    } finally {
      if (btnGo) btnGo.disabled = false;
    }
  }

  $("btn-ejecutor-iniciar")?.addEventListener("click", async () => {
    const seleccionados = botUi.itemsActuales.filter((it) => it.valido && botUi.sel.has(it.id) && (!botUi.omitirEnviados || !it.enviado_hoy));
    if (seleccionados.length === 0) {
      aviso("Marca al menos un destinatario válido antes de iniciar el Bot.");
      return;
    }
    if (!botUi.bridgeOnline) {
      await consultarEstadoBridgeBot(true);
    }
    if (!botUi.bridgeOnline) {
      aviso("Puente local desconectado. Abre 'BEVAL - Conectar Bot WhatsApp' en tu PC e intenta de nuevo.");
      return;
    }
    if (!botUi.dryRun) {
      const totalFact = seleccionados.reduce((acc, it) => acc + (it.cant_facturas || 0), 0);
      const bar = $("bot-confirm-bar");
      const txt = $("bot-confirm-txt");
      if (txt) {
        txt.textContent = `Se enviará por WhatsApp (${botUi.adjuntarImagen ? "Imagen PNG + Texto" : "Solo Texto"}) a ${ent(seleccionados.length)} destinatario(s) con ${ent(totalFact)} factura(s). ¿Confirmas iniciar?`;
      }
      if (bar) {
        bar.hidden = false;
        bar.scrollIntoView({ behavior: "smooth", block: "nearest" });
        return;
      }
    }
    await ejecutarLanzamientoColaBot(seleccionados);
  });

  $("btn-bot-confirm-cancel")?.addEventListener("click", ocultarConfirmacionBot);

  $("btn-bot-confirm-go")?.addEventListener("click", async () => {
    const seleccionados = botUi.itemsActuales.filter((it) => it.valido && botUi.sel.has(it.id) && (!botUi.omitirEnviados || !it.enviado_hoy));
    if (seleccionados.length === 0) {
      ocultarConfirmacionBot();
      aviso("No hay destinatarios marcados para enviar.");
      return;
    }
    await ejecutarLanzamientoColaBot(seleccionados);
  });

  $("btn-ejecutor-detener")?.addEventListener("click", async () => {
    try {
      await fetch(`${BOT_BRIDGE_URL}/detener`, { method: "POST" });
      aviso("Deteniendo cola del Bot...");
      await consultarEstadoBridgeBot(true);
    } catch {}
  });

  // =========================================================================
  // MÓDULO CÁLCULO Y AUDITORÍA DE COMPROBANTES PARA SOFTLAND (#tab-calculadora)
  // =========================================================================
  const STORAGE_KEY_TASAS_BCV = "beval_tasas_bcv_cache_v1";
  const STORAGE_KEY_GEMINI_API = "beval_gemini_api_key_v1";
  const STORAGE_KEY_GEMINI_MODEL = "beval_gemini_model_v2";

  const calcState = {
    iniciado: false,
    tipoImpuesto: "IVA", // "IVA" | "MUNICIPAL" | "ISLR"
    tasasBcv: new Map(), // "YYYY-MM-DD" => number
    maxFechaBcv: "",
    cargandoBcv: false,
    docs: [],
    nextId: 1,
    conceptoEditadoManual: false,
    aplicadasCheck: new Set(),
    // Visor
    paginasCanvas: [],
    paginaActual: 0,
    zoom: 1.0,
    rotacion: 0,
    visorAmpliado: false,
    ultimoArchivo: null,
    ultimoTextoPosicional: "",
    ultimasLineasPosicionales: [],
    minFechaBcv: "2025-01-01",
    selloEstado: "pendiente",
    selloDetalle: "",
    pdfComprobantes: [],
    pdfCompIdx: 0,
    pdfCompEstados: {},
    motorEtiqueta: "",
    noComprobanteMotivo: "",
  };

  function parseMontoFlex(val) {
    if (typeof val === "number") return isFinite(val) ? val : 0;
    if (val === null || val === undefined) return 0;
    let s = String(val).trim();
    if (!s) return 0;
    let neg = false;
    if (/^\(.*\)$/.test(s)) {
      neg = true;
      s = s.slice(1, -1);
    }
    s = s.replace(/[Bs$%\s]/gi, "");
    if (s.startsWith("-")) { neg = !neg; s = s.slice(1); }
    if (s.endsWith("-")) { neg = !neg; s = s.slice(0, -1); }
    const lastComma = s.lastIndexOf(",");
    const lastDot = s.lastIndexOf(".");
    if (lastComma >= 0 && lastDot >= 0) {
      if (lastComma > lastDot) {
        s = s.replace(/\./g, "").replace(",", ".");
      } else {
        s = s.replace(/,/g, "");
      }
    } else if (lastComma >= 0) {
      const partes = s.split(",");
      if (partes.length === 2) s = s.replace(",", ".");
      else s = s.replace(/,/g, "");
    } else if (lastDot >= 0) {
      const partes = s.split(".");
      if (partes.length > 2) s = s.replace(/\./g, "");
    }
    const n = parseFloat(s);
    if (!isFinite(n)) return 0;
    return neg ? -n : n;
  }

  const fmtBs = (n) => (Number(n) || 0).toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtTasaVE = (n) => (Number(n) || 0).toLocaleString("es-VE", { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  const fmtDot2 = (n) => (Number(n) || 0).toFixed(2);
  const fmtDot4 = (n) => (Number(n) || 0).toFixed(4);

  function normNumDocCalc(v) {
    const raw = String(v || "").trim();
    if (!raw) return "";
    const soloDig = raw.replace(/\D/g, "").replace(/^0+/, "");
    return soloDig || raw.toUpperCase();
  }

  function normRifCalc(v) {
    const clean = String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const m = clean.match(/^([JVEGP])(\d{7,9})(\d)$/);
    if (m) return `${m[1]}-${m[2].padStart(8, "0")}-${m[3]}`;
    return clean;
  }

  const GEMINI_MODEL_DEFAULT = "gemini-3-flash-preview";
  const GEMINI_MODELOS_FALLBACK = [
    "gemini-3-flash-preview",
    "gemini-2.5-pro",
    "gemini-flash-latest",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
  ];
  const GEMINI_MODELOS_RETIRADOS = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.5-flash-lite", "gemini-3.8-flash", "gemini-3.5-flash"];

  function obtenerGeminiKey() {
    try { return (localStorage.getItem(STORAGE_KEY_GEMINI_API) || "").trim(); } catch { return ""; }
  }
  function obtenerGeminiModel() {
    try {
      const m = (localStorage.getItem(STORAGE_KEY_GEMINI_MODEL) || "").trim();
      if (!m || GEMINI_MODELOS_RETIRADOS.includes(m)) return GEMINI_MODEL_DEFAULT;
      return m;
    } catch { return GEMINI_MODEL_DEFAULT; }
  }

  const MESES_ES_NUM_CALC = {
    enero: "01", ene: "01",
    febrero: "02", feb: "02",
    marzo: "03", mar: "03",
    abril: "04", abr: "04",
    mayo: "05", may: "05",
    junio: "06", jun: "06",
    julio: "07", jul: "07",
    agosto: "08", ago: "08",
    septiembre: "09", setiembre: "09", sep: "09", set: "09",
    octubre: "10", oct: "10",
    noviembre: "11", nov: "11",
    diciembre: "12", dic: "12",
  };

  function normPeriodoFiscalCalc(v) {
    const raw = String(v || "").trim();
    if (!raw) return "";
    const mYm = raw.match(/^(20\d{2})[-\/\s]?(0[1-9]|1[0-2])$/);
    if (mYm) return `${mYm[1]}${mYm[2]}`;
    const mMy = raw.match(/^(0[1-9]|1[0-2])[-\/\s]?(20\d{2})$/);
    if (mMy) return `${mMy[2]}${mMy[1]}`;
    const lower = raw.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const mYear = lower.match(/\b(202\d)\b/);
    if (mYear) {
      for (const [mesTxt, mesNum] of Object.entries(MESES_ES_NUM_CALC)) {
        if (new RegExp(`\\b${mesTxt}\\b`).test(lower)) {
          return `${mYear[1]}${mesNum}`;
        }
      }
    }
    return raw.replace(/\D/g, "").slice(0, 8);
  }

  function actualizarBadgeEstadoIA() {
    const key = obtenerGeminiKey();
    const dot = $("calc-ia-dot");
    const txt = $("calc-ia-txt");
    if (dot) dot.className = key ? "calc-dot ia" : "calc-dot ok";
    if (txt) txt.textContent = key ? `✦ IA Gemini` : `Lector Local`;
    if ($("calc-ia-key") && document.activeElement !== $("calc-ia-key")) {
      $("calc-ia-key").value = key;
    }
    if ($("calc-ia-model")) $("calc-ia-model").value = obtenerGeminiModel();
  }

  const BCV_MIN_FECHA = "2025-01-01";

  function cargarCacheTasasBcvLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_TASAS_BCV);
      if (!raw) return;
      const obj = JSON.parse(raw);
      if (obj && typeof obj === "object") {
        let maxF = "";
        let minF = "";
        Object.entries(obj).forEach(([f, t]) => {
          const num = Number(t);
          if (/^\d{4}-\d{2}-\d{2}$/.test(f) && f >= BCV_MIN_FECHA && num > 0) {
            calcState.tasasBcv.set(f, num);
            if (f > maxF) maxF = f;
            if (!minF || f < minF) minF = f;
          }
        });
        calcState.maxFechaBcv = maxF;
        if (minF) calcState.minFechaBcv = minF;
      }
    } catch {}
  }

  function actualizarBadgeTasasBcv(notaExtra = "") {
    const txt = $("calc-bcv-txt");
    const btn = $("btn-calc-refrescar-bcv");
    if (!txt) return;
    if (calcState.tasasBcv.size === 0) {
      txt.textContent = calcState.cargandoBcv ? "BCV: sincronizando..." : "BCV: sin conexión";
      return;
    }
    const ultTasa = calcState.tasasBcv.get(calcState.maxFechaBcv) || 0;
    const rangoDesde = fecha(calcState.minFechaBcv || BCV_MIN_FECHA);
    txt.textContent = `BCV · ${fmtTasaVE(ultTasa)}${notaExtra}`;
    if (btn) {
      btn.title = `Tasas BCV en vivo · ${ent(calcState.tasasBcv.size)} fechas (${rangoDesde} – ${fecha(calcState.maxFechaBcv)}: ${fmtTasaVE(ultTasa)}). Clic para actualizar.`;
    }
  }

  async function cargarTasasBcvEnVivo(forzar = false) {
    if (calcState.cargandoBcv) return;
    if (calcState.tasasBcv.size === 0) cargarCacheTasasBcvLocal();
    actualizarBadgeTasasBcv();
    if (calcState.tasasBcv.size > 0 && !forzar && calcState._bcvSyncOk) return;

    calcState.cargandoBcv = true;
    actualizarBadgeTasasBcv();
    const urls = [C.BCV_SHEET_CSV_URL, C.BCV_SHEET_FALLBACK_URL].filter(Boolean);
    let exito = false;
    for (const u of urls) {
      try {
        const sep = u.includes("?") ? "&" : "?";
        const resp = await fetch(`${u}${sep}_t=${Date.now()}`, { cache: "no-store" });
        if (!resp.ok) continue;
        const text = await resp.text();
        const rows = parseCSV(text);
        const nuevoMapa = new Map();
        let maxF = "";
        let minF = "";
        const cacheObj = {};
        for (const r of rows) {
          if (!r || r.length < 2) continue;
          const fIso = parseFechaIso(r[0]);
          const tasa = parseMontoFlex(r[1]);
          if (/^\d{4}-\d{2}-\d{2}$/.test(fIso) && fIso >= BCV_MIN_FECHA && tasa > 0) {
            nuevoMapa.set(fIso, tasa);
            cacheObj[fIso] = tasa;
            if (fIso > maxF) maxF = fIso;
            if (!minF || fIso < minF) minF = fIso;
          }
        }
        if (nuevoMapa.size > 0) {
          calcState.tasasBcv = nuevoMapa;
          calcState.maxFechaBcv = maxF;
          calcState.minFechaBcv = minF || BCV_MIN_FECHA;
          calcState._bcvSyncOk = true;
          try { localStorage.setItem(STORAGE_KEY_TASAS_BCV, JSON.stringify(cacheObj)); } catch {}
          exito = true;
          break;
        }
      } catch (err) {
        console.warn("Aviso al sincronizar tasas BCV:", err);
      }
    }
    calcState.cargandoBcv = false;
    actualizarBadgeTasasBcv();
    if (exito) {
      // Actualizar tasas en filas que tengan fecha y no hayan sido bloqueadas manualmente
      let cambio = false;
      calcState.docs.forEach((d) => {
        if (d.fecha_emision && !d.tasa_manual) {
          const info = buscarTasaBcvPorFecha(d.fecha_emision);
          if (info.tasa > 0 && info.tasa !== d.tasa_bcv) {
            d.tasa_bcv = info.tasa;
            d.fecha_tasa_usada = info.fechaTasa;
            d.tasa_exacta = info.exacta;
            cambio = true;
          }
        }
      });
      if (cambio) {
        sincronizarFechasYTasasNotasCredito(false);
        renderTablaDocsCalc();
        ejecutarAuditoriaYCalculosCalc();
      }
    }
  }

  function buscarTasaBcvPorFecha(fechaIso) {
    if (!fechaIso || !/^\d{4}-\d{2}-\d{2}$/.test(fechaIso)) {
      return { tasa: 0, exacta: false, fechaTasa: "", fechaFutura: false };
    }
    if (calcState.tasasBcv.has(fechaIso)) {
      return { tasa: calcState.tasasBcv.get(fechaIso), exacta: true, fechaTasa: fechaIso, fechaFutura: false };
    }
    if (calcState.maxFechaBcv && fechaIso > calcState.maxFechaBcv) {
      return { tasa: 0, exacta: false, fechaTasa: "", fechaFutura: true };
    }
    const partes = fechaIso.split("-").map(Number);
    const dt = new Date(partes[0], partes[1] - 1, partes[2]);
    for (let i = 1; i <= 14; i++) {
      dt.setDate(dt.getDate() - 1);
      const prevIso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
      if (calcState.tasasBcv.has(prevIso)) {
        return { tasa: calcState.tasasBcv.get(prevIso), exacta: false, fechaTasa: prevIso, fechaFutura: false };
      }
    }
    return { tasa: 0, exacta: false, fechaTasa: "", fechaFutura: false };
  }

  function actualizarUiSelloCalc() {
    const sel = $("calc-sello-estado");
    const det = $("calc-sello-detalle");
    const bar = $("calc-sello-bar");
    const est = calcState.selloEstado || "pendiente";
    if (sel && sel.value !== est) sel.value = est;
    if (det) {
      if (calcState.selloDetalle) {
        det.textContent = calcState.selloDetalle;
      } else if (est === "con_sello") {
        det.textContent = "Sello del agente verificado.";
      } else if (est === "sin_sello") {
        det.textContent = "Sin sello visible: este comprobante no procede.";
      } else {
        det.textContent = "Obligatorio para procesar en Softland.";
      }
    }
    if (bar) {
      bar.classList.toggle("estado-ok", est === "con_sello");
      bar.classList.toggle("estado-err", est === "sin_sello");
    }
  }

  const STORAGE_KEY_ARCHIVADOR_HIST = "beval_calc_archivador_hist_v1";
  const STORAGE_KEY_ARCHIVADOR_INDICE = "beval_calc_archivador_facturas_v1";
  const STORAGE_KEY_ARCHIVADOR_HASHES = "beval_calc_archivador_hashes_v1";
  const archState = {
    dirHandle: null,
    nombreCarpeta: "",
    filtro: "todos",
    historial: [],
    hashesPorCat: {}, // { Procesados: { [sha256]: fileName } }
    indiceFacturas: new Map(), // normNumDoc -> { numero, fecha_emision, codigo_cliente, razon_social, comprobante }
    csvRespaldoMap: new Map(), // normNumDoc -> datos desde test_sheet.csv histórico
    csvRespaldoCargado: false,
    buscandoBdSet: new Set(),
    buscandoAgotadoSet: new Set(),
    softlandCargado: false,
    softlandFacMap: null,
    softlandCliArr: null,
    softlandCodSet: null,
    softlandCliByNom: null,
    softlandCliByRif: null,
    softlandNcMap: null,
  };

  function normalizarNombreClienteClave(s) {
    return normalizarTexto(s || "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  }

  function asegurarIndiceHistoricoSoftland() {
    if (archState.softlandCargado) return;
    archState.softlandCargado = true;
    const cliArr = [];
    const codSet = new Set();
    const byNom = new Map();
    const byRif = new Map();
    const rawCli = typeof window.HISTORICO_CLIENTES_BEVAL === "string" ? window.HISTORICO_CLIENTES_BEVAL : "";
    if (rawCli) {
      const lineas = rawCli.split("\n");
      for (let i = 0; i < lineas.length; i++) {
        const p = lineas[i].split("|");
        const codigo = (p[0] || "").trim();
        const nombre = (p[1] || "").trim();
        const rif = (p[2] || "").trim();
        const rifDig = rif.replace(/[^0-9]/g, "");
        const nomUp = normalizarTexto(nombre).toUpperCase();
        const nomKey = normalizarNombreClienteClave(nombre);
        const entry = { codigo, nombre, rif, rifDig, nomUp };
        cliArr.push(entry);
        if (codigo) codSet.add(codigo);
        if (nomKey && !byNom.has(nomKey)) byNom.set(nomKey, entry);
        if (rifDig && rifDig.length >= 7 && !byRif.has(rifDig)) byRif.set(rifDig, entry);
      }
    }
    archState.softlandCliArr = cliArr;
    archState.softlandCodSet = codSet;
    archState.softlandCliByNom = byNom;
    archState.softlandCliByRif = byRif;

    const facMap = new Map();
    const rawFac = window.HISTORICO_FACTURAS_BEVAL;
    if (rawFac && typeof rawFac === "object") {
      for (const [fechaIso, listaStr] of Object.entries(rawFac)) {
        if (!listaStr) continue;
        const items = String(listaStr).split(",");
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (!item) continue;
          const sep = item.indexOf(":");
          const kdoc = sep >= 0 ? item.slice(0, sep) : item;
          const ctok = sep >= 0 ? item.slice(sep + 1) : "";
          const cidx = ctok ? parseInt(ctok, 36) : -1;
          if (kdoc) facMap.set(kdoc, { f: fechaIso, c: cidx });
        }
      }
    }
    archState.softlandFacMap = facMap;

    const ncMap = new Map();
    const rawNc = typeof window.HISTORICO_NC_AFECTA_BEVAL === "string" ? window.HISTORICO_NC_AFECTA_BEVAL : "";
    if (rawNc) {
      const pairs = rawNc.split(",");
      for (let i = 0; i < pairs.length; i++) {
        const sep = pairs[i].indexOf(":");
        if (sep > 0) {
          ncMap.set(pairs[i].slice(0, sep), pairs[i].slice(sep + 1));
        }
      }
    }
    archState.softlandNcMap = ncMap;
  }

  function buscarFacturaAfectadaPorNcCalc(numNc) {
    const kNc = normNumDocCalc(numNc);
    if (!kNc || kNc === "0") return "";
    asegurarIndiceHistoricoSoftland();
    const hallada = archState.softlandNcMap?.get(kNc);
    return hallada ? hallada.padStart(8, "0") : "";
  }

  /**
   * Corrige códigos de cliente alterados por Excel/Google Sheets (ej. 13-05-1964 -> 13-05-064,
   * 01-01-0157 -> 01-01-157, 17-7-0277 -> 17-07-277) contrastando con el catálogo exacto de Softland.
   */
  function corregirCodigoClienteBeval(rawCod, nomCli = "", numDoc = "", rifCli = "") {
    const cod = String(rawCod || "").trim();
    asegurarIndiceHistoricoSoftland();
    const codSet = archState.softlandCodSet;

    // 1. Si tenemos número de factura exacto en Softland, tomar el código real sin adulteraciones
    const kDoc = normNumDocCalc(numDoc);
    if (kDoc) {
      const enSoft = archState.softlandFacMap?.get(kDoc);
      if (enSoft && enSoft.c >= 0 && archState.softlandCliArr?.[enSoft.c]?.codigo) {
        return archState.softlandCliArr[enSoft.c].codigo;
      }
    }

    // 2. Si el RIF coincide exacto en el catálogo oficial de Softland
    const rifN = String(rifCli || "").replace(/[^0-9]/g, "");
    if (rifN.length >= 7) {
      const mRif = archState.softlandCliByRif?.get(rifN);
      if (mRif?.codigo) return mRif.codigo;
    }

    // 3. Si el código ya existe tal cual en el catálogo oficial Softland
    if (cod && codSet?.has(cod)) return cod;

    // 4. Si la razón social coincide exacta con Softland
    const nomKey = normalizarNombreClienteClave(nomCli);
    if (nomKey && archState.softlandCliByNom?.has(nomKey)) {
      return archState.softlandCliByNom.get(nomKey).codigo;
    }

    // 5. Reparar formato corrompido tipo fecha DD-MM-YYYY o ceros extra añadidos por hojas de cálculo
    const m = cod.match(/^(\d{1,2})-(\d{1,2})-(\d{3,4})$/);
    if (m) {
      const p1 = m[1].padStart(2, "0");
      const p2 = m[2].padStart(2, "0");
      const p3 = m[3];
      const candidatos = [];
      if (p3.length === 4) {
        if (p3.startsWith("0")) {
          candidatos.push(`${p1}-${p2}-${p3.slice(1)}`);
        }
        if (p3.startsWith("19") || p3.startsWith("20")) {
          candidatos.push(`${p1}-${p2}-0${p3.slice(2)}`);
          candidatos.push(`${p1}-${p2}-${p3.slice(1)}`);
        }
      }
      candidatos.push(`${p1}-${p2}-${p3.padStart(3, "0")}`);
      if (codSet && codSet.size > 0) {
        const hit = candidatos.find((c) => codSet.has(c));
        if (hit) return hit;
      } else if (candidatos.length > 0) {
        return candidatos[0];
      }
    }

    return cod;
  }

  async function cargarIndiceCsvRespaldoCalc() {
    if (archState.csvRespaldoCargado) return;
    archState.csvRespaldoCargado = true;
    try {
      const resp = await fetch("test_sheet.csv", { cache: "no-store" });
      if (!resp.ok) return;
      const txt = await resp.text();
      const rows = parseCSV(txt);
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r || r.length < 4 || !r[2]) continue;
        const k = normNumDocCalc(r[2]);
        const fEm = parseFechaIso(r[3]);
        if (k && fEm) {
          const nomCsv = String(r[1] || "").trim();
          const fNumCsv = String(r[2]).trim();
          archState.csvRespaldoMap.set(k, {
            factura: fNumCsv,
            fecha_emision: fEm,
            codigo_cliente: corregirCodigoClienteBeval(String(r[0] || "").trim(), nomCsv, fNumCsv),
            razon_social: nomCsv,
            origen_historico: "Histórico respaldo CSV",
          });
        }
      }
    } catch (e) {
      archState.csvRespaldoCargado = false;
    }
  }

  function normalizarClaveDocArch(txt) {
    return String(txt || "")
      .replace(/\.[a-z0-9]{2,5}$/i, "")
      .replace(/\s+/g, " ")
      .trim()
      .toUpperCase();
  }

  function claveUnicaHistorialArch(h) {
    const cat = String(h?.categoria || "Procesados").trim();
    const compRaw = String(h?.comprobante || "").trim().toUpperCase();
    const compLimpio = compRaw.replace(/[^A-Z0-9]/g, "");
    const esCompReal = compLimpio.length >= 4 && !["SINCOMP", "DESCARTADO", "SINNOMBRE"].includes(compLimpio);
    const nomNorm = normalizarClaveDocArch(h?.nombreArchivo || h?.concepto || "");
    if (esCompReal) {
      return `${cat}|COMP:${compLimpio}`;
    }
    return `${cat}|FILE:${nomNorm || "SIN_REF"}`;
  }

  function deduplicarHistorialArchivador(lista) {
    const out = [];
    const vistos = new Set();
    let removidos = 0;
    for (const h of (Array.isArray(lista) ? lista : [])) {
      if (!h) continue;
      const k = claveUnicaHistorialArch(h);
      if (vistos.has(k)) {
        removidos++;
        continue;
      }
      vistos.add(k);
      out.push(h);
    }
    return { lista: out, removidos };
  }

  function buscarEnHistorialArchivador(nroComp, categoria = "") {
    const compLimpio = String(nroComp || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (compLimpio.length < 4 || ["SINCOMP", "DESCARTADO", "SINNOMBRE"].includes(compLimpio)) return null;
    return (archState.historial || []).find((h) => {
      if (categoria && (h.categoria || "Procesados") !== categoria) return false;
      const hComp = String(h?.comprobante || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
      return hComp && hComp === compLimpio;
    }) || null;
  }

  function cargarArchivadorLocal() {
    let removidosInit = 0;
    try {
      const h = JSON.parse(localStorage.getItem(STORAGE_KEY_ARCHIVADOR_HIST) || "[]");
      const ded = deduplicarHistorialArchivador(h);
      archState.historial = ded.lista;
      removidosInit = ded.removidos;
    } catch { archState.historial = []; }
    try {
      const idxObj = JSON.parse(localStorage.getItem(STORAGE_KEY_ARCHIVADOR_INDICE) || "{}");
      archState.indiceFacturas = new Map(Object.entries(idxObj || {}));
    } catch { archState.indiceFacturas = new Map(); }
    try {
      const hs = JSON.parse(localStorage.getItem(STORAGE_KEY_ARCHIVADOR_HASHES) || "{}");
      archState.hashesPorCat = (hs && typeof hs === "object") ? hs : {};
    } catch { archState.hashesPorCat = {}; }
    if (removidosInit > 0) {
      try {
        localStorage.setItem(STORAGE_KEY_ARCHIVADOR_HIST, JSON.stringify(archState.historial.slice(0, 500)));
      } catch {}
    }
  }
  cargarArchivadorLocal();

  function guardarArchivadorLocal() {
    try {
      archState.historial = deduplicarHistorialArchivador(archState.historial).lista;
      localStorage.setItem(STORAGE_KEY_ARCHIVADOR_HIST, JSON.stringify(archState.historial.slice(0, 500)));
      localStorage.setItem(STORAGE_KEY_ARCHIVADOR_INDICE, JSON.stringify(Object.fromEntries(archState.indiceFacturas)));
      localStorage.setItem(STORAGE_KEY_ARCHIVADOR_HASHES, JSON.stringify(archState.hashesPorCat || {}));
    } catch {}
  }

  async function calcularHashArchivoArch(arrayBuffer) {
    try {
      if (crypto?.subtle?.digest) {
        const digest = await crypto.subtle.digest("SHA-256", arrayBuffer);
        return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
      }
    } catch {}
    return "";
  }

  function registrarFacturaEnIndiceLocal(numero, fechaEmision, codigoCli = "", razonSocial = "", comprobante = "") {
    const k = normNumDocCalc(numero);
    if (!k || !fechaEmision || !/^\d{4}-\d{2}-\d{2}$/.test(fechaEmision)) return;
    archState.indiceFacturas.set(k, {
      numero: String(numero).trim(),
      fecha_emision: fechaEmision,
      codigo_cliente: codigoCli,
      razon_social: razonSocial,
      comprobante,
    });
  }

  function buscarFacturaEnCarteraCalc(numDoc) {
    const clave = normNumDocCalc(numDoc);
    if (!clave || clave === "0") return null;
    // Priorizar el catálogo exacto de Softland cuando ya tenemos la factura histórica, para asegurar código exacto
    asegurarIndiceHistoricoSoftland();
    const enSoftland = archState.softlandFacMap?.get(clave);
    const cliSoft = (enSoftland && enSoftland.c >= 0) ? archState.softlandCliArr?.[enSoftland.c] : null;

    const enCartera = (estado.facturas || []).find((f) => normNumDocCalc(f.factura) === clave);
    if (enCartera) {
      if (cliSoft?.codigo && enCartera.codigo_cliente !== cliSoft.codigo) {
        return { ...enCartera, codigo_cliente: cliSoft.codigo, razon_social: cliSoft.nombre || enCartera.razon_social };
      }
      return enCartera;
    }
    // Buscar en el índice histórico del Archivador local
    const enArch = archState.indiceFacturas.get(clave);
    if (enArch && enArch.fecha_emision) {
      const codNorm = corregirCodigoClienteBeval(enArch.codigo_cliente || "", enArch.razon_social || "", numDoc);
      return {
        factura: enArch.numero || numDoc,
        fecha_emision: enArch.fecha_emision,
        codigo_cliente: codNorm,
        razon_social: enArch.razon_social || "",
        origen_historico: "Archivador",
      };
    }
    // Buscar en respaldo histórico CSV (test_sheet.csv: facturas ya pagadas/retiradas del listado pendiente)
    const enCsv = archState.csvRespaldoMap.get(clave);
    if (enCsv && enCsv.fecha_emision) {
      return enCsv;
    }
    // Buscar en comprobantes asociados guardados en el portal
    const comps = estado.comprobantesAsociados || {};
    for (const c of Object.values(comps)) {
      const fMatch = (c?.facturas || []).find((x) => normNumDocCalc(x.factura || x.numero || x) === clave);
      if (fMatch && fMatch.fecha_emision) {
        const codRaw = fMatch.codigo_cliente || c.codigo_cliente || "";
        const nomRaw = fMatch.razon_social || c.cliente || "";
        return {
          factura: fMatch.factura || numDoc,
          fecha_emision: fMatch.fecha_emision,
          codigo_cliente: corregirCodigoClienteBeval(codRaw, nomRaw, numDoc),
          razon_social: nomRaw,
          origen_historico: "Comprobantes",
        };
      }
    }
    // Buscar en índice histórico completo de Softland (2025-actualidad, offline/pendrive/web)
    if (enSoftland && enSoftland.f) {
      return {
        factura: String(numDoc || clave).trim(),
        fecha_emision: enSoftland.f,
        codigo_cliente: cliSoft?.codigo || "",
        razon_social: cliSoft?.nombre || "",
        rif: cliSoft?.rif || "",
        origen_historico: "Histórico Softland",
      };
    }
    return null;
  }

  async function buscarFacturaEnHistoricoBdCalc(numDoc, numNc = "") {
    const clave = normNumDocCalc(numDoc);
    const claveNc = normNumDocCalc(numNc);
    const keyLock = clave || (claveNc ? `nc:${claveNc}` : "");
    if (!keyLock || archState.buscandoBdSet.has(keyLock)) return null;
    archState.buscandoBdSet.add(keyLock);
    archState.buscandoAgotadoSet.delete(keyLock);

    const guardarHallazgo = (facNum, fecRaw, codCli = "", nomCli = "", origen = "BD") => {
      const fIso = parseFechaIso(fecRaw);
      if (!fIso) return "";
      const kFac = normNumDocCalc(facNum || clave);
      if (kFac) {
        registrarFacturaEnIndiceLocal(facNum || numDoc || kFac, fIso, codCli, nomCli, origen);
        guardarArchivadorLocal();
      }
      if (clave && kFac !== clave) {
        registrarFacturaEnIndiceLocal(numDoc || clave, fIso, codCli, nomCli, origen);
      }
      sincronizarFechasYTasasNotasCredito(false);
      renderTablaDocsCalc();
      ejecutarAuditoriaYCalculosCalc();
      return fIso;
    };

    try {
      const tareas = [];

      // Fuente A: Supabase facturas históricas / activas
      if (sb && clave) {
        tareas.push((async () => {
          const { data, error } = await sb
            .from("facturas")
            .select("factura, fecha_emision, codigo_cliente, razon_social")
            .ilike("factura", `%${clave}%`)
            .limit(8);
          if (!error && Array.isArray(data) && data.length > 0) {
            const exacta = data.find((r) => normNumDocCalc(r.factura) === clave) || data[0];
            if (exacta?.fecha_emision) {
              return { ...exacta, origen: "Supabase" };
            }
          }
          return null;
        })().catch(() => null));
      }

      // Fuente B: Puente Local Softland (si 0 - CONECTAR BOT / bot_server.py está activo en la PC)
      tareas.push((async () => {
        const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
        const tId = ctrl ? setTimeout(() => ctrl.abort(), 14000) : null;
        try {
          const base = typeof BOT_BRIDGE_URL === "string" ? BOT_BRIDGE_URL : "http://127.0.0.1:8765";
          const qs = new URLSearchParams();
          if (numDoc) qs.set("doc", String(numDoc).trim());
          if (numNc) qs.set("nc", String(numNc).trim());
          const r = await fetch(`${base}/buscar-factura?${qs.toString()}`, { signal: ctrl?.signal });
          if (!r.ok) return null;
          const j = await r.json();
          if (j?.ok && j?.encontrado && j?.fecha_emision) {
            return {
              factura: j.factura || numDoc,
              fecha_emision: j.fecha_emision,
              codigo_cliente: j.codigo_cliente || "",
              razon_social: j.razon_social || "",
              origen: j.origen || "Softland En Vivo",
            };
          }
        } finally {
          if (tId) clearTimeout(tId);
        }
        return null;
      })().catch(() => null));

      // Fuente C: Gmail retenciones@beval.biz (búsqueda en todo el buzón)
      const mailCfg = typeof obtenerMailConfig === "function" ? obtenerMailConfig() : { url: "", token: "" };
      if (mailCfg?.url && mailCfg?.token && (numDoc || clave)) {
        tareas.push((async () => {
          const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
          const tId = ctrl ? setTimeout(() => ctrl.abort(), 9000) : null;
          try {
            const qs = new URLSearchParams({
              action: "buscar_factura",
              token: mailCfg.token,
              doc: String(numDoc || clave).trim(),
            });
            const r = await fetch(`${mailCfg.url}?${qs.toString()}`, { signal: ctrl?.signal });
            if (!r.ok) return null;
            const j = await r.json();
            if (j?.ok && j?.encontrado && j?.fecha_emision) {
              return {
                factura: j.factura || numDoc,
                fecha_emision: j.fecha_emision,
                codigo_cliente: "",
                razon_social: "",
                origen: j.origen || "Gmail retenciones@beval.biz",
              };
            }
          } finally {
            if (tId) clearTimeout(tId);
          }
          return null;
        })().catch(() => null));
      }

      const resultados = await Promise.allSettled(tareas);
      for (const res of resultados) {
        if (res.status === "fulfilled" && res.value && res.value.fecha_emision) {
          const fOk = guardarHallazgo(
            res.value.factura,
            res.value.fecha_emision,
            res.value.codigo_cliente || "",
            res.value.razon_social || "",
            res.value.origen || "BD"
          );
          if (fOk) return fOk;
        }
      }
      archState.buscandoAgotadoSet.add(keyLock);
    } catch (err) {
      console.warn("Búsqueda histórica multinivel para N/C:", err);
      archState.buscandoAgotadoSet.add(keyLock);
    } finally {
      archState.buscandoBdSet.delete(keyLock);
      renderTablaDocsCalc();
      ejecutarAuditoriaYCalculosCalc();
    }
    return null;
  }

  function buscarFacturaParecida1Digito(numDoc, fechaIso, codCli = "") {
    const k = normNumDocCalc(numDoc);
    if (!k || k.length < 5) return null;
    const candidatos = [...(estado.facturas || []), ...archState.csvRespaldoMap.values()];
    const vistos = new Set();
    let mejor = null;
    for (const f of candidatos) {
      const kf = normNumDocCalc(f.factura);
      if (!kf || kf === k || vistos.has(kf) || kf.length !== k.length) continue;
      vistos.add(kf);
      if (fechaIso && f.fecha_emision && f.fecha_emision !== fechaIso) continue;
      let diffs = 0;
      for (let i = 0; i < k.length; i++) {
        if (k[i] !== kf[i]) diffs++;
        if (diffs > 1) break;
      }
      if (diffs === 1) {
        if (codCli && f.codigo_cliente && f.codigo_cliente !== codCli) continue;
        return f;
      }
    }
    return mejor;
  }

  function buscarClienteEnCarteraCalc(rifRaw, nombreRaw) {
    const rifN = normRifCalc(rifRaw).replace(/[^0-9]/g, "");
    const nomN = normalizarTexto(nombreRaw || "").toUpperCase();
    const nomKey = normalizarNombreClienteClave(nombreRaw);
    // 1. Priorizar catálogo oficial de Softland (tiene códigos exactos sin alterar y RIF real)
    asegurarIndiceHistoricoSoftland();
    const cliArr = archState.softlandCliArr || [];
    if (rifN && rifN.length >= 7) {
      const exactRif = archState.softlandCliByRif?.get(rifN);
      if (exactRif) return { codigo: exactRif.codigo, nombre: exactRif.nombre };
      for (let i = 0; i < cliArr.length; i++) {
        const c = cliArr[i];
        if (c.rifDig && (c.rifDig === rifN || c.rifDig.includes(rifN))) {
          return { codigo: c.codigo, nombre: c.nombre };
        }
      }
    }
    if (nomKey && archState.softlandCliByNom?.has(nomKey)) {
      const exactNom = archState.softlandCliByNom.get(nomKey);
      return { codigo: exactNom.codigo, nombre: exactNom.nombre };
    }
    if (nomN && nomN.length >= 5) {
      for (let i = 0; i < cliArr.length; i++) {
        const c = cliArr[i];
        if (c.nomUp && (c.nomUp === nomN || c.nomUp.includes(nomN) || nomN.includes(c.nomUp))) {
          return { codigo: c.codigo, nombre: c.nombre };
        }
      }
    }
    // 2. Respaldo en cartera activa / Archivador local (normalizando códigos alterados por Excel)
    const fuentes = [...(estado.facturas || []), ...archState.csvRespaldoMap.values(), ...archState.indiceFacturas.values()];
    for (const f of fuentes) {
      const fRifDig = String(f.rif || "").replace(/[^0-9]/g, "");
      if (rifN && rifN.length >= 7 && fRifDig && fRifDig.includes(rifN)) {
        return {
          codigo: corregirCodigoClienteBeval(f.codigo_cliente || "", f.razon_social || "", f.factura || "", f.rif || ""),
          nombre: f.razon_social || "",
        };
      }
    }
    if (nomN && nomN.length >= 5) {
      for (const f of fuentes) {
        const fNom = normalizarTexto(f.razon_social || "").toUpperCase();
        if (fNom && (fNom === nomN || fNom.includes(nomN) || nomN.includes(fNom))) {
          return {
            codigo: corregirCodigoClienteBeval(f.codigo_cliente || "", f.razon_social || "", f.factura || "", f.rif || ""),
            nombre: f.razon_social || "",
          };
        }
      }
    }
    return null;
  }

  function porcentajePorDefectoImpuesto(tipo) {
    if (tipo === "IVA") return 75;
    if (tipo === "MUNICIPAL") return 1.25;
    if (tipo === "ISLR") return 3;
    return 75;
  }

  function limpiarTokenDocCalc(v) {
    const s = String(v || "").trim();
    if (!s || /^[-–—_.\/]+$/.test(s) || /^0+$/.test(s) || /^(?:N\/A|S\/N|NINGUNO)$/i.test(s)) return "";
    return s;
  }

  function crearFilaDocCalc(parcial = {}) {
    const numNcLimpio = limpiarTokenDocCalc(parcial.numero_nc);
    const numFacLimpio = limpiarTokenDocCalc(parcial.numero_factura);
    // Si tiene N° de Nota de Crédito lleno, SIEMPRE es N/C aunque el PDF diga "01- REG"
    const esNc = parcial.tipo_doc === "NC" || Boolean(numNcLimpio);
    const fechaOrig = parcial.fecha_doc_original || parcial.fecha_emision || "";
    // SEGURIDAD N/C: NUNCA usar la fecha propia de la Nota de Crédito para calcular BCV; esperar la fecha real de la factura afectada
    const fechaEm = esNc ? (parcial.fecha_manual_factura ? (parcial.fecha_emision || "") : "") : (parcial.fecha_emision || "");
    const infoTasa = fechaEm ? buscarTasaBcvPorFecha(fechaEm) : { tasa: 0, exacta: false, fechaTasa: "" };
    const tasaInicial = (!esNc && parcial.tasa_bcv > 0) ? Number(parcial.tasa_bcv) : infoTasa.tasa;
    return {
      id: calcState.nextId++,
      tipo_doc: esNc ? "NC" : "FACTURA",
      numero_factura: numFacLimpio,
      numero_nc: numNcLimpio,
      numero_control: limpiarTokenDocCalc(parcial.numero_control),
      fecha_emision: fechaEm,
      fecha_doc_original: fechaOrig,
      fecha_heredada_factura: Boolean(parcial.fecha_heredada_factura),
      fecha_manual_factura: Boolean(parcial.fecha_manual_factura),
      origen_fecha_nc: parcial.origen_fecha_nc || "",
      tasa_bcv: tasaInicial,
      tasa_manual: Boolean(parcial.tasa_manual),
      tasa_exacta: (!esNc && parcial.tasa_bcv > 0) ? true : infoTasa.exacta,
      fecha_tasa_usada: infoTasa.fechaTasa || fechaEm,
      monto_total_bs: Math.abs(Number(parcial.monto_total_bs) || 0),
      iva_causado_bs: Math.abs(Number(parcial.iva_causado_bs) || 0),
      base_bs: Math.abs(Number(parcial.base_bs) || 0),
      alicuota_iva: Number(parcial.alicuota_iva) > 0 ? Number(parcial.alicuota_iva) : 16,
      porcentaje: parcial.porcentaje !== undefined && parcial.porcentaje !== null && Number(parcial.porcentaje) > 0
        ? Number(parcial.porcentaje)
        : porcentajePorDefectoImpuesto(calcState.tipoImpuesto),
      sustraendo_bs: Math.abs(Number(parcial.sustraendo_bs) || 0),
      retenido_bs: Math.abs(Number(parcial.retenido_bs) || 0),
    };
  }

  // Las Notas de Crédito siempre usan la fecha (y tasa) de la factura afectada, no la fecha de la N/C
  function sincronizarFechasYTasasNotasCredito(actualizarDom = true) {
    const mapaFacturas = new Map();
    calcState.docs.forEach((d) => {
      if (d.tipo_doc === "FACTURA" && d.numero_factura) {
        const k = normNumDocCalc(d.numero_factura);
        if (k && d.fecha_emision) mapaFacturas.set(k, d);
      }
    });
    const unicaFactura = calcState.docs.filter((d) => d.tipo_doc === "FACTURA");
    const tbody = $("calc-tbody-docs");

    calcState.docs.forEach((d) => {
      if (d.tipo_doc !== "NC") return;
      let fechaFact = "";
      let tasaDeFact = 0;
      let tasaManualDeFact = false;
      let origen = "";

      // Si la N/C llegó sin Factura Afectada escrita en el PDF, intentar resolverla automáticamente desde AUXILIAR_CC histórico Softland
      if (!d.numero_factura && d.numero_nc) {
        const factDesdeNc = buscarFacturaAfectadaPorNcCalc(d.numero_nc);
        if (factDesdeNc) {
          d.numero_factura = factDesdeNc;
        }
      }

      const kAfec = normNumDocCalc(d.numero_factura);
      const matchMismoComp = kAfec ? mapaFacturas.get(kAfec) : (unicaFactura.length === 1 ? unicaFactura[0] : null);
      if (matchMismoComp && matchMismoComp.fecha_emision) {
        if (!d.numero_factura && matchMismoComp.numero_factura) {
          d.numero_factura = matchMismoComp.numero_factura;
        }
        fechaFact = matchMismoComp.fecha_emision;
        origen = "Mismo comprobante";
        if (matchMismoComp.tasa_manual && matchMismoComp.tasa_bcv > 0) {
          tasaDeFact = matchMismoComp.tasa_bcv;
          tasaManualDeFact = true;
        }
      } else if (kAfec) {
        const fc = buscarFacturaEnCarteraCalc(d.numero_factura);
        if (fc && fc.fecha_emision) {
          fechaFact = fc.fecha_emision;
          origen = fc.origen_historico || "Cartera";
        }
      }

      if (fechaFact) {
        d.fecha_emision = fechaFact;
        d.fecha_heredada_factura = true;
        d.origen_fecha_nc = origen;
        if (!d.tasa_manual) {
          if (tasaManualDeFact && tasaDeFact > 0) {
            d.tasa_bcv = tasaDeFact;
            d.tasa_exacta = true;
            d.fecha_tasa_usada = fechaFact;
          } else {
            const info = buscarTasaBcvPorFecha(fechaFact);
            d.tasa_bcv = info.tasa;
            d.tasa_exacta = info.exacta;
            d.fecha_tasa_usada = info.fechaTasa || fechaFact;
          }
        }
      } else if (d.fecha_manual_factura && d.fecha_emision) {
        // El usuario ingresó manualmente la fecha real de la factura afectada
        d.fecha_heredada_factura = true;
        d.origen_fecha_nc = "Manual (Factura)";
        if (!d.tasa_manual) {
          const info = buscarTasaBcvPorFecha(d.fecha_emision);
          d.tasa_bcv = info.tasa;
          d.tasa_exacta = info.exacta;
          d.fecha_tasa_usada = info.fechaTasa || d.fecha_emision;
        }
      } else {
        // N/C sola sin factura hallada aún: limpiar fecha/tasa para JAMÁS calcular con la fecha de la N/C
        d.fecha_heredada_factura = false;
        d.origen_fecha_nc = "";
        d.fecha_emision = "";
        if (!d.tasa_manual) {
          d.tasa_bcv = 0;
          d.tasa_exacta = false;
          d.fecha_tasa_usada = "";
        }
        if (kAfec && !archState.buscandoBdSet.has(kAfec) && !archState.buscandoAgotadoSet.has(kAfec)) {
          buscarFacturaEnHistoricoBdCalc(d.numero_factura, d.numero_nc);
        }
      }

      if (actualizarDom && tbody) {
        const tr = tbody.querySelector(`tr[data-doc-id="${d.id}"]`);
        if (tr) {
          const inpFac = tr.querySelector('input[data-calc-field="numero_factura"]');
          if (inpFac && document.activeElement !== inpFac && inpFac.value !== d.numero_factura) {
            inpFac.value = d.numero_factura;
          }
          const inpF = tr.querySelector('input[data-calc-field="fecha_emision"]');
          if (inpF && document.activeElement !== inpF && inpF.value !== d.fecha_emision) {
            inpF.value = d.fecha_emision;
          }
          const inpT = tr.querySelector('input[data-calc-field="tasa_bcv"]');
          if (inpT && document.activeElement !== inpT) {
            const targetTasa = d.tasa_bcv > 0 ? fmtDot4(d.tasa_bcv) : "";
            if (inpT.value !== targetTasa) inpT.value = targetTasa;
          }
        }
      }
    });
  }

  function calcularRetenidoTeoricoBs(doc, tipoImp) {
    const base = Math.abs(Number(doc.base_bs) || 0);
    const pct = Math.abs(Number(doc.porcentaje) || 0);
    if (!(base > 0) || !(pct > 0)) return 0;
    if (tipoImp === "IVA") {
      const alic = Number(doc.alicuota_iva) > 0 ? Number(doc.alicuota_iva) : 16;
      const iva = Math.round(base * (alic / 100) * 100) / 100;
      return Math.round(iva * (pct / 100) * 100) / 100;
    }
    if (tipoImp === "ISLR") {
      return Math.max(0, Math.round((base * (pct / 100) - (Number(doc.sustraendo_bs) || 0)) * 100) / 100);
    }
    return Math.round(base * (pct / 100) * 100) / 100;
  }

  function setTipoImpuestoCalc(tipo, recalcularPorcentajesVacios = false) {
    if (!["IVA", "MUNICIPAL", "ISLR"].includes(tipo)) return;
    calcState.tipoImpuesto = tipo;
    document.querySelectorAll("#calc-tipo-impuesto .calc-imp-btn").forEach((b) => {
      b.classList.toggle("activa", b.dataset.imp === tipo);
    });
    const thPct = $("th-calc-pct");
    if (thPct) {
      thPct.textContent = "%";
      thPct.title = tipo === "IVA" ? "% Retención sobre el IVA causado (75% o 100%)" : "% Retención sobre Base Imponible";
    }
    if (recalcularPorcentajesVacios) {
      calcState.docs.forEach((d) => {
        if (!d.retenido_bs && !d.base_bs) {
          d.porcentaje = porcentajePorDefectoImpuesto(tipo);
        }
      });
    }
    renderTablaDocsCalc();
    ejecutarAuditoriaYCalculosCalc();
  }

  function renderTablaDocsCalc() {
    const tbody = $("calc-tbody-docs");
    if (!tbody) return;
    if (calcState.docs.length === 0) {
      calcState.docs.push(crearFilaDocCalc({ tipo_doc: "FACTURA" }));
    }

    tbody.innerHTML = calcState.docs.map((d) => {
      const esNc = d.tipo_doc === "NC";
      const signo = esNc ? -1 : 1;
      const usdRow = d.tasa_bcv > 0 ? (d.retenido_bs / d.tasa_bcv) * signo : 0;
      const valTasaInput = d.tasa_bcv > 0 ? fmtDot4(d.tasa_bcv) : "";
      const valBaseInput = d.base_bs > 0 ? fmtBs(d.base_bs) : "";
      const valPctInput = d.porcentaje > 0 ? String(d.porcentaje).replace(".", ",") : "";
      const valRetInput = d.retenido_bs > 0 ? fmtBs(d.retenido_bs) : "";

      const docCellHtml = esNc
        ? `<input type="text" class="calc-inp-cell" data-calc-field="numero_nc" value="${esc(d.numero_nc)}" placeholder="N° Nota Crédito">
           <div class="calc-nc-sub">
             <span>Afecta Fact:</span>
             <input type="text" class="calc-inp-cell" data-calc-field="numero_factura" value="${esc(d.numero_factura)}" placeholder="N° Factura (oblig.)">
           </div>`
        : `<input type="text" class="calc-inp-cell" data-calc-field="numero_factura" value="${esc(d.numero_factura)}" placeholder="Ej: 03399078">
           <small class="calc-cell-note" data-role="cartera-note"></small>`;

      return `<tr data-doc-id="${d.id}" class="${esNc ? "fila-nc" : ""}">
        <td>
          <select class="calc-inp-cell" data-calc-field="tipo_doc">
            <option value="FACTURA" ${!esNc ? "selected" : ""}>FAC</option>
            <option value="NC" ${esNc ? "selected" : ""}>N/C</option>
          </select>
        </td>
        <td>${docCellHtml}</td>
        <td>
          <input type="date" class="calc-inp-cell" data-calc-field="fecha_emision" value="${esc(d.fecha_emision)}">
          <small class="calc-cell-note" data-role="fecha-note"></small>
        </td>
        <td class="num">
          <input type="text" class="calc-inp-cell num" data-calc-field="tasa_bcv" value="${esc(valTasaInput)}" placeholder="0.0000">
          <small class="calc-cell-note" data-role="tasa-note"></small>
        </td>
        <td class="num">
          <input type="text" class="calc-inp-cell num" data-calc-field="base_bs" value="${esc(valBaseInput)}" placeholder="0,00">
        </td>
        <td class="num">
          <input type="text" class="calc-inp-cell num" data-calc-field="porcentaje" value="${esc(valPctInput)}" placeholder="${porcentajePorDefectoImpuesto(calcState.tipoImpuesto)}">
        </td>
        <td class="num">
          <div class="calc-ret-bs-wrap">
            <button type="button" class="btn-calc-eq" data-calc-autoret="${d.id}" title="Calcular Retenido Bs. desde Base × %">=</button>
            <input type="text" class="calc-inp-cell num" data-calc-field="retenido_bs" value="${esc(valRetInput)}" placeholder="0,00">
          </div>
          <small class="calc-cell-note" data-role="math-note"></small>
        </td>
        <td class="num">
          <button type="button" class="calc-usd-pill ${esNc ? "neg" : ""}" data-role="usd-pill" data-copy-raw="${fmtDot2(Math.abs(usdRow))}" title="Clic para copiar monto en $ (${fmtDot2(Math.abs(usdRow))})">
            ${esNc && usdRow !== 0 ? "−" : ""}$${fmtDot2(Math.abs(usdRow))}
          </button>
        </td>
        <td style="text-align:center;">
          <button type="button" class="btn-calc-del" data-calc-del="${d.id}" title="Eliminar línea">&times;</button>
        </td>
      </tr>`;
    }).join("");

    actualizarNotasFilasDom();
  }

  function subtipoSoftlandTexto(tipoImp, esSoloNc = false) {
    if (esSoloNc) {
      if (tipoImp === "MUNICIPAL") return "Retención Municipal NC";
      if (tipoImp === "ISLR") return "Retención I.S.L.R. NC";
      return "Retención IVA NC";
    }
    if (tipoImp === "MUNICIPAL") return "Retención Municipal";
    if (tipoImp === "ISLR") return "Retención I.S.L.R.";
    return "Retención I.V.A.";
  }

  function actualizarNotasFilasDom() {
    const tbody = $("calc-tbody-docs");
    if (!tbody) return;
    calcState.docs.forEach((d) => {
      const tr = tbody.querySelector(`tr[data-doc-id="${d.id}"]`);
      if (!tr) return;
      const esNc = d.tipo_doc === "NC";
      const signo = esNc ? -1 : 1;
      const usdRow = d.tasa_bcv > 0 ? (d.retenido_bs / d.tasa_bcv) * signo : 0;

      const pill = tr.querySelector('[data-role="usd-pill"]');
      if (pill) {
        pill.className = `calc-usd-pill ${esNc ? "neg" : ""}`;
        pill.dataset.copyRaw = fmtDot2(Math.abs(usdRow));
        pill.title = `Clic para copiar monto en $ (${fmtDot2(Math.abs(usdRow))})`;
        pill.textContent = `${esNc && usdRow !== 0 ? "−" : ""}$${fmtDot2(Math.abs(usdRow))}`;
      }

      const tasaNote = tr.querySelector('[data-role="tasa-note"]');
      if (tasaNote) {
        if (!d.fecha_emision) {
          tasaNote.className = "calc-cell-note";
          tasaNote.textContent = d.tasa_bcv > 0 ? "Tasa manual" : "Elige fecha";
        } else if (d.tasa_manual) {
          tasaNote.className = "calc-cell-note";
          tasaNote.textContent = "Editada manual";
        } else if (d.tasa_bcv > 0) {
          tasaNote.className = `calc-cell-note ${d.tasa_exacta ? "ok" : "warn"}`;
          tasaNote.textContent = d.tasa_exacta ? "BCV exacto" : `BCV (${fecha(d.fecha_tasa_usada)})`;
        } else if (calcState.maxFechaBcv && d.fecha_emision > calcState.maxFechaBcv) {
          tasaNote.className = "calc-cell-note err";
          tasaNote.textContent = "Año/fecha futura";
        } else {
          tasaNote.className = "calc-cell-note err";
          tasaNote.textContent = "Sin tasa BCV";
        }
      }

      const mathNote = tr.querySelector('[data-role="math-note"]');
      if (mathNote) {
        if (d.base_bs > 0 && d.porcentaje > 0 && d.retenido_bs > 0) {
          const esp = calcularRetenidoTeoricoBs(d, calcState.tipoImpuesto);
          const diff = Math.abs(esp - d.retenido_bs);
          if (diff <= 0.08) {
            mathNote.className = "calc-cell-note ok";
            mathNote.textContent = "✓ Base × % cuadra";
          } else {
            mathNote.className = "calc-cell-note err";
            mathNote.textContent = `⚠ Da Bs. ${fmtBs(esp)}`;
          }
        } else {
          mathNote.className = "calc-cell-note";
          mathNote.textContent = "";
        }
      }

      const facCartera = d.numero_factura ? buscarFacturaEnCarteraCalc(d.numero_factura) : null;
      const carteraNote = tr.querySelector('[data-role="cartera-note"]');
      if (carteraNote) {
        if (facCartera) {
          carteraNote.className = "calc-cell-note ok";
          carteraNote.textContent = `En cartera · $${usd(facCartera.monto_dolar)}`;
        } else if (d.numero_factura) {
          carteraNote.className = "calc-cell-note";
          carteraNote.textContent = "No está en pendientes";
        } else {
          carteraNote.textContent = "";
        }
      }

      const fechaNote = tr.querySelector('[data-role="fecha-note"]');
      if (fechaNote) {
        if (esNc) {
          if (!d.numero_factura) {
            fechaNote.className = "calc-cell-note err";
            fechaNote.textContent = "Falta Factura afectada";
            fechaNote.title = "Toda Nota de Crédito debe relacionarse a una factura";
          } else if (d.fecha_heredada_factura && d.fecha_doc_original && d.fecha_doc_original !== d.fecha_emision) {
            fechaNote.className = "calc-cell-note ok";
            fechaNote.textContent = `✓ De Fact. ${d.numero_factura}`;
            fechaNote.title = `Se usa la fecha de la factura ${d.numero_factura} (${fecha(d.fecha_emision)}), ignorando la fecha de la N/C en PDF (${fecha(d.fecha_doc_original)})`;
          } else if (d.fecha_heredada_factura) {
            fechaNote.className = "calc-cell-note ok";
            fechaNote.textContent = `✓ De Fact. ${d.numero_factura}`;
            fechaNote.title = `Calculado con fecha real de la factura ${d.numero_factura}`;
          } else {
            fechaNote.className = "calc-cell-note warn";
            fechaNote.textContent = "Usa fecha factura";
            fechaNote.title = "Ingresa la fecha de emisión de la factura afectada";
          }
        } else if (facCartera && facCartera.fecha_emision && d.fecha_emision && facCartera.fecha_emision !== d.fecha_emision) {
          fechaNote.className = "calc-cell-note err";
          fechaNote.textContent = `Cartera: ${fecha(facCartera.fecha_emision)}`;
        } else if (facCartera && facCartera.fecha_emision && d.fecha_emision === facCartera.fecha_emision) {
          fechaNote.className = "calc-cell-note ok";
          fechaNote.textContent = "✓ Fecha coincide";
        } else {
          fechaNote.className = "calc-cell-note";
          fechaNote.textContent = "";
        }
      }
    });
  }

  function construirConceptoSugerido(nroComp, docsActivos, soloNc) {
    const comp = String(nroComp || "").trim();
    const nums = [];
    const vistos = new Set();
    const agregar = (val) => {
      const s = String(val || "").trim();
      if (!s) return;
      const k = s.toUpperCase();
      if (!vistos.has(k)) {
        vistos.add(k);
        nums.push(s);
      }
    };
    // Formato exacto: comprobante / factura / factura / nc ... (todo separado por " / ", sin comas)
    docsActivos.filter((d) => d.tipo_doc === "FACTURA").forEach((d) => agregar(d.numero_factura));
    docsActivos.filter((d) => d.tipo_doc === "NC").forEach((d) => agregar(d.numero_nc || d.numero_factura));
    return [comp, ...nums].filter(Boolean).join(" / ");
  }

  function ejecutarAuditoriaYCalculosCalc() {
    actualizarNotasFilasDom();

    const nroComp = ($("calc-nro-comp")?.value || "").trim();
    const fechaComp = ($("calc-fecha-comp")?.value || "").trim();
    const periodoFiscalRaw = ($("calc-periodo-fiscal")?.value || "").trim();
    const periodoFiscalNorm = normPeriodoFiscalCalc(periodoFiscalRaw);
    const rifBenef = ($("calc-benef-rif")?.value || "").trim();
    const totalPdfStr = ($("calc-total-pdf-bs")?.value || "").trim();
    const totalPdfBs = totalPdfStr ? Math.abs(parseMontoFlex(totalPdfStr)) : 0;

    // Autocompletar cliente Softland desde facturas o RIF (siempre con código exacto sin números extra)
    let codCli = ($("calc-codigo-cliente")?.value || "").trim();
    let nomCli = ($("calc-agente-nombre")?.value || "").trim();
    const rifCli = ($("calc-agente-rif")?.value || "").trim();
    if (!codCli) {
      for (const d of calcState.docs) {
        const fc = d.numero_factura ? buscarFacturaEnCarteraCalc(d.numero_factura) : null;
        if (fc && fc.codigo_cliente) {
          codCli = corregirCodigoClienteBeval(fc.codigo_cliente, fc.razon_social || nomCli, d.numero_factura, rifCli);
          if ($("calc-codigo-cliente")) $("calc-codigo-cliente").value = codCli;
          if (!nomCli && fc.razon_social && $("calc-agente-nombre")) {
            nomCli = fc.razon_social;
            $("calc-agente-nombre").value = nomCli;
          }
          break;
        }
      }
      if (!codCli && (rifCli || nomCli)) {
        const cliMatch = buscarClienteEnCarteraCalc(rifCli, nomCli);
        if (cliMatch && cliMatch.codigo) {
          codCli = cliMatch.codigo;
          if ($("calc-codigo-cliente")) $("calc-codigo-cliente").value = codCli;
          if (!nomCli && cliMatch.nombre && $("calc-agente-nombre")) {
            nomCli = cliMatch.nombre;
            $("calc-agente-nombre").value = cliMatch.nombre;
          }
        }
      }
    } else if (/^\d{1,2}-\d{1,2}-\d{4}$/.test(codCli)) {
      const firstDoc = calcState.docs.find((d) => d.numero_factura)?.numero_factura || "";
      const codExacto = corregirCodigoClienteBeval(codCli, nomCli, firstDoc, rifCli);
      if (codExacto && codExacto !== codCli) {
        codCli = codExacto;
        if ($("calc-codigo-cliente")) $("calc-codigo-cliente").value = codCli;
      }
    }

    const docsConDatos = calcState.docs.filter((d) => d.retenido_bs > 0 || d.base_bs > 0 || d.numero_factura || d.numero_nc);
    const facturasRows = calcState.docs.filter((d) => d.tipo_doc === "FACTURA" && (d.retenido_bs > 0 || d.numero_factura));
    const ncRows = calcState.docs.filter((d) => d.tipo_doc === "NC" && (d.retenido_bs > 0 || d.numero_nc || d.numero_factura));

    let facBs = 0, facUsdExact = 0;
    let ncBs = 0, ncUsdExact = 0;
    let baseNetBs = 0;

    calcState.docs.forEach((d) => {
      const bs = Math.abs(Number(d.retenido_bs) || 0);
      const bBs = Math.abs(Number(d.base_bs) || 0);
      const usdEx = d.tasa_bcv > 0 ? bs / d.tasa_bcv : 0;
      if (d.tipo_doc === "NC") {
        ncBs += bs;
        ncUsdExact += usdEx;
        baseNetBs -= bBs;
      } else {
        facBs += bs;
        facUsdExact += usdEx;
        baseNetBs += bBs;
      }
    });

    const netoBs = facBs - ncBs;
    const netoUsdExact = facUsdExact - ncUsdExact;

    if ($("calc-docs-resumen")) {
      $("calc-docs-resumen").textContent = `${facturasRows.length} factura(s)${ncRows.length > 0 ? ` · ${ncRows.length} N/C` : ""} · Tasa BCV a fecha de factura`;
    }
    if ($("calc-tfoot-docs")) {
      $("calc-tfoot-docs").hidden = docsConDatos.length < 2;
    }
    if ($("calc-tfoot-base")) $("calc-tfoot-base").textContent = `${baseNetBs < -0.004 ? "−" : ""}${fmtBs(Math.abs(baseNetBs))}`;
    if ($("calc-tfoot-bs")) $("calc-tfoot-bs").textContent = `${netoBs < -0.004 ? "−" : ""}Bs. ${fmtBs(Math.abs(netoBs))}`;
    if ($("calc-tfoot-usd")) $("calc-tfoot-usd").textContent = `${netoUsdExact < -0.004 ? "−" : ""}$${usd(Math.abs(netoUsdExact))}`;
    if ($("calc-tot-fac")) $("calc-tot-fac").innerHTML = `<small class="calc-tot-bs">Bs. ${fmtBs(facBs)}</small><em class="calc-tot-usd" style="font-style:normal;">$${usd(facUsdExact)}</em>`;
    if ($("calc-tot-nc")) $("calc-tot-nc").innerHTML = `<small class="calc-tot-bs">${ncBs > 0 ? "−" : ""}Bs. ${fmtBs(ncBs)}</small><em class="calc-tot-usd" style="font-style:normal;">${ncUsdExact > 0 ? "−" : ""}$${usd(ncUsdExact)}</em>`;
    if ($("calc-tot-neto")) $("calc-tot-neto").innerHTML = `<small class="calc-tot-bs">${netoBs < -0.004 ? "−" : ""}Bs. ${fmtBs(Math.abs(netoBs))}</small><em class="calc-tot-usd" style="font-style:normal;">${netoUsdExact < -0.004 ? "−" : ""}$${usd(Math.abs(netoUsdExact))}</em>`;

    // Regla Softland exacta del usuario:
    // - Si la N/C viene sola (sin facturas, o saldo neto negativo): Débito -> Otro Débito -> Subtipo Retención [IVA/Mun/ISLR]
    // - Si hay Factura(s) (solas o con N/C): Crédito -> Otro Crédito -> Subtipo Retención [IVA/Mun/ISLR], aplicando el neto a la factura
    const esSoloNcODebito = (ncRows.length > 0 && facturasRows.length === 0) || netoUsdExact < -0.004;
    const subtipo = subtipoSoftlandTexto(calcState.tipoImpuesto, esSoloNcODebito);
    const rutaEl = $("calc-softland-ruta");
    if (rutaEl) {
      if (esSoloNcODebito) {
        rutaEl.className = "calc-softland-ruta debito";
        rutaEl.innerHTML = `⚠ Nota de Crédito sola / saldo deudor &rarr; Pestaña <strong>Débito</strong> &rarr; Tipo Doc: <strong>Otro Débito</strong> &bull; Subtipo: <strong>${esc(subtipo)}</strong>`;
      } else {
        rutaEl.className = "calc-softland-ruta credito";
        rutaEl.innerHTML = `Pestaña <strong>Crédito</strong> &rarr; Tipo Doc: <strong>Otro Crédito</strong> &bull; Subtipo: <strong>${esc(subtipo)}</strong>${ncRows.length > 0 ? " <em>(Monto neto con N/C aplicada a la factura)</em>" : ""}`;
      }
    }

    const montoAbsUsd = Math.abs(netoUsdExact);
    const tasaDoc = montoAbsUsd > 0.000001 ? Math.abs(netoBs) / montoAbsUsd : (calcState.docs[0]?.tasa_bcv || 0);

    if ($("sf-val-cliente")) $("sf-val-cliente").textContent = codCli || "—";
    if (!calcState.conceptoEditadoManual && $("sf-val-concepto")) {
      $("sf-val-concepto").value = construirConceptoSugerido(nroComp, docsConDatos, esSoloNcODebito);
    }
    if ($("sf-val-monto")) $("sf-val-monto").textContent = fmtDot2(montoAbsUsd);
    if ($("sf-val-tasa")) $("sf-val-tasa").textContent = fmtDot4(tasaDoc);
    if ($("sf-val-fecha-ret")) $("sf-val-fecha-ret").textContent = fechaComp ? fecha(fechaComp) : "—";
    if ($("sf-val-nro-comp")) $("sf-val-nro-comp").textContent = nroComp || "—";

    // Construir lista de Aplicación en Softland factura por factura (descontando N/C en su factura afectada)
    const apliWrap = $("calc-aplicacion-wrap");
    const apliLista = $("calc-aplicacion-lista");
    if (apliWrap && apliLista) {
      if (!esSoloNcODebito && facturasRows.length > 0) {
        const mapaFacturas = facturasRows.map((f, idx) => ({
          key: normNumDocCalc(f.numero_factura) || `ROW_${idx}`,
          numero: f.numero_factura || `(Sin N° #${idx + 1})`,
          fecha: f.fecha_emision,
          tasa: f.tasa_bcv,
          usdBruto: f.tasa_bcv > 0 ? f.retenido_bs / f.tasa_bcv : 0,
          usdNcDescontado: 0,
          ncsAplicadas: [],
        }));

        ncRows.forEach((nc) => {
          const usdNc = nc.tasa_bcv > 0 ? nc.retenido_bs / nc.tasa_bcv : 0;
          if (!(usdNc > 0)) return;
          const kAfec = normNumDocCalc(nc.numero_factura);
          let target = kAfec ? mapaFacturas.find((m) => m.key === kAfec) : null;
          if (!target) {
            // Si hay 1 sola factura o la N/C no especificó factura afectada, aplicar sobre la factura de mayor monto
            target = [...mapaFacturas].sort((a, b) => (b.usdBruto - b.usdNcDescontado) - (a.usdBruto - a.usdNcDescontado))[0];
          }
          if (target) {
            target.usdNcDescontado += usdNc;
            target.ncsAplicadas.push(nc.numero_nc || "N/C");
          }
        });

        apliWrap.hidden = false;
        if ($("calc-aplicacion-nota")) {
          $("calc-aplicacion-nota").textContent = ncRows.length > 0
            ? "La(s) Nota(s) de Crédito ya fueron descontadas sobre la factura correspondiente para aplicar el neto en Softland."
            : `Haz clic en "Copiar $" en cada una de las ${mapaFacturas.length} factura(s) dentro de la ventana Aplicación de Softland.`;
        }
        apliLista.innerHTML = mapaFacturas.map((m) => {
          const netoFac = Math.max(0, m.usdBruto - m.usdNcDescontado);
          const montoStr = fmtDot2(netoFac);
          const checked = calcState.aplicadasCheck.has(m.numero) ? "checked" : "";
          const clsApli = calcState.aplicadasCheck.has(m.numero) ? "aplicada" : "";
          const fc = buscarFacturaEnCarteraCalc(m.numero);
          const extraNc = m.ncsAplicadas.length > 0
            ? ` · <strong style="color:var(--aviso-c);">N/C descontada (${esc(m.ncsAplicadas.join(", "))}: −$${fmtDot2(m.usdNcDescontado)})</strong>`
            : "";
          const extraSaldo = fc ? ` · Saldo cartera: $${usd(fc.saldo_usd)}` : "";
          return `<div class="calc-apli-row ${clsApli}">
            <input type="checkbox" data-apli-check="${esc(m.numero)}" ${checked} title="Marcar como ya aplicada en Softland">
            <div>
              <strong>Factura ${esc(m.numero)}</strong>
              <span style="color:var(--tx-3); font-size:11.5px;"> · Emisión ${m.fecha ? fecha(m.fecha) : "—"} (Tasa ${fmtDot4(m.tasa)})${extraSaldo}${extraNc}</span>
            </div>
            <span class="calc-apli-monto">$${montoStr}</span>
            <button type="button" class="btn-sf-copy" data-copy-text="${esc(m.numero)}">Copiar Fact.</button>
            <button type="button" class="btn-sf-copy primario" data-copy-text="${montoStr}">Copiar $</button>
          </div>`;
        }).join("");
      } else if (esSoloNcODebito && ncRows.length > 0) {
        apliWrap.hidden = false;
        if ($("calc-aplicacion-nota")) {
          $("calc-aplicacion-nota").textContent = "Nota de Crédito sola: carga en Softland en Débito -> Otro Débito (cálculo a fecha de factura afectada).";
        }
        apliLista.innerHTML = ncRows.map((nc, idx) => {
          const usdNc = nc.tasa_bcv > 0 ? nc.retenido_bs / nc.tasa_bcv : 0;
          const montoStr = fmtDot2(usdNc);
          const numNc = nc.numero_nc || `(N/C #${idx + 1})`;
          return `<div class="calc-apli-row">
            <div>
              <strong>N/C ${esc(numNc)}</strong>
              <span style="color:var(--tx-3); font-size:11.5px;"> · Afecta Fact. <strong>${esc(nc.numero_factura || "—")}</strong> · Fecha factura: ${nc.fecha_emision ? fecha(nc.fecha_emision) : "Pendiente"} (Tasa ${fmtDot4(nc.tasa_bcv)})</span>
            </div>
            <span class="calc-apli-monto">$${montoStr}</span>
            <button type="button" class="btn-sf-copy" data-copy-text="${esc(numNc)}">Copiar N/C</button>
            <button type="button" class="btn-sf-copy primario" data-copy-text="${montoStr}">Copiar $</button>
          </div>`;
        }).join("");
      } else {
        apliWrap.hidden = true;
        apliLista.innerHTML = "";
      }
    }

    // ---------------- AUDITORÍA AUTOMÁTICA ----------------
    const auditBox = $("calc-auditoria-box");
    const auditTit = $("calc-audit-titulo");
    const auditBadge = $("calc-audit-badge");
    const auditLista = $("calc-audit-lista");
    const auditPilares = $("calc-audit-pilares");
    if (!auditBox || !auditLista) return;

    if (docsConDatos.length === 0) {
      if (auditPilares) auditPilares.hidden = true;
      if (calcState.noComprobanteMotivo || (calcState.paginasCanvas && calcState.paginasCanvas.length > 0)) {
        const itemMailAct = mailState.items?.[mailState.activoIdx];
        const adjsMail = itemMailAct?.adjuntos || [];
        const sigAdjIdx = adjsMail.length > 1 ? ((mailState.activoAdjIdx + 1) % adjsMail.length) : -1;
        const btnSigAdj = sigAdjIdx >= 0 && sigAdjIdx !== mailState.activoAdjIdx
          ? ` <button type="button" class="btn-audit-fix" data-jump-mail-adj="${sigAdjIdx}">Ver adjunto ${sigAdjIdx + 1}/${adjsMail.length} &rarr;</button>`
          : "";
        const btnReleer = obtenerGeminiKey()
          ? ` <button type="button" class="btn-audit-fix" data-audit-releer-ia="1">↻ Re-leer con IA</button>`
          : "";
        auditBox.className = "calc-audit-box alerta";
        if (auditTit) auditTit.textContent = calcState.noComprobanteMotivo ? "Adjunto no es un Comprobante de Retención" : "No se detectó tabla de retención legible";
        if (auditBadge) auditBadge.textContent = calcState.noComprobanteMotivo ? "No es retención" : "Revisar imagen";
        auditLista.innerHTML = `<li class="item-warn"><strong>${esc(calcState.noComprobanteMotivo || "La imagen está muy borrosa o no contiene una tabla de retención estándar.")}</strong>${btnSigAdj}${btnReleer}</li>`;
        return;
      }
      auditBox.className = "calc-audit-box neutro";
      if (auditTit) auditTit.textContent = "Auditoría de Comprobante y Fechas";
      if (auditBadge) auditBadge.textContent = "Esperando datos";
      auditLista.innerHTML = `<li>Sube un comprobante PDF/imagen o ingresa los datos manualmente para verificar cálculos, tasas BCV a fecha de factura y cruce con cartera.</li>`;
      return;
    }

    const hallazgos = []; // { nivel: "ok"|"warn"|"err", html: string }

    // Punto de control de páginas y múltiples comprobantes en el mismo PDF
    const totPagsPdf = (calcState.paginasCanvas || []).length;
    const nCompsPdf = (calcState.pdfComprobantes || []).length;
    if (totPagsPdf > 1) {
      hallazgos.push({
        nivel: "ok",
        html: `<strong>Control multi-página:</strong> se analizaron las <strong>${totPagsPdf} páginas</strong> completas del archivo${nCompsPdf > 1 ? ` · <strong>${nComprobantesPdfTexto(nCompsPdf)}</strong> en este PDF` : ""}.`
      });
    }

    // 0A. Verificación OBLIGATORIA de Sello del Agente de Retención ("si no tiene sello no procede")
    const selloEst = calcState.selloEstado || "pendiente";
    if (selloEst === "sin_sello") {
      hallazgos.push({
        nivel: "err",
        html: `<strong>✕ SIN SELLO DEL AGENTE DE RETENCIÓN:</strong> este comprobante NO tiene sello y <strong>NO PROCEDE</strong> para cargar en Softland.${calcState.selloDetalle ? ` (${esc(calcState.selloDetalle)})` : ""} <button type="button" class="btn-audit-fix" data-set-sello="con_sello">Sí tiene sello</button>`
      });
    } else if (selloEst === "con_sello") {
      hallazgos.push({
        nivel: "ok",
        html: `<strong>Sello del Agente de Retención verificado</strong>${calcState.selloDetalle ? `: ${esc(calcState.selloDetalle)}` : "."}`
      });
    } else {
      hallazgos.push({
        nivel: "warn",
        html: `<strong>Sello del Agente sin verificar:</strong> confirma visualmente que el comprobante tenga sello antes de procesarlo. <button type="button" class="btn-audit-fix" data-set-sello="con_sello">✓ Tiene sello</button> <button type="button" class="btn-audit-fix" data-set-sello="sin_sello">✕ Sin sello</button>`
      });
    }

    // 0B. Validación estricta de N° de Comprobante (máximo 14 dígitos SENIAT, prefijo AAAAMM vs Fecha Comprobante y Período)
    const compSoloDig = nroComp.replace(/\D/g, "");
    const fechaCompYm = /^\d{4}-\d{2}-\d{2}$/.test(fechaComp) ? (fechaComp.slice(0, 4) + fechaComp.slice(5, 7)) : "";

    if (nroComp) {
      if (compSoloDig.length > 14) {
        hallazgos.push({
          nivel: "err",
          html: `<strong>N° Comprobante inválido (${compSoloDig.length} dígitos):</strong> "${esc(nroComp)}" supera los <strong>14 dígitos</strong> permitidos por el SENIAT (AAAAMM + 8 dígitos). El comprobante está errado.`
        });
      } else if (calcState.tipoImpuesto === "IVA") {
        if (compSoloDig.length !== 14) {
          hallazgos.push({
            nivel: "err",
            html: `<strong>N° Comprobante de IVA incompleto (${compSoloDig.length} dígitos):</strong> "${esc(nroComp)}" debe tener exactamente <strong>14 dígitos</strong> (AAAAMM + 8 dígitos correlativos).`
          });
        } else {
          const prefYm = compSoloDig.slice(0, 6);
          const prefAnio = Number(prefYm.slice(0, 4));
          const prefMes = Number(prefYm.slice(4, 6));
          if (prefAnio < 2000 || prefAnio > 2099 || prefMes < 1 || prefMes > 12) {
            hallazgos.push({
              nivel: "err",
              html: `<strong>Prefijo de N° Comprobante inválido ("${esc(prefYm)}"):</strong> en IVA los primeros 6 dígitos deben indicar Año y Mes válidos (<code>AAAAMM</code>, ej. <code>202610</code>).`
            });
          } else if (fechaCompYm && prefYm !== fechaCompYm) {
            hallazgos.push({
              nivel: "err",
              html: `<strong>N° Comprobante no coincide con Fecha del Comprobante:</strong> el N° indica período <strong>${prefYm.slice(4, 6)}/${prefYm.slice(0, 4)}</strong>, pero la Fecha del Comprobante es <strong>${fecha(fechaComp)}</strong>.`
            });
          } else if (fechaCompYm && prefYm === fechaCompYm) {
            hallazgos.push({
              nivel: "ok",
              html: `N° Comprobante válido (<strong>14 dígitos</strong>) y período <code>${prefYm}</code> coincide con Fecha del Comprobante.`
            });
          }
        }
      }
    }

    if (periodoFiscalNorm && fechaCompYm && periodoFiscalNorm.length === 6 && periodoFiscalNorm !== fechaCompYm) {
      hallazgos.push({
        nivel: "err",
        html: `<strong>Período Fiscal no coincide con la fecha:</strong> Período Fiscal indica <strong>${periodoFiscalNorm.slice(4, 6)}/${periodoFiscalNorm.slice(0, 4)}</strong> pero la Fecha del Comprobante es <strong>${fecha(fechaComp)}</strong>.`
      });
    }

    // 0C. Alerta anti-duplicados: avisar si este comprobante ya fue archivado anteriormente
    if (nroComp) {
      const prevArch = buscarEnHistorialArchivador(nroComp, "Procesados") || buscarEnHistorialArchivador(nroComp, "Rechazados");
      if (prevArch) {
        const esProcPrev = (prevArch.categoria || "Procesados") === "Procesados";
        hallazgos.push({
          nivel: esProcPrev ? "warn" : "err",
          html: `<strong>⚠ Comprobante ya archivado en ${esc(prevArch.categoria || "Procesados")}:</strong> el N° <code>${esc(nroComp)}</code> ya fue guardado${prevArch.fechaArchivo ? ` el <strong>${esc(prevArch.fechaArchivo)}</strong>` : ""}${prevArch.montoUsd ? ` ($${esc(prevArch.montoUsd)})` : ""}. Verifica no imprimirlo ni procesarlo duplicado.`
        });
      }
    }

    // 1. Validar RIF Beneficiario (BEVAL J-31159221-0)
    const rifBenefDig = rifBenef.replace(/[^0-9]/g, "");
    const rifBevalDig = (C.RIF_EMPRESA || "J-31159221-0").replace(/[^0-9]/g, "");
    if (rifBenefDig && rifBenefDig !== rifBevalDig) {
      hallazgos.push({
        nivel: "err",
        html: `El RIF del beneficiario en el comprobante (<strong>${esc(rifBenef)}</strong>) NO coincide con BEVAL (<strong>${esc(C.RIF_EMPRESA || "J-31159221-0")}</strong>). Verifica que el comprobante no sea de otra empresa.`
      });
      if ($("calc-extra-details")) $("calc-extra-details").open = true;
    } else {
      hallazgos.push({
        nivel: "ok",
        html: `Beneficiario verificado: <strong>BEVAL (${esc(C.RIF_EMPRESA || "J-31159221-0")})</strong>.`
      });
    }

    // 2. Validar Notas de Crédito presentes (siempre relacionadas a una factura y usando la fecha de la factura)
    if (ncRows.length > 0) {
      ncRows.forEach((nc, idx) => {
        const etqNc = nc.numero_nc || `#${idx + 1}`;
        if (!nc.numero_factura) {
          hallazgos.push({
            nivel: "err",
            html: `<strong>Nota de Crédito ${esc(etqNc)} sin factura relacionada:</strong> toda N/C debe indicar obligatoriamente su <strong>N° de Factura Afectada</strong> para calcular con la fecha real de la factura (NO usar fecha de la N/C: ${nc.fecha_doc_original ? fecha(nc.fecha_doc_original) : "—"}).`
          });
        } else if (nc.fecha_heredada_factura && nc.fecha_emision) {
          const notaOrig = nc.fecha_doc_original && nc.fecha_doc_original !== nc.fecha_emision
            ? ` (en el comprobante la N/C dice ${fecha(nc.fecha_doc_original)}, se ignora y se usa la de la factura${nc.origen_fecha_nc ? ` · fuente: ${esc(nc.origen_fecha_nc)}` : ""})`
            : (nc.origen_fecha_nc ? ` (fuente: ${esc(nc.origen_fecha_nc)})` : "");
          hallazgos.push({
            nivel: "ok",
            html: `N/C <strong>${esc(etqNc)}</strong> vinculada a Factura <strong>${esc(nc.numero_factura)}</strong>: tasa calculada con la <strong>fecha real de la factura (${fecha(nc.fecha_emision)} · ${fmtDot4(nc.tasa_bcv)})</strong>${notaOrig}.`
          });
          if (nc.origen_fecha_nc === "Manual (Factura)" && nc.fecha_doc_original && nc.fecha_emision === nc.fecha_doc_original) {
            hallazgos.push({
              nivel: "warn",
              html: `<strong>Verifica la fecha de N/C ${esc(etqNc)}:</strong> ingresaste <strong>${fecha(nc.fecha_emision)}</strong>, que coincide con la fecha impresa de la N/C/Comprobante. Asegúrate de que sea la fecha real de emisión de la Factura <strong>${esc(nc.numero_factura)}</strong>.`
            });
          }
        } else {
          const kAfecAudit = normNumDocCalc(nc.numero_factura);
          const enCurso = archState.buscandoBdSet.has(kAfecAudit);
          if (enCurso) {
            hallazgos.push({
              nivel: "warn",
              html: `<strong>⏳ Buscando fecha real de Factura ${esc(nc.numero_factura)} automáticamente</strong> (para N/C <strong>${esc(etqNc)}</strong>) en Supabase, Gmail y Puente Local Softland...`
            });
          } else {
            hallazgos.push({
              nivel: "err",
              html: `<strong>N/C ${esc(etqNc)} sola — no se halló fecha de Factura ${esc(nc.numero_factura)}:</strong> buscada automáticamente en Cartera activa, Histórico Softland (2025+), respaldo CSV, Supabase y Gmail (y Puente Local si está encendido). Verifica el número o ingresa la fecha real de emisión de esa factura en la fila (no uses ${nc.fecha_doc_original ? fecha(nc.fecha_doc_original) : "la de la N/C"}). <button type="button" class="btn-audit-fix" data-buscar-fact-bd="${esc(nc.numero_factura)}">🔍 Reintentar búsqueda</button>`
            });
          }
        }
      });

      const detalleNcs = ncRows.map((nc) => `N/C <strong>${esc(nc.numero_nc || "S/N")}</strong>${nc.numero_factura ? ` (afecta Fact. ${esc(nc.numero_factura)})` : ""}: −Bs. ${fmtBs(nc.retenido_bs)} (−$${fmtDot2(nc.tasa_bcv > 0 ? nc.retenido_bs / nc.tasa_bcv : 0)})`).join("; ");
      hallazgos.push({
        nivel: "warn",
        html: esSoloNcODebito
          ? `<strong>Nota de Crédito sola:</strong> ${detalleNcs}. En Softland debe cargarse en <strong>Débito &rarr; Otro Débito (${esc(subtipo)})</strong> usando la tasa de la fecha de la factura afectada.`
          : `<strong>Nota de Crédito incluida con factura:</strong> ${detalleNcs}. Se descontó automáticamente para aplicar el neto (<strong>$${fmtDot2(montoAbsUsd)}</strong>) a la factura.`
      });
    }

    // 3. Validar cada renglón: matemática Base × %, IVA causado, Total compra, tasa BCV, duplicados, fechas y cruce con cartera
    let filasMatematicaOk = 0;
    let filasConBase = 0;
    const facturasVistas = new Map();
    calcState.docs.forEach((d, idx) => {
      const etqFila = d.tipo_doc === "NC"
        ? `N/C ${d.numero_nc || `#${idx + 1}`}`
        : `Factura ${d.numero_factura || `#${idx + 1}`}`;

      if (d.tipo_doc === "FACTURA" && d.numero_factura) {
        const kDup = normNumDocCalc(d.numero_factura);
        if (kDup && facturasVistas.has(kDup)) {
          hallazgos.push({
            nivel: "err",
            html: `<strong>Factura duplicada en el comprobante:</strong> la factura <strong>${esc(d.numero_factura)}</strong> aparece repetida en más de una línea.`
          });
        } else if (kDup) {
          facturasVistas.set(kDup, idx + 1);
        }
      }

      if (d.retenido_bs > 0 && !(d.tasa_bcv > 0)) {
        hallazgos.push({
          nivel: "err",
          html: `${esc(etqFila)}: falta la <strong>Fecha de Emisión</strong> o la <strong>Tasa BCV</strong> para convertir Bs. ${fmtBs(d.retenido_bs)} a dólares.`
        });
      }

      if (d.base_bs > 0 && d.porcentaje > 0 && d.retenido_bs > 0) {
        filasConBase++;
        const esperado = calcularRetenidoTeoricoBs(d, calcState.tipoImpuesto);
        const diff = Math.abs(esperado - d.retenido_bs);
        if (diff <= 0.03) {
          filasMatematicaOk++;
        } else {
          // Detectar error típico: aplicaron el % sobre el monto total con IVA (Base * 1.16)
          const sobreTotalIva = Math.round(d.base_bs * 1.16 * (d.porcentaje / 100) * 100) / 100;
          const pistaTotal = calcState.tipoImpuesto !== "IVA" && Math.abs(sobreTotalIva - d.retenido_bs) <= 0.15
            ? " (parece que el cliente calculó la retención sobre el total con IVA en lugar de la base imponible)"
            : "";
          hallazgos.push({
            nivel: "err",
            html: `${esc(etqFila)}: discrepancia en cálculo del comprobante. Con Base Bs. ${fmtBs(d.base_bs)} al ${d.porcentaje}% corresponde <strong>Bs. ${fmtBs(esperado)}</strong>, pero indica <strong>Bs. ${fmtBs(d.retenido_bs)}</strong> (dif. Bs. ${fmtBs(diff)})${pistaTotal}.`
          });
        }

        if (calcState.tipoImpuesto === "IVA") {
          const alic = Number(d.alicuota_iva) > 0 ? Number(d.alicuota_iva) : 16;
          const ivaEsp = Math.round(d.base_bs * (alic / 100) * 100) / 100;
          if (d.iva_causado_bs > 0 && Math.abs(ivaEsp - d.iva_causado_bs) > 0.05) {
            hallazgos.push({
              nivel: "err",
              html: `${esc(etqFila)}: el <strong>IVA Causado</strong> del documento (Bs. ${fmtBs(d.iva_causado_bs)}) NO coincide con Base &times; ${alic}% (<strong>Bs. ${fmtBs(ivaEsp)}</strong>).`
            });
          }
          if (d.monto_total_bs > 0 && (d.base_bs + ivaEsp) > (d.monto_total_bs + 0.15)) {
            hallazgos.push({
              nivel: "err",
              html: `${esc(etqFila)}: Base + IVA (Bs. ${fmtBs(d.base_bs + ivaEsp)}) supera el Total de la factura (Bs. ${fmtBs(d.monto_total_bs)}).`
            });
          }
        }
      }

      if (fechaComp && d.fecha_emision && fechaComp < d.fecha_emision) {
        let btnFixAnio = "";
        if (d.tipo_doc === "FACTURA" && fechaComp.slice(0, 4) !== d.fecha_emision.slice(0, 4)) {
          const candFecha = `${fechaComp.slice(0, 4)}-${d.fecha_emision.slice(5)}`;
          if (candFecha <= fechaComp) {
            btnFixAnio = ` <button type="button" class="btn-audit-fix" data-fix-fecha-id="${d.id}" data-fix-fecha="${esc(candFecha)}">Corregir año a ${fecha(candFecha)}</button>`;
          }
        }
        hallazgos.push({
          nivel: "err",
          html: `${esc(etqFila)}: la fecha del comprobante (${fecha(fechaComp)}) es <strong>anterior</strong> a la fecha de emisión del documento (${fecha(d.fecha_emision)}).${btnFixAnio}`
        });
      } else if (d.tipo_doc === "FACTURA" && calcState.tipoImpuesto === "IVA" && fechaComp && d.fecha_emision && fechaComp.slice(0, 7) !== d.fecha_emision.slice(0, 7)) {
        hallazgos.push({
          nivel: "warn",
          html: `${esc(etqFila)}: factura emitida en <strong>${fecha(d.fecha_emision)}</strong> y retenida en otro mes (<strong>${fecha(fechaComp)}</strong>) — cálculo realizado correctamente con la tasa de la fecha de factura.`
        });
      }

      if (d.numero_factura && d.tipo_doc === "FACTURA") {
        const fc = buscarFacturaEnCarteraCalc(d.numero_factura);
        if (fc) {
          if (fc.fecha_emision && d.fecha_emision && fc.fecha_emision !== d.fecha_emision) {
            hallazgos.push({
              nivel: "err",
              html: `Factura <strong>${esc(d.numero_factura)}</strong>: la fecha en el comprobante (${fecha(d.fecha_emision)}) NO coincide con la fecha real de la factura (<strong>${fecha(fc.fecha_emision)}</strong>). <button type="button" class="btn-audit-fix" data-fix-fecha-id="${d.id}" data-fix-fecha="${esc(fc.fecha_emision)}">Usar ${fecha(fc.fecha_emision)}</button>`
            });
          } else if (fc.fecha_emision && !d.fecha_emision) {
            hallazgos.push({
              nivel: "warn",
              html: `Factura <strong>${esc(d.numero_factura)}</strong> encontrada en cartera con fecha ${fecha(fc.fecha_emision)}. <button type="button" class="btn-audit-fix" data-fix-fecha-id="${d.id}" data-fix-fecha="${esc(fc.fecha_emision)}">Aplicar fecha</button>`
            });
          }

          if (fc.estado === "RETENCION CARGADA NO APLICADA" || (fc.retencion && fc.retencion !== "S/C" && fc.retencion !== "SIN RETENCION")) {
            hallazgos.push({
              nivel: "warn",
              html: `Factura <strong>${esc(d.numero_factura)}</strong> ya figura en "Por Procesar" en el portal${fc.retencion ? ` (Comp. ${esc(fc.retencion)})` : ""}. Verifica no duplicarla en Softland.`
            });
          }

          if (calcState.tipoImpuesto === "IVA" && d.tasa_bcv > 0 && d.retenido_bs > 0 && fc.monto_estimado > 0) {
            const usdCalc = d.retenido_bs / d.tasa_bcv;
            const diffUsd = Math.abs(usdCalc - fc.monto_estimado);
            if (diffUsd <= 0.65) {
              hallazgos.push({
                nivel: "ok",
                html: `Factura <strong>${esc(d.numero_factura)}</strong>: retención IVA ($${fmtDot2(usdCalc)}) cuadra con el estimado 75% de cartera ($${usd(fc.monto_estimado)}).`
              });
            } else if (d.porcentaje === 75) {
              hallazgos.push({
                nivel: "warn",
                html: `Factura <strong>${esc(d.numero_factura)}</strong>: retención calculada ($${fmtDot2(usdCalc)}) difiere en $${fmtDot2(diffUsd)} respecto al estimado 75% en cartera ($${usd(fc.monto_estimado)}).`
              });
            }
          }
        } else if (d.fecha_emision) {
          const parecida = buscarFacturaParecida1Digito(d.numero_factura, d.fecha_emision, codCli);
          if (parecida) {
            const numSug = String(parecida.factura).trim().padStart(d.numero_factura.length, "0");
            hallazgos.push({
              nivel: "warn",
              html: `Factura <strong>${esc(d.numero_factura)}</strong> no aparece en cartera, pero existe la factura <strong>${esc(numSug)}</strong> con la misma fecha (${fecha(d.fecha_emision)} · ${esc(parecida.razon_social || "mismo cliente")}). ¿Se leyó mal un dígito? <button type="button" class="btn-audit-fix" data-fix-numfact-id="${d.id}" data-fix-numfact="${esc(numSug)}">Cambiar a ${esc(numSug)}</button>`
            });
          }
        }
      }
    });

    if (filasConBase > 0 && filasMatematicaOk === filasConBase) {
      hallazgos.push({
        nivel: "ok",
        html: `Cálculo matemático verificado en ${filasMatematicaOk === 1 ? "la línea" : `las ${filasMatematicaOk} líneas`} (Base &times; % = Retenido Bs. exacto).`
      });
    }

    // 4. Cuadre contra el Total Impuesto Retenido impreso al pie del PDF
    if (totalPdfBs > 0) {
      const diffTotal = Math.abs(Math.abs(netoBs) - totalPdfBs);
      if (diffTotal <= 0.08) {
        hallazgos.push({
          nivel: "ok",
          html: `Suma neta de líneas (Bs. ${fmtBs(Math.abs(netoBs))}) cuadra exacto con el Total del PDF (Bs. ${fmtBs(totalPdfBs)}).`
        });
      } else {
        hallazgos.push({
          nivel: "err",
          html: `La suma neta de las líneas (<strong>Bs. ${fmtBs(Math.abs(netoBs))}</strong>) NO cuadra con el Total impreso en el PDF (<strong>Bs. ${fmtBs(totalPdfBs)}</strong>) — diferencia de Bs. ${fmtBs(diffTotal)}.`
        });
      }
    }

    const tieneErr = hallazgos.some((h) => h.nivel === "err");
    const tieneWarn = hallazgos.some((h) => h.nivel === "warn");

    if (auditPilares) {
      auditPilares.hidden = false;
      const pilSello = selloEst === "con_sello"
        ? { cls: "ok", txt: "✓ Con sello" }
        : (selloEst === "sin_sello" ? { cls: "err", txt: "✕ Sin sello" } : { cls: "warn", txt: "⚠ Sin verificar" });

      let pilComp = { cls: "warn", txt: "Falta N°" };
      if (nroComp) {
        const errComp = compSoloDig.length > 14
          || (calcState.tipoImpuesto === "IVA" && compSoloDig.length !== 14)
          || (calcState.tipoImpuesto === "IVA" && fechaCompYm && compSoloDig.slice(0, 6) !== fechaCompYm)
          || (periodoFiscalNorm && fechaCompYm && periodoFiscalNorm.length === 6 && periodoFiscalNorm !== fechaCompYm);
        pilComp = errComp
          ? { cls: "err", txt: `✕ Revisar (${compSoloDig.length} díg.)` }
          : { cls: "ok", txt: calcState.tipoImpuesto === "IVA" ? "✓ 14 díg. · Período" : `✓ ${compSoloDig.length} dígitos` };
      }

      const pilRif = (rifBenefDig && rifBenefDig !== rifBevalDig)
        ? { cls: "err", txt: "✕ Otro RIF" }
        : { cls: "ok", txt: "✓ BEVAL Verificado" };

      let pilMath = { cls: "ok", txt: "✓ Tasa BCV lista" };
      const faltaTasaFila = calcState.docs.some((d) => d.retenido_bs > 0 && !(d.tasa_bcv > 0));
      const diffTotalPdf = totalPdfBs > 0 ? Math.abs(Math.abs(netoBs) - totalPdfBs) : 0;
      if (faltaTasaFila || (filasConBase > 0 && filasMatematicaOk < filasConBase) || diffTotalPdf > 0.08) {
        pilMath = { cls: "err", txt: "✕ Discrepancia Bs." };
      } else if (filasConBase > 0 && filasMatematicaOk === filasConBase) {
        pilMath = { cls: "ok", txt: "✓ Base × % cuadra" };
      }

      auditPilares.innerHTML = [
        { lbl: "Sello Agente", ...pilSello },
        { lbl: "N° Comprobante", ...pilComp },
        { lbl: "Beneficiario", ...pilRif },
        { lbl: "Matemática Bs.", ...pilMath },
      ].map((p) => `<div class="calc-pilar-chip ${p.cls}"><small>${esc(p.lbl)}</small><strong title="${esc(p.txt)}">${esc(p.txt)}</strong></div>`).join("");
    }

    if (selloEst === "sin_sello") {
      auditBox.className = "calc-audit-box err";
      if (auditTit) auditTit.textContent = "NO PROCEDE · Comprobante sin sello del agente";
      if (auditBadge) auditBadge.textContent = "NO PROCEDE · SIN SELLO";
    } else if (tieneErr) {
      auditBox.className = "calc-audit-box err";
      if (auditTit) auditTit.textContent = "Discrepancia detectada en el comprobante";
      if (auditBadge) auditBadge.textContent = "Revisar antes de cargar";
    } else if (tieneWarn) {
      auditBox.className = "calc-audit-box warn";
      if (auditTit) auditTit.textContent = "Cálculo listo con observaciones importantes";
      if (auditBadge) auditBadge.textContent = "Verificar aviso";
    } else {
      auditBox.className = "calc-audit-box ok";
      if (auditTit) auditTit.textContent = "Todo acorde · Sin discrepancias";
      if (auditBadge) auditBadge.textContent = "100% Verificado";
    }

    const alertas = hallazgos.filter((h) => h.nivel === "err" || h.nivel === "warn")
      .sort((a, b) => (a.nivel === "err" ? 0 : 1) - (b.nivel === "err" ? 0 : 1));
    const verificados = hallazgos.filter((h) => h.nivel === "ok");

    let htmlLista = alertas.map((h) => `<li class="item-${h.nivel}">${h.html}</li>`).join("");
    if (verificados.length > 0) {
      htmlLista += `<li style="padding:0;border:0;background:transparent;">
        <details class="calc-audit-ok-fold">
          <summary>✓ ${verificados.length} control${verificados.length === 1 ? "" : "es"} fiscal${verificados.length === 1 ? "" : "es"} aprobado${verificados.length === 1 ? "" : "s"} sin discrepancias</summary>
          <ul class="calc-audit-ok-sublist">${verificados.map((h) => `<li>${h.html}</li>`).join("")}</ul>
        </details>
      </li>`;
    }
    auditLista.innerHTML = htmlLista;
  }

  // ---------------- VISOR DE DOCUMENTO (ZOOM + PAGINACIÓN) ----------------
  function renderizarPaginaVisorCalc() {
    const scrollWrap = $("calc-preview-scroll");
    const canvas = $("calc-preview-canvas");
    const drop = $("calc-dropzone");
    const pagWrap = $("calc-pag-wrap");
    const pagLbl = $("calc-pag-lbl");
    const zoomLbl = $("calc-zoom-lbl");

    if (zoomLbl) zoomLbl.textContent = `${Math.round(calcState.zoom * 100)}%`;

    if (!calcState.paginasCanvas || calcState.paginasCanvas.length === 0) {
      if (scrollWrap) scrollWrap.hidden = true;
      if (drop) drop.hidden = false;
      if (pagWrap) pagWrap.hidden = true;
      return;
    }

    if (drop) drop.hidden = true;
    if (scrollWrap) scrollWrap.hidden = false;
    const totalPags = calcState.paginasCanvas.length;
    if (calcState.paginaActual >= totalPags) calcState.paginaActual = totalPags - 1;
    if (calcState.paginaActual < 0) calcState.paginaActual = 0;

    if (pagWrap) pagWrap.hidden = totalPags <= 1;
    if (pagLbl) pagLbl.textContent = `${calcState.paginaActual + 1} / ${totalPags}`;

    const srcCanvas = calcState.paginasCanvas[calcState.paginaActual];
    if (canvas && srcCanvas) {
      const rot = ((calcState.rotacion || 0) % 360 + 360) % 360;
      const rot90 = rot === 90 || rot === 270;
      const w = rot90 ? srcCanvas.height : srcCanvas.width;
      const h = rot90 ? srcCanvas.width : srcCanvas.height;
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = `${Math.round(calcState.zoom * 100)}%`;
      canvas.style.height = "auto";
      const ctx = canvas.getContext("2d");
      ctx.save();
      ctx.clearRect(0, 0, w, h);
      ctx.translate(w / 2, h / 2);
      ctx.rotate((rot * Math.PI) / 180);
      ctx.drawImage(srcCanvas, -srcCanvas.width / 2, -srcCanvas.height / 2);
      ctx.restore();
    }
  }

  // ---------------- PARSER LOCAL POSICIONAL (PDF.js Y/X + OCR) ----------------
  function reconstruirLineasPosicionalesPdf(items) {
    const limpios = (items || [])
      .filter((it) => it && typeof it.str === "string" && it.str.trim() !== "" && Array.isArray(it.transform))
      .map((it) => ({
        str: it.str.trim(),
        x: Number(it.transform[4]) || 0,
        y: Number(it.transform[5]) || 0,
      }));
    limpios.sort((a, b) => (Math.abs(b.y - a.y) > 6.2 ? b.y - a.y : a.x - b.x));

    const filas = [];
    for (const item of limpios) {
      const ultima = filas[filas.length - 1];
      if (ultima && Math.abs(ultima.y - item.y) <= 6.2) {
        ultima.items.push(item);
      } else {
        filas.push({ y: item.y, items: [item] });
      }
    }
    return filas.map((f) => {
      f.items.sort((a, b) => a.x - b.x);
      return f.items.map((x) => x.str).join(" ").replace(/\s+/g, " ").trim();
    }).filter(Boolean);
  }

  function extraerDatosLocalComprobante(textoCompleto, lineas) {
    const res = {
      tipo_impuesto: "IVA",
      nro_comprobante: "",
      fecha_comprobante: "",
      periodo_fiscal: "",
      agente_nombre: "",
      agente_rif: "",
      beneficiario_rif: "J-31159221-0",
      total_retenido_pdf_bs: 0,
      documentos: [],
    };

    const txt = String(textoCompleto || "");
    if (/IMPUESTO\s+MUNICIPAL|ACTIVIDAD(?:ES)?\s+ECON[OÓ]MICA|ALCALD[IÍ]A|PATENTE\s+DE\s+INDUSTRIA/i.test(txt)) {
      res.tipo_impuesto = "MUNICIPAL";
    } else if (/I\.?\s*S\.?\s*L\.?\s*R|IMPUESTO\s+SOBRE\s+LA\s+RENTA|DECRETO\s+1\.?808/i.test(txt)) {
      res.tipo_impuesto = "ISLR";
    } else {
      res.tipo_impuesto = "IVA";
    }

    // 1. Nro comprobante, Período Fiscal y Fecha comprobante (captura incluso si trae >14 dígitos errados)
    const mCompExpl = txt.match(/(?:0\.\s*)?(?:NRO\.?|N[°º]|NUMERO\s+DE)\s*COMPROBANTE\s*[:#-]?\s*([0-9]{4,24})\b/i);
    const mSeniatLargo = txt.match(/\b(20\d{2}(?:0[1-9]|1[0-2])\d{8,14})\b/);
    if (mCompExpl && !/^(?:DE|FECHA|PERIODO)$/i.test(mCompExpl[1])) {
      res.nro_comprobante = mCompExpl[1];
    } else if (mSeniatLargo) {
      res.nro_comprobante = mSeniatLargo[1];
    }

    const mPer = txt.match(/(?:4\.\s*)?PERIODO\s+FISCAL\s*[:#-]?\s*((?:20\d{2}[-\/]?(?:0[1-9]|1[0-2]))|(?:(?:0[1-9]|1[0-2])[-\/]?20\d{2}))/i);
    const mPerAnoMes = txt.match(/A[ÑN]O\s*:\s*(20\d{2})\s*MES\s*:\s*(0?[1-9]|1[0-2]|[A-ZÁÉÍÓÚ]{3,12})\b/i);
    if (mPer) {
      res.periodo_fiscal = normPeriodoFiscalCalc(mPer[1]);
    } else if (mPerAnoMes) {
      const mesRaw = mPerAnoMes[2].trim();
      res.periodo_fiscal = /^\d+$/.test(mesRaw)
        ? `${mPerAnoMes[1]}${mesRaw.padStart(2, "0")}`
        : normPeriodoFiscalCalc(`${mPerAnoMes[1]} ${mesRaw}`);
    }

    const mFechaExpl = txt.match(/(?:1\.\s*FECHA|FECHA\s+DE\s+EMISI[OÓ]N|FECHA\s+COMPROBANTE)\s*[:#-]?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{4})/i)
      || txt.match(/FECHA\s+DE\s+EMISI[OÓ]N[\s\S]{0,45}?\b(0?[1-9]|[12]\d|3[01])\s+(0?[1-9]|1[0-2])\s+(202\d)\b/i)
      || (lineas.slice(0, 8).join("\n").match(/\bFECHA\s*:\s*(\d{1,2}[/-]\d{1,2}[/-]\d{4})\b/i));
    if (mFechaExpl) {
      res.fecha_comprobante = mFechaExpl[3]
        ? `${mFechaExpl[3]}-${String(mFechaExpl[2]).padStart(2, "0")}-${String(mFechaExpl[1]).padStart(2, "0")}`
        : parseFechaIso(mFechaExpl[1]);
    }

    // Buscar par (Fecha + Nro Comprobante) en líneas posicionales (típico Municipal y formatos SENIAT en cajas)
    for (let i = 0; i < lineas.length; i++) {
      const ln = lineas[i];
      // Ej: "20251200000067 18/12/2025 12-2025 18/12/2025"
      const mCajaIva = ln.match(/\b(20\d{12,18})\s+(\d{1,2}[/-]\d{1,2}[/-]\d{4})\b/);
      if (mCajaIva) {
        if (!res.nro_comprobante) res.nro_comprobante = mCajaIva[1];
        if (!res.fecha_comprobante) res.fecha_comprobante = parseFechaIso(mCajaIva[2]);
      }
      // Ej Municipal: "18/09/2026 00004415" cerca de cabecera
      if (i < 15) {
        const mParMun = ln.match(/^(\d{1,2}[/-]\d{1,2}[/-]\d{4})\s+(\d{4,14})(?:\s|$)/);
        if (mParMun && !ln.includes(",")) {
          if (!res.fecha_comprobante) res.fecha_comprobante = parseFechaIso(mParMun[1]);
          if (!res.nro_comprobante) res.nro_comprobante = mParMun[2];
        }
      }
    }

    // 2. RIFs (Agente vs Beneficiario)
    const rifs = [];
    const reRif = /\b([JVEGP])\s*[-.]?\s*(\d{7,9})\s*[-.]?\s*(\d)\b/gi;
    let mR;
    while ((mR = reRif.exec(txt)) !== null) {
      const norm = `${mR[1].toUpperCase()}-${mR[2].padStart(8, "0")}-${mR[3]}`;
      if (!rifs.includes(norm)) rifs.push(norm);
    }
    const bevalNorm = "J-31159221-0";
    if (rifs.includes(bevalNorm)) {
      res.beneficiario_rif = bevalNorm;
      res.agente_rif = rifs.find((r) => r !== bevalNorm) || "";
    } else if (rifs.length >= 2) {
      res.agente_rif = rifs[0];
      res.beneficiario_rif = rifs[1];
    } else if (rifs.length === 1) {
      res.agente_rif = rifs[0];
    }

    // Nombre del Agente de Retención
    for (let i = 0; i < lineas.length; i++) {
      const ln = lineas[i];
      if (/AGENTE\s+DE\s+RETENCI[OÓ]N/i.test(ln) && !/DIRECCI[OÓ]N/i.test(ln)) {
        const mInline = ln.match(/RAZ[OÓ]N\s+SOCIAL(?:\s+DEL\s+AGENTE\s+DE\s+RETENCI[OÓ]N)?\s*:\s*(.+)$/i);
        if (mInline && mInline[1].trim().length > 3) {
          res.agente_nombre = mInline[1].replace(/\s*\|.*$/, "").replace(/\bR\.?I\.?F\.?.*$/i, "").trim();
          break;
        }
        const sig = lineas[i + 1] || "";
        if (sig && !/DIRECCI[OÓ]N|SUJETO\s+RETENIDO|BENEFICIARIO/i.test(sig)) {
          const limpio = sig.replace(/\b[JVEGP]\s*[-.]?\s*\d{7,9}\s*[-.]?\s*\d\b/gi, "").replace(/NOMBRE\s+O\s+RAZ[OÓ]N\s+SOCIAL\s*:?/i, "").trim();
          if (limpio.length > 3) {
            res.agente_nombre = limpio;
            break;
          }
        }
      }
    }

    // 3. Total retenido al pie del PDF
    for (const ln of lineas) {
      const mTot = ln.match(/TOTAL\s+(?:IMPUESTO\s+RETENIDO|IVA\s+RETENIDO|RETENIDO|GENERAL)\b.*?(-?\d{1,3}(?:\.\d{3})*,\d{2})/i)
        || ln.match(/^Totales\b.*?(-?\d{1,3}(?:\.\d{3})*,\d{2})\s*$/i);
      if (mTot) {
        res.total_retenido_pdf_bs = Math.abs(parseMontoFlex(mTot[1]));
      }
    }

    // 4. Filas de la tabla de documentos (Facturas y Notas de Crédito)
    for (const ln of lineas) {
      if (/^(?:Totales|TOTAL|0\.\s*NRO|1\.\s*FECHA|NRO\.?\s*COMPROBANTE)/i.test(ln)) continue;
      if (/GACETA\s+OFICIAL|PROVIDENCIA\s+ADMINISTRATIVA/i.test(ln)) continue;

      const mFecha = ln.match(/\b(\d{1,2}[/-]\d{1,2}[/-]\d{4})\b/);
      if (!mFecha) continue;

      // Extraer todos los montos con coma decimal y 2 decimales (ej. 635.955,85 o 0,16 o 1,25%)
      const matchesDec = [...ln.matchAll(/(-?\d{1,3}(?:\.\d{3})+,\d{2,4}|-?\d+,\d{2,4})(%?)/g)];
      if (matchesDec.length < 2) continue;

      const montosMoneda = [];
      let pctExplicito = 0;
      matchesDec.forEach((m) => {
        const val = parseMontoFlex(m[1]);
        const tienePct = m[2] === "%";
        if (tienePct) {
          pctExplicito = Math.abs(val);
        } else if (Math.abs(val - 0.16) < 0.0001 && montosMoneda.length >= 2) {
          // Alícuota 0,16 en formato decimal (ej. CHEVECARS)
        } else {
          montosMoneda.push(val);
        }
      });
      if (montosMoneda.length < 2) continue;

      const fechaFila = parseFechaIso(mFecha[1]);
      const retRaw = montosMoneda[montosMoneda.length - 1];
      const retenidoBs = Math.abs(retRaw);
      if (!(retenidoBs > 0)) continue;

      // Aislar tokens antes del primer monto monetario grande para identificar N° Factura, Control y N° N/C
      const primerMontoIdx = ln.indexOf(matchesDec[0][0]);
      const rawPrefijo = (primerMontoIdx > 0 ? ln.slice(0, primerMontoIdx) : ln).replace(mFecha[0], " ");
      const matchCtrl = rawPrefijo.match(/\b\d{2}-\d{5,10}\b/);
      const prefijo = rawPrefijo
        .replace(/\b\d{2}-\d{5,10}\b/g, " __CTRL__ ") // marcar posición del N° de control
        .replace(/\b0[123]\s*-\s*Reg\b/gi, (m) => ` __TR_${m.replace(/\s+/g, "")}__ `);

      const esTransNc = /__TR_03-Reg__|\bN\/C\b|\bNOTA\s+DE\s+CR|\bNC[-:\s#]?\d+/i.test(ln) || retRaw < 0;
      const tokensRaw = prefijo
        .split(/\s+/)
        .map((t) => t.replace(/^[^A-Z0-9_]+|[^A-Z0-9_-]+$/gi, ""))
        .filter((t) => t && t !== "0" && t !== "-");

      let tipoDoc = esTransNc ? "NC" : "FACTURA";
      let numFactura = "";
      let numNc = "";

      if (matchCtrl && tokensRaw.includes("__CTRL__")) {
        // Estructura estándar SENIAT con columnas ordenadas alrededor de N° Control y Tipo de Transacción
        const idxCtrl = tokensRaw.indexOf("__CTRL__");
        const idxTr = tokensRaw.findIndex((t) => /^__TR_/i.test(t));
        const antesCtrl = tokensRaw.slice(0, idxCtrl).filter((t) => !/^__/.test(t) && /\d{3,}/.test(t));
        const entreCtrlYTr = (idxTr > idxCtrl ? tokensRaw.slice(idxCtrl + 1, idxTr) : tokensRaw.slice(idxCtrl + 1))
          .filter((t) => !/^__/.test(t) && /\d{3,}/.test(t));
        const despuesTr = (idxTr > idxCtrl ? tokensRaw.slice(idxTr + 1) : [])
          .filter((t) => !/^__/.test(t) && /\d{3,}/.test(t));

        if (entreCtrlYTr.length > 0) {
          // El campo Nota de Débito / Nota de Crédito está lleno -> es Nota de Crédito aunque Tipo Trans diga 01-REG
          tipoDoc = "NC";
          numNc = entreCtrlYTr[entreCtrlYTr.length - 1];
          numFactura = despuesTr[0] || antesCtrl[antesCtrl.length - 1] || "";
        } else if (antesCtrl.length > 0 && despuesTr.length > 0) {
          tipoDoc = "NC";
          numNc = antesCtrl[0];
          numFactura = despuesTr[0];
        } else {
          const docUnico = antesCtrl[0] || despuesTr[0] || "";
          if (tipoDoc === "NC") numNc = docUnico;
          else numFactura = docUnico;
        }
      } else {
        const tokensDoc = tokensRaw.filter((t) => !/^__/.test(t));
        if (tokensDoc.length >= 2 && /^\d{1,2}$/.test(tokensDoc[0]) && /\d{4,}/.test(tokensDoc[1])) {
          tokensDoc.shift();
        }
        const docsLargos = tokensDoc.filter((t) => /\d{3,}/.test(t));
        if (docsLargos.length >= 2) {
          tipoDoc = "NC";
          // Si uno empieza por 012/12 y otro por 033/034/33/34, distinguir N/C vs Factura con exactitud
          const idxCandNc = docsLargos.findIndex((t) => /^0?12\d{4,}$/.test(t));
          const idxCandFac = docsLargos.findIndex((t) => /^0?3[3456]\d{4,}$/.test(t));
          if (idxCandNc >= 0 && idxCandFac >= 0) {
            numNc = docsLargos[idxCandNc];
            numFactura = docsLargos[idxCandFac];
          } else {
            numNc = docsLargos[0];
            numFactura = docsLargos[docsLargos.length - 1];
          }
        } else if (docsLargos.length === 1) {
          if (tipoDoc === "NC") numNc = docsLargos[0];
          else numFactura = docsLargos[0];
        }
      }

      // Deducción matemática exacta de Base Imponible y % de Retención
      let baseBs = 0;
      let alicuotaIva = 16;
      let pctRet = pctExplicito || porcentajePorDefectoImpuesto(res.tipo_impuesto);

      const candidatos = montosMoneda.slice(0, -1).map((x) => Math.abs(x)).filter((x) => x > 0);
      if (res.tipo_impuesto === "IVA") {
        // Buscar par (Base, IVA) tal que Base * 0.16 ≈ IVA y IVA * (0.75 o 1.0) ≈ retenidoBs
        let hallado = false;
        for (const b of candidatos) {
          for (const iv of candidatos) {
            if (b <= iv) continue;
            if (Math.abs(b * 0.16 - iv) <= Math.max(0.15, b * 0.002)) {
              const ratioRet = iv > 0 ? Math.round((retenidoBs / iv) * 100) : 75;
              if (ratioRet === 75 || ratioRet === 100 || Math.abs(iv * (ratioRet / 100) - retenidoBs) <= 0.15) {
                baseBs = b;
                alicuotaIva = 16;
                pctRet = (ratioRet === 100) ? 100 : 75;
                hallado = true;
                break;
              }
            }
          }
          if (hallado) break;
        }
        if (!hallado && candidatos.length > 0) {
          baseBs = candidatos.find((b) => Math.abs(b * 0.12 - retenidoBs) <= 0.25) || candidatos[candidatos.length - 1];
        }
      } else {
        // MUNICIPAL o ISLR: Base * (pct / 100) ≈ retenidoBs
        if (pctExplicito > 0) {
          const matchBase = candidatos.find((b) => Math.abs(b * (pctExplicito / 100) - retenidoBs) <= 0.25);
          baseBs = matchBase || candidatos[candidatos.length - 1] || 0;
          pctRet = pctExplicito;
        } else {
          // Buscar entero/decimal común de porcentaje en la línea (ej. 1, 2, 3, 5)
          baseBs = candidatos[candidatos.length - 1] || 0;
          if (baseBs > 0) {
            pctRet = Math.round((retenidoBs / baseBs) * 10000) / 100;
          }
        }
      }

      res.documentos.push({
        tipo_doc: tipoDoc,
        numero_factura: numFactura,
        numero_nc: numNc,
        fecha_emision: fechaFila,
        base_bs: baseBs,
        alicuota_iva: alicuotaIva,
        porcentaje: pctRet,
        retenido_bs: retenidoBs,
      });
    }

    if (!res.fecha_comprobante && res.documentos[0]?.fecha_emision) {
      res.fecha_comprobante = res.documentos[0].fecha_emision;
    }
    return res;
  }

  // ---------------- LECTOR MULTIMODAL IA GEMINI VISION ----------------
  function prepararImagenParaGemini(srcCanvas, rotacion = 0) {
    const rot = ((rotacion || 0) % 360 + 360) % 360;
    const rot90 = rot === 90 || rot === 270;
    const origW = rot90 ? srcCanvas.height : srcCanvas.width;
    const origH = rot90 ? srcCanvas.width : srcCanvas.height;
    const maxOrig = Math.max(origW, origH, 1);
    const maxDim = (calcState.paginasCanvas?.length || 1) > 2 ? 2000 : 2500;
    // Si es una foto pequeña de WhatsApp/correo (<1600px), ampliar suavemente a 1850px para mejorar lectura de dígitos pequeños
    const minDim = maxOrig < 1600 ? 1850 : maxOrig;
    const targetDim = Math.min(maxDim, Math.max(maxOrig, minDim));
    const escala = targetDim / maxOrig;
    const w = Math.max(1, Math.round(origW * escala));
    const h = Math.max(1, Math.round(origH * escala));
    const tmp = document.createElement("canvas");
    tmp.width = w;
    tmp.height = h;
    const ctx = tmp.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    if (maxOrig < 1500) {
      ctx.filter = "contrast(1.09)";
    }
    ctx.translate(w / 2, h / 2);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.drawImage(srcCanvas, (-srcCanvas.width * escala) / 2, (-srcCanvas.height * escala) / 2, srcCanvas.width * escala, srcCanvas.height * escala);
    ctx.filter = "none";
    return tmp.toDataURL("image/jpeg", 0.94).split(",")[1];
  }

  function obtenerContextoCorreoActivoParaIA() {
    if (mailState.activoIdx < 0 || !mailState.items?.[mailState.activoIdx]) return "";
    const it = mailState.items[mailState.activoIdx];
    const adj = it.adjuntos?.[mailState.activoAdjIdx];
    return [
      it.subject ? `Asunto del correo: ${it.subject}` : "",
      it.from ? `Remitente: ${it.from}` : "",
      adj?.name ? `Nombre del archivo adjunto: ${adj.name}` : "",
      it.snippet ? `Extracto del correo: ${it.snippet.slice(0, 220)}` : "",
    ].filter(Boolean).join("\n");
  }

  function extraerCodigoClienteDesdeAsuntoCorreo(subject) {
    const s = String(subject || "");
    if (!s) return "";
    const mCliGuion = s.match(/cliente\s*[:#-]?\s*(\d{2}-\d{2}-\d{3})(?!\d)/i);
    if (mCliGuion) return mCliGuion[1];
    const mCli = s.match(/cliente\s*[:#-]?\s*(\d{7})(?!\d)/i)
      || s.match(/fact\s*#?\s*\d+[\s.,;-]*cliente\s*[:#-]?\s*(\d{7})(?!\d)/i)
      || s.match(/retenci[oó]n\s+iva\s*[-:]?\s*(\d{7})(?!\d)/i);
    if (mCli) {
      const d = mCli[1];
      return `${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4)}`;
    }
    const mGuion = s.match(/(?<!\d)(\d{2}-\d{2}-\d{3})(?!\d)/);
    if (mGuion) return mGuion[1];
    return "";
  }

  function nComprobantesPdfTexto(n) {
    return `${n} comprobante${n === 1 ? "" : "s"} detectado${n === 1 ? "" : "s"}`;
  }

  async function analizarComprobanteConGeminiIA(canvases, textoAuxiliar) {
    const apiKey = obtenerGeminiKey();
    if (!apiKey) throw new Error("API Key de Gemini no configurada.");
    const modeloPrincipal = obtenerGeminiModel() || GEMINI_MODEL_DEFAULT;
    const candidatos = [...new Set([modeloPrincipal, ...GEMINI_MODELOS_FALLBACK])];

    const listaCanvases = canvases || [];
    const totalPags = Math.max(1, listaCanvases.length);
    const BATCH_SIZE = 3;
    const batches = [];
    for (let i = 0; i < totalPags; i += BATCH_SIZE) {
      batches.push({
        startIdx: i,
        slice: listaCanvases.slice(i, i + BATCH_SIZE),
      });
    }

    const todosComprobantes = [];
    let ultimoModeloUsado = modeloPrincipal;
    let motivoNoComprobanteGlobal = "";
    const ctxCorreo = obtenerContextoCorreoActivoParaIA();

    for (let bIdx = 0; bIdx < batches.length; bIdx++) {
      const batch = batches[bIdx];
      const pagDesde = batch.startIdx + 1;
      const pagHasta = batch.startIdx + batch.slice.length;
      if ($("calc-procesando-txt")) {
        $("calc-procesando-txt").textContent = batches.length > 1
          ? `Analizando páginas ${pagDesde}–${pagHasta} de ${totalPags} con IA...`
          : `Leyendo ${totalPags === 1 ? "documento" : `${totalPags} páginas`} con IA...`;
      }

      const parts = [];
      const prompt = `Eres un auditor fiscal experto en Venezuela y en el ERP Softland para la empresa BEVAL (RIF J-31159221-0).
Analiza TODAS las imágenes entregadas (corresponden a las páginas ${pagDesde} a ${pagHasta} de un total de ${totalPags} página(s)) y devuelve EXCLUSIVAMENTE un JSON válido con esta estructura exacta:
{
  "no_es_comprobante_motivo": "vacío '' si hay al menos un comprobante de retención fiscal; si NINGUNA página es comprobante de retención fiscal, explica brevemente qué es (ej: 'Comprobante de Transferencia Bancaria / Pago Móvil', 'Recibo de Cobro interno Beval', 'Relación interna de Retención Beval (hoja resumen del vendedor, revisa la foto adjunta del comprobante del cliente)', o 'Imagen borrosa / ilegible')",
  "comprobantes": [
    {
      "pagina_inicio": numero_entero_de_pagina_donde_inicia_este_comprobante,
      "pagina_fin": numero_entero_de_pagina_donde_termina_este_comprobante,
      "rotacion_sugerida": 0 | 90 | 180 | 270,
      "tipo_impuesto": "IVA" | "MUNICIPAL" | "ISLR",
      "nro_comprobante": "string EXACTO tal como aparece impreso respetando ceros y cantidad de dígitos aunque tenga más de 14 dígitos",
      "fecha_comprobante": "YYYY-MM-DD",
      "periodo_fiscal": "AAAAMM (ej: 202610, o vacío si no aparece)",
      "agente_nombre": "razón social del cliente agente de retención",
      "agente_rif": "J-XXXXXXXX-X",
      "beneficiario_rif": "J-XXXXXXXX-X del sujeto retenido / beneficiario",
      "tiene_sello": true | false,
      "tiene_firma": true | false,
      "detalle_sello": "descripción breve del sello húmedo o digital del agente de retención (ej: 'Sello húmedo SUVALCAR, C.A.') o 'Sin sello visible'",
      "total_retenido_pdf_bs": numero_en_bolivares_del_total_retenido,
      "documentos": [
        {
          "tipo_doc": "FACTURA" | "NC",
          "numero_factura": "número de factura (o número de factura afectada si es NC)",
          "numero_nc": "número de nota de crédito si tipo_doc es NC, si no cadena vacía",
          "fecha_emision": "YYYY-MM-DD (fecha de emisión de esa factura o NC)",
          "monto_total_bs": numero_total_compra_con_iva_o_0,
          "base_bs": numero_base_imponible_en_bs,
          "alicuota_iva": 16,
          "iva_causado_bs": numero_impuesto_iva_causado_o_0,
          "porcentaje": numero_porcentaje_retencion (ej: 75 o 100 en IVA; 1.25 en Municipal; 1, 2, 3 o 5 en ISLR),
          "sustraendo_bs": 0,
          "retenido_bs": numero_positivo_valor_retenido_de_esa_linea_en_bs
        }
      ]
    }
  ]
}
Reglas estrictas:
- MULTI-COMPROBANTE Y MULTI-PÁGINA: si el archivo trae VARIOS comprobantes de retención distintos (diferentes N° Comprobante en distintas páginas), devuélvelos TODOS como objetos separados dentro de "comprobantes". Si un mismo comprobante continúa en varias páginas, mantén sus documentos agrupados en ese comprobante.
- IGNORAR PÁGINAS QUE NO SON COMPROBANTES FISCALES DEL CLIENTE: si una página es un comprobante de transferencia bancaria (BFC, BBVA, Banesco, Mercantil, BNC, pago móvil), un "RECIBO DE COBRO" con logo Beval, una hoja resumen "beval RELACIÓN DE RETENCIÓN" generada por la app de vendedores, una nota de entrega o factura comercial sin tabla de retención, NO la incluyas en "comprobantes" e indícalo en "no_es_comprobante_motivo".
- FORMATOS VARIADOS DE COMPROBANTES EN FOTOS Y ESCANEOS (CamScanner / WhatsApp / Bloques verticales): lee tanto tablas horizontales clásicas como comprobantes con bloques verticales ("DATOS DEL DOCUMENTO: FECHA EMISION / NRO. DOCUMENTO / NRO. CONTROL" a la izquierda y "DATOS DE MONTOS: MONTO GRAVADO BASE IMPONIBLE / IVA CAUSADO / IVA RETENIDO" a la derecha) o fechas separadas en 3 casillas (DD | MM | AAAA).
- PÁGINAS DE LADO O VOLTEADAS: lee con total precisión incluso si la página está girada 90°, 180° o 270°, e indica en "rotacion_sugerida" los grados en sentido horario (0, 90, 180 o 270) necesarios para enderezarla verticalmente y leerla normal.
- Extrae TODAS las filas de la tabla de cada comprobante (aunque sean 10, 20 o más facturas/notas de crédito). No incluyas la fila de Totales como documento.
- PRECISIÓN DÍGITO A DÍGITO EN NÚMEROS DE FACTURA Y N/C:
  * Lee cada dígito con extrema atención (no confundas 3 con 8, 7 con 9, 5 con 6, ni 1 con 7).
  * Separa estrictamente la columna "NRO. FACTURA" de "NRO. CONT. FACT." (el N° de control lleva guion tipo 00-00312946 y NO va en numero_factura) y de "NRO. COMPROBANTE" (aunque aparezca como celda combinada dentro de la tabla).
  * Conserva TODOS los ceros a la izquierda tal como están impresos (ej. "03388774").
- NO corrijas errores del documento: transcribe exactamente los números, fechas, bases y montos impresos para que el auditor pueda detectar discrepancias.
- VERIFICACIÓN DE AÑO EN FECHAS: lee con máxima precisión los dígitos del año (distingue bien 6 vs 7, 5 vs 6, 2025 vs 2026) contrastando los trazos con la fecha_comprobante y el periodo_fiscal para no leer años futuros por error de OCR.
- DETECCIÓN OBLIGATORIA DE SELLO (tiene_sello): examina cuidadosamente la zona de firma/pie del comprobante buscando un SELLO HÚMEDO o SELLO DIGITAL del Agente de Retención. NO confundas el logotipo del encabezado ni una firma manuscrita sola sin sello con un sello. Si solo hay firma manuscrita o espacio en blanco sin sello, devuelve "tiene_sello": false.
- NOTAS DE CRÉDITO (REGLA CRÍTICA):
  * Si la columna "Número Nota de Crédito" / "Nota Crédito" tiene un valor distinto de vacío, "-" o "0" (por ejemplo '01213030'), ESA LÍNEA ES OBLIGATORIAMENTE "tipo_doc": "NC", aunque "Tipo de Transacción" diga "01- REG" o "Factura Afectada" sea "-".
  * En ese caso coloca ese número en "numero_nc" (ej. "01213030"), y si hay un número de factura en "Número del Documento" / "Número de Factura" / "Factura Afectada" (ej. "03384680"), colócalo en "numero_factura" como factura afectada.
  * También es "tipo_doc": "NC" si Tipo Trans es 03 / NC / Nota de Crédito / valor negativo.
  * Si una celda dice "-" o está vacía, devuelve cadena vacía "" (nunca "-").
- Convierte todos los montos con formato venezolano (1.234,56) a número JSON estándar (1234.56).`;

      parts.push({ text: prompt });
      if (ctxCorreo) {
        parts.push({ text: `Contexto referencial del correo donde llegó el archivo (ÚSALO SOLO para desempatar dígitos borrosos si coinciden visualmente con la imagen; JAMÁS inventes números ni montos que no estén impresos en el documento):\n${ctxCorreo}` });
      }
      if (textoAuxiliar && textoAuxiliar.trim()) {
        parts.push({ text: `Texto digital extraído como apoyo:\n${textoAuxiliar.slice(0, 14000)}` });
      }
      batch.slice.forEach((c, idxInBatch) => {
        const numPagReal = batch.startIdx + idxInBatch + 1;
        parts.push({ text: `--- Imagen Página ${numPagReal} de ${totalPags} ---` });
        const b64 = prepararImagenParaGemini(c, calcState.rotacion);
        if (b64) {
          parts.push({ inline_data: { mime_type: "image/jpeg", data: b64 } });
        }
      });

      let ultimoError = null;
      let resBatch = null;
      // Dar 1 reintento con pausa corta al modelo principal si recibe 429/503 antes de bajar a modelos secundarios
      const planIntentos = [candidatos[0], candidatos[0], ...candidatos.slice(1)];
      for (let mTry = 0; mTry < planIntentos.length; mTry++) {
        const modelo = planIntentos[mTry];
        if (mTry === 1) {
          await new Promise((r) => setTimeout(r, 1600));
        }
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 32000);
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent?key=${encodeURIComponent(apiKey)}`;
          const resp = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: ctrl.signal,
            body: JSON.stringify({
              contents: [{ parts }],
              generationConfig: {
                temperature: 0.0,
                responseMimeType: "application/json",
              },
            }),
          });
          clearTimeout(timer);
          if (!resp.ok) {
            const errTxt = await resp.text().catch(() => "");
            ultimoError = new Error(`${modelo} HTTP ${resp.status}: ${errTxt.slice(0, 140)}`);
            const esKeyInvalida = resp.status === 401 || resp.status === 403 || /API_KEY_INVALID|API key not valid/i.test(errTxt);
            if (esKeyInvalida) {
              throw ultimoError;
            }
            // Si el modelo no existe (404) o dio 400 en el primer intento, saltar directo al siguiente modelo distinto sin repetir el mismo
            if (mTry === 0 && (resp.status === 404 || resp.status === 400)) {
              mTry = 1;
            }
            continue;
          }
          const json = await resp.json();
          const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || "";
          const limpio = rawText.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
          const parsed = JSON.parse(limpio);
          ultimoModeloUsado = modelo;
          resBatch = parsed;
          break;
        } catch (err) {
          clearTimeout(timer);
          ultimoError = err;
          const msgE = String(err?.message || "");
          if (msgE.includes("HTTP 401") || msgE.includes("HTTP 403") || /API_KEY_INVALID|API key not valid/i.test(msgE)) {
            throw err;
          }
        }
      }
      if (!resBatch) {
        throw ultimoError || new Error("Ningún modelo de Gemini respondió.");
      }

      if (resBatch.no_es_comprobante_motivo && !motivoNoComprobanteGlobal) {
        motivoNoComprobanteGlobal = String(resBatch.no_es_comprobante_motivo).trim();
      }
      const listaB = Array.isArray(resBatch.comprobantes)
        ? resBatch.comprobantes
        : (resBatch.documentos || resBatch.nro_comprobante ? [resBatch] : []);

      listaB.forEach((comp) => {
        if (!comp) return;
        const docsValidos = Array.isArray(comp.documentos) ? comp.documentos : [];
        if (docsValidos.length === 0 && !comp.nro_comprobante) return;
        const nroKey = String(comp.nro_comprobante || "").replace(/\D/g, "");
        const prev = nroKey ? todosComprobantes.find((x) => String(x.nro_comprobante || "").replace(/\D/g, "") === nroKey) : null;
        if (prev) {
          prev.documentos = [...(prev.documentos || []), ...docsValidos];
          if (comp.tiene_sello === true) {
            prev.tiene_sello = true;
            prev.detalle_sello = comp.detalle_sello || prev.detalle_sello;
          }
          if (Number(comp.total_retenido_pdf_bs) > Number(prev.total_retenido_pdf_bs || 0)) {
            prev.total_retenido_pdf_bs = comp.total_retenido_pdf_bs;
          }
          prev.pagina_fin = Math.max(Number(prev.pagina_fin) || pagHasta, Number(comp.pagina_fin) || pagHasta);
        } else {
          todosComprobantes.push({
            ...comp,
            pagina_inicio: Number(comp.pagina_inicio) || pagDesde,
            pagina_fin: Number(comp.pagina_fin) || pagHasta,
          });
        }
      });
    }

    if (todosComprobantes.length === 0) {
      return {
        datos: { tipo_impuesto: "IVA", nro_comprobante: "", documentos: [], no_es_comprobante_motivo: motivoNoComprobanteGlobal },
        comprobantes: [],
        modeloUsado: ultimoModeloUsado,
        noComprobanteMotivo: motivoNoComprobanteGlobal,
      };
    }
    return {
      datos: todosComprobantes[0],
      comprobantes: todosComprobantes,
      modeloUsado: ultimoModeloUsado,
      noComprobanteMotivo: "",
    };
  }

  function capturarUiStateComprobanteActual() {
    return {
      tipoImpuesto: calcState.tipoImpuesto,
      nroComp: $("calc-nro-comp")?.value || "",
      fechaComp: $("calc-fecha-comp")?.value || "",
      periodoFiscal: $("calc-periodo-fiscal")?.value || "",
      codCli: $("calc-codigo-cliente")?.value || "",
      agenteNombre: $("calc-agente-nombre")?.value || "",
      agenteRif: $("calc-agente-rif")?.value || "",
      benefRif: $("calc-benef-rif")?.value || "J-31159221-0",
      totalPdfBs: $("calc-total-pdf-bs")?.value || "",
      concepto: $("sf-val-concepto")?.value || "",
      conceptoEditadoManual: Boolean(calcState.conceptoEditadoManual),
      selloEstado: calcState.selloEstado || "pendiente",
      selloDetalle: calcState.selloDetalle || "",
      docs: (calcState.docs || []).map((d) => ({ ...d })),
    };
  }

  function restaurarUiStateComprobante(ui) {
    if (!ui) return;
    if (ui.tipoImpuesto && ["IVA", "MUNICIPAL", "ISLR"].includes(ui.tipoImpuesto)) {
      calcState.tipoImpuesto = ui.tipoImpuesto;
      document.querySelectorAll("#calc-tipo-impuesto .calc-imp-btn").forEach((b) => {
        b.classList.toggle("activa", b.dataset.imp === ui.tipoImpuesto);
      });
      if ($("th-calc-pct")) $("th-calc-pct").textContent = ui.tipoImpuesto === "IVA" ? "% Ret. IVA" : "% Ret.";
    }
    if ($("calc-nro-comp")) $("calc-nro-comp").value = ui.nroComp || "";
    if ($("calc-fecha-comp")) $("calc-fecha-comp").value = ui.fechaComp || "";
    if ($("calc-periodo-fiscal")) $("calc-periodo-fiscal").value = ui.periodoFiscal || "";
    if ($("calc-codigo-cliente")) $("calc-codigo-cliente").value = ui.codCli || "";
    if ($("calc-agente-nombre")) $("calc-agente-nombre").value = ui.agenteNombre || "";
    if ($("calc-agente-rif")) $("calc-agente-rif").value = ui.agenteRif || "";
    if ($("calc-benef-rif")) $("calc-benef-rif").value = ui.benefRif || "J-31159221-0";
    if ($("calc-total-pdf-bs")) $("calc-total-pdf-bs").value = ui.totalPdfBs || "";
    if ($("sf-val-concepto")) $("sf-val-concepto").value = ui.concepto || "";
    calcState.conceptoEditadoManual = Boolean(ui.conceptoEditadoManual);
    calcState.selloEstado = ui.selloEstado || "pendiente";
    calcState.selloDetalle = ui.selloDetalle || "";
    actualizarUiSelloCalc();
    if (Array.isArray(ui.docs) && ui.docs.length > 0) {
      calcState.docs = ui.docs.map((d) => ({ ...d }));
      renderTablaDocsCalc();
      ejecutarAuditoriaYCalculosCalc();
    }
  }

  function obtenerDecisionComprobantePdf(compIdx) {
    const itemMail = mailState.items?.[mailState.activoIdx];
    const esAdjCorreo = Boolean(itemMail && itemMail._cacheFiles?.[mailState.activoAdjIdx] === calcState.ultimoArchivo);
    if (esAdjCorreo) {
      return itemMail._resultadosSlots?.[`${mailState.activoAdjIdx}:${compIdx}`] || null;
    }
    return calcState.pdfCompEstados?.[compIdx] || null;
  }

  function renderPdfComprobantesBar() {
    const bar = $("calc-pdf-comp-bar");
    const meta = $("calc-pdf-comp-meta");
    const pills = $("calc-pdf-comp-pills");
    if (!bar || !pills) return;
    const list = calcState.pdfComprobantes || [];
    if (list.length <= 1) {
      bar.hidden = true;
      pills.innerHTML = "";
      return;
    }
    bar.hidden = false;
    const totalPags = (calcState.paginasCanvas || []).length;
    let rev = 0, cAprob = 0, cRech = 0, cDesc = 0;
    for (let i = 0; i < list.length; i++) {
      const e = obtenerDecisionComprobantePdf(i);
      if (e) {
        rev++;
        if (e.modo === "rechazado") cRech++;
        else if (e.modo === "descartado") cDesc++;
        else cAprob++;
      }
    }
    if (meta) {
      const partesMeta = [];
      if (cAprob > 0) partesMeta.push(`<span class="comp-estado-tag ok">✓ ${cAprob} aprob.</span>`);
      if (cRech > 0) partesMeta.push(`<span class="comp-estado-tag err">✕ ${cRech} rech.</span>`);
      if (cDesc > 0) partesMeta.push(`<span class="comp-estado-tag desc">⊘ ${cDesc} desc.</span>`);
      meta.innerHTML = `${list.length} comprobantes · ${totalPags} páginas leídas · ${rev}/${list.length} revisados ${partesMeta.length > 0 ? partesMeta.join(" ") : "(aprueba o rechaza uno a uno)"}`;
    }
    pills.innerHTML = list.map((c, idx) => {
      const activo = idx === calcState.pdfCompIdx;
      const est = obtenerDecisionComprobantePdf(idx);
      const clsEst = est ? (est.modo === "rechazado" ? "err" : (est.modo === "descartado" ? "desc" : "ok")) : "";
      const tagHtml = est
        ? (est.modo === "rechazado"
          ? `<span class="comp-estado-tag err">✕ RECHAZADO</span>`
          : (est.modo === "descartado"
            ? `<span class="comp-estado-tag desc">⊘ DESCARTADO</span>`
            : `<span class="comp-estado-tag ok">✓ APROBADO</span>`))
        : `<span class="comp-estado-tag pend">PENDIENTE</span>`;
      const nDocs = (c.documentos || []).length;
      const totBs = Number(c.total_retenido_pdf_bs) > 0
        ? fmtBs(c.total_retenido_pdf_bs)
        : fmtBs((c.documentos || []).reduce((s, d) => s + (Math.abs(Number(d.retenido_bs)) || 0), 0));
      const pTag = c.pagina_inicio ? `Pág. ${c.pagina_inicio}` : `#${idx + 1}`;
      const nroMostrar = est?.datos?.nroComp && est.datos.nroComp !== "—" ? est.datos.nroComp : (c.nro_comprobante || pTag);
      return `<button type="button" class="btn-pdf-comp ${activo ? "activo" : ""} ${clsEst}" data-pdf-comp-idx="${idx}" title="${est ? `${est.modo.toUpperCase()}: ${esc(est.mensaje || "")}` : "Haz clic para revisar este comprobante"}">
        <span>${idx + 1}. ${esc(nroMostrar)}</span>
        <small style="opacity:.8;">· ${nDocs} doc · Bs. ${totBs}</small>
        ${tagHtml}
      </button>`;
    }).join("");
  }

  function seleccionarPdfComprobante(idx) {
    const list = calcState.pdfComprobantes || [];
    if (idx < 0 || idx >= list.length) return;
    calcState.pdfCompIdx = idx;
    const comp = list[idx];
    const pagIni = Number(comp.pagina_inicio) || 1;
    if (pagIni >= 1 && pagIni <= (calcState.paginasCanvas || []).length) {
      calcState.paginaActual = pagIni - 1;
    }
    const rotSug = Number(comp.rotacion_sugerida);
    if ([0, 90, 180, 270].includes(rotSug)) {
      calcState.rotacion = rotSug;
    }
    aplicarResultadoExtraccionCalc(comp, calcState.motorEtiqueta || "✦ IA");
    const est = obtenerDecisionComprobantePdf(idx);
    if (est?.uiState) {
      restaurarUiStateComprobante(est.uiState);
    }
    renderPdfComprobantesBar();
    renderBarraCorreoActivo();
    renderizarPaginaVisorCalc();
  }

  function aplicarResultadoExtraccionCalc(datos, motorEtiqueta) {
    if (!datos) return;
    calcState.conceptoEditadoManual = false;
    calcState.aplicadasCheck.clear();
    calcState.selloEstado = "pendiente";
    calcState.selloDetalle = "";
    actualizarUiSelloCalc();
    renderPdfComprobantesBar();

    if (datos.tipo_impuesto && ["IVA", "MUNICIPAL", "ISLR"].includes(datos.tipo_impuesto)) {
      calcState.tipoImpuesto = datos.tipo_impuesto;
      document.querySelectorAll("#calc-tipo-impuesto .calc-imp-btn").forEach((b) => {
        b.classList.toggle("activa", b.dataset.imp === datos.tipo_impuesto);
      });
      if ($("th-calc-pct")) $("th-calc-pct").textContent = datos.tipo_impuesto === "IVA" ? "% Ret. IVA" : "% Ret.";
    }

    if ($("calc-nro-comp")) $("calc-nro-comp").value = datos.nro_comprobante || "";
    if ($("calc-fecha-comp")) $("calc-fecha-comp").value = parseFechaIso(datos.fecha_comprobante || "");
    if ($("calc-periodo-fiscal")) $("calc-periodo-fiscal").value = normPeriodoFiscalCalc(datos.periodo_fiscal || "");
    if ($("calc-codigo-cliente")) {
      const codAsunto = mailState.activoIdx >= 0
        ? extraerCodigoClienteDesdeAsuntoCorreo(mailState.items?.[mailState.activoIdx]?.subject || "")
        : "";
      $("calc-codigo-cliente").value = codAsunto || "";
    }
    if ($("calc-agente-nombre")) $("calc-agente-nombre").value = datos.agente_nombre || "";
    if ($("calc-agente-rif")) $("calc-agente-rif").value = datos.agente_rif ? normRifCalc(datos.agente_rif) : "";
    if ($("calc-benef-rif")) $("calc-benef-rif").value = datos.beneficiario_rif ? normRifCalc(datos.beneficiario_rif) : "J-31159221-0";
    if ($("calc-total-pdf-bs")) {
      $("calc-total-pdf-bs").value = datos.total_retenido_pdf_bs > 0 ? fmtBs(datos.total_retenido_pdf_bs) : "";
    }

    if (datos.tiene_sello === true) {
      calcState.selloEstado = "con_sello";
      calcState.selloDetalle = String(datos.detalle_sello || "Detectado por IA Gemini").trim();
    } else if (datos.tiene_sello === false) {
      calcState.selloEstado = "sin_sello";
      calcState.selloDetalle = String(datos.detalle_sello || (datos.tiene_firma ? "Solo firma visible, sin sello del agente" : "Sin sello visible en el comprobante")).trim();
    } else {
      calcState.selloEstado = "pendiente";
      calcState.selloDetalle = "Lectura local sin visión: verifica visualmente si el comprobante tiene sello.";
    }
    actualizarUiSelloCalc();

    const listaDocs = Array.isArray(datos.documentos) && datos.documentos.length > 0
      ? datos.documentos.map((d) => {
          const fIso = parseFechaIso(d.fecha_emision || "");
          return crearFilaDocCalc({
            ...d,
            fecha_emision: fIso,
            fecha_doc_original: fIso,
          });
        })
      : [crearFilaDocCalc({ tipo_doc: "FACTURA" })];

    calcState.docs = listaDocs;
    sincronizarFechasYTasasNotasCredito(false);

    const badgeMotor = $("calc-motor-usado");
    if (badgeMotor) {
      badgeMotor.hidden = false;
      badgeMotor.textContent = motorEtiqueta;
    }

    renderTablaDocsCalc();
    ejecutarAuditoriaYCalculosCalc();
  }

  async function detectarFormatoRealArchivoCalc(file) {
    const nombreLower = (file?.name || "").toLowerCase();
    const tipoLower = (file?.type || "").toLowerCase();
    try {
      const headBuf = await file.slice(0, 16).arrayBuffer();
      const b = new Uint8Array(headBuf);
      // %PDF-
      if (b.length >= 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) {
        return { formato: "pdf", mime: "application/pdf" };
      }
      // JPEG / JFIF
      if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
        return { formato: "image", mime: "image/jpeg" };
      }
      // PNG
      if (b.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
        return { formato: "image", mime: "image/png" };
      }
      // GIF
      if (b.length >= 4 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) {
        return { formato: "image", mime: "image/gif" };
      }
      // WEBP (RIFF....WEBP)
      if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
        return { formato: "image", mime: "image/webp" };
      }
      // BMP
      if (b.length >= 2 && b[0] === 0x42 && b[1] === 0x4d) {
        return { formato: "image", mime: "image/bmp" };
      }
      // PK.. OpenXML ZIP (.xlsx, .xls OpenXML, .ods, .docx)
      if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) {
        const probeSlice = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
        const probeAscii = new TextDecoder("latin1").decode(probeSlice);
        if (/\.docx$/i.test(nombreLower) || tipoLower.includes("wordprocessingml") || (probeAscii.includes("word/") && !probeAscii.includes("xl/"))) {
          return { formato: "docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
        }
        return { formato: "excel", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
      }
      // OLE2 Compound Document (.xls o .doc clásico)
      if (b.length >= 4 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) {
        if (/\.doc$/i.test(nombreLower) || (tipoLower.includes("msword") && !/\.xls/i.test(nombreLower))) {
          return { formato: "doc_legacy", mime: "application/msword" };
        }
        return { formato: "excel", mime: "application/vnd.ms-excel" };
      }
    } catch {}
    if (tipoLower === "application/pdf" || nombreLower.endsWith(".pdf")) {
      return { formato: "pdf", mime: "application/pdf" };
    }
    if (tipoLower.startsWith("image/") || /\.(png|jpe?g|jfif|webp|bmp|gif)$/i.test(nombreLower)) {
      return { formato: "image", mime: tipoLower.startsWith("image/") ? tipoLower : "image/jpeg" };
    }
    if (/\.(xlsx?|xlsm|ods|csv)$/i.test(nombreLower) || tipoLower.includes("excel") || tipoLower.includes("spreadsheet")) {
      return { formato: "excel", mime: "application/vnd.ms-excel" };
    }
    if (/\.docx$/i.test(nombreLower) || tipoLower.includes("wordprocessingml")) {
      return { formato: "docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
    }
    return { formato: "otro", mime: tipoLower || "application/octet-stream" };
  }

  async function extraerMediaYTextoDeOpenXmlZip(buf) {
    const imagenes = [];
    let textoWord = "";
    try {
      const u8 = new Uint8Array(buf);
      if (u8.length < 22 || u8[0] !== 0x50 || u8[1] !== 0x4b) return { imagenes, textoWord };
      const dv = new DataView(buf);
      let eocd = -1;
      const minPos = Math.max(0, u8.length - 65557);
      for (let i = u8.length - 22; i >= minPos; i--) {
        if (dv.getUint32(i, true) === 0x06054b50) {
          eocd = i;
          break;
        }
      }
      if (eocd < 0) return { imagenes, textoWord };
      const totalEntries = dv.getUint16(eocd + 10, true);
      let pos = dv.getUint32(eocd + 16, true);
      const decUtf8 = new TextDecoder("utf-8");

      for (let e = 0; e < totalEntries && pos + 46 <= u8.length; e++) {
        if (dv.getUint32(pos, true) !== 0x02014b50) break;
        const method = dv.getUint16(pos + 10, true);
        const compSize = dv.getUint32(pos + 20, true);
        const nameLen = dv.getUint16(pos + 28, true);
        const extraLen = dv.getUint16(pos + 30, true);
        const commentLen = dv.getUint16(pos + 32, true);
        const localOff = dv.getUint32(pos + 42, true);
        const entryName = decUtf8.decode(u8.subarray(pos + 46, pos + 46 + nameLen));
        pos += 46 + nameLen + extraLen + commentLen;

        const esMediaImg = /^(?:xl|word)\/media\/.+\.(?:png|jpe?g|jfif|webp|bmp|gif)$/i.test(entryName);
        const esDocXml = /^word\/document\.xml$/i.test(entryName);
        if (!esMediaImg && !esDocXml) continue;
        if (localOff + 30 > u8.length || dv.getUint32(localOff, true) !== 0x04034b50) continue;

        const lfNameLen = dv.getUint16(localOff + 26, true);
        const lfExtraLen = dv.getUint16(localOff + 28, true);
        const dataStart = localOff + 30 + lfNameLen + lfExtraLen;
        if (dataStart + compSize > u8.length) continue;
        const compSlice = u8.subarray(dataStart, dataStart + compSize);

        let rawBytes = null;
        if (method === 0) {
          rawBytes = compSlice;
        } else if (method === 8 && typeof DecompressionStream !== "undefined") {
          const ds = new DecompressionStream("deflate-raw");
          const stream = new Blob([compSlice]).stream().pipeThrough(ds);
          rawBytes = new Uint8Array(await new Response(stream).arrayBuffer());
        }
        if (!rawBytes) continue;

        if (esDocXml) {
          const xmlStr = decUtf8.decode(rawBytes);
          textoWord = xmlStr
            .replace(/<\/w:tc>/gi, " | ")
            .replace(/<\/w:(?:p|tr)>/gi, "\n")
            .replace(/<[^>]+>/g, "")
            .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
            .split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
        } else if (esMediaImg && rawBytes.length >= 1200) {
          const ext = entryName.split(".").pop().toLowerCase();
          const mime = ext === "png" ? "image/png" : (ext === "webp" ? "image/webp" : (ext === "gif" ? "image/gif" : "image/jpeg"));
          const url = URL.createObjectURL(new Blob([rawBytes], { type: mime }));
          try {
            const img = await new Promise((res, rej) => {
              const im = new Image();
              im.onload = () => res(im);
              im.onerror = rej;
              im.src = url;
            });
            imagenes.push({ name: entryName.split("/").pop(), img });
          } catch {}
          URL.revokeObjectURL(url);
        }
      }
    } catch (errZip) {
      console.warn("Aviso inspeccionando media OpenXML:", errZip);
    }
    return { imagenes, textoWord };
  }

  function envolverTextoCanvasExcel(ctx, texto, maxW, maxLineas = 4) {
    const limpio = String(texto ?? "").replace(/\r?\n/g, " ").replace(/\s+/g, " ").trim();
    if (!limpio) return [];
    if (ctx.measureText(limpio).width <= maxW) return [limpio];
    const palabras = limpio.split(" ");
    const lineas = [];
    let actual = "";
    for (const p of palabras) {
      const cand = actual ? `${actual} ${p}` : p;
      if (!actual || ctx.measureText(cand).width <= maxW) {
        actual = cand;
      } else {
        lineas.push(actual);
        actual = p;
        if (lineas.length >= maxLineas - 1) break;
      }
    }
    if (actual && lineas.length < maxLineas) {
      const idxResto = palabras.slice(
        lineas.join(" ").split(" ").filter(Boolean).length
      ).join(" ");
      lineas.push(idxResto || actual);
    }
    return lineas.slice(0, maxLineas);
  }

  function renderizarHojaExcelRealACanvas(ws, imagenesEmbebidas, nombreArchivo, nombreHoja) {
    const range = window.XLSX.utils.decode_range(ws["!ref"] || "A1:A1");
    const rowsMeta = ws["!rows"] || [];
    const colsMeta = ws["!cols"] || [];
    const mergesRaw = Array.isArray(ws["!merges"]) ? ws["!merges"] : [];

    const filaOculta = (r) => {
      const rm = rowsMeta[r];
      return Boolean(rm && (rm.hidden || (typeof rm.hpt === "number" && rm.hpt < 3) || (typeof rm.hpx === "number" && rm.hpx < 4)));
    };
    const colOculta = (c) => {
      const cm = colsMeta[c];
      return Boolean(cm && (cm.hidden || (typeof cm.wpx === "number" && cm.wpx < 4) || (typeof cm.wch === "number" && cm.wch < 0.5)));
    };

    // 1. Detectar última fila y última columna con datos reales
    const limR = Math.min(range.e.r, range.s.r + 220);
    const limC = Math.min(range.e.c, range.s.c + 24);
    let maxR = range.s.r;
    let maxC = range.s.c;
    for (let r = range.s.r; r <= limR; r++) {
      if (filaOculta(r)) continue;
      for (let c = range.s.c; c <= limC; c++) {
        if (colOculta(c)) continue;
        const cell = ws[window.XLSX.utils.encode_cell({ r, c })];
        if (cell && cell.v !== undefined && cell.v !== null && String(cell.v).trim() !== "") {
          if (r > maxR) maxR = r;
          if (c > maxC) maxC = c;
        }
      }
    }
    // Expandir maxC si alguna celda combinada con texto se extiende a la derecha
    for (const m of mergesRaw) {
      if (m.s.r <= maxR && !filaOculta(m.s.r)) {
        const topCell = ws[window.XLSX.utils.encode_cell({ r: m.s.r, c: m.s.c })];
        if (topCell && topCell.v !== undefined && topCell.v !== null && String(topCell.v).trim() !== "") {
          maxC = Math.max(maxC, Math.min(limC, m.e.c));
          maxR = Math.max(maxR, Math.min(limR, m.e.r));
        }
      }
    }

    const colsVis = [];
    for (let c = range.s.c; c <= maxC; c++) {
      if (!colOculta(c)) colsVis.push(c);
    }
    if (colsVis.length === 0) colsVis.push(0);

    // 2. Construir lista de filas visibles (comprimiendo bloques largos de >1 filas vacías de plantilla)
    const filasVis = [];
    let rachaVacias = 0;
    for (let r = range.s.r; r <= maxR; r++) {
      if (filaOculta(r)) continue;
      let tieneDato = false;
      for (const c of colsVis) {
        const cell = ws[window.XLSX.utils.encode_cell({ r, c })];
        if (cell && cell.v !== undefined && cell.v !== null && String(cell.v).trim() !== "") {
          tieneDato = true;
          break;
        }
      }
      if (!tieneDato) {
        for (const m of mergesRaw) {
          if (r > m.s.r && r <= m.e.r) {
            const tc = ws[window.XLSX.utils.encode_cell({ r: m.s.r, c: m.s.c })];
            if (tc && tc.v !== undefined && String(tc.v).trim() !== "") {
              tieneDato = true;
              break;
            }
          }
        }
      }
      if (!tieneDato) {
        rachaVacias++;
        if (rachaVacias > 1) continue;
      } else {
        rachaVacias = 0;
      }
      filasVis.push(r);
    }
    if (filasVis.length === 0) filasVis.push(0);

    // 3. Detectar fila de encabezados de la tabla fiscal para dar formato contable exacto por columna
    let tablaHeaderVisIdx = -1;
    const colTipos = new Array(colsVis.length).fill("texto"); // "fecha" | "id" | "pct" | "monto" | "retenido" | "texto"
    for (let vi = 0; vi < filasVis.length; vi++) {
      const r = filasVis[vi];
      const textos = colsVis.map((c) => {
        const cell = ws[window.XLSX.utils.encode_cell({ r, c })];
        return normalizarTexto(String(cell?.v ?? "")).toLowerCase();
      });
      const tieneFact = textos.some((x) => x.includes("factura") || x.includes("documento"));
      const tieneBaseORet = textos.some((x) => x.includes("base") || x.includes("retenido") || x.includes("retencion"));
      if (tieneFact && tieneBaseORet) {
        tablaHeaderVisIdx = vi;
        textos.forEach((t, ci) => {
          if (!t) return;
          if (/\bfecha\b/.test(t)) colTipos[ci] = "fecha";
          else if (t.includes("alic") || t.includes("%")) colTipos[ci] = "pct";
          else if (t.includes("reten")) colTipos[ci] = "retenido";
          else if (t.includes("total") || t.includes("compra") || t.includes("base") || t.includes("imponible") || t.includes("impuesto") || t.includes("iva") || t.includes("monto") || t.includes("exento")) colTipos[ci] = "monto";
          else if (t.includes("factura") || t.includes("control") || t.includes("debito") || t.includes("credito") || t.includes("afectad") || t.includes("trans") || t.includes("oper")) colTipos[ci] = "id";
        });
        break;
      }
    }

    // 4. Mapear celdas combinadas (!merges) al índice visual (vi, ci)
    const mergeAnchor = new Map();
    const mergeCovered = new Set();
    for (const m of mergesRaw) {
      let sVi = -1, eVi = -1, sCi = -1, eCi = -1;
      for (let vi = 0; vi < filasVis.length; vi++) {
        if (filasVis[vi] >= m.s.r && filasVis[vi] <= m.e.r) {
          if (sVi < 0) sVi = vi;
          eVi = vi;
        }
      }
      for (let ci = 0; ci < colsVis.length; ci++) {
        if (colsVis[ci] >= m.s.c && colsVis[ci] <= m.e.c) {
          if (sCi < 0) sCi = ci;
          eCi = ci;
        }
      }
      if (sVi >= 0 && sCi >= 0 && (eVi > sVi || eCi > sCi)) {
        mergeAnchor.set(`${sVi}:${sCi}`, { endVi: eVi, endCi: eCi });
        for (let vi = sVi; vi <= eVi; vi++) {
          for (let ci = sCi; ci <= eCi; ci++) {
            if (vi !== sVi || ci !== sCi) mergeCovered.add(`${vi}:${ci}`);
          }
        }
      }
    }

    const measureCanvas = document.createElement("canvas");
    const mCtx = measureCanvas.getContext("2d");

    const fmtCeldaVisual = (cell, vi, ci) => {
      if (!cell || cell.v === undefined || cell.v === null || String(cell.v).trim() === "") {
        return { txt: "", align: "left", bold: false };
      }
      const esCabTabla = vi === tablaHeaderVisIdx;
      const enZonaDatos = tablaHeaderVisIdx >= 0 && vi > tablaHeaderVisIdx;
      const cTipo = colTipos[ci];
      const wStr = cell.w !== undefined ? String(cell.w).trim() : "";

      if (typeof cell.v === "number" && isFinite(cell.v)) {
        if (/\d{1,2}[/-]\d{1,2}[/-]\d{2,4}/.test(wStr)) {
          return { txt: wStr, align: "center", bold: false };
        }
        if (enZonaDatos && cTipo === "fecha" && cell.v > 35000 && cell.v < 60000 && window.XLSX?.SSF) {
          const dt = window.XLSX.SSF.parse_date_code(cell.v);
          if (dt) return { txt: `${String(dt.d).padStart(2, "0")}/${String(dt.m).padStart(2, "0")}/${dt.y}`, align: "center", bold: false };
        }
        if (enZonaDatos && cTipo === "pct") {
          const p = (cell.v > 0 && cell.v <= 1) ? Math.round(cell.v * 10000) / 100 : Math.round(cell.v * 100) / 100;
          return { txt: `${String(p).replace(".", ",")}%`, align: "center", bold: false };
        }
        if (enZonaDatos && cTipo === "id") {
          return { txt: Number.isInteger(cell.v) ? String(cell.v) : String(cell.v).replace(/\.0+$/, ""), align: "center", bold: true };
        }
        if (enZonaDatos && (cTipo === "monto" || cTipo === "retenido")) {
          return { txt: fmtBs(Math.round(cell.v * 100) / 100), align: "right", bold: cTipo === "retenido" };
        }
        if (Number.isInteger(cell.v) && Math.abs(cell.v) >= 1000 && !/[.,]\d{2}$/.test(wStr)) {
          return { txt: String(cell.v), align: "right", bold: false };
        }
        return { txt: fmtBs(Math.round(cell.v * 100) / 100), align: "right", bold: false };
      }

      const s = String(cell.v).replace(/\r?\n/g, " ").replace(/\s+/g, " ").trim();
      if (esCabTabla) return { txt: s, align: "center", bold: true };
      if (/^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(s)) return { txt: s, align: "center", bold: false };
      if (enZonaDatos && cTipo === "id") return { txt: s, align: "center", bold: true };
      return { txt: s, align: "left", bold: /^COMPROBANTE|^TOTALES?\b|^N[°º]\s*\d/i.test(s) };
    };

    // 5. Calcular anchos óptimos de columna (sin truncar jamás montos ni números de factura)
    const colW = colsVis.map((c, ci) => {
      const cm = colsMeta[c];
      const baseW = cm?.wch ? Math.round(cm.wch * 7.8 + 16) : 102;
      const cTipo = colTipos[ci];
      const minTipo = (cTipo === "monto" || cTipo === "retenido") ? 112 : (cTipo === "pct" ? 68 : 84);
      return Math.max(minTipo, Math.min(185, baseW));
    });

    for (let vi = 0; vi < filasVis.length; vi++) {
      const r = filasVis[vi];
      for (let ci = 0; ci < colsVis.length; ci++) {
        const key = `${vi}:${ci}`;
        if (mergeCovered.has(key) || mergeAnchor.has(key)) continue;
        if (vi === tablaHeaderVisIdx) continue;
        const cell = ws[window.XLSX.utils.encode_cell({ r, c: colsVis[ci] })];
        const info = fmtCeldaVisual(cell, vi, ci);
        if (!info.txt) continue;
        if (info.align === "left" && (tablaHeaderVisIdx < 0 || vi < tablaHeaderVisIdx)) {
          const nextCell = ci + 1 < colsVis.length ? ws[window.XLSX.utils.encode_cell({ r, c: colsVis[ci + 1] })] : null;
          if (nextCell === undefined || String(nextCell?.v ?? "").trim() === "") continue;
        }
        mCtx.font = `${info.bold ? "bold " : ""}13.5px "Segoe UI", Arial, sans-serif`;
        const need = Math.ceil(mCtx.measureText(info.txt).width) + 18;
        if (need > colW[ci]) colW[ci] = Math.min(240, need);
      }
    }

    // Detectar desborde horizontal tipo Excel (celdas de texto con vecinas derechas vacías)
    for (let vi = 0; vi < filasVis.length; vi++) {
      if (vi === tablaHeaderVisIdx) continue;
      const r = filasVis[vi];
      for (let ci = 0; ci < colsVis.length; ci++) {
        const key = `${vi}:${ci}`;
        if (mergeCovered.has(key) || mergeAnchor.has(key)) continue;
        const cell = ws[window.XLSX.utils.encode_cell({ r, c: colsVis[ci] })];
        const info = fmtCeldaVisual(cell, vi, ci);
        if (!info.txt || info.align !== "left") continue;
        mCtx.font = `${info.bold ? "bold " : ""}13.5px "Segoe UI", Arial, sans-serif`;
        const wTxt = mCtx.measureText(info.txt).width + 16;
        if (wTxt <= colW[ci]) continue;
        let accW = colW[ci];
        let endCi = ci;
        while (endCi + 1 < colsVis.length && accW < wTxt) {
          const kNext = `${vi}:${endCi + 1}`;
          if (mergeCovered.has(kNext) || mergeAnchor.has(kNext)) break;
          const nextCell = ws[window.XLSX.utils.encode_cell({ r, c: colsVis[endCi + 1] })];
          if (nextCell && nextCell.v !== undefined && String(nextCell.v).trim() !== "") break;
          endCi++;
          accW += colW[endCi];
        }
        if (endCi > ci) {
          mergeAnchor.set(key, { endVi: vi, endCi });
          for (let k = ci + 1; k <= endCi; k++) mergeCovered.add(`${vi}:${k}`);
        }
      }
    }

    // 6. Calcular alturas dinámicas de cada fila según líneas envueltas
    const celdasPrep = new Map();
    const rowH = filasVis.map((r, vi) => (vi === tablaHeaderVisIdx ? 42 : 28));

    for (let vi = 0; vi < filasVis.length; vi++) {
      const r = filasVis[vi];
      const textoFilaCompleta = colsVis.map((c) => String(ws[window.XLSX.utils.encode_cell({ r, c })]?.v ?? "")).join(" ");
      const esFilaTotales = tablaHeaderVisIdx >= 0 && vi > tablaHeaderVisIdx && /\bTOTALES\b|\bTOTAL\s+A\s+PAGAR\b|\bTOTAL\s+GENERAL\b/i.test(textoFilaCompleta);

      for (let ci = 0; ci < colsVis.length; ci++) {
        const key = `${vi}:${ci}`;
        if (mergeCovered.has(key)) continue;
        const mSpan = mergeAnchor.get(key);
        const endCi = mSpan ? mSpan.endCi : ci;
        const endVi = mSpan ? mSpan.endVi : vi;
        let spanW = 0;
        for (let k = ci; k <= endCi; k++) spanW += colW[k];

        const cell = ws[window.XLSX.utils.encode_cell({ r, c: colsVis[ci] })];
        const info = fmtCeldaVisual(cell, vi, ci);
        if (!info.txt) continue;

        const bold = info.bold || esFilaTotales || vi === tablaHeaderVisIdx;
        const fontSize = vi === 0 && /COMPROBANTE/i.test(info.txt) ? 15 : (vi === tablaHeaderVisIdx ? 12 : 13.5);
        mCtx.font = `${bold ? "bold " : ""}${fontSize}px "Segoe UI", Arial, sans-serif`;
        const maxLines = vi === tablaHeaderVisIdx ? 3 : 4;
        const lines = envolverTextoCanvasExcel(mCtx, info.txt, Math.max(40, spanW - 14), maxLines);
        celdasPrep.set(key, { lines, align: info.align, bold, fontSize, esFilaTotales, endVi, endCi });

        if (endVi === vi) {
          const lineH = vi === tablaHeaderVisIdx ? 15 : 17;
          const needH = lines.length * lineH + 12;
          if (needH > rowH[vi]) rowH[vi] = needH;
        }
      }
    }

    // 7. Espacio inferior en la misma cuadrícula Excel para el sello/firma incrustada
    const imgsEsc = (imagenesEmbebidas || []).map((it) => {
      const sc = Math.min(1.15, 460 / Math.max(it.img.width, 1), 250 / Math.max(it.img.height, 1));
      return { name: it.name, img: it.img, dw: Math.round(it.img.width * sc), dh: Math.round(it.img.height * sc) };
    });
    const extraFilasSello = imgsEsc.length > 0 ? Math.max(7, Math.ceil((Math.max(...imgsEsc.map((x) => x.dh)) + 36) / 26)) : 2;
    const extraH = extraFilasSello * 26;

    const GUTTER_W = 42;
    const COL_HDR_H = 26;
    const TOP_BAR_H = 38;
    const PAD_OUT = 12;
    const gridW = GUTTER_W + colW.reduce((s, w) => s + w, 0);
    const gridH = COL_HDR_H + rowH.reduce((s, h) => s + h, 0) + extraH;
    const logicalW = gridW + PAD_OUT * 2;
    const logicalH = TOP_BAR_H + gridH + PAD_OUT * 2;

    const DPR = logicalW > 1600 ? 1.55 : 1.75;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(logicalW * DPR);
    canvas.height = Math.round(logicalH * DPR);
    const ctx = canvas.getContext("2d");
    ctx.scale(DPR, DPR);

    ctx.fillStyle = "#eef2f6";
    ctx.fillRect(0, 0, logicalW, logicalH);

    // Barra superior estilo Microsoft Excel
    ctx.fillStyle = "#107c41";
    ctx.fillRect(PAD_OUT, PAD_OUT, gridW, TOP_BAR_H);
    ctx.fillStyle = "#ffffff";
    ctx.font = 'bold 13.5px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(`📗 ${nombreArchivo || "Comprobante.xlsx"}`, PAD_OUT + 14, PAD_OUT + TOP_BAR_H / 2);

    const tabTxt = `Hoja: ${nombreHoja || "Hoja1"}`;
    ctx.font = 'bold 12px "Segoe UI", Arial, sans-serif';
    const tabW = Math.ceil(ctx.measureText(tabTxt).width) + 24;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(PAD_OUT + gridW - tabW - 10, PAD_OUT + 6, tabW, TOP_BAR_H - 6);
    ctx.fillStyle = "#107c41";
    ctx.fillText(tabTxt, PAD_OUT + gridW - tabW + 2, PAD_OUT + 6 + (TOP_BAR_H - 6) / 2);

    const ox = PAD_OUT;
    const oy = PAD_OUT + TOP_BAR_H;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(ox, oy, gridW, gridH);

    const colX = [ox + GUTTER_W];
    for (let i = 0; i < colW.length; i++) colX.push(colX[i] + colW[i]);
    const rowY = [oy + COL_HDR_H];
    for (let i = 0; i < rowH.length; i++) rowY.push(rowY[i] + rowH[i]);
    const lastDataY = rowY[rowY.length - 1];
    for (let er = 1; er <= extraFilasSello; er++) rowY.push(lastDataY + er * 26);

    // Encabezados de letras A, B, C... y esquina
    ctx.fillStyle = "#f1f5f9";
    ctx.fillRect(ox, oy, gridW, COL_HDR_H);
    ctx.fillRect(ox, oy, GUTTER_W, gridH);

    ctx.fillStyle = "#cbd5e1";
    ctx.beginPath();
    ctx.moveTo(ox + GUTTER_W - 6, oy + COL_HDR_H - 16);
    ctx.lineTo(ox + GUTTER_W - 6, oy + COL_HDR_H - 5);
    ctx.lineTo(ox + GUTTER_W - 17, oy + COL_HDR_H - 5);
    ctx.closePath();
    ctx.fill();

    ctx.font = 'bold 12px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = "#475569";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let ci = 0; ci < colsVis.length; ci++) {
      const letra = window.XLSX.utils.encode_col(colsVis[ci]);
      ctx.fillText(letra, colX[ci] + colW[ci] / 2, oy + COL_HDR_H / 2);
    }

    // Números de fila reales en el margen izquierdo
    ctx.font = '11.5px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = "#64748b";
    const lastRealRowNum = filasVis[filasVis.length - 1] + 1;
    for (let vi = 0; vi < filasVis.length; vi++) {
      ctx.fillText(String(filasVis[vi] + 1), ox + GUTTER_W / 2, rowY[vi] + rowH[vi] / 2);
    }
    for (let er = 0; er < extraFilasSello; er++) {
      const ryTop = rowY[filasVis.length + er];
      ctx.fillText(String(lastRealRowNum + er + 1), ox + GUTTER_W / 2, ryTop + 13);
    }

    // Fondos especiales de filas y columna Retenido
    for (let vi = 0; vi < filasVis.length; vi++) {
      const r = filasVis[vi];
      const txtF = colsVis.map((c) => String(ws[window.XLSX.utils.encode_cell({ r, c })]?.v ?? "")).join(" ");
      const esTot = tablaHeaderVisIdx >= 0 && vi > tablaHeaderVisIdx && /\bTOTALES\b|\bTOTAL\s+A\s+PAGAR\b|\bTOTAL\s+GENERAL\b/i.test(txtF);
      if (vi === tablaHeaderVisIdx) {
        ctx.fillStyle = "#e2e8f0";
        ctx.fillRect(colX[0], rowY[vi], gridW - GUTTER_W, rowH[vi]);
      } else if (esTot) {
        ctx.fillStyle = "#f8fafc";
        ctx.fillRect(colX[0], rowY[vi], gridW - GUTTER_W, rowH[vi]);
      } else if (tablaHeaderVisIdx >= 0 && vi > tablaHeaderVisIdx) {
        for (let ci = 0; ci < colsVis.length; ci++) {
          if (colTipos[ci] === "retenido") {
            const cCell = ws[window.XLSX.utils.encode_cell({ r, c: colsVis[ci] })];
            if (cCell && String(cCell.v ?? "").trim() !== "") {
              ctx.fillStyle = "#fefce8";
              ctx.fillRect(colX[ci], rowY[vi], colW[ci], rowH[vi]);
            }
          }
        }
      }
    }

    // Cuadrícula de celdas Excel respetando celdas combinadas
    ctx.strokeStyle = "#d5dee8";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ox, oy + COL_HDR_H + 0.5);
    ctx.lineTo(ox + gridW, oy + COL_HDR_H + 0.5);
    ctx.moveTo(ox + GUTTER_W + 0.5, oy);
    ctx.lineTo(ox + GUTTER_W + 0.5, oy + gridH);
    for (let ci = 0; ci <= colsVis.length; ci++) {
      ctx.moveTo(colX[ci] + 0.5, oy);
      ctx.lineTo(colX[ci] + 0.5, oy + COL_HDR_H);
    }
    for (let ri = 0; ri < rowY.length; ri++) {
      ctx.moveTo(ox, rowY[ri] + 0.5);
      ctx.lineTo(ox + GUTTER_W, rowY[ri] + 0.5);
    }
    ctx.stroke();

    const ownerMerge = (vi, ci) => {
      if (vi >= filasVis.length) return null;
      for (const [k, sp] of mergeAnchor.entries()) {
        const [sV, sC] = k.split(":").map(Number);
        if (vi >= sV && vi <= sp.endVi && ci >= sC && ci <= sp.endCi) {
          return `${sV}:${sC}`;
        }
      }
      return null;
    };

    ctx.beginPath();
    const totalGridRows = filasVis.length + extraFilasSello;
    for (let vi = 0; vi < totalGridRows; vi++) {
      for (let ci = 0; ci < colsVis.length; ci++) {
        const ow = ownerMerge(vi, ci);
        const owRight = ci + 1 < colsVis.length ? ownerMerge(vi, ci + 1) : "__OUT__";
        const owDown = vi + 1 < totalGridRows ? ownerMerge(vi + 1, ci) : "__OUT__";
        if (!ow || ow !== owRight) {
          ctx.moveTo(colX[ci + 1] + 0.5, rowY[vi]);
          ctx.lineTo(colX[ci + 1] + 0.5, rowY[vi + 1]);
        }
        if (!ow || ow !== owDown) {
          ctx.moveTo(colX[ci], rowY[vi + 1] + 0.5);
          ctx.lineTo(colX[ci + 1], rowY[vi + 1] + 0.5);
        }
      }
    }
    ctx.stroke();

    if (tablaHeaderVisIdx >= 0) {
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 1.4;
      ctx.strokeRect(colX[0], rowY[tablaHeaderVisIdx], gridW - GUTTER_W, rowH[tablaHeaderVisIdx]);
    }

    // 8. Pintar el contenido de cada celda
    for (const [key, data] of celdasPrep.entries()) {
      const [vi, ci] = key.split(":").map(Number);
      const x0 = colX[ci];
      const x1 = colX[data.endCi + 1];
      const y0 = rowY[vi];
      const y1 = rowY[data.endVi + 1];
      const boxW = x1 - x0;
      const boxH = y1 - y0;

      if (data.esFilaTotales) {
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(colX[0], y0 + 0.5);
        ctx.lineTo(ox + gridW, y0 + 0.5);
        ctx.stroke();
      }

      ctx.save();
      ctx.beginPath();
      ctx.rect(x0 + 2, y0 + 1, boxW - 4, boxH - 2);
      ctx.clip();

      ctx.font = `${data.bold ? "bold " : ""}${data.fontSize}px "Segoe UI", Arial, sans-serif`;
      ctx.fillStyle = "#0f172a";
      ctx.textBaseline = "middle";
      const lineH = vi === tablaHeaderVisIdx ? 15 : 17;
      const totalTxtH = data.lines.length * lineH;
      let startY = y0 + (boxH - totalTxtH) / 2 + lineH / 2;

      for (const ln of data.lines) {
        if (data.align === "right") {
          ctx.textAlign = "right";
          ctx.fillText(ln, x1 - 7, startY);
        } else if (data.align === "center") {
          ctx.textAlign = "center";
          ctx.fillText(ln, x0 + boxW / 2, startY);
        } else {
          ctx.textAlign = "left";
          ctx.fillText(ln, x0 + 7, startY);
        }
        startY += lineH;
      }
      ctx.restore();
    }

    // 9. Dibujar sello húmedo / firma flotando sobre la hoja Excel
    if (imgsEsc.length > 0) {
      let xImg = colX[0] + 18;
      const yImg = lastDataY + 14;
      for (const im of imgsEsc) {
        if (xImg + im.dw > ox + gridW - 12) break;
        ctx.save();
        ctx.shadowColor = "rgba(15, 23, 42, 0.14)";
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 2;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(xImg - 3, yImg - 3, im.dw + 6, im.dh + 6);
        ctx.restore();
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 1;
        ctx.strokeRect(xImg - 3, yImg - 3, im.dw + 6, im.dh + 6);
        ctx.drawImage(im.img, xImg, yImg, im.dw, im.dh);
        xImg += im.dw + 28;
      }
    }

    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 1;
    ctx.strokeRect(ox, PAD_OUT, gridW, TOP_BAR_H + gridH);

    canvas._esHojaExcelAncha = colsVis.length >= 8;
    return canvas;
  }

  function formatearCeldaExcelTextoCalc(val) {
    if (val === null || val === undefined) return "";
    if (typeof val === "number" && isFinite(val)) {
      if (Number.isInteger(val)) return String(val);
      if (Math.abs(val) > 0 && Math.abs(val) < 1) {
        return fmtBs(Math.round(val * 10000) / 10000);
      }
      return fmtBs(Math.round(val * 100) / 100);
    }
    return String(val).replace(/\s+/g, " ").trim();
  }

  function renderizarDocumentoTextoEImagenesACanvas(lineasTexto, imagenesEmbebidas, subtituloOrigen) {
    const W = 1750;
    const pad = 48;
    const lineH = 29;
    const maxLineas = Math.min(85, lineasTexto.length);
    let imgTotalH = 0;
    const imgsEsc = (imagenesEmbebidas || []).map((it) => {
      const sc = Math.min(1.2, 620 / Math.max(it.img.width, 1), 360 / Math.max(it.img.height, 1));
      const dw = Math.round(it.img.width * sc);
      const dh = Math.round(it.img.height * sc);
      return { name: it.name, img: it.img, dw, dh };
    });
    if (imgsEsc.length > 0) {
      imgTotalH = 68 + Math.max(...imgsEsc.map((x) => x.dh)) + 30;
    }
    const H = Math.max(920, pad * 2 + 74 + maxLineas * lineH + imgTotalH);
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);

    // Encabezado visual del documento renderizado
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(24, 20, W - 48, 52);
    ctx.strokeStyle = "#cbd5e1";
    ctx.strokeRect(24, 20, W - 48, 52);
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 20px sans-serif";
    ctx.fillText(subtituloOrigen || "Vista previa de Comprobante (Hoja de Cálculo)", 42, 53);

    let y = 104;
    for (let i = 0; i < maxLineas; i++) {
      const ln = lineasTexto[i];
      const esCabTabla = /FECHA.*FACTURA|BASE\s+IMPONIBLE|IMPUESTO.*RETENIDO/i.test(ln);
      const esTotales = /\bTOTALES\b|\bTOTAL\s+A\s+PAGAR\b/i.test(ln);
      if (esCabTabla || esTotales) {
        ctx.fillStyle = esCabTabla ? "#eef2ff" : "#f1f5f9";
        ctx.fillRect(32, y - 20, W - 64, lineH - 1);
        ctx.font = "bold 17px monospace";
        ctx.fillStyle = "#0f172a";
      } else {
        ctx.font = "16.5px monospace";
        ctx.fillStyle = "#1e293b";
      }
      ctx.fillText(ln.slice(0, 148), pad, y);
      y += lineH;
    }

    if (imgsEsc.length > 0) {
      y += 18;
      ctx.strokeStyle = "#94a3b8";
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(pad, y);
      ctx.lineTo(W - pad, y);
      ctx.stroke();
      ctx.setLineDash([]);
      y += 28;
      ctx.fillStyle = "#334155";
      ctx.font = "bold 17px sans-serif";
      ctx.fillText("Sello / Firma incrustada en el archivo:", pad, y);
      y += 16;
      let xImg = pad;
      for (const im of imgsEsc) {
        if (xImg + im.dw > W - pad) break;
        ctx.strokeStyle = "#e2e8f0";
        ctx.strokeRect(xImg - 4, y - 4, im.dw + 8, im.dh + 8);
        ctx.drawImage(im.img, xImg, y, im.dw, im.dh);
        xImg += im.dw + 28;
      }
    }
    return c;
  }

  function extraerDatosDesdeMatrizExcelCalc(filasRaw) {
    const lineasTexto = filasRaw.map((row) => row.map(formatearCeldaExcelTextoCalc).filter(Boolean).join(" | ")).filter(Boolean);
    const base = extraerDatosLocalComprobante(lineasTexto.join("\n"), lineasTexto);

    // Mapear tabla exactamente por encabezados de columna del Excel (evita confundir N° Control sin guion con Nota de Crédito)
    let headerIdx = -1;
    let mapCol = {};
    for (let r = 0; r < filasRaw.length; r++) {
      const cells = filasRaw[r].map((c) => normalizarTexto(String(c ?? "")).toLowerCase());
      const tieneFact = cells.some((x) => x.includes("factura") || x.includes("documento"));
      const tieneBaseORet = cells.some((x) => x.includes("base") || x.includes("retenido") || x.includes("retencion"));
      if (tieneFact && tieneBaseORet) {
        headerIdx = r;
        cells.forEach((txtC, cIdx) => {
          if (!txtC) return;
          if (mapCol.fecha === undefined && /\bfecha\b/.test(txtC)) mapCol.fecha = cIdx;
          if (mapCol.nc === undefined && (txtC.includes("credito") && (txtC.includes("nota") || txtC.includes("n/c") || txtC.includes("nro") || txtC.includes("n°") || txtC.includes("no")))) mapCol.nc = cIdx;
          else if (mapCol.afectada === undefined && txtC.includes("afectad")) mapCol.afectada = cIdx;
          else if (mapCol.control === undefined && txtC.includes("control")) mapCol.control = cIdx;
          else if (mapCol.nd === undefined && txtC.includes("debito") && txtC.includes("nota")) mapCol.nd = cIdx;
          else if (mapCol.trans === undefined && txtC.includes("trans")) mapCol.trans = cIdx;
          else if (mapCol.factura === undefined && (txtC.includes("factura") || txtC.includes("documento"))) mapCol.factura = cIdx;
          if (mapCol.total === undefined && txtC.includes("total") && !txtC.includes("reten")) mapCol.total = cIdx;
          if (mapCol.base === undefined && (txtC.includes("base") || txtC.includes("imponible") || txtC.includes("gravad"))) mapCol.base = cIdx;
          if (mapCol.alic === undefined && txtC.includes("alic")) mapCol.alic = cIdx;
          if (mapCol.iva === undefined && (txtC.includes("impuesto") || txtC.includes("causado") || (txtC.includes("iva") && !txtC.includes("reten") && !txtC.includes("sin") && !txtC.includes("incluy")))) mapCol.iva = cIdx;
          if (mapCol.ret === undefined && txtC.includes("reten")) mapCol.ret = cIdx;
        });
        break;
      }
    }

    if (headerIdx >= 0 && mapCol.ret !== undefined) {
      const docsExcel = [];
      for (let r = headerIdx + 1; r < filasRaw.length; r++) {
        const row = filasRaw[r];
        const rowJoin = row.map((x) => String(x ?? "").trim()).join(" ");
        if (!rowJoin) continue;
        if (/\bTOTALES\b|\bTOTAL\s+A\s+PAGAR\b|\bTOTAL\s+GENERAL\b/i.test(rowJoin)) {
          const valTotRet = parseMontoFlex(row[mapCol.ret]);
          if (Math.abs(valTotRet) > 0) base.total_retenido_pdf_bs = Math.round(Math.abs(valTotRet) * 100) / 100;
          break;
        }
        const retVal = Math.round(Math.abs(parseMontoFlex(row[mapCol.ret])) * 100) / 100;
        if (!(retVal > 0)) continue;

        let rawFecha = mapCol.fecha !== undefined ? row[mapCol.fecha] : "";
        let fechaIso = "";
        if (typeof rawFecha === "number" && rawFecha > 35000 && rawFecha < 60000 && window.XLSX?.SSF) {
          const dt = window.XLSX.SSF.parse_date_code(rawFecha);
          if (dt && dt.y >= 2020) {
            fechaIso = `${dt.y}-${String(dt.m).padStart(2, "0")}-${String(dt.d).padStart(2, "0")}`;
          }
        } else {
          fechaIso = parseFechaIso(String(rawFecha || ""));
        }

        const limpiarIdDoc = (v) => {
          if (v === null || v === undefined) return "";
          const s = typeof v === "number" && Number.isInteger(v) ? String(v) : String(v).trim();
          return (!s || s === "-" || s === "0") ? "" : s.replace(/\.0+$/, "");
        };
        const numFac = mapCol.factura !== undefined ? limpiarIdDoc(row[mapCol.factura]) : "";
        const numNc = mapCol.nc !== undefined ? limpiarIdDoc(row[mapCol.nc]) : "";
        const numAfec = mapCol.afectada !== undefined ? limpiarIdDoc(row[mapCol.afectada]) : "";
        const transStr = mapCol.trans !== undefined ? String(row[mapCol.trans] || "") : "";
        const esNc = Boolean(numNc) || /\b03\b|N\/C|NOTA\s+DE\s+CR/i.test(transStr) || parseMontoFlex(row[mapCol.ret]) < 0;

        const baseVal = mapCol.base !== undefined ? Math.round(Math.abs(parseMontoFlex(row[mapCol.base])) * 100) / 100 : 0;
        const totVal = mapCol.total !== undefined ? Math.round(Math.abs(parseMontoFlex(row[mapCol.total])) * 100) / 100 : 0;
        const ivaVal = mapCol.iva !== undefined ? Math.round(Math.abs(parseMontoFlex(row[mapCol.iva])) * 100) / 100 : 0;
        let alicVal = mapCol.alic !== undefined ? Math.abs(parseMontoFlex(row[mapCol.alic])) : 16;
        if (alicVal > 0 && alicVal < 1) alicVal = Math.round(alicVal * 10000) / 100;
        if (!(alicVal > 0)) alicVal = 16;

        let pctRet = porcentajePorDefectoImpuesto(base.tipo_impuesto);
        if (base.tipo_impuesto === "IVA" && ivaVal > 0) {
          const rPct = Math.round((retVal / ivaVal) * 100);
          if (rPct === 75 || rPct === 100) pctRet = rPct;
        } else if (baseVal > 0 && base.tipo_impuesto !== "IVA") {
          pctRet = Math.round((retVal / baseVal) * 10000) / 100;
        }

        docsExcel.push({
          tipo_doc: esNc ? "NC" : "FACTURA",
          numero_factura: esNc ? (numAfec || numFac) : (numFac || numAfec),
          numero_nc: esNc ? (numNc || (!numAfec ? numFac : "")) : "",
          fecha_emision: fechaIso,
          monto_total_bs: totVal,
          base_bs: baseVal,
          alicuota_iva: alicVal,
          iva_causado_bs: ivaVal,
          porcentaje: pctRet,
          retenido_bs: retVal,
        });
      }
      if (docsExcel.length > 0) {
        base.documentos = docsExcel;
      }
    }
    return { datosExcel: base, lineasTexto };
  }

  async function procesarArchivoCalculadora(file, forzarSoloIA = false) {
    if (!file) return;
    await cargarTasasBcvEnVivo(false);

    calcState.ultimoArchivo = file;
    calcState.rotacion = 0;
    calcState.noComprobanteMotivo = "";
    if ($("calc-archivo-nombre")) $("calc-archivo-nombre").textContent = file.name || "Imagen pegada";
    if ($("calc-dropzone")) $("calc-dropzone").hidden = true;
    if ($("calc-preview-scroll")) $("calc-preview-scroll").hidden = true;
    if ($("calc-procesando")) $("calc-procesando").hidden = false;
    if ($("calc-procesando-titulo")) $("calc-procesando-titulo").textContent = "Analizando comprobante...";
    if ($("calc-procesando-txt")) $("calc-procesando-txt").textContent = "Renderizando páginas en alta nitidez y extrayendo tabla...";

    const detFmt = await detectarFormatoRealArchivoCalc(file);
    const esPdf = detFmt.formato === "pdf";
    const esImagen = detFmt.formato === "image";
    const esExcel = detFmt.formato === "excel";
    const esDocx = detFmt.formato === "docx";
    const paginasCanvas = [];
    const paginasLineas = [];
    let lineasPos = [];
    let textoExtraido = "";
    let datosExcelEstructurado = null;
    let tieneImagenSelloOffice = false;

    try {
      if (esPdf && window.pdfjsLib) {
        const buf = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
        const targetMaxPx = pdf.numPages > 3 ? 2100 : 2600;
        for (let p = 1; p <= pdf.numPages; p++) {
          const page = await pdf.getPage(p);
          const content = await page.getTextContent();
          const lns = reconstruirLineasPosicionalesPdf(content.items);
          paginasLineas.push(lns);
          lineasPos.push(...lns);

          const vpBase = page.getViewport({ scale: 1.0 });
          const maxSide = Math.max(vpBase.width, vpBase.height, 1);
          const adaptiveScale = Math.min(3.6, Math.max(1.05, targetMaxPx / maxSide));
          const vp = page.getViewport({ scale: adaptiveScale });
          const c = document.createElement("canvas");
          c.width = Math.round(vp.width);
          c.height = Math.round(vp.height);
          await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
          paginasCanvas.push(c);
        }
        textoExtraido = lineasPos.join("\n");
      } else if (esExcel && window.XLSX) {
        const buf = await file.arrayBuffer();
        const zipMedia = await extraerMediaYTextoDeOpenXmlZip(buf);
        tieneImagenSelloOffice = zipMedia.imagenes.length > 0;
        const wb = window.XLSX.read(buf, { type: "array", cellNF: true, cellStyles: true, cellDates: false });
        const todasFilasVisibles = [];

        (wb.SheetNames || []).forEach((sName, sIdx) => {
          if (wb.Workbook?.Sheets?.[sIdx]?.Hidden) return;
          const ws = wb.Sheets[sName];
          if (!ws || !ws["!ref"]) return;
          const range = window.XLSX.utils.decode_range(ws["!ref"]);
          const rowsMeta = ws["!rows"] || [];
          const filasHoja = [];
          const maxR = Math.min(range.e.r, range.s.r + 250);
          const maxC = Math.min(range.e.c, range.s.c + 30);

          for (let r = range.s.r; r <= maxR; r++) {
            const rm = rowsMeta[r];
            // Saltar filas ocultas o colapsadas (<3pt de alto, ej. plantillas reutilizadas con N° viejo oculto)
            if (rm && (rm.hidden || (typeof rm.hpt === "number" && rm.hpt < 3) || (typeof rm.hpx === "number" && rm.hpx < 4))) {
              continue;
            }
            const fila = [];
            let tieneValor = false;
            for (let cIdx = range.s.c; cIdx <= maxC; cIdx++) {
              const addr = window.XLSX.utils.encode_cell({ r, c: cIdx });
              const cell = ws[addr];
              if (!cell || cell.v === undefined || cell.v === null || String(cell.v).trim() === "") {
                fila.push("");
                continue;
              }
              const wStr = cell.w !== undefined ? String(cell.w).trim() : "";
              const usarW = typeof cell.v === "number" && /\d{1,2}[/-]\d{1,2}[/-]\d{2,4}/.test(wStr);
              const val = usarW ? wStr : cell.v;
              fila.push(val);
              tieneValor = true;
            }
            if (tieneValor) filasHoja.push(fila);
          }

          if (filasHoja.length > 0) {
            todasFilasVisibles.push(...filasHoja);
            const { datosExcel, lineasTexto } = extraerDatosDesdeMatrizExcelCalc(filasHoja);
            if (!datosExcelEstructurado || (datosExcel.documentos?.length > 0 && !(datosExcelEstructurado.documentos?.length > 0))) {
              datosExcelEstructurado = datosExcel;
            }
            paginasLineas.push(lineasTexto);
            lineasPos.push(...lineasTexto);
            const canvasHoja = renderizarHojaExcelRealACanvas(
              ws,
              sIdx === 0 ? zipMedia.imagenes : [],
              file.name || "Comprobante.xlsx",
              sName
            );
            paginasCanvas.push(canvasHoja);
          }
        });
        textoExtraido = lineasPos.join("\n");
      } else if (esDocx) {
        const buf = await file.arrayBuffer();
        const zipMedia = await extraerMediaYTextoDeOpenXmlZip(buf);
        tieneImagenSelloOffice = zipMedia.imagenes.length > 0;
        if (zipMedia.textoWord) {
          lineasPos = zipMedia.textoWord.split(/\r?\n/).filter(Boolean);
          textoExtraido = lineasPos.join("\n");
        }
        if (zipMedia.imagenes.length > 0 && lineasPos.length < 3) {
          // Word con foto pegada del comprobante: usar cada imagen directamente a resolución completa
          for (const im of zipMedia.imagenes) {
            const c = document.createElement("canvas");
            c.width = im.img.width;
            c.height = im.img.height;
            c.getContext("2d").drawImage(im.img, 0, 0);
            paginasCanvas.push(c);
          }
        } else if (lineasPos.length > 0 || zipMedia.imagenes.length > 0) {
          paginasCanvas.push(
            renderizarDocumentoTextoEImagenesACanvas(
              lineasPos,
              zipMedia.imagenes,
              `Word: ${file.name || "Comprobante.docx"}`
            )
          );
        }
      } else if (esImagen) {
        const blobImg = (file.type && file.type.startsWith("image/")) ? file : new Blob([await file.arrayBuffer()], { type: detFmt.mime });
        const imgUrl = URL.createObjectURL(blobImg);
        const img = await new Promise((res, rej) => {
          const i = new Image();
          i.onload = () => res(i);
          i.onerror = rej;
          i.src = imgUrl;
        });
        const c = document.createElement("canvas");
        c.width = img.width;
        c.height = img.height;
        c.getContext("2d").drawImage(img, 0, 0);
        URL.revokeObjectURL(imgUrl);
        paginasCanvas.push(c);
      }

      calcState.paginasCanvas = paginasCanvas;
      calcState.paginaActual = 0;
      calcState.zoom = paginasCanvas[0]?._esHojaExcelAncha ? 1.5 : 1.0;

      const tieneGemini = Boolean(obtenerGeminiKey());
      let datosFinales = null;
      let listaCompsIa = [];
      let etiquetaMotor = "Lector Local Posicional";
      let errorIaMensaje = "";

      if (tieneGemini && (forzarSoloIA || paginasCanvas.length > 0)) {
        try {
          if ($("calc-procesando-titulo")) $("calc-procesando-titulo").textContent = "Analizando con IA Gemini Vision...";
          const resIa = await analizarComprobanteConGeminiIA(paginasCanvas, textoExtraido);
          datosFinales = resIa.datos;
          listaCompsIa = Array.isArray(resIa.comprobantes) ? resIa.comprobantes : (datosFinales ? [datosFinales] : []);
          calcState.noComprobanteMotivo = resIa.noComprobanteMotivo || "";
          etiquetaMotor = `✦ IA ${resIa.modeloUsado}`;
        } catch (errIa) {
          errorIaMensaje = errIa?.message || String(errIa);
          console.warn("Aviso lector IA Gemini (usando respaldo OCR/local):", errIa);
        }
      }

      // Si viene de Excel estructurado y la IA no corrió (o devolvió 0 filas), usar extracción exacta de celdas Excel
      if (esExcel && datosExcelEstructurado && (!datosFinales || !(datosFinales.documentos?.length > 0))) {
        const selloIa = datosFinales?.tiene_sello;
        const detSelloIa = datosFinales?.detalle_sello;
        datosFinales = {
          ...datosExcelEstructurado,
          ...(selloIa !== undefined ? { tiene_sello: selloIa, detalle_sello: detSelloIa } : {}),
        };
        if (datosFinales.tiene_sello === undefined && !tieneImagenSelloOffice) {
          datosFinales.tiene_sello = false;
          datosFinales.detalle_sello = "Archivo Excel sin imagen de sello incrustada.";
        }
        listaCompsIa = [datosFinales];
        if (!etiquetaMotor.startsWith("✦ IA")) {
          etiquetaMotor = "Lector Excel Directo";
        }
      }
      if (!datosFinales && textoExtraido.trim().length < 25 && paginasCanvas.length > 0 && window.Tesseract) {
        for (let idx = 0; idx < paginasCanvas.length; idx++) {
          if ($("calc-procesando-titulo")) $("calc-procesando-titulo").textContent = "Leyendo imagen con OCR local...";
          if ($("calc-procesando-txt")) {
            $("calc-procesando-txt").textContent = `Analizando imagen con Tesseract OCR (página ${idx + 1} de ${paginasCanvas.length})...`;
          }
          const rOcr = await Tesseract.recognize(paginasCanvas[idx], "spa");
          if (rOcr?.data?.text) {
            const nuevas = rOcr.data.text.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
            lineasPos.push(...nuevas);
          }
        }
        textoExtraido = lineasPos.join("\n");
      }

      calcState.ultimoTextoPosicional = textoExtraido;
      calcState.ultimasLineasPosicionales = lineasPos;

      if ($("calc-raw-details")) {
        $("calc-raw-details").hidden = !textoExtraido.trim();
        if ($("calc-raw-text")) $("calc-raw-text").textContent = textoExtraido;
      }
      if ($("btn-calc-reanalizar-ia")) $("btn-calc-reanalizar-ia").hidden = paginasCanvas.length === 0;

      if (!datosFinales) {
        if (paginasLineas.length > 1) {
          const compsPorPag = [];
          for (let pIdx = 0; pIdx < paginasLineas.length; pIdx++) {
            const pLns = paginasLineas[pIdx];
            const dPag = extraerDatosLocalComprobante(pLns.join("\n"), pLns);
            const tieneAlgo = Boolean(dPag.nro_comprobante || (dPag.documentos && dPag.documentos.length > 0));
            if (!tieneAlgo) continue;
            const prev = compsPorPag[compsPorPag.length - 1];
            if (prev && dPag.nro_comprobante && prev.nro_comprobante === dPag.nro_comprobante) {
              prev.pagina_fin = pIdx + 1;
              prev.documentos.push(...(dPag.documentos || []));
              if (dPag.total_retenido_pdf_bs > 0) prev.total_retenido_pdf_bs = dPag.total_retenido_pdf_bs;
            } else {
              compsPorPag.push({
                ...dPag,
                pagina_inicio: pIdx + 1,
                pagina_fin: pIdx + 1,
              });
            }
          }
          if (compsPorPag.length >= 2) {
            listaCompsIa = compsPorPag;
            datosFinales = compsPorPag[0];
          }
        }
        if (!datosFinales) {
          datosFinales = extraerDatosLocalComprobante(textoExtraido, lineasPos);
          listaCompsIa = [datosFinales];
        }
        etiquetaMotor = textoExtraido.trim().length >= 25
          ? (esPdf && !errorIaMensaje ? "Lector Local Posicional" : "OCR Local (Respaldo)")
          : "Modo Manual (Imagen escaneada)";
      }

      calcState.pdfComprobantes = listaCompsIa.length > 0 ? listaCompsIa : [datosFinales];
      calcState.pdfCompIdx = 0;
      calcState.pdfCompEstados = {};
      calcState.motorEtiqueta = etiquetaMotor;

      const itemMailAct = mailState.items?.[mailState.activoIdx];
      const esAdjCorreoActivo = Boolean(itemMailAct && itemMailAct._cacheFiles?.[mailState.activoAdjIdx] === file);
      if (esAdjCorreoActivo) {
        if (!itemMailAct._pdfCompsPorAdj) itemMailAct._pdfCompsPorAdj = {};
        itemMailAct._pdfCompsPorAdj[mailState.activoAdjIdx] = calcState.pdfComprobantes;
        if (!itemMailAct._parsedPorAdj) itemMailAct._parsedPorAdj = {};
        itemMailAct._parsedPorAdj[mailState.activoAdjIdx] = {
          paginasCanvas,
          pdfComprobantes: calcState.pdfComprobantes,
          motorEtiqueta: etiquetaMotor,
          noComprobanteMotivo: calcState.noComprobanteMotivo || "",
          textoExtraido,
          lineasPos,
        };
      }

      const pagIni = Number(datosFinales?.pagina_inicio) || 1;
      if (pagIni >= 1 && pagIni <= paginasCanvas.length) {
        calcState.paginaActual = pagIni - 1;
      }
      const rotSug = Number(datosFinales?.rotacion_sugerida);
      if (!forzarSoloIA && [0, 90, 180, 270].includes(rotSug)) {
        calcState.rotacion = rotSug;
      }

      aplicarResultadoExtraccionCalc(datosFinales, etiquetaMotor);
      renderPdfComprobantesBar();
      if (esAdjCorreoActivo) {
        renderBarraCorreoActivo();
      }
      if (errorIaMensaje) {
        aviso(`Aviso IA (${errorIaMensaje.slice(0, 70)}) · Leído con respaldo local`);
      } else {
        const extraComps = calcState.pdfComprobantes.length > 1 ? ` · ${calcState.pdfComprobantes.length} comprobantes en este PDF` : "";
        aviso(`Comprobante leído (${datosFinales.tipo_impuesto} · ${datosFinales.documentos?.length || 0} doc.${extraComps})`);
      }
    } catch (err) {
      console.error("Error procesando comprobante en calculadora:", err);
      aviso("No se pudo procesar el archivo: " + (err.message || err));
    } finally {
      if ($("calc-procesando")) $("calc-procesando").hidden = true;
      renderizarPaginaVisorCalc();
    }
  }

  function limpiarDatosLeidosCalc() {
    calcState.conceptoEditadoManual = false;
    calcState.aplicadasCheck.clear();
    calcState.selloEstado = "pendiente";
    calcState.selloDetalle = "";
    calcState.pdfComprobantes = [];
    calcState.pdfCompIdx = 0;
    calcState.pdfCompEstados = {};
    calcState.noComprobanteMotivo = "";
    actualizarUiSelloCalc();
    renderPdfComprobantesBar();
    if ($("calc-motor-usado")) $("calc-motor-usado").hidden = true;
    if ($("calc-nro-comp")) $("calc-nro-comp").value = "";
    if ($("calc-fecha-comp")) $("calc-fecha-comp").value = "";
    if ($("calc-periodo-fiscal")) $("calc-periodo-fiscal").value = "";
    if ($("calc-codigo-cliente")) {
      const codAsunto = mailState.activoIdx >= 0
        ? extraerCodigoClienteDesdeAsuntoCorreo(mailState.items?.[mailState.activoIdx]?.subject || "")
        : "";
      $("calc-codigo-cliente").value = codAsunto || "";
    }
    if ($("calc-agente-nombre")) $("calc-agente-nombre").value = "";
    if ($("calc-agente-rif")) $("calc-agente-rif").value = "";
    if ($("calc-benef-rif")) $("calc-benef-rif").value = C.RIF_EMPRESA || "J-31159221-0";
    if ($("calc-total-pdf-bs")) $("calc-total-pdf-bs").value = "";
    if ($("sf-val-concepto")) $("sf-val-concepto").value = "";
    calcState.docs = [crearFilaDocCalc({ tipo_doc: "FACTURA" })];
    renderTablaDocsCalc();
    ejecutarAuditoriaYCalculosCalc();
  }

  function limpiarModuloCalculadora() {
    calcState.paginasCanvas = [];
    calcState.paginaActual = 0;
    calcState.zoom = 1.0;
    calcState.rotacion = 0;
    calcState.ultimoArchivo = null;
    if ($("calc-file-input")) $("calc-file-input").value = "";
    if ($("calc-archivo-nombre")) $("calc-archivo-nombre").textContent = "Modo cálculo manual";
    if ($("btn-calc-reanalizar-ia")) $("btn-calc-reanalizar-ia").hidden = true;
    if ($("calc-raw-details")) $("calc-raw-details").hidden = true;
    limpiarDatosLeidosCalc();
    renderizarPaginaVisorCalc();
  }

  async function copiarTextoSoftland(texto, btnEl) {
    const val = String(texto ?? "").trim();
    if (!val || val === "—") {
      aviso("No hay dato para copiar aún");
      return;
    }
    try {
      await navigator.clipboard.writeText(val);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = val;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    if (btnEl) {
      const orig = btnEl.textContent;
      btnEl.classList.add("copiado-ok");
      btnEl.textContent = "✓ Copiado";
      setTimeout(() => {
        btnEl.classList.remove("copiado-ok");
        btnEl.textContent = orig;
      }, 1100);
    }
    aviso(`Copiado para Softland: ${val}`);
  }

  async function iniciarModuloCalculadora() {
    actualizarBadgeEstadoIA();
    actualizarBadgeCorreoCalc();
    actualizarUiArchivador();
    restaurarDirHandleArchivador();
    await cargarIndiceCsvRespaldoCalc();
    cargarTasasBcvEnVivo(false);
    if (!calcState.iniciado) {
      calcState.iniciado = true;
      if (calcState.docs.length === 0) {
        calcState.docs = [crearFilaDocCalc({ tipo_doc: "FACTURA" })];
      }
      renderTablaDocsCalc();
      ejecutarAuditoriaYCalculosCalc();
    } else {
      sincronizarFechasYTasasNotasCredito(false);
      renderTablaDocsCalc();
      ejecutarAuditoriaYCalculosCalc();
    }
  }

  // Eventos del Módulo Cálculo Softland
  $("btn-calc-refrescar-bcv")?.addEventListener("click", async () => {
    calcState._bcvSyncOk = false;
    await cargarTasasBcvEnVivo(true);
    aviso("Tasas BCV sincronizadas en vivo");
  });

  function sincronizarBackdropDrawersCalc() {
    const drMail = $("calc-correo-drawer");
    const drIa = $("calc-ia-drawer");
    const drArch = $("calc-archivar-drawer");
    const bd = $("calc-drawer-backdrop");
    const hayAbierto = Boolean((drMail && !drMail.hidden) || (drIa && !drIa.hidden) || (drArch && !drArch.hidden));
    if (bd) bd.hidden = !hayAbierto;
    $("btn-calc-correo")?.classList.toggle("chip-abierto", Boolean(drMail && !drMail.hidden));
    $("btn-calc-config-ia")?.classList.toggle("chip-abierto", Boolean(drIa && !drIa.hidden));
    $("btn-calc-archivador-toggle")?.classList.toggle("chip-abierto", Boolean(drArch && !drArch.hidden));
  }

  function cerrarDrawersCalculadora() {
    ["calc-correo-drawer", "calc-ia-drawer", "calc-archivar-drawer"].forEach((id) => {
      const el = $(id);
      if (el) el.hidden = true;
    });
    sincronizarBackdropDrawersCalc();
  }

  function toggleDrawerCalculadora(idTarget) {
    const target = $(idTarget);
    if (!target) return false;
    const abrir = target.hidden;
    ["calc-correo-drawer", "calc-ia-drawer", "calc-archivar-drawer"].forEach((id) => {
      const el = $(id);
      if (el) el.hidden = id === idTarget ? !abrir : true;
    });
    sincronizarBackdropDrawersCalc();
    return abrir;
  }

  $("calc-drawer-backdrop")?.addEventListener("click", cerrarDrawersCalculadora);
  $("tab-calculadora")?.addEventListener("click", (e) => {
    if (e.target.closest("[data-close-calc-drawer]")) {
      cerrarDrawersCalculadora();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && $("calc-drawer-backdrop") && !$("calc-drawer-backdrop").hidden) {
      if ($("modal-mail-respuesta") && !$("modal-mail-respuesta").hidden) return;
      cerrarDrawersCalculadora();
    }
  });

  $("btn-calc-config-ia")?.addEventListener("click", () => {
    if (toggleDrawerCalculadora("calc-ia-drawer")) {
      actualizarBadgeEstadoIA();
    }
  });

  $("btn-calc-guardar-ia")?.addEventListener("click", () => {
    const k = ($("calc-ia-key")?.value || "").trim();
    const m = $("calc-ia-model")?.value || GEMINI_MODEL_DEFAULT;
    try {
      if (k) localStorage.setItem(STORAGE_KEY_GEMINI_API, k);
      else localStorage.removeItem(STORAGE_KEY_GEMINI_API);
      localStorage.setItem(STORAGE_KEY_GEMINI_MODEL, m);
    } catch {}
    actualizarBadgeEstadoIA();
    const msg = $("calc-ia-msg");
    if (msg) {
      msg.hidden = false;
      msg.textContent = k ? "✓ API Key de Gemini guardada localmente en este navegador." : "Se desactivó Gemini IA (usando lector local).";
    }
    aviso(k ? "Lector IA Gemini activado" : "Lector local activado");
  });

  $("btn-calc-borrar-ia")?.addEventListener("click", () => {
    try { localStorage.removeItem(STORAGE_KEY_GEMINI_API); } catch {}
    if ($("calc-ia-key")) $("calc-ia-key").value = "";
    actualizarBadgeEstadoIA();
    if ($("calc-ia-msg")) {
      $("calc-ia-msg").hidden = false;
      $("calc-ia-msg").textContent = "API Key eliminada de este navegador.";
    }
    aviso("API Key eliminada");
  });

  $("btn-calc-probar-ia")?.addEventListener("click", async () => {
    const k = ($("calc-ia-key")?.value || "").trim() || obtenerGeminiKey();
    const m = $("calc-ia-model")?.value || obtenerGeminiModel();
    const msg = $("calc-ia-msg");
    if (!k) {
      if (msg) { msg.hidden = false; msg.textContent = "Pega primero tu API Key de Google Gemini."; }
      return;
    }
    if (msg) { msg.hidden = false; msg.textContent = "Probando conexión con Gemini..."; }
    try {
      const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(k)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: "Responde solo OK" }] }] }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      try {
        localStorage.setItem(STORAGE_KEY_GEMINI_API, k);
        localStorage.setItem(STORAGE_KEY_GEMINI_MODEL, m);
      } catch {}
      actualizarBadgeEstadoIA();
      if (msg) msg.textContent = `✓ Conexión exitosa con ${m}. Listo para leer comprobantes con IA.`;
    } catch (err) {
      if (msg) msg.textContent = `✕ No se pudo conectar (${err.message}). Verifica la API Key.`;
    }
  });

  $("btn-calc-subir-otro")?.addEventListener("click", () => $("calc-file-input")?.click());
  $("calc-dropzone")?.addEventListener("click", () => $("calc-file-input")?.click());
  $("btn-calc-limpiar")?.addEventListener("click", limpiarModuloCalculadora);

  $("calc-file-input")?.addEventListener("change", (e) => {
    if (e.target.files?.[0]) procesarArchivoCalculadora(e.target.files[0], false);
  });

  $("calc-dropzone")?.addEventListener("dragover", (e) => {
    e.preventDefault();
    $("calc-dropzone")?.classList.add("arrastrando");
  });
  $("calc-dropzone")?.addEventListener("dragleave", () => {
    $("calc-dropzone")?.classList.remove("arrastrando");
  });
  $("calc-dropzone")?.addEventListener("drop", (e) => {
    e.preventDefault();
    $("calc-dropzone")?.classList.remove("arrastrando");
    if (e.dataTransfer?.files?.[0]) procesarArchivoCalculadora(e.dataTransfer.files[0], false);
  });

  // Pegar imagen con Ctrl+V cuando se está en la pestaña Cálculo Softland
  document.addEventListener("paste", (e) => {
    if (estado.tabActiva !== "calculadora") return;
    const items = e.clipboardData?.items || [];
    for (const it of items) {
      if (it.type && it.type.startsWith("image/")) {
        const blob = it.getAsFile();
        if (blob) {
          e.preventDefault();
          procesarArchivoCalculadora(blob, false);
          return;
        }
      }
    }
  });

  $("btn-calc-zoom-in")?.addEventListener("click", () => {
    calcState.zoom = Math.min(3.0, Math.round((calcState.zoom + 0.25) * 100) / 100);
    renderizarPaginaVisorCalc();
  });
  $("btn-calc-zoom-out")?.addEventListener("click", () => {
    calcState.zoom = Math.max(0.6, Math.round((calcState.zoom - 0.25) * 100) / 100);
    renderizarPaginaVisorCalc();
  });
  $("calc-zoom-lbl")?.addEventListener("click", () => {
    calcState.zoom = calcState.paginasCanvas?.[0]?._esHojaExcelAncha ? 1.5 : 1.0;
    renderizarPaginaVisorCalc();
    const sc = $("calc-preview-scroll");
    if (sc) { sc.scrollTop = 0; sc.scrollLeft = 0; }
  });
  $("calc-preview-scroll")?.addEventListener("wheel", (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    if (!calcState.paginasCanvas || calcState.paginasCanvas.length === 0) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.15 : -0.15;
    calcState.zoom = Math.min(3.0, Math.max(0.6, Math.round((calcState.zoom + delta) * 100) / 100));
    renderizarPaginaVisorCalc();
  }, { passive: false });
  $("btn-calc-rotar")?.addEventListener("click", () => {
    calcState.rotacion = ((calcState.rotacion || 0) + 90) % 360;
    renderizarPaginaVisorCalc();
  });
  $("btn-calc-ampliar")?.addEventListener("click", () => {
    calcState.visorAmpliado = !calcState.visorAmpliado;
    const grid = document.querySelector("#tab-calculadora .calc-grid");
    if (grid) grid.classList.toggle("visor-ampliado", calcState.visorAmpliado);
    const sb = document.querySelector("#vista-app.shell");
    if (sb && calcState.visorAmpliado) sb.classList.add("sb-mini");
    const btn = $("btn-calc-ampliar");
    if (btn) btn.title = calcState.visorAmpliado ? "Volver a tamaño normal" : "Ampliar visor para comparar cómodamente";
  });

  // Arrastrar con el mouse dentro del visor cuando hay zoom
  (() => {
    const sc = $("calc-preview-scroll");
    if (!sc) return;
    let dragging = false, startX = 0, startY = 0, sLeft = 0, sTop = 0;
    sc.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      sLeft = sc.scrollLeft;
      sTop = sc.scrollTop;
      sc.classList.add("arrastrando-pan");
    });
    window.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      sc.scrollLeft = sLeft - (e.clientX - startX);
      sc.scrollTop = sTop - (e.clientY - startY);
    });
    window.addEventListener("mouseup", () => {
      if (!dragging) return;
      dragging = false;
      sc.classList.remove("arrastrando-pan");
    });
  })();
  $("btn-calc-pag-ant")?.addEventListener("click", () => {
    if (calcState.paginaActual > 0) {
      calcState.paginaActual--;
      renderizarPaginaVisorCalc();
    }
  });
  $("btn-calc-pag-sig")?.addEventListener("click", () => {
    if (calcState.paginaActual + 1 < calcState.paginasCanvas.length) {
      calcState.paginaActual++;
      renderizarPaginaVisorCalc();
    }
  });
  $("btn-calc-reanalizar-ia")?.addEventListener("click", () => {
    if (!obtenerGeminiKey()) {
      toggleDrawerCalculadora("calc-ia-drawer");
      aviso("Configura primero tu API Key de Gemini para re-leer con IA");
      return;
    }
    if (calcState.ultimoArchivo) procesarArchivoCalculadora(calcState.ultimoArchivo, true);
  });

  $("calc-tipo-impuesto")?.addEventListener("click", (e) => {
    const btn = e.target.closest(".calc-imp-btn");
    if (!btn) return;
    setTipoImpuestoCalc(btn.dataset.imp, true);
  });

  ["calc-nro-comp", "calc-fecha-comp", "calc-periodo-fiscal", "calc-codigo-cliente", "calc-agente-nombre", "calc-agente-rif", "calc-benef-rif", "calc-total-pdf-bs"].forEach((id) => {
    $(id)?.addEventListener("input", () => ejecutarAuditoriaYCalculosCalc());
  });

  $("sf-val-concepto")?.addEventListener("input", () => {
    calcState.conceptoEditadoManual = Boolean(($("sf-val-concepto")?.value || "").trim());
  });

  $("btn-calc-add-factura")?.addEventListener("click", () => {
    calcState.docs.push(crearFilaDocCalc({ tipo_doc: "FACTURA" }));
    renderTablaDocsCalc();
    ejecutarAuditoriaYCalculosCalc();
  });

  $("btn-calc-add-nc")?.addEventListener("click", () => {
    const primeraFac = calcState.docs.find((d) => d.tipo_doc === "FACTURA" && d.numero_factura)?.numero_factura || "";
    calcState.docs.push(crearFilaDocCalc({ tipo_doc: "NC", numero_factura: primeraFac }));
    sincronizarFechasYTasasNotasCredito(false);
    renderTablaDocsCalc();
    ejecutarAuditoriaYCalculosCalc();
  });

  // Edición en vivo en la tabla sin perder foco del cursor
  $("calc-tbody-docs")?.addEventListener("input", (e) => {
    const inp = e.target;
    const field = inp?.dataset?.calcField;
    if (!field || field === "tipo_doc") return;
    const tr = inp.closest("tr[data-doc-id]");
    if (!tr) return;
    const doc = calcState.docs.find((x) => x.id === Number(tr.dataset.docId));
    if (!doc) return;

    if (field === "numero_factura") {
      doc.numero_factura = inp.value.trim();
      // En modo manual: si escribe el N° de factura y aún no puso fecha, autocompletar fecha y cliente desde cartera
      const fc = buscarFacturaEnCarteraCalc(doc.numero_factura);
      if (fc && !doc.fecha_emision && fc.fecha_emision && doc.tipo_doc === "FACTURA") {
        doc.fecha_emision = fc.fecha_emision;
        const fInput = tr.querySelector('input[data-calc-field="fecha_emision"]');
        if (fInput) fInput.value = fc.fecha_emision;
        if (!doc.tasa_manual) {
          const info = buscarTasaBcvPorFecha(doc.fecha_emision);
          doc.tasa_bcv = info.tasa;
          doc.tasa_exacta = info.exacta;
          doc.fecha_tasa_usada = info.fechaTasa;
          const tInput = tr.querySelector('input[data-calc-field="tasa_bcv"]');
          if (tInput) tInput.value = info.tasa > 0 ? fmtDot4(info.tasa) : "";
        }
      }
      sincronizarFechasYTasasNotasCredito(true);
    } else if (field === "numero_nc") {
      doc.numero_nc = inp.value.trim();
    } else if (field === "fecha_emision") {
      doc.fecha_emision = inp.value;
      if (doc.tipo_doc === "NC") {
        doc.fecha_manual_factura = Boolean(inp.value);
        doc.fecha_heredada_factura = Boolean(inp.value);
        doc.origen_fecha_nc = inp.value ? "Manual (Factura)" : "";
      } else {
        doc.fecha_doc_original = inp.value;
      }
      doc.tasa_manual = false;
      const info = buscarTasaBcvPorFecha(doc.fecha_emision);
      doc.tasa_bcv = info.tasa;
      doc.tasa_exacta = info.exacta;
      doc.fecha_tasa_usada = info.fechaTasa;
      const tInput = tr.querySelector('input[data-calc-field="tasa_bcv"]');
      if (tInput) tInput.value = info.tasa > 0 ? fmtDot4(info.tasa) : "";
      sincronizarFechasYTasasNotasCredito(true);
    } else if (field === "tasa_bcv") {
      doc.tasa_bcv = Math.abs(parseMontoFlex(inp.value));
      doc.tasa_manual = inp.value.trim() !== "";
      sincronizarFechasYTasasNotasCredito(true);
    } else if (field === "base_bs") {
      doc.base_bs = Math.abs(parseMontoFlex(inp.value));
    } else if (field === "porcentaje") {
      doc.porcentaje = Math.abs(parseMontoFlex(inp.value));
    } else if (field === "retenido_bs") {
      doc.retenido_bs = Math.abs(parseMontoFlex(inp.value));
    }
    ejecutarAuditoriaYCalculosCalc();
  });

  $("calc-tbody-docs")?.addEventListener("change", (e) => {
    const el = e.target;
    if (el?.dataset?.calcField === "tipo_doc") {
      const tr = el.closest("tr[data-doc-id]");
      const doc = calcState.docs.find((x) => x.id === Number(tr?.dataset?.docId));
      if (doc) {
        doc.tipo_doc = el.value === "NC" ? "NC" : "FACTURA";
        sincronizarFechasYTasasNotasCredito(false);
        renderTablaDocsCalc();
        ejecutarAuditoriaYCalculosCalc();
      }
    }
  });

  $("calc-tbody-docs")?.addEventListener("click", (e) => {
    const btnDel = e.target.closest("[data-calc-del]");
    if (btnDel) {
      const id = Number(btnDel.dataset.calcDel);
      calcState.docs = calcState.docs.filter((x) => x.id !== id);
      if (calcState.docs.length === 0) calcState.docs.push(crearFilaDocCalc({ tipo_doc: "FACTURA" }));
      renderTablaDocsCalc();
      ejecutarAuditoriaYCalculosCalc();
      return;
    }
    const btnEq = e.target.closest("[data-calc-autoret]");
    if (btnEq) {
      const id = Number(btnEq.dataset.calcAutoret);
      const doc = calcState.docs.find((x) => x.id === id);
      if (doc) {
        if (!(doc.base_bs > 0)) {
          aviso("Ingresa primero la Base Imponible (Bs.) para calcular la retención");
          return;
        }
        doc.retenido_bs = calcularRetenidoTeoricoBs(doc, calcState.tipoImpuesto);
        renderTablaDocsCalc();
        ejecutarAuditoriaYCalculosCalc();
      }
      return;
    }
    const pillUsd = e.target.closest("[data-role='usd-pill']");
    if (pillUsd) {
      copiarTextoSoftland(pillUsd.dataset.copyRaw, pillUsd);
    }
  });

  $("calc-sello-estado")?.addEventListener("change", (e) => {
    calcState.selloEstado = e.target.value || "pendiente";
    calcState.selloDetalle = calcState.selloEstado === "con_sello"
      ? "Confirmado manualmente: con sello visible."
      : calcState.selloEstado === "sin_sello"
        ? "Marcado manualmente: sin sello (no procede)."
        : "";
    actualizarUiSelloCalc();
    ejecutarAuditoriaYCalculosCalc();
  });

  // Botón de auto-corrección de fecha o verificación de sello desde auditoría
  $("calc-audit-lista")?.addEventListener("click", (e) => {
    const btnJumpAdj = e.target.closest("[data-jump-mail-adj]");
    if (btnJumpAdj) {
      if (mailState.activoIdx >= 0) {
        abrirCorreoEnCalculadora(mailState.activoIdx, Number(btnJumpAdj.dataset.jumpMailAdj));
      }
      return;
    }
    const btnReleerIa = e.target.closest("[data-audit-releer-ia]");
    if (btnReleerIa) {
      $("btn-calc-reanalizar-ia")?.click();
      return;
    }
    const btnBd = e.target.closest("[data-buscar-fact-bd]");
    if (btnBd) {
      const nFact = btnBd.dataset.buscarFactBd;
      const kF = normNumDocCalc(nFact);
      aviso(`Buscando fecha real de factura ${nFact} en Histórico, Supabase, Gmail y Puente Local...`);
      archState.buscandoBdSet.delete(kF);
      archState.buscandoAgotadoSet.delete(kF);
      buscarFacturaEnHistoricoBdCalc(nFact).then((fHallada) => {
        if (fHallada) aviso(`✓ Factura ${nFact} encontrada: fecha ${fecha(fHallada)}`);
        else aviso(`No se halló la factura ${nFact} en las fuentes consultadas (¿Puente Local Softland encendido?).`);
      });
      return;
    }
    const btnSello = e.target.closest("[data-set-sello]");
    if (btnSello) {
      calcState.selloEstado = btnSello.dataset.setSello || "pendiente";
      calcState.selloDetalle = calcState.selloEstado === "con_sello"
        ? "Confirmado manualmente: con sello visible."
        : "Marcado manualmente: sin sello (no procede).";
      actualizarUiSelloCalc();
      ejecutarAuditoriaYCalculosCalc();
      return;
    }
    const btnFixNum = e.target.closest("[data-fix-numfact-id]");
    if (btnFixNum) {
      const id = Number(btnFixNum.dataset.fixNumfactId);
      const nuevoNum = btnFixNum.dataset.fixNumfact;
      const doc = calcState.docs.find((x) => x.id === id);
      if (doc && nuevoNum) {
        doc.numero_factura = nuevoNum;
        sincronizarFechasYTasasNotasCredito(false);
        renderTablaDocsCalc();
        ejecutarAuditoriaYCalculosCalc();
        aviso(`Factura corregida a ${nuevoNum}`);
      }
      return;
    }
    const btnFix = e.target.closest("[data-fix-fecha-id]");
    if (!btnFix) return;
    const id = Number(btnFix.dataset.fixFechaId);
    const nuevaFecha = btnFix.dataset.fixFecha;
    const doc = calcState.docs.find((x) => x.id === id);
    if (doc && nuevaFecha) {
      doc.fecha_emision = nuevaFecha;
      doc.tasa_manual = false;
      const info = buscarTasaBcvPorFecha(nuevaFecha);
      doc.tasa_bcv = info.tasa;
      doc.tasa_exacta = info.exacta;
      doc.fecha_tasa_usada = info.fechaTasa;
      sincronizarFechasYTasasNotasCredito(false);
      renderTablaDocsCalc();
      ejecutarAuditoriaYCalculosCalc();
      aviso(`Fecha actualizada a ${fecha(nuevaFecha)} (Tasa BCV: ${fmtDot4(info.tasa)})`);
    }
  });

  // Botones de copiado de las tarjetas Softland y lista de Aplicación
  $("tab-calculadora")?.addEventListener("click", (e) => {
    const btnTile = e.target.closest("[data-sf-copy]");
    if (btnTile) {
      const el = $(btnTile.dataset.sfCopy);
      if (el) copiarTextoSoftland(el.textContent, btnTile);
      return;
    }
    const btnInp = e.target.closest("[data-sf-copy-input]");
    if (btnInp) {
      const inp = $(btnInp.dataset.sfCopyInput);
      if (inp) copiarTextoSoftland(inp.value, btnInp);
      return;
    }
    const btnTxt = e.target.closest("[data-copy-text]");
    if (btnTxt) {
      copiarTextoSoftland(btnTxt.dataset.copyText, btnTxt);
      return;
    }
  });

  $("calc-pdf-comp-pills")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-pdf-comp-idx]");
    if (!btn) return;
    seleccionarPdfComprobante(Number(btn.dataset.pdfCompIdx));
  });

  $("calc-aplicacion-lista")?.addEventListener("change", (e) => {
    const chk = e.target.closest("[data-apli-check]");
    if (!chk) return;
    const num = chk.dataset.apliCheck;
    if (chk.checked) calcState.aplicadasCheck.add(num);
    else calcState.aplicadasCheck.delete(num);
    chk.closest(".calc-apli-row")?.classList.toggle("aplicada", chk.checked);
  });

  // =========================================================================
  // BANDEJA DE CORREO (retenciones@beval.biz) + RESPUESTA CON NOTAS RÁPIDAS
  // =========================================================================
  const STORAGE_KEY_MAIL_URL = "beval_calc_mail_webapp_url_v1";
  const STORAGE_KEY_MAIL_TOKEN = "beval_calc_mail_token_v1";
  const STORAGE_KEY_MAIL_NOTAS = "beval_calc_mail_notas_rapidas_v1";
  const STORAGE_KEY_MAIL_DESCARTADOS = "beval_calc_mail_descartados_v1";
  const STORAGE_KEY_MAIL_DESCARTADOS_PAG = "beval_calc_mail_descartados_pag_v1";
  const SESSION_KEY_MAIL_SLOTS_PARCIAL = "beval_calc_mail_slots_parcial_v1";
  const SESSION_KEY_MAIL_RESPONDIDOS = "beval_calc_mail_respondidos_v1";

  const NOTAS_RAPIDAS_DEFAULT = {
    aprobado: [
      { id: "def-ok-1", texto: "Le confirmamos que hemos recibido y procesado correctamente su comprobante de retención.", fija: true },
      { id: "def-ok-2", texto: "Buen día, comprobante recibido, verificado y aplicado en sistema. Saludos.", fija: true },
      { id: "def-ok-3", texto: "Le confirmamos que su comprobante (con Nota de Crédito aplicada) fue procesado correctamente.", fija: true },
    ],
    rechazado: [
      { id: "def-rej-1", texto: "Buen día, el comprobante de retención no posee sello húmedo o digital del agente de retención. Por favor reenviar debidamente sellado para poder procesarlo.", fija: true },
      { id: "def-rej-2", texto: "Buen día, el N° de comprobante excede los 14 dígitos permitidos por el SENIAT. Por favor emitir y enviar el comprobante corregido.", fija: true },
      { id: "def-rej-3", texto: "Buen día, existe una discrepancia en el cálculo de la retención (Base Imponible × % no coincide con el monto retenido). Por favor verificar y reenviar corregido.", fija: true },
      { id: "def-rej-4", texto: "Buen día, la fecha de emisión del comprobante no coincide con el período fiscal o la fecha de la factura. Por favor corregir y reenviar.", fija: true },
      { id: "def-rej-5", texto: "Buen día, la Nota de Crédito no indica la factura afectada o no coincide con nuestros registros. Por favor aclarar y reenviar.", fija: true },
      { id: "def-rej-6", texto: "Buen día, la imagen del comprobante no es legible. Por favor reenviar en PDF original o foto más nítida.", fija: true },
    ],
    descartado: [
      { id: "def-desc-1", texto: "Imagen o captura que no corresponde a un comprobante de retención (anexo informativo / soporte).", fija: true },
      { id: "def-desc-2", texto: "Comprobante duplicado o ya procesado previamente.", fija: true },
      { id: "def-desc-3", texto: "Logo, firma o imagen decorativa adjunta en el correo.", fija: true },
    ],
  };

  const mailState = {
    cuenta: "retenciones@beval.biz",
    filtro: "recibidos",
    busqueda: "",
    items: [],
    descartados: new Set(),
    descartadosPagina: new Set(),
    activoIdx: -1,
    activoAdjIdx: 0,
    cargando: false,
    _reqSeq: 0,
    modalModo: "aprobado", // "aprobado" | "rechazado" | "descartado"
  };

  function cargarDescartadosMail() {
    try {
      const arr = JSON.parse(localStorage.getItem(STORAGE_KEY_MAIL_DESCARTADOS) || "[]");
      mailState.descartados = new Set(Array.isArray(arr) ? arr : []);
    } catch {
      mailState.descartados = new Set();
    }
    try {
      const arrPag = JSON.parse(localStorage.getItem(STORAGE_KEY_MAIL_DESCARTADOS_PAG) || "[]");
      mailState.descartadosPagina = new Set(Array.isArray(arrPag) ? arrPag : []);
    } catch {
      mailState.descartadosPagina = new Set();
    }
  }
  cargarDescartadosMail();

  function guardarDescartadosMail() {
    try {
      localStorage.setItem(STORAGE_KEY_MAIL_DESCARTADOS, JSON.stringify([...mailState.descartados]));
    } catch {}
  }

  function guardarDescartadosPaginaMail() {
    try {
      localStorage.setItem(STORAGE_KEY_MAIL_DESCARTADOS_PAG, JSON.stringify([...mailState.descartadosPagina]));
    } catch {}
  }

  function guardarProgresoSlotsSesion(threadId, resultadosSlots) {
    if (!threadId) return;
    try {
      const map = JSON.parse(sessionStorage.getItem(SESSION_KEY_MAIL_SLOTS_PARCIAL) || "{}");
      if (!resultadosSlots || Object.keys(resultadosSlots).length === 0) {
        delete map[threadId];
      } else {
        const serializable = {};
        for (const [k, r] of Object.entries(resultadosSlots)) {
          if (!r) continue;
          serializable[k] = {
            slotKey: r.slotKey,
            adjIdx: r.adjIdx,
            compIdx: r.compIdx,
            nombreArchivo: r.nombreArchivo,
            modo: r.modo,
            mensaje: r.mensaje,
            datos: r.datos,
            snap: r.snap,
            uiState: r.uiState,
            _yaArchivado: Boolean(r._yaArchivado),
          };
        }
        map[threadId] = serializable;
      }
      sessionStorage.setItem(SESSION_KEY_MAIL_SLOTS_PARCIAL, JSON.stringify(map));
    } catch {}
  }

  function registrarRespondidoSesion(threadId, estadoFinal) {
    if (!threadId) return;
    try {
      const map = JSON.parse(sessionStorage.getItem(SESSION_KEY_MAIL_RESPONDIDOS) || "{}");
      map[threadId] = { estado: estadoFinal, ts: Date.now() };
      sessionStorage.setItem(SESSION_KEY_MAIL_RESPONDIDOS, JSON.stringify(map));
    } catch {}
  }

  function obtenerRespondidoSesion(threadId) {
    if (!threadId) return null;
    try {
      const map = JSON.parse(sessionStorage.getItem(SESSION_KEY_MAIL_RESPONDIDOS) || "{}");
      return map[threadId] || null;
    } catch {
      return null;
    }
  }

  function cargarProgresoSlotsSesion(threadId) {
    if (!threadId) return null;
    try {
      const map = JSON.parse(sessionStorage.getItem(SESSION_KEY_MAIL_SLOTS_PARCIAL) || "{}");
      return map[threadId] || null;
    } catch {
      return null;
    }
  }

  function descartarCorreoSinResponder(idx) {
    const item = mailState.items[idx];
    if (!item) return;
    mailState.descartados.add(item.threadId);
    guardarDescartadosMail();
    const eraActivo = idx === mailState.activoIdx;
    if ($("chk-calc-auto-archivar")?.checked) {
      archivarCorreoDescartado(item, eraActivo).catch((e) => console.warn("Archivar descartado:", e));
    }
    if (eraActivo) {
      const sig = mailState.items.findIndex((x, i) => i > idx && !mailState.descartados.has(x.threadId) && (x.adjuntos || []).length > 0);
      if (sig >= 0) {
        abrirCorreoEnCalculadora(sig, 0);
      } else {
        mailState.activoIdx = -1;
        renderBarraCorreoActivo();
      }
    }
    actualizarBadgeCorreoCalc();
    renderListaCorreosCalc();
    aviso(`Correo eliminado de Recibidos (sin responder): ${item.subject}`);
  }

  function restaurarCorreoDescartado(threadId) {
    if (!threadId) return;
    mailState.descartados.delete(threadId);
    guardarDescartadosMail();
    actualizarBadgeCorreoCalc();
    renderListaCorreosCalc();
    aviso("Correo restaurado a Recibidos");
  }

  function obtenerMailConfig() {
    try {
      return {
        url: (localStorage.getItem(STORAGE_KEY_MAIL_URL) || C.MAIL_WEBAPP_URL || "").trim(),
        token: (localStorage.getItem(STORAGE_KEY_MAIL_TOKEN) || "").trim(),
      };
    } catch {
      return { url: (C.MAIL_WEBAPP_URL || "").trim(), token: "" };
    }
  }

  function cargarNotasRapidasMail() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_MAIL_NOTAS);
      const custom = raw ? JSON.parse(raw) : { aprobado: [], rechazado: [], descartado: [] };
      return {
        aprobado: [...NOTAS_RAPIDAS_DEFAULT.aprobado, ...(Array.isArray(custom.aprobado) ? custom.aprobado : [])],
        rechazado: [...NOTAS_RAPIDAS_DEFAULT.rechazado, ...(Array.isArray(custom.rechazado) ? custom.rechazado : [])],
        descartado: [...NOTAS_RAPIDAS_DEFAULT.descartado, ...(Array.isArray(custom.descartado) ? custom.descartado : [])],
        _custom: {
          aprobado: Array.isArray(custom.aprobado) ? custom.aprobado : [],
          rechazado: Array.isArray(custom.rechazado) ? custom.rechazado : [],
          descartado: Array.isArray(custom.descartado) ? custom.descartado : [],
        },
      };
    } catch {
      return {
        aprobado: [...NOTAS_RAPIDAS_DEFAULT.aprobado],
        rechazado: [...NOTAS_RAPIDAS_DEFAULT.rechazado],
        descartado: [...NOTAS_RAPIDAS_DEFAULT.descartado],
        _custom: { aprobado: [], rechazado: [], descartado: [] },
      };
    }
  }

  function guardarNotasRapidasCustom(customObj) {
    try {
      localStorage.setItem(STORAGE_KEY_MAIL_NOTAS, JSON.stringify(customObj));
    } catch {}
  }

  const ETIQUETAS_GMAIL_FINALIZADAS = new Set([
    "RETENCIÓN/Aprobada",
    "RETENCIÓN/Rechazado",
    "RETENCIÓN/Rechazada",
    "RETENCIÓN/Mixto",
  ]);

  function tieneAprobacionAuditadaCalc(item) {
    if (!item || item.reenvioConAdjunto) return false;
    const lbls = Array.isArray(item.labels) ? item.labels : [];
    const cAp = item._conteoRes?.aprobados || 0;
    if (cAp > 0) return true;
    const respSes = obtenerRespondidoSesion(item.threadId);
    if (respSes && (respSes.estado === "aprobado" || respSes.estado === "mixto")) return true;
    if (lbls.includes("RETENCIÓN/Aprobada")) return true;
    if (Boolean(item.tieneRespuestaPropia) && !lbls.includes("RETENCIÓN/Rechazado") && !lbls.includes("RETENCIÓN/Rechazada")) return true;
    // Un script externo de Beval etiqueta correos entrantes RET... con RETENCIÓN/Procesado
    // dejándolos NO LEÍDOS; solo cuenta como procesado si ya fue leído o aprobado en el Portal.
    if (!item.isUnread && (lbls.includes("RETENCIÓN/Procesado") || item.estado === "aprobado")) return true;
    return false;
  }

  function esCorreoYaProcesadoCalc(item) {
    if (!item) return false;
    if (item.reenvioConAdjunto) return false; // Trae nuevo adjunto enviado después de nuestra última respuesta
    if (mailState.descartadosPagina.has(item.threadId)) return true;
    if (obtenerRespondidoSesion(item.threadId)) return true;
    if (Boolean(item.tieneRespuestaPropia)) return true;
    const lbls = Array.isArray(item.labels) ? item.labels : [];
    if (lbls.some((l) => ETIQUETAS_GMAIL_FINALIZADAS.has(l))) return true;
    if (["rechazado", "mixto", "descartado"].includes(item.estado)) return true;
    if (tieneAprobacionAuditadaCalc(item)) return true;
    if ((item._conteoRes?.aprobados || 0) > 0 || (item._conteoRes?.rechazados || 0) > 0) return true;
    return false;
  }

  function avanzarSiguienteCorreoOCerrar(idxActual) {
    const esCandidatoPend = (x) => (
      x
      && !mailState.descartados.has(x.threadId)
      && !esCorreoYaProcesadoCalc(x)
      && (x.adjuntos || []).length > 0
      && (mailState.filtro === "recibidos" ? Boolean(x.isUnread) : true)
    );
    let sig = mailState.items.findIndex((x, i) => i > idxActual && esCandidatoPend(x));
    if (sig < 0) {
      sig = mailState.items.findIndex((x, i) => i < idxActual && esCandidatoPend(x));
    }
    if (sig >= 0 && sig !== idxActual) {
      abrirCorreoEnCalculadora(sig, 0, 0);
    } else {
      mailState.activoIdx = -1;
      mailState.activoAdjIdx = 0;
      limpiarModuloCalculadora();
      renderBarraCorreoActivo();
      renderListaCorreosCalc();
      actualizarBadgeCorreoCalc();
    }
  }

  function actualizarBadgeCorreoCalc() {
    const cfg = obtenerMailConfig();
    const dot = $("calc-mail-dot");
    const txt = $("calc-mail-txt");
    const conectado = Boolean(cfg.url && cfg.token);
    if (dot) dot.className = conectado ? "calc-dot ok" : "calc-dot";
    if (txt) {
      if (!conectado) {
        txt.textContent = "✉ Bandeja Correo";
      } else if (mailState.cargando) {
        txt.textContent = "✉ Cargando...";
      } else {
        const visibles = mailState.items.filter((x) => {
          if (mailState.descartados.has(x.threadId)) return false;
          if (!x.adjuntos || x.adjuntos.length === 0) return false;
          if (mailState.filtro === "recibidos" && (!x.isUnread || esCorreoYaProcesadoCalc(x))) return false;
          return true;
        }).length;
        txt.textContent = mailState.items.length > 0
          ? `✉ Bandeja (${visibles})`
          : `✉ Bandeja Correo`;
      }
    }
    if ($("calc-mail-url") && document.activeElement !== $("calc-mail-url")) $("calc-mail-url").value = cfg.url;
    if ($("calc-mail-token") && document.activeElement !== $("calc-mail-token")) $("calc-mail-token").value = cfg.token;
    if ($("calc-mail-cuenta-lbl")) $("calc-mail-cuenta-lbl").textContent = mailState.cuenta;
  }

  async function mailFetchApi(payload) {
    const cfg = obtenerMailConfig();
    const url = (payload._overrideUrl || cfg.url || "").trim();
    const token = (payload._overrideToken || cfg.token || "").trim();
    if (!url || !token) {
      throw new Error("Configura primero la URL del puente Apps Script y el Token secreto.");
    }
    const bodyObj = { ...payload, token };
    delete bodyObj._overrideUrl;
    delete bodyObj._overrideToken;

    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      redirect: "follow",
      body: JSON.stringify(bodyObj),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (!data || data.ok === false) {
      const errApi = new Error(data?.error || "Respuesta inválida del puente de correo.");
      errApi.requierePermisoDrive = Boolean(data?.requierePermisoDrive);
      errApi.urlOriginal = data?.urlOriginal || "";
      throw errApi;
    }
    return data;
  }

  function dividirDireccionesCorreoUi(raw) {
    const s = String(raw || "").trim();
    if (!s) return [];
    const partes = [];
    let actual = "";
    let enComillas = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s.charAt(i);
      if (ch === '"' && (i === 0 || s.charAt(i - 1) !== "\\")) {
        enComillas = !enComillas;
        actual += ch;
      } else if ((ch === "," || ch === ";") && !enComillas) {
        if (actual.trim()) partes.push(actual.trim());
        actual = "";
      } else {
        actual += ch;
      }
    }
    if (actual.trim()) partes.push(actual.trim());
    return partes;
  }

  function extraerEmailSimpleUi(tok) {
    const s = String(tok || "").trim();
    const m = s.match(/<([^<>@\s]+@[^<>@\s]+)>/);
    if (m && m[1]) return m[1].trim().toLowerCase();
    const m2 = s.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
    return m2 && m2[1] ? m2[1].trim().toLowerCase() : "";
  }

  function obtenerCopiadosCorreoLista(item) {
    if (!item) return [];
    if (Array.isArray(item.copiados) && item.copiados.length > 0) {
      return item.copiados;
    }
    const propio = String(mailState.cuenta || "retenciones@beval.biz").trim().toLowerCase();
    const remEmail = extraerEmailSimpleUi(item.from || "");
    const vistos = new Set([propio, remEmail].filter(Boolean));
    const res = [];
    for (const campo of [item.to || "", item.cc || ""]) {
      for (const tok of dividirDireccionesCorreoUi(campo)) {
        const em = extraerEmailSimpleUi(tok);
        if (!em || vistos.has(em)) continue;
        vistos.add(em);
        res.push(tok);
      }
    }
    return res;
  }

  function fmtFechaCorreoCorta(isoStr) {
    if (!isoStr) return "";
    try {
      const d = new Date(isoStr);
      if (isNaN(d.getTime())) return isoStr;
      return d.toLocaleString("es-VE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
    } catch {
      return isoStr;
    }
  }

  function renderListaCorreosCalc() {
    const cont = $("calc-mail-lista");
    const cnt = $("calc-mail-conteo");
    if (!cont) return;

    const q = normalizarTexto(mailState.busqueda || "").toLowerCase();
    const verDescartados = mailState.filtro === "descartados";
    const filtrados = mailState.items
      .map((item, origIdx) => ({ item, origIdx }))
      .filter(({ item }) => {
        const estaDesc = mailState.descartados.has(item.threadId);
        if (verDescartados) {
          if (!estaDesc) return false;
        } else {
          if (estaDesc) return false;
          if (!item.adjuntos || item.adjuntos.length === 0) return false;
          if (mailState.filtro === "recibidos" && (!item.isUnread || esCorreoYaProcesadoCalc(item))) return false;
        }
        if (!q) return true;
        const blob = normalizarTexto(`${item.from} ${item.subject} ${item.snippet} ${(item.adjuntos || []).map((a) => a.name).join(" ")}`).toLowerCase();
        return blob.includes(q);
      });

    if (cnt) cnt.textContent = `${filtrados.length} correo${filtrados.length === 1 ? "" : "s"}`;

    if (mailState.cargando) {
      cont.innerHTML = `<div class="calc-mail-vacio">Consultando bandeja de <b>${esc(mailState.cuenta)}</b>...</div>`;
      return;
    }

    const avisoVersionHtml = (!verDescartados && mailState.bridgeVersion && mailState.bridgeVersion < "1.6.0")
      ? `<div class="calc-ia-msg" style="margin-bottom:8px;background:#fffbeb;border:1px solid #f59e0b;color:#78350f;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:8px 12px;border-radius:10px;font-size:12px;">
          <span>⚠️ <b>Falta actualizar el puente en Google Apps Script</b> (actual: v${esc(mailState.bridgeVersion)} &rarr; requerida: v1.6.0) para activar <b>Responder a todos los copiados</b> y colores en Gmail.</span>
          <span style="display:inline-flex;gap:6px;align-items:center;">
            <button type="button" class="btn btn-sm" data-mail-copy-gs="1">📋 1. Copiar Script</button>
            <a class="btn btn-sm primario" href="https://script.google.com/u/1/home/projects/1m38w4aPFnj2kobdZ-VSZRLMBcEfjpAdsNGnoM28WeT6EbJeqLPiwta9-/edit" target="_blank" rel="noopener" style="text-decoration:none;">2. Abrir Apps Script &rarr; Nueva versión</a>
          </span>
        </div>`
      : "";

    if (filtrados.length === 0) {
      cont.innerHTML = `${avisoVersionHtml}<div class="calc-mail-vacio">No hay correos en <b>${verDescartados ? "Eliminados" : "Recibidos"}</b>${q ? ` para "${esc(mailState.busqueda)}"` : ""}.</div>`;
      return;
    }

    cont.innerHTML = avisoVersionHtml + filtrados.map(({ item, origIdx }) => {
      const activo = origIdx === mailState.activoIdx;
      const nAdj = (item.adjuntos || []).length;
      const copiados = obtenerCopiadosCorreoLista(item);
      const badgeCopiados = copiados.length > 0
        ? `<span class="calc-mail-badge" title="${esc(`Responder a todos incluye: ${copiados.join(", ")}`)}">👥 +${copiados.length} CC</span>`
        : "";
      const lbls = item.labels || [];
      const cAp = item._conteoRes?.aprobados || 0;
      const cRe = item._conteoRes?.rechazados || 0;
      const tieneLblAprob = tieneAprobacionAuditadaCalc(item);
      const tieneLblRech = lbls.includes("RETENCIÓN/Rechazado") || lbls.includes("RETENCIÓN/Rechazada");
      const esMixto = !item.reenvioConAdjunto && (item.estado === "mixto" || (cAp > 0 && cRe > 0) || (tieneLblAprob && (tieneLblRech || lbls.includes("RETENCIÓN/Mixto"))));
      const esAprob = !item.reenvioConAdjunto && ((cAp > 0 && cRe === 0) || (tieneLblAprob && !tieneLblRech));
      const esRech = !item.reenvioConAdjunto && (item.estado === "rechazado" || (cRe > 0 && cAp === 0) || tieneLblRech);
      let badgesEstadoHtml = "";
      if (item.reenvioConAdjunto) {
        badgesEstadoHtml = `<span class="calc-mail-badge pendiente">↻ Nuevo adjunto</span>`;
      } else if (esMixto) {
        badgesEstadoHtml = `<span class="calc-mail-badge procesado">✓ ${cAp ? `${cAp} ` : ""}Procesado</span><span class="calc-mail-badge rechazado">✕ ${cRe ? `${cRe} ` : ""}Rechazado</span>`;
      } else if (esAprob) {
        badgesEstadoHtml = `<span class="calc-mail-badge procesado">✓ ${cAp > 1 ? `${cAp} Procesados` : "Procesado"}</span>`;
      } else if (esRech) {
        badgesEstadoHtml = `<span class="calc-mail-badge rechazado">✕ ${cRe > 1 ? `${cRe} Rechazados` : "Rechazado"}</span>`;
      } else if (item.estado === "descartado" || mailState.descartadosPagina.has(item.threadId)) {
        badgesEstadoHtml = `<span class="calc-mail-badge descartado">⊘ Descartado (Sin enviar)</span>`;
      } else {
        badgesEstadoHtml = `<span class="calc-mail-badge pendiente">${item.isUnread ? "⏳ Pendiente" : "Sin procesar"}</span>`;
      }
      const esDescPag = !verDescartados && (item.estado === "descartado" || mailState.descartadosPagina.has(item.threadId));
      const btnReabrirDesc = esDescPag
        ? `<button type="button" class="btn btn-sm" data-mail-reabrir-desc="${esc(item.threadId)}" title="Quitar marca de descartado y volver a mostrar en Recibidos">↺ Reabrir</button>`
        : "";
      const btnAccion = verDescartados
        ? `<button type="button" class="btn btn-sm" data-mail-restaurar="${esc(item.threadId)}" title="Volver a mostrar en Recibidos">Restaurar</button>`
        : `${btnReabrirDesc}<button type="button" class="btn btn-sm" data-mail-descartar-idx="${origIdx}" title="Eliminar/ocultar este correo de Recibidos sin responder">🗑 Eliminar</button>`;
      return `<div class="calc-mail-item ${activo ? "activo" : ""}" data-mail-idx="${origIdx}">
        <div class="calc-mail-item-main">
          <div class="calc-mail-item-top">
            <span class="calc-mail-item-from">${esc(item.from || "Remitente")}</span>
            <span class="calc-mail-item-date">${esc(fmtFechaCorreoCorta(item.date))}</span>
          </div>
          <div class="calc-mail-item-subj">${esc(item.subject || "(Sin asunto)")}</div>
          <div class="calc-mail-item-snip">${esc(item.snippet || "")}</div>
        </div>
        <div class="calc-mail-item-der">
          ${badgeCopiados}
          <span class="calc-mail-badge">📎 ${nAdj} adj.</span>
          ${badgesEstadoHtml}
          ${btnAccion}
        </div>
      </div>`;
    }).join("");
  }

  function claveSlotCorreo(adjIdx, compIdx = 0) {
    return `${adjIdx}:${compIdx}`;
  }

  function obtenerSlotsCorreo(item) {
    const adjs = item?.adjuntos || [];
    const resSlots = item?._resultadosSlots || {};
    const slots = [];
    const esItemActivo = mailState.items?.[mailState.activoIdx] === item;
    for (let aIdx = 0; aIdx < adjs.length; aIdx++) {
      let comps = item?._pdfCompsPorAdj?.[aIdx];
      if (
        esItemActivo &&
        mailState.activoAdjIdx === aIdx &&
        calcState.ultimoArchivo &&
        item?._cacheFiles?.[aIdx] === calcState.ultimoArchivo &&
        Array.isArray(calcState.pdfComprobantes) &&
        calcState.pdfComprobantes.length > 0
      ) {
        comps = calcState.pdfComprobantes;
        if (!item._pdfCompsPorAdj) item._pdfCompsPorAdj = {};
        item._pdfCompsPorAdj[aIdx] = comps;
      }
      const listaComps = Array.isArray(comps) && comps.length > 0 ? comps : [null];
      for (let cIdx = 0; cIdx < listaComps.length; cIdx++) {
        const sk = claveSlotCorreo(aIdx, cIdx);
        slots.push({
          slotKey: sk,
          adjIdx: aIdx,
          compIdx: cIdx,
          totalCompsAdj: listaComps.length,
          adjName: adjs[aIdx]?.name || `Adjunto_${aIdx + 1}`,
          compPrevia: listaComps[cIdx],
          res: resSlots[sk] || null,
        });
      }
    }
    return slots;
  }

  function obtenerSlotsPendientesEnCorreo(item, curAdjIdx = 0, curCompIdx = 0) {
    const slots = obtenerSlotsCorreo(item);
    const mismosDespues = [];
    const mismosAntes = [];
    const otrosAdj = [];
    for (const s of slots) {
      if (s.adjIdx === curAdjIdx && s.compIdx === curCompIdx) continue;
      if (s.res) continue;
      if (s.adjIdx === curAdjIdx) {
        if (s.compIdx > curCompIdx) mismosDespues.push(s);
        else mismosAntes.push(s);
      } else {
        otrosAdj.push(s);
      }
    }
    return [...mismosDespues, ...mismosAntes, ...otrosAdj];
  }

  function renderBarraCorreoActivo() {
    const bar = $("calc-mail-activo-bar");
    if (!bar) return;
    const item = mailState.items[mailState.activoIdx];
    if (!item) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    const adjs = item.adjuntos || [];
    const slots = obtenerSlotsCorreo(item);
    const revCnt = slots.filter((s) => Boolean(s.res)).length;
    const curAdjIdx = mailState.activoAdjIdx || 0;
    const curCompIdx = calcState.pdfCompIdx || 0;
    const nCompsActual = Math.max(1, (calcState.pdfComprobantes || []).length);

    if ($("calc-mail-activo-idx")) {
      const partesExtra = [];
      if (adjs.length > 1) partesExtra.push(`Adj. ${curAdjIdx + 1}/${adjs.length}`);
      if (nCompsActual > 1) partesExtra.push(`Comp. ${curCompIdx + 1}/${nCompsActual}`);
      if (slots.length > 1) partesExtra.push(`(${revCnt}/${slots.length} rev.)`);
      const extraTxt = partesExtra.length > 0 ? ` · ${partesExtra.join(" · ")}` : "";
      $("calc-mail-activo-idx").textContent = `Correo ${mailState.activoIdx + 1} / ${mailState.items.length}${extraTxt}`;
    }
    if ($("calc-mail-activo-asunto")) $("calc-mail-activo-asunto").textContent = item.subject || "(Sin asunto)";
    if ($("calc-mail-activo-meta")) {
      $("calc-mail-activo-meta").textContent = `De: ${item.from || "—"} · ${fmtFechaCorreoCorta(item.date)}`;
    }
    if ($("btn-mail-ant")) $("btn-mail-ant").disabled = mailState.activoIdx <= 0;
    if ($("btn-mail-sig")) $("btn-mail-sig").disabled = mailState.activoIdx >= mailState.items.length - 1;

    const btnEnvParcial = $("btn-mail-enviar-parcial");
    if (btnEnvParcial) {
      const validosGuardados = slots.filter((s) => s.res && s.res.modo !== "descartado");
      const hayPend = validosGuardados.length > 0 && !["aprobado", "rechazado", "mixto"].includes(item.estado);
      btnEnvParcial.hidden = !hayPend;
      if (hayPend) {
        btnEnvParcial.textContent = `✉ Enviar ahora (${validosGuardados.length})`;
      }
    }

    const pills = $("calc-mail-adjuntos-pills");
    if (pills) {
      pills.innerHTML = adjs.map((a, i) => {
        const adjSlots = slots.filter((s) => s.adjIdx === i);
        const revAdj = adjSlots.filter((s) => Boolean(s.res));
        const todoRev = adjSlots.length > 0 && revAdj.length === adjSlots.length;
        const hayRej = revAdj.some((s) => s.res.modo === "rechazado");
        const todoDesc = todoRev && revAdj.every((s) => s.res.modo === "descartado");
        const rUnico = adjSlots.length === 1 ? adjSlots[0].res : null;

        let ico = a.esEnlaceCuerpo ? "🔗" : "📎";
        let clsEstado = "";
        if (todoRev) {
          ico = hayRej ? "✕" : (todoDesc ? "⊘" : "✓");
          clsEstado = hayRej ? "err" : (todoDesc ? "desc" : "ok");
        } else if (revAdj.length > 0) {
          ico = "⏳";
        }
        const subProg = adjSlots.length > 1 ? ` (${revAdj.length}/${adjSlots.length})` : "";
        const titleTxt = rUnico
          ? `${a.name} (${rUnico.modo.toUpperCase()} · ${rUnico.modo === "descartado" ? (rUnico.mensaje || "Sin motivo") : `Comp. ${rUnico.datos?.nroComp || "—"}`})`
          : (adjSlots.length > 1 ? `${a.name}: ${revAdj.length}/${adjSlots.length} comprobantes revisados` : a.name);
        const etiquetaNombre = a.esSoporteBeval ? `Soporte Beval (${a.name})` : a.name;
        return `
        <button type="button" class="btn-mail-adj ${i === curAdjIdx ? "activo" : ""} ${clsEstado}" data-mail-adj-idx="${i}" title="${esc(titleTxt)}">
          ${ico} ${adjs.length > 1 ? `${i + 1}. ` : ""}${esc(etiquetaNombre)}${subProg}
        </button>
      `;
      }).join("");
    }
  }

  async function cargarBandejaCorreos(filtroNuevo) {
    if (filtroNuevo) mailState.filtro = filtroNuevo;
    document.querySelectorAll("#calc-mail-filtros .calc-mail-ftab").forEach((b) => {
      b.classList.toggle("activa", b.dataset.mailFiltro === mailState.filtro);
    });

    const cfg = obtenerMailConfig();
    if (!cfg.url || !cfg.token) {
      if ($("calc-mail-cfg-box")) $("calc-mail-cfg-box").hidden = false;
      renderListaCorreosCalc();
      actualizarBadgeCorreoCalc();
      return;
    }

    const reqId = ++mailState._reqSeq;
    const cambioFiltro = Boolean(filtroNuevo);
    if (cambioFiltro) {
      mailState.activoIdx = -1;
      mailState.activoAdjIdx = 0;
      renderBarraCorreoActivo();
    }
    mailState.cargando = true;
    actualizarBadgeCorreoCalc();
    renderListaCorreosCalc();
    try {
      const filtroSolicitado = mailState.filtro;
      const apiPayload = filtroSolicitado === "recibidos"
        ? { action: "listar", filtro: "todos", q: "is:unread", soloPendientes: true }
        : { action: "listar", filtro: "todos" };
      const res = await mailFetchApi(apiPayload);
      if (reqId !== mailState._reqSeq) return; // Ignorar respuesta de una pestaña anterior más lenta
      if (res.correo) mailState.cuenta = res.correo;
      mailState.bridgeVersion = String(res.version || "1.1.0");
      const rawItems = Array.isArray(res.items) ? res.items : [];
      rawItems.forEach((it) => {
        const respSes = obtenerRespondidoSesion(it.threadId);
        if (it.reenvioConAdjunto) {
          if (mailState.descartadosPagina.has(it.threadId)) {
            mailState.descartadosPagina.delete(it.threadId);
            guardarDescartadosPaginaMail();
          }
        } else if (respSes && !["aprobado", "rechazado", "mixto"].includes(it.estado)) {
          it.estado = respSes.estado || "aprobado";
        } else if (mailState.descartadosPagina.has(it.threadId) && !["aprobado", "rechazado", "mixto"].includes(it.estado)) {
          it.estado = "descartado";
        }
        const savedSlots = cargarProgresoSlotsSesion(it.threadId);
        if (savedSlots && Object.keys(savedSlots).length > 0 && !esCorreoYaProcesadoCalc(it)) {
          it._resultadosSlots = savedSlots;
        }
      });
      mailState.items = rawItems;
      mailState.activoIdx = -1;
      mailState.activoAdjIdx = 0;
      renderBarraCorreoActivo();
      const vis = mailState.items.filter((x) => {
        if (mailState.descartados.has(x.threadId)) return false;
        if (!x.adjuntos || x.adjuntos.length === 0) return false;
        if (mailState.filtro === "recibidos" && (!x.isUnread || esCorreoYaProcesadoCalc(x))) return false;
        return true;
      }).length;
      aviso(`Recibidos actualizados: ${vis} correo(s) con adjuntos`);
    } catch (err) {
      if (reqId !== mailState._reqSeq) return;
      aviso("Error cargando bandeja: " + (err.message || err));
      if ($("calc-mail-lista")) {
        $("calc-mail-lista").innerHTML = `<div class="calc-mail-vacio" style="color:#dc2626;">Error de conexión: ${esc(err.message || err)}</div>`;
      }
    } finally {
      if (reqId === mailState._reqSeq) {
        mailState.cargando = false;
        actualizarBadgeCorreoCalc();
        renderListaCorreosCalc();
      }
    }
  }

  function base64AFile(b64, filename, mimeType) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], filename || "comprobante.pdf", { type: mimeType || "application/pdf" });
  }

  function construirPayloadAdjuntoMail(item, adj) {
    return {
      action: "adjunto",
      messageId: adj?.messageId || item?.messageId,
      index: adj?.index ?? 0,
      inline: Boolean(adj?.inline),
      url: adj?.url || "",
      name: adj?.name || "",
    };
  }

  async function precargarAdjuntosEnSegundoPlano(item, saltarIdx = 0) {
    const adjs = item?.adjuntos || [];
    if (adjs.length <= 1) return;
    if (!item._cacheFiles) item._cacheFiles = {};
    for (let i = 0; i < adjs.length; i++) {
      if (i === saltarIdx || item._cacheFiles[i]) continue;
      try {
        const adj = adjs[i];
        const res = await mailFetchApi(construirPayloadAdjuntoMail(item, adj));
        item._cacheFiles[i] = base64AFile(res.base64, res.name || adj.name, res.contentType || adj.contentType);
        if (mailState.items[mailState.activoIdx] === item) {
          renderBarraCorreoActivo();
        }
      } catch (err) {
        console.warn("Precarga de adjunto en segundo plano:", err);
      }
    }
  }

  async function abrirCorreoEnCalculadora(idx, adjIdx = 0, compIdxInicial = 0) {
    const item = mailState.items[idx];
    if (!item) return;
    cerrarDrawersCalculadora(); // Ocultar bandeja automáticamente para dejar la estación limpia
    mailState.activoIdx = idx;
    mailState.activoAdjIdx = adjIdx;
    limpiarDatosLeidosCalc();
    renderListaCorreosCalc();
    renderBarraCorreoActivo();

    const adjs = item.adjuntos || [];
    if (adjs.length === 0) {
      aviso("Este correo no tiene adjuntos PDF o imagen soportados.");
      return;
    }
    const adj = adjs[adjIdx] || adjs[0];
    if (!item._cacheFiles) item._cacheFiles = {};

    const parsedCached = item._parsedPorAdj?.[adjIdx];
    if (item._cacheFiles[adjIdx] && parsedCached) {
      if (adjs.length > 1) precargarAdjuntosEnSegundoPlano(item, adjIdx);
      calcState.ultimoArchivo = item._cacheFiles[adjIdx];
      calcState.paginasCanvas = parsedCached.paginasCanvas || [];
      calcState.pdfComprobantes = parsedCached.pdfComprobantes || [];
      calcState.motorEtiqueta = parsedCached.motorEtiqueta || "";
      calcState.noComprobanteMotivo = parsedCached.noComprobanteMotivo || "";
      calcState.ultimoTextoPosicional = parsedCached.textoExtraido || "";
      calcState.ultimasLineasPosicionales = parsedCached.lineasPos || [];
      calcState.zoom = calcState.paginasCanvas[0]?._esHojaExcelAncha ? 1.5 : 1.0;
      calcState.rotacion = 0;
      if ($("calc-archivo-nombre")) $("calc-archivo-nombre").textContent = item._cacheFiles[adjIdx].name || adj.name;
      if ($("calc-dropzone")) $("calc-dropzone").hidden = true;
      if ($("calc-procesando")) $("calc-procesando").hidden = true;
      if ($("calc-raw-details")) {
        $("calc-raw-details").hidden = !calcState.ultimoTextoPosicional.trim();
        if ($("calc-raw-text")) $("calc-raw-text").textContent = calcState.ultimoTextoPosicional;
      }
      if ($("btn-calc-reanalizar-ia")) $("btn-calc-reanalizar-ia").hidden = calcState.paginasCanvas.length === 0;
      seleccionarPdfComprobante(compIdxInicial);
      return;
    }

    if (item._cacheFiles[adjIdx]) {
      if (adjs.length > 1) precargarAdjuntosEnSegundoPlano(item, adjIdx);
      await procesarArchivoCalculadora(item._cacheFiles[adjIdx], false);
      if (compIdxInicial > 0 && compIdxInicial < (calcState.pdfComprobantes || []).length) {
        seleccionarPdfComprobante(compIdxInicial);
      }
      return;
    }

    if ($("calc-procesando")) $("calc-procesando").hidden = false;
    if ($("calc-procesando-titulo")) $("calc-procesando-titulo").textContent = "Descargando comprobante del correo...";
    if ($("calc-procesando-txt")) $("calc-procesando-txt").textContent = `${adj.name} (${item.from})`;
    try {
      const res = await mailFetchApi(construirPayloadAdjuntoMail(item, adj));
      const file = base64AFile(res.base64, res.name || adj.name, res.contentType || adj.contentType);
      item._cacheFiles[adjIdx] = file;
      // Iniciar precarga de los demás adjuntos DESPUÉS de bajar el primero para no saturar Apps Script
      if (adjs.length > 1) {
        precargarAdjuntosEnSegundoPlano(item, adjIdx);
      }
      await procesarArchivoCalculadora(file, false);
      if (compIdxInicial > 0 && compIdxInicial < (calcState.pdfComprobantes || []).length) {
        seleccionarPdfComprobante(compIdxInicial);
      }
    } catch (err) {
      if ($("calc-procesando")) $("calc-procesando").hidden = true;
      const msgErr = String(err?.message || err || "");
      const urlEnlace = err?.urlOriginal || adj?.url || "";
      if (err?.requierePermisoDrive || /permiso|autorizarDriveYColores|external_request/i.test(msgErr)) {
        const auditBox = $("calc-auditoria-box");
        const auditTit = $("calc-audit-titulo");
        const auditBadge = $("calc-audit-badge");
        const auditLista = $("calc-audit-lista");
        if (auditBox && auditLista) {
          auditBox.className = "calc-audit-box warn";
          if (auditTit) auditTit.textContent = "Permiso único de Google Drive requerido (10 seg)";
          if (auditBadge) auditBadge.textContent = "Autorizar Drive";
          const linkDriveBtn = urlEnlace
            ? ` <a class="btn-audit-fix" href="${esc(urlEnlace)}" target="_blank" rel="noopener" style="text-decoration:none;">↗ Ver PDF en Drive</a>`
            : "";
          auditLista.innerHTML = `<li class="item-warn"><strong>Este comprobante (<code>${esc(adj.name)}</code>) viene como enlace privado de Google Drive (@beval.biz).</strong> Para que el Portal los abra y lea solo:<br>1) Abre <a class="btn-audit-fix" href="https://script.google.com/u/1/home/projects/1m38w4aPFnj2kobdZ-VSZRLMBcEfjpAdsNGnoM28WeT6EbJeqLPiwta9-/edit" target="_blank" rel="noopener" style="text-decoration:none;">🔑 Abrir Puente Apps Script</a>, arriba pulsa <strong>▷ Ejecutar</strong> (con <code>autorizarDriveYColores</code> seleccionado) y dale a <strong>Permitir</strong>.<br>2) Luego pulsa aquí: <button type="button" class="btn-audit-fix" data-jump-mail-adj="${adjIdx}">↻ Reintentar lectura de ${esc(adj.name)}</button>${linkDriveBtn}</li>`;
        }
        aviso("Autoriza Google Drive (1 sola vez) en Apps Script para leer comprobantes enlazados.");
      } else {
        aviso("No se pudo descargar el adjunto: " + msgErr);
      }
    }
  }

  function modoModalNormalizado(modo) {
    return modo === "rechazado" ? "rechazado" : (modo === "descartado" ? "descartado" : "aprobado");
  }

  function renderNotasRapidasChipsModal() {
    const cont = $("mail-notas-chips");
    if (!cont) return;
    const modo = modoModalNormalizado(mailState.modalModo);
    const notas = cargarNotasRapidasMail()[modo] || [];
    const txtActual = ($("mail-resp-texto")?.value || "").trim();

    cont.innerHTML = notas.map((n) => {
      const sel = txtActual && txtActual.includes(n.texto);
      const delBtn = n.fija ? "" : `<span class="mail-nota-chip-del" data-del-nota-id="${esc(n.id)}" title="Eliminar nota guardada">&times;</span>`;
      return `<button type="button" class="mail-nota-chip ${sel ? "seleccionada" : ""}" data-nota-texto="${esc(n.texto)}" title="${esc(n.texto)}">
        <span class="mail-nota-chip-txt">${esc(n.texto)}</span>${delBtn}
      </button>`;
    }).join("");
  }

  function obtenerResumenErroresAuditoriaTexto() {
    const itemsErr = [...document.querySelectorAll("#calc-audit-lista li.item-err")];
    if (itemsErr.length === 0) return "";
    const lineas = itemsErr.map((li) => {
      const clone = li.cloneNode(true);
      clone.querySelectorAll("button").forEach((b) => b.remove());
      return "- " + clone.textContent.replace(/\s+/g, " ").trim();
    }).filter(Boolean);
    return lineas.length > 0
      ? `Buen día, no podemos procesar el comprobante por las siguientes observaciones:\n${lineas.join("\n")}\nPor favor corregir y reenviar. Gracias.`
      : "";
  }

  function obtenerDatosResumenComprobanteMail() {
    const agente = ($("calc-agente-nombre")?.value || "").trim();
    const nroComp = ($("calc-nro-comp")?.value || "").trim() || "—";
    const fechaComp = ($("calc-fecha-comp")?.value || "").trim() || "—";
    const tipoImp = calcState.tipoImpuesto === "MUNICIPAL"
      ? "Impuesto Municipal"
      : (calcState.tipoImpuesto === "ISLR" ? "ISLR" : "IVA");

    let facBs = 0, ncBs = 0;
    (calcState.docs || []).forEach((d) => {
      const bs = Math.abs(Number(d.retenido_bs) || 0);
      if (d.tipo_doc === "NC") ncBs += bs;
      else facBs += bs;
    });
    const netoBs = Math.abs(facBs - ncBs);
    const totalPdfBs = Math.abs(parseMontoFlex($("calc-total-pdf-bs")?.value || ""));
    const montoBs = netoBs > 0 ? netoBs : totalPdfBs;
    const montoBsTxt = montoBs > 0 ? `${fmtBs(montoBs)} Bs` : "—";

    const docsTxt = etiquetasDocsParaNombreArchivo(calcState.docs).join(" / ") || "—";

    return {
      agente: agente || "Cliente",
      nroComp,
      tipoImp,
      fechaComp,
      montoBsTxt,
      docsTxt,
    };
  }

  function etiquetaColorEmailHtml(esRechazo) {
    if (esRechazo) {
      return `<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#dc2626;color:#ffffff;font-size:11.5px;font-weight:700;letter-spacing:.3px;vertical-align:middle;">✕ RECHAZADO</span>`;
    }
    return `<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#16a34a;color:#ffffff;font-size:11.5px;font-weight:700;letter-spacing:.3px;vertical-align:middle;">✓ APROBADO</span>`;
  }

  function construirHtmlRespuestaCorreo(modo, mensajeTexto, datosOverride = null) {
    const esRechazo = modo === "rechazado";
    const d = datosOverride || obtenerDatosResumenComprobanteMail();
    const msgHtml = esc(mensajeTexto || "").replace(/\r?\n/g, "<br>");
    const badgeHtml = etiquetaColorEmailHtml(esRechazo);

    if (esRechazo) {
      const datosMini = [
        d.docsTxt && d.docsTxt !== "—" ? `Fact/NC: <strong>${esc(d.docsTxt)}</strong>` : "",
        d.tipoImp ? `Tipo: <strong>${esc(d.tipoImp)}</strong>` : "",
        d.fechaComp && d.fechaComp !== "—" ? `Fecha: <strong>${esc(d.fechaComp)}</strong>` : "",
        d.montoBsTxt && d.montoBsTxt !== "—" ? `Monto: <strong>${esc(d.montoBsTxt)}</strong>` : "",
      ].filter(Boolean).join(" &bull; ");
      return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:620px;color:#222;line-height:1.55;font-size:14px;">
  <h2 style="margin:0 0 14px;color:#c62828;font-size:20px;font-weight:700;">Notificación de Error en Comprobante &nbsp;${badgeHtml}</h2>
  <p style="margin:0 0 10px;">Estimado <strong>${esc(d.agente)}</strong>,</p>
  <p style="margin:0 0 8px;">Hemos recibido su comprobante de retención Nro. <strong>${esc(d.nroComp)}</strong>.</p>
  <p style="margin:0 0 14px;">Sin embargo, se han detectado inconsistencias que requieren su corrección:</p>
  <div style="background:#f9e2e2;border:1px solid #f2b8b8;border-radius:8px;padding:16px 20px;margin:0 0 16px;color:#8b1e1e;">
    <p style="margin:0 0 8px;font-weight:700;color:#7f1d1d;">Detalle del error: &nbsp;${badgeHtml}</p>
    <p style="margin:0 0 12px;color:#8b1e1e;">${msgHtml || "Por favor verificar y reenviar el comprobante corregido."}</p>
    ${datosMini ? `<p style="margin:0 0 12px;font-size:12.5px;color:#7f1d1d;opacity:.92;">${datosMini}</p>` : ""}
    <p style="margin:0 0 12px;color:#8b1e1e;">Solicitamos amablemente verificar y reenviar el comprobante corregido (o en mejor estado si fue ilegible).</p>
    <p style="margin:0;color:#8b1e1e;">Saludos cordiales,<br><strong>BEVAL, C.A.</strong></p>
  </div>
  <hr style="border:none;border-top:1px solid #d1d5db;margin:16px 0 12px;">
  <p style="margin:0;font-size:12px;color:#6b7280;">Este mensaje fue generado automáticamente por el sistema de validación de retenciones.</p>
</div>`;
    }

    return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:620px;color:#222;line-height:1.55;font-size:14px;">
  <h2 style="margin:0 0 14px;color:#2e7d32;font-size:20px;font-weight:700;">Comprobante de Retención Procesado &nbsp;${badgeHtml}</h2>
  <p style="margin:0 0 10px;">Estimado <strong>${esc(d.agente)}</strong>,</p>
  <p style="margin:0 0 16px;">${msgHtml}</p>
  <div style="background:#e8f5e9;border:1px solid #a5d6a7;border-radius:8px;padding:16px 20px;margin:0 0 16px;">
    <table style="width:100%;border-collapse:collapse;font-size:14px;">
      <tr><td style="padding:5px 12px 5px 0;font-weight:700;color:#1b5e20;width:44%;">N° de Comprobante:</td><td style="padding:5px 0;color:#1b5e20;">${esc(d.nroComp)}</td></tr>
      ${d.docsTxt && d.docsTxt !== "—" ? `<tr><td style="padding:5px 12px 5px 0;font-weight:700;color:#1b5e20;">Factura(s) / Doc.:</td><td style="padding:5px 0;color:#1b5e20;">${esc(d.docsTxt)}</td></tr>` : ""}
      <tr><td style="padding:5px 12px 5px 0;font-weight:700;color:#1b5e20;">Tipo de Retención:</td><td style="padding:5px 0;color:#1b5e20;">${esc(d.tipoImp)}</td></tr>
      <tr><td style="padding:5px 12px 5px 0;font-weight:700;color:#1b5e20;">Fecha de Retención:</td><td style="padding:5px 0;color:#1b5e20;">${esc(d.fechaComp)}</td></tr>
      <tr><td style="padding:5px 12px 5px 0;font-weight:700;color:#1b5e20;">Monto Total Retenido:</td><td style="padding:5px 0;color:#1b5e20;">${esc(d.montoBsTxt)}</td></tr>
    </table>
  </div>
  <p style="margin:0 0 14px;">El comprobante ha sido archivado en nuestro sistema. No se requiere ninguna acción adicional de su parte.</p>
  <p style="margin:0 0 18px;">Saludos cordiales,<br><strong>BEVAL, C.A.</strong></p>
  <hr style="border:none;border-top:1px solid #d1d5db;margin:16px 0 12px;">
  <p style="margin:0;font-size:12px;color:#6b7280;">Este mensaje fue generado automáticamente por el sistema de validación de retenciones.</p>
</div>`;
  }

  function construirHtmlRespuestaConsolidadaCorreo(resultados) {
    if (!resultados || resultados.length <= 1) {
      const r0 = resultados?.[0];
      return construirHtmlRespuestaCorreo(r0?.modo || "aprobado", r0?.mensaje || "", r0?.datos || null);
    }
    const aprobados = resultados.filter((r) => r.modo !== "rechazado");
    const rechazados = resultados.filter((r) => r.modo === "rechazado");
    const hayRechazo = rechazados.length > 0;
    const todosRechazo = aprobados.length === 0;

    const titulo = todosRechazo
      ? `Notificación de Error en Comprobantes (${resultados.length})`
      : (hayRechazo
        ? `Resultado de Validación de Retenciones (${aprobados.length} aprobado${aprobados.length === 1 ? "" : "s"}, ${rechazados.length} rechazado${rechazados.length === 1 ? "" : "s"})`
        : `Comprobantes de Retención Procesados (${resultados.length})`);
    const colorTit = todosRechazo ? "#c62828" : (hayRechazo ? "#b45309" : "#2e7d32");
    const agente = resultados.find((r) => r.datos?.agente && r.datos.agente !== "Cliente")?.datos?.agente || "Cliente";

    const pillsResumen = [
      aprobados.length > 0 ? `<span style="display:inline-block;padding:4px 12px;border-radius:999px;background:#16a34a;color:#ffffff;font-size:12px;font-weight:700;margin-right:6px;">✓ ${aprobados.length} APROBADO${aprobados.length === 1 ? "" : "S"}</span>` : "",
      rechazados.length > 0 ? `<span style="display:inline-block;padding:4px 12px;border-radius:999px;background:#dc2626;color:#ffffff;font-size:12px;font-weight:700;">✕ ${rechazados.length} RECHAZADO${rechazados.length === 1 ? "" : "S"}</span>` : "",
    ].filter(Boolean).join("");

    const filasTablaHtml = resultados.map((r, i) => {
      const esRej = r.modo === "rechazado";
      const d = r.datos || {};
      return `<tr style="border-bottom:1px solid #e5e7eb;">
        <td style="padding:7px 8px;color:#4b5563;">${i + 1}</td>
        <td style="padding:7px 8px;font-weight:700;color:#111827;">${esc(d.nroComp || "—")}</td>
        <td style="padding:7px 8px;color:#374151;">${esc(d.docsTxt || "—")}</td>
        <td style="padding:7px 8px;color:#374151;">${esc(d.fechaComp || "—")}</td>
        <td style="padding:7px 8px;text-align:right;font-weight:700;color:#111827;">${esc(d.montoBsTxt || "—")}</td>
        <td style="padding:7px 8px;text-align:center;">${etiquetaColorEmailHtml(esRej)}</td>
      </tr>`;
    }).join("\n");

    const tablaSeguimientoHtml = `<div style="margin:0 0 16px;border:1px solid #d1d5db;border-radius:8px;overflow:hidden;">
    <div style="background:#f3f4f6;padding:8px 12px;font-weight:700;font-size:12.5px;color:#1f2937;border-bottom:1px solid #d1d5db;">
      Resumen de Seguimiento (${resultados.length} comprobantes)
    </div>
    <table style="width:100%;border-collapse:collapse;font-size:12.5px;">
      <thead>
        <tr style="background:#f9fafb;border-bottom:1px solid #e5e7eb;color:#4b5563;text-align:left;">
          <th style="padding:6px 8px;">#</th>
          <th style="padding:6px 8px;">N° Comprobante</th>
          <th style="padding:6px 8px;">Factura / N/C</th>
          <th style="padding:6px 8px;">Fecha</th>
          <th style="padding:6px 8px;text-align:right;">Monto Retenido</th>
          <th style="padding:6px 8px;text-align:center;">Estado</th>
        </tr>
      </thead>
      <tbody>
        ${filasTablaHtml}
      </tbody>
    </table>
  </div>`;

    const tarjetasHtml = resultados.map((r, i) => {
      const esRej = r.modo === "rechazado";
      const bgCard = esRej ? "#f9e2e2" : "#e8f5e9";
      const brdCard = esRej ? "#f2b8b8" : "#a5d6a7";
      const colorLbl = esRej ? "#8b1e1e" : "#1b5e20";
      const d = r.datos || {};
      const msgHtml = esc(r.mensaje || "").replace(/\r?\n/g, "<br>");
      return `<div style="background:${bgCard};border:1px solid ${brdCard};border-radius:8px;padding:15px 18px;margin:0 0 14px;color:${colorLbl};">
    <div style="font-weight:700;color:${colorLbl};font-size:14px;margin-bottom:8px;">
      Comprobante ${i + 1} de ${resultados.length} &nbsp;${etiquetaColorEmailHtml(esRej)}&nbsp; <span style="font-weight:400;font-size:12px;">(${esc(r.nombreArchivo || "")})</span>
    </div>
    ${esRej ? `<p style="margin:0 0 8px;font-weight:700;color:#7f1d1d;">Detalle del error (Nro. ${esc(d.nroComp || "—")}):</p>
    <p style="margin:0 0 10px;font-size:13.5px;color:#8b1e1e;">${msgHtml || "Por favor verificar y reenviar el comprobante corregido."}</p>
    <p style="margin:0;font-size:12px;color:#7f1d1d;opacity:.92;">${d.docsTxt && d.docsTxt !== "—" ? `Fact/NC: <strong>${esc(d.docsTxt)}</strong> &bull; ` : ""}Tipo: <strong>${esc(d.tipoImp || "IVA")}</strong> &bull; Fecha: <strong>${esc(d.fechaComp || "—")}</strong> &bull; Monto: <strong>${esc(d.montoBsTxt || "—")}</strong></p>` : `<table style="width:100%;border-collapse:collapse;font-size:13.5px;">
      <tr><td style="padding:3px 12px 3px 0;font-weight:700;color:${colorLbl};width:44%;">N° de Comprobante:</td><td style="padding:3px 0;color:${colorLbl};">${esc(d.nroComp || "—")}</td></tr>
      ${d.docsTxt && d.docsTxt !== "—" ? `<tr><td style="padding:3px 12px 3px 0;font-weight:700;color:${colorLbl};">Factura(s) / Doc.:</td><td style="padding:3px 0;color:${colorLbl};">${esc(d.docsTxt)}</td></tr>` : ""}
      <tr><td style="padding:3px 12px 3px 0;font-weight:700;color:${colorLbl};">Tipo de Retención:</td><td style="padding:3px 0;color:${colorLbl};">${esc(d.tipoImp || "IVA")}</td></tr>
      <tr><td style="padding:3px 12px 3px 0;font-weight:700;color:${colorLbl};">Fecha de Retención:</td><td style="padding:3px 0;color:${colorLbl};">${esc(d.fechaComp || "—")}</td></tr>
      <tr><td style="padding:3px 12px 3px 0;font-weight:700;color:${colorLbl};">Monto Total Retenido:</td><td style="padding:3px 0;color:${colorLbl};">${esc(d.montoBsTxt || "—")}</td></tr>
    </table>
    ${msgHtml ? `<p style="margin:10px 0 0;font-size:13px;color:#222;">${msgHtml}</p>` : ""}`}
  </div>`;
    }).join("\n");

    const intro = todosRechazo
      ? `Estimado <strong>${esc(agente)}</strong>,<br><br>Hemos recibido sus comprobantes de retención. Sin embargo, se han detectado inconsistencias que requieren su corrección:`
      : `Estimado <strong>${esc(agente)}</strong>, le compartimos el seguimiento de cada comprobante recibido en este correo:`;
    const cierre = hayRechazo
      ? "Solicitamos amablemente verificar y reenviar el comprobante corregido en este mismo hilo (o en mejor estado si fue ilegible)."
      : "Todos los comprobantes han sido archivados en nuestro sistema. No se requiere ninguna acción adicional de su parte.";

    return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:640px;color:#222;line-height:1.55;font-size:14px;">
  <h2 style="margin:0 0 10px;color:${colorTit};font-size:19px;font-weight:700;">${titulo}</h2>
  <div style="margin:0 0 14px;">${pillsResumen}</div>
  <p style="margin:0 0 14px;">${intro}</p>
  ${tablaSeguimientoHtml}
  ${tarjetasHtml}
  <p style="margin:4px 0 14px;">${cierre}</p>
  <p style="margin:0 0 18px;">Saludos cordiales,<br><strong>BEVAL, C.A.</strong></p>
  <hr style="border:none;border-top:1px solid #d1d5db;margin:16px 0 12px;">
  <p style="margin:0;font-size:12px;color:#6b7280;">Este mensaje fue generado automáticamente por el sistema de validación de retenciones.</p>
</div>`;
  }

  function obtenerAdjuntosPendientesEnCorreo(item, excluirIdx = -1) {
    const adjs = item?.adjuntos || [];
    const resMap = item?._resultadosAdj || {};
    const pend = [];
    for (let i = 0; i < adjs.length; i++) {
      if (i === excluirIdx) continue;
      if (!resMap[i]) pend.push(i);
    }
    return pend;
  }

  function abrirModalRespuestaCorreo(modo) {
    const item = mailState.items[mailState.activoIdx];
    if (!item) {
      aviso("Abre primero un correo de la bandeja para responder.");
      return;
    }
    mailState.modalModo = modoModalNormalizado(modo);
    const esRechazo = mailState.modalModo === "rechazado";
    const esDescarte = mailState.modalModo === "descartado";
    const adjs = item.adjuntos || [];
    const curAdjIdx = mailState.activoAdjIdx || 0;
    const curCompIdx = calcState.pdfCompIdx || 0;
    const curSlotKey = claveSlotCorreo(curAdjIdx, curCompIdx);
    const slots = obtenerSlotsCorreo(item);
    const curSlotPos = Math.max(0, slots.findIndex((s) => s.slotKey === curSlotKey));
    const totalSlots = Math.max(1, slots.length);
    const pendientesOtros = obtenerSlotsPendientesEnCorreo(item, curAdjIdx, curCompIdx);
    const quedanMasSlots = pendientesOtros.length > 0;
    const otrosValidos = slots
      .filter((s) => s.slotKey !== curSlotKey && s.res && s.res.modo !== "descartado")
      .map((s) => s.res);
    const totalCompsEnviar = otrosValidos.length + (esDescarte ? 0 : 1);
    const d = obtenerDatosResumenComprobanteMail();

    const ico = $("mail-resp-ico");
    if (ico) {
      ico.textContent = esDescarte ? "⊘" : (esRechazo ? "✕" : "✓");
      ico.className = `mail-resp-ico ${esDescarte ? "descarte" : (esRechazo ? "rechazo" : "")}`;
    }
    if ($("mail-resp-titulo")) {
      if (esDescarte) {
        $("mail-resp-titulo").textContent = totalSlots > 1
          ? `Descartar Comprobante ${curSlotPos + 1} de ${totalSlots} (Control interno)`
          : "Descartar Adjunto (Solo control de página)";
      } else if (totalSlots > 1) {
        $("mail-resp-titulo").textContent = esRechazo
          ? `Rechazar Comprobante ${curSlotPos + 1} de ${totalSlots}`
          : `Aprobar Comprobante ${curSlotPos + 1} de ${totalSlots}`;
      } else {
        $("mail-resp-titulo").textContent = esRechazo ? "Rechazar y Devolver Correo" : "Aprobar y Responder Correo";
      }
    }
    if ($("mail-resp-subtitulo")) {
      const proxSlotPos = quedanMasSlots ? (slots.findIndex((s) => s.slotKey === pendientesOtros[0].slotKey) + 1) : 0;
      if (esDescarte) {
        $("mail-resp-subtitulo").textContent = quedanMasSlots
          ? `Solo control de la página: se guardará este comprobante en Descartados con tu motivo (sin enviar correo) y pasaremos al comprobante ${proxSlotPos}/${totalSlots}.`
          : (otrosValidos.length > 0
            ? `Este comprobante se guardará solo en Descartados (no se mencionará en el correo) y se enviará de una vez la respuesta con los ${otrosValidos.length} comprobante(s) aprobado(s)/rechazado(s) para finalizar el correo.`
            : "Solo control de la página: se guardará en Descartados, el correo saldrá de tu bandeja de pendientes y NO se enviará nada por Gmail.");
      } else if (quedanMasSlots) {
        $("mail-resp-subtitulo").textContent = `Queda(n) ${pendientesOtros.length} comprobante(s) por revisar en este correo. Al guardar, pasaremos al ${proxSlotPos}/${totalSlots} y enviaremos UNA sola respuesta con el seguimiento completo al terminar.`;
      } else if (totalSlots > 1) {
        $("mail-resp-subtitulo").textContent = `¡Último comprobante del correo! Al confirmar se enviará la respuesta consolidada con el seguimiento de los ${totalCompsEnviar} comprobante(s) válido(s) en este mismo hilo.`;
      } else {
        $("mail-resp-subtitulo").textContent = esRechazo
          ? "Se enviará la Notificación de Error en Comprobante y se aplicará la etiqueta azul RETENCIÓN/Rechazado."
          : "Se enviará la confirmación de Comprobante Procesado y se aplicará la etiqueta amarilla RETENCIÓN/Procesado.";
      }
    }
    if ($("mail-resp-dest")) {
      if (esDescarte) {
        $("mail-resp-dest").innerHTML = `<strong>Comprobante / Archivo:</strong> <code>${esc(d.nroComp !== "—" ? `${d.nroComp} (${adjs[curAdjIdx]?.name || "PDF"})` : (adjs[curAdjIdx]?.name || "Adjunto actual"))}</code><br><strong>Carpeta local:</strong> Descartados (solo archivador y control de la página)<br><strong>Correo / Gmail:</strong> No se enviará ningún mensaje ni se modificará el correo.`;
      } else {
        let resumenMulti = "";
        if (totalSlots > 1) {
          const filasPrev = slots.map((s, i) => {
            const labelBase = s.totalCompsAdj > 1
              ? `Comp. ${i + 1} (${esc(s.compPrevia?.nro_comprobante || `Pág. ${s.compPrevia?.pagina_inicio || s.compIdx + 1}`)})`
              : `Adj. ${i + 1} (${esc(s.adjName)})`;
            if (s.slotKey === curSlotKey) {
              const tagAct = esRechazo
                ? `<span class="comp-estado-tag err">✕ RECHAZADO</span>`
                : `<span class="comp-estado-tag ok">✓ APROBADO</span>`;
              return `• <strong>${labelBase} [ACTUAL]:</strong> ${tagAct} · Comp. <code>${esc(d.nroComp)}</code> · ${esc(d.montoBsTxt)}`;
            }
            const r = s.res;
            if (r) {
              const tagR = r.modo === "descartado"
                ? `<span class="comp-estado-tag desc">⊘ DESCARTADO (NO SE ENVÍA)</span>`
                : (r.modo === "rechazado"
                  ? `<span class="comp-estado-tag err">✕ RECHAZADO</span>`
                  : `<span class="comp-estado-tag ok">✓ APROBADO</span>`);
              return `• ${labelBase}: ${tagR}${r.modo === "descartado" ? "" : ` · Comp. <code>${esc(r.datos?.nroComp || "—")}</code> · ${esc(r.datos?.montoBsTxt || "—")}`}`;
            }
            return `• ${labelBase}: <span class="comp-estado-tag pend">PENDIENTE</span>`;
          }).join("<br>");
          resumenMulti = `<br><div style="margin-top:6px;padding-top:6px;border-top:1px dashed var(--linea-fuerte);font-size:11.5px;max-height:140px;overflow-y:auto;line-height:1.7;">${filasPrev}</div>`;
        }
        const hayAprobAlFinal = !esRechazo || otrosValidos.some((x) => x.modo !== "rechazado");
        const hayRechAlFinal = esRechazo || otrosValidos.some((x) => x.modo === "rechazado");
        const etqsHtml = quedanMasSlots
          ? `<span class="comp-estado-tag pend">Se aplicarán al terminar todos los comprobantes</span>`
          : [
              hayAprobAlFinal ? `<span class="comp-estado-tag proc">RETENCIÓN/Procesado</span>` : "",
              hayRechAlFinal ? `<span class="comp-estado-tag rech-azul">RETENCIÓN/Rechazado</span>` : "",
            ].filter(Boolean).join(" ");
        const txtTarjeta = `Comp. <code>${esc(d.nroComp)}</code> · ${esc(d.tipoImp)} · ${esc(d.fechaComp)} · <strong>${esc(d.montoBsTxt)}</strong>`;
        const listaCopiados = obtenerCopiadosCorreoLista(item);
        const htmlCopiados = listaCopiados.length > 0
          ? `<br><strong>En copia (CC):</strong> ${esc(listaCopiados.join(", "))}`
          : ` <span style="color:var(--tx-3);font-weight:500;">(+ todos los copiados del correo)</span>`;
        $("mail-resp-dest").innerHTML = `<strong>Responder a todos:</strong> ${esc(item.from)}${htmlCopiados}<br><strong>Asunto:</strong> Re: ${esc(item.subject)}<br><strong>Tarjeta actual:</strong> ${txtTarjeta}<br><strong>Etiquetas Gmail:</strong> ${etqsHtml}${resumenMulti}`;
      }
    }
    const btnConf = $("btn-mail-resp-confirmar");
    if (btnConf) {
      btnConf.disabled = false;
      btnConf.className = `btn ${esDescarte ? "calc-btn-descartar" : (esRechazo ? "calc-btn-rechazar" : "calc-btn-aprobar")}`;
      const proxSlotPos = quedanMasSlots ? (slots.findIndex((s) => s.slotKey === pendientesOtros[0].slotKey) + 1) : 0;
      if (esDescarte) {
        btnConf.textContent = quedanMasSlots
          ? `⊘ Guardar Descarte (${curSlotPos + 1}/${totalSlots}) y seguir`
          : (otrosValidos.length > 0
            ? `⊘ Descartar este y Enviar (${otrosValidos.length} válido${otrosValidos.length === 1 ? "" : "s"})`
            : "⊘ Guardar Descarte y Sacar de Pendientes");
      } else if (quedanMasSlots) {
        btnConf.textContent = `${esRechazo ? "✕" : "✓"} Guardar Comp. ${curSlotPos + 1}/${totalSlots} y seguir al ${proxSlotPos}/${totalSlots}`;
      } else if (totalCompsEnviar > 1) {
        btnConf.textContent = `✓ Confirmar y Enviar (${totalCompsEnviar} comprobantes)`;
      } else {
        btnConf.textContent = esRechazo ? "✕ Confirmar y Enviar Rechazo" : "✓ Confirmar y Enviar Aprobación";
      }
    }

    const chkRow = $("mail-resp-enviar-chk")?.closest("label");
    const chkSpan = chkRow?.querySelector("span");
    if (chkRow) chkRow.hidden = esDescarte;
    if (!esDescarte && chkSpan) {
      chkSpan.textContent = quedanMasSlots
        ? `Enviar respuesta de inmediato sin esperar a los ${pendientesOtros.length} comprobante(s) restante(s)`
        : "Enviar respuesta por correo al remitente (en el mismo hilo) y marcar como leído";
    }

    const errTexto = obtenerResumenErroresAuditoriaTexto();
    if ($("btn-mail-insertar-audit")) {
      $("btn-mail-insertar-audit").hidden = !(esRechazo && errTexto);
    }

    const ta = $("mail-resp-texto");
    if (ta) {
      const prevGuardado = item._resultadosSlots?.[curSlotKey]?.mensaje;
      if (prevGuardado) {
        ta.value = prevGuardado;
      } else if (esDescarte) {
        ta.value = NOTAS_RAPIDAS_DEFAULT.descartado[0].texto;
        ta.placeholder = "Motivo por el que se descarta este adjunto (ej: captura de pantalla, no es comprobante, duplicado)...";
      } else if (esRechazo) {
        ta.value = errTexto || "";
        ta.placeholder = "Explica qué debe corregir el cliente o asesor...";
      } else {
        ta.value = NOTAS_RAPIDAS_DEFAULT.aprobado[0].texto;
        ta.placeholder = "Escribe tu mensaje de aprobación...";
      }
    }
    if ($("mail-resp-enviar-chk")) {
      $("mail-resp-enviar-chk").checked = esDescarte ? false : (quedanMasSlots ? false : true);
    }

    renderNotasRapidasChipsModal();
    if ($("modal-mail-respuesta")) $("modal-mail-respuesta").hidden = false;
  }

  function cerrarModalRespuestaCorreo() {
    if ($("modal-mail-respuesta")) $("modal-mail-respuesta").hidden = true;
  }

  // Eventos Bandeja de Correo y Modal de Notas Rápidas
  $("btn-calc-correo")?.addEventListener("click", () => {
    if (toggleDrawerCalculadora("calc-correo-drawer")) {
      const cfg = obtenerMailConfig();
      if (!cfg.url || !cfg.token) {
        if ($("calc-mail-cfg-box")) $("calc-mail-cfg-box").hidden = false;
      } else if (mailState.items.length === 0) {
        cargarBandejaCorreos();
      }
    }
  });

  $("btn-calc-mail-toggle-cfg")?.addEventListener("click", () => {
    const box = $("calc-mail-cfg-box");
    if (box) box.hidden = !box.hidden;
  });

  $("btn-calc-mail-guardar")?.addEventListener("click", () => {
    const url = ($("calc-mail-url")?.value || "").trim();
    const tok = ($("calc-mail-token")?.value || "").trim();
    try {
      if (url) localStorage.setItem(STORAGE_KEY_MAIL_URL, url);
      else localStorage.removeItem(STORAGE_KEY_MAIL_URL);
      if (tok) localStorage.setItem(STORAGE_KEY_MAIL_TOKEN, tok);
      else localStorage.removeItem(STORAGE_KEY_MAIL_TOKEN);
    } catch {}
    actualizarBadgeCorreoCalc();
    const msg = $("calc-mail-cfg-msg");
    if (msg) {
      msg.hidden = false;
      msg.textContent = (url && tok)
        ? "✓ Conexión guardada localmente en este navegador."
        : "Conexión limpiada.";
    }
    if (url && tok) cargarBandejaCorreos();
  });

  $("btn-calc-mail-probar")?.addEventListener("click", async () => {
    const url = ($("calc-mail-url")?.value || "").trim();
    const tok = ($("calc-mail-token")?.value || "").trim();
    const msg = $("calc-mail-cfg-msg");
    if (msg) { msg.hidden = false; msg.textContent = "Probando conexión con retenciones@beval.biz..."; }
    try {
      const res = await mailFetchApi({ action: "ping", _overrideUrl: url, _overrideToken: tok });
      if (res.correo) mailState.cuenta = res.correo;
      try {
        localStorage.setItem(STORAGE_KEY_MAIL_URL, url);
        localStorage.setItem(STORAGE_KEY_MAIL_TOKEN, tok);
      } catch {}
      actualizarBadgeCorreoCalc();
      const ver = String(res.version || "1.0.0");
      mailState.bridgeVersion = ver;
      if (ver < "1.6.0") {
        if (msg) msg.textContent = `✓ Conectado a ${mailState.cuenta} (Puente v${ver}). Falta publicar v1.6.0 en script.google.com ("📋 Copiar Script" -> Pegar -> Implementar -> Gestionar implementaciones -> Lápiz -> Nueva versión) para activar Responder a todos los copiados y colores Amarillo/Azul.`;
      } else {
        if (msg) msg.textContent = `✓ Conectado exitosamente a ${mailState.cuenta} (Puente v${ver} · Responder a todos activo).`;
        mailFetchApi({ action: "colorear_etiquetas", _overrideUrl: url, _overrideToken: tok }).catch(() => {});
      }
      cargarBandejaCorreos();
    } catch (err) {
      if (msg) msg.textContent = `✕ No se pudo conectar: ${err.message || err}`;
    }
  });

  $("btn-calc-mail-colores")?.addEventListener("click", async () => {
    const url = ($("calc-mail-url")?.value || "").trim();
    const tok = ($("calc-mail-token")?.value || "").trim();
    const msg = $("calc-mail-cfg-msg");
    if (msg) { msg.hidden = false; msg.textContent = "Aplicando colores Amarillo (Procesado) y Azul (Rechazado) en Gmail..."; }
    try {
      const res = await mailFetchApi({ action: "colorear_etiquetas", _overrideUrl: url, _overrideToken: tok });
      const act = Array.isArray(res.actualizadas) && res.actualizadas.length ? res.actualizadas.join(", ") : "todas las etiquetas";
      if (msg) msg.textContent = `✓ Etiquetas coloreadas en Gmail (${act}): Amarillo = RETENCIÓN/Procesado, Azul = RETENCIÓN/Rechazado.`;
      aviso("✓ Colores Amarillo y Azul aplicados en Gmail");
    } catch (err) {
      const errMsg = String(err && err.message ? err.message : err);
      if (/no reconocida|colorear_etiquetas/i.test(errMsg)) {
        if (msg) msg.textContent = "⚠️ El Apps Script publicado en Gmail aún es una versión anterior. Pulsa '📋 Copiar Script', pégalo en script.google.com, ejecuta 'configurarColoresEtiquetas' e implementa una Nueva versión.";
      } else {
        if (msg) msg.textContent = `✕ No se pudo colorear etiquetas: ${errMsg}`;
      }
    }
  });

  $("btn-calc-mail-copiar-gs")?.addEventListener("click", async () => {
    try {
      const r = await fetch("./correo_retenciones/correo_retenciones_apps_script.gs");
      if (!r.ok) throw new Error("No disponible por fetch");
      const code = await r.text();
      await copiarTextoSoftland(code, $("btn-calc-mail-copiar-gs"));
      aviso("Código Apps Script copiado. Pégalo en script.google.com");
    } catch {
      aviso("Abre el archivo correo_retenciones/correo_retenciones_apps_script.gs en tu carpeta y cópialo.");
    }
  });

  $("btn-calc-mail-sync")?.addEventListener("click", () => cargarBandejaCorreos());

  $("calc-mail-filtros")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-mail-filtro]");
    if (!btn) return;
    cargarBandejaCorreos(btn.dataset.mailFiltro);
  });

  $("calc-mail-buscar")?.addEventListener("input", (e) => {
    mailState.busqueda = e.target.value || "";
    renderListaCorreosCalc();
  });

  $("calc-mail-lista")?.addEventListener("click", (e) => {
    const btnCopyGs = e.target.closest("[data-mail-copy-gs]");
    if (btnCopyGs) {
      e.stopPropagation();
      $("btn-calc-mail-copiar-gs")?.click();
      return;
    }
    const btnDesc = e.target.closest("[data-mail-descartar-idx]");
    if (btnDesc) {
      e.stopPropagation();
      descartarCorreoSinResponder(Number(btnDesc.dataset.mailDescartarIdx));
      return;
    }
    const btnReabrirDesc = e.target.closest("[data-mail-reabrir-desc]");
    if (btnReabrirDesc) {
      e.stopPropagation();
      const thId = btnReabrirDesc.dataset.mailReabrirDesc;
      mailState.descartadosPagina.delete(thId);
      guardarDescartadosPaginaMail();
      const it = mailState.items.find((x) => x.threadId === thId);
      if (it && it.estado === "descartado") it.estado = "pendiente";
      actualizarBadgeCorreoCalc();
      renderListaCorreosCalc();
      aviso("Correo devuelto a pendientes en Recibidos");
      return;
    }
    const btnRest = e.target.closest("[data-mail-restaurar]");
    if (btnRest) {
      e.stopPropagation();
      restaurarCorreoDescartado(btnRest.dataset.mailRestaurar);
      return;
    }
    const row = e.target.closest("[data-mail-idx]");
    if (!row) return;
    abrirCorreoEnCalculadora(Number(row.dataset.mailIdx), 0);
  });

  $("btn-mail-descartar")?.addEventListener("click", () => {
    if (mailState.activoIdx >= 0) abrirModalRespuestaCorreo("descartado");
  });

  $("calc-mail-adjuntos-pills")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-mail-adj-idx]");
    if (!btn) return;
    abrirCorreoEnCalculadora(mailState.activoIdx, Number(btn.dataset.mailAdjIdx));
  });

  $("btn-mail-ant")?.addEventListener("click", () => {
    if (mailState.activoIdx > 0) abrirCorreoEnCalculadora(mailState.activoIdx - 1, 0);
  });

  $("btn-mail-sig")?.addEventListener("click", () => {
    if (mailState.activoIdx + 1 < mailState.items.length) abrirCorreoEnCalculadora(mailState.activoIdx + 1, 0);
  });

  $("btn-mail-cerrar-activo")?.addEventListener("click", () => {
    mailState.activoIdx = -1;
    renderBarraCorreoActivo();
    renderListaCorreosCalc();
  });

  $("btn-mail-aprobar")?.addEventListener("click", () => abrirModalRespuestaCorreo("aprobado"));
  $("btn-mail-rechazar")?.addEventListener("click", () => abrirModalRespuestaCorreo("rechazado"));
  $("btn-mail-enviar-parcial")?.addEventListener("click", async () => {
    const item = mailState.items[mailState.activoIdx];
    if (!item) return;
    const todosRes = obtenerSlotsCorreo(item).map((s) => s.res).filter(Boolean);
    const resultadosRespuesta = todosRes.filter((r) => r.modo !== "descartado");
    if (resultadosRespuesta.length === 0) {
      aviso("Guarda primero al menos una aprobación o rechazo antes de enviar.");
      return;
    }
    const btnP = $("btn-mail-enviar-parcial");
    if (btnP) { btnP.disabled = true; btnP.textContent = "Enviando..."; }
    try {
      await enviarRespuestaConsolidadaCorreo(item, todosRes, resultadosRespuesta, true);
    } catch (err) {
      aviso("Error al enviar respuesta al correo: " + (err.message || err));
      if (btnP) btnP.disabled = false;
      renderBarraCorreoActivo();
    }
  });
  $("btn-mail-resp-x")?.addEventListener("click", cerrarModalRespuestaCorreo);
  $("btn-mail-resp-cancel")?.addEventListener("click", cerrarModalRespuestaCorreo);

  $("mail-notas-chips")?.addEventListener("click", (e) => {
    const del = e.target.closest("[data-del-nota-id]");
    if (del) {
      e.stopPropagation();
      const id = del.dataset.delNotaId;
      const modo = modoModalNormalizado(mailState.modalModo);
      const data = cargarNotasRapidasMail()._custom;
      data[modo] = (data[modo] || []).filter((n) => n.id !== id);
      guardarNotasRapidasCustom(data);
      renderNotasRapidasChipsModal();
      aviso("Nota rápida eliminada");
      return;
    }
    const chip = e.target.closest("[data-nota-texto]");
    if (!chip) return;
    const ta = $("mail-resp-texto");
    if (!ta) return;
    const txt = chip.dataset.notaTexto || "";
    const actual = ta.value.trim();
    if (!actual) {
      ta.value = txt;
    } else if (actual.includes(txt)) {
      ta.value = actual.replace(txt, "").replace(/\n{3,}/g, "\n\n").trim();
    } else {
      ta.value = `${actual}\n\n${txt}`;
    }
    renderNotasRapidasChipsModal();
  });

  $("btn-mail-guardar-nota")?.addEventListener("click", () => {
    const txt = ($("mail-resp-texto")?.value || "").trim();
    if (!txt) {
      aviso("Escribe primero el comentario abajo para guardarlo como nota rápida.");
      return;
    }
    const modo = modoModalNormalizado(mailState.modalModo);
    const full = cargarNotasRapidasMail();
    if ((full[modo] || []).some((n) => n.texto === txt)) {
      aviso("Esa nota rápida ya existe.");
      return;
    }
    const custom = full._custom;
    if (!Array.isArray(custom[modo])) custom[modo] = [];
    custom[modo].push({ id: `usr-${Date.now()}`, texto: txt, fija: false });
    guardarNotasRapidasCustom(custom);
    renderNotasRapidasChipsModal();
    aviso("✓ Nota rápida guardada para próximos correos");
  });

  $("btn-mail-insertar-audit")?.addEventListener("click", () => {
    const errTxt = obtenerResumenErroresAuditoriaTexto();
    if (errTxt && $("mail-resp-texto")) {
      $("mail-resp-texto").value = errTxt;
      renderNotasRapidasChipsModal();
    }
  });

  $("mail-resp-texto")?.addEventListener("input", () => renderNotasRapidasChipsModal());

  async function enviarRespuestaConsolidadaCorreo(item, todosRes, resultadosRespuesta, enviarCorreo = true) {
    const cantAprob = resultadosRespuesta.filter((r) => r.modo !== "rechazado").length;
    const cantRech = resultadosRespuesta.filter((r) => r.modo === "rechazado").length;
    const estadoFinal = (cantAprob > 0 && cantRech > 0) ? "mixto" : (cantRech > 0 ? "rechazado" : "aprobado");
    const textoPlanoFinal = resultadosRespuesta.length > 1
      ? resultadosRespuesta.map((r, i) => `Comprobante ${i + 1} (${r.datos?.nroComp || r.nombreArchivo}) - ${r.modo.toUpperCase()}: ${r.mensaje}`).join("\n\n")
      : (resultadosRespuesta[0]?.mensaje || "");
    const htmlBody = enviarCorreo ? construirHtmlRespuestaConsolidadaCorreo(resultadosRespuesta) : "";

    await mailFetchApi({
      action: "responder",
      threadId: item.threadId,
      messageId: item.messageId,
      estado: estadoFinal,
      tieneAprobados: cantAprob > 0,
      tieneRechazados: cantRech > 0,
      mensaje: textoPlanoFinal,
      htmlBody,
      enviarCorreo,
    });
    item.estado = estadoFinal;
    item._conteoRes = {
      aprobados: cantAprob,
      rechazados: cantRech,
      descartados: todosRes.length - resultadosRespuesta.length,
    };
    item.reenvioConAdjunto = false;
    item.isUnread = false;
    registrarRespondidoSesion(item.threadId, estadoFinal);
    mailState.descartadosPagina.delete(item.threadId);
    guardarDescartadosPaginaMail();
    guardarProgresoSlotsSesion(item.threadId, null);
    cerrarModalRespuestaCorreo();
    actualizarBadgeCorreoCalc();
    renderBarraCorreoActivo();
    renderListaCorreosCalc();

    const cantDesc = todosRes.length - resultadosRespuesta.length;
    const notaDesc = cantDesc > 0 ? ` · ${cantDesc} descartado(s) guardado(s)` : "";
    aviso(
      estadoFinal === "mixto"
        ? `✓✕ Correo respondido (${cantAprob} aprob., ${cantRech} rech.)${notaDesc} (${item.subject})`
        : (estadoFinal === "aprobado"
          ? `✓ Correo aprobado${enviarCorreo ? ` y respondido (${resultadosRespuesta.length} comp.)` : ""}${notaDesc} (${item.subject})`
          : `✕ Correo respondido con rechazo (${resultadosRespuesta.length} comp.)${notaDesc} (${item.subject})`)
    );
    if ($("chk-calc-auto-archivar")?.checked) {
      const noArchivadosAun = todosRes.filter((r) => r && !r._yaArchivado);
      if (noArchivadosAun.length > 0) {
        noArchivadosAun.forEach((r) => { r._yaArchivado = true; });
        archivarResultadosCorreo(noArchivadosAun, item).catch((e) => console.warn("Auto-archivar:", e));
      }
    }
    avanzarSiguienteCorreoOCerrar(mailState.activoIdx);
    return estadoFinal;
  }

  $("btn-mail-resp-confirmar")?.addEventListener("click", async () => {
    const item = mailState.items[mailState.activoIdx];
    if (!item) return;
    const adjs = item.adjuntos || [];
    const curAdjIdx = mailState.activoAdjIdx || 0;
    const curCompIdx = calcState.pdfCompIdx || 0;
    const curSlotKey = claveSlotCorreo(curAdjIdx, curCompIdx);
    const slots = obtenerSlotsCorreo(item);
    const curSlotPos = Math.max(0, slots.findIndex((s) => s.slotKey === curSlotKey));
    const totalSlots = Math.max(1, slots.length);
    const mensaje = ($("mail-resp-texto")?.value || "").trim();
    const pendientesOtros = obtenerSlotsPendientesEnCorreo(item, curAdjIdx, curCompIdx);
    const quedanMasSlots = pendientesOtros.length > 0;
    const esModoDescarte = mailState.modalModo === "descartado";
    const forzarEnvioInmediato = esModoDescarte ? false : Boolean($("mail-resp-enviar-chk")?.checked);
    const enviarCorreo = quedanMasSlots ? forzarEnvioInmediato : forzarEnvioInmediato;

    if ((quedanMasSlots || enviarCorreo) && !mensaje) {
      aviso("Escribe o selecciona un mensaje antes de continuar.");
      return;
    }

    // Guardar decisión y captura exacta de ESTE comprobante/adjunto
    if (!item._resultadosSlots) item._resultadosSlots = {};
    const resActual = {
      slotKey: curSlotKey,
      adjIdx: curAdjIdx,
      compIdx: curCompIdx,
      nombreArchivo: adjs[curAdjIdx]?.name || `Comprobante_${curAdjIdx + 1}`,
      modo: mailState.modalModo,
      mensaje,
      datos: obtenerDatosResumenComprobanteMail(),
      snap: snapshotDatosParaArchivar(mailState.modalModo, mensaje),
      uiState: capturarUiStateComprobanteActual(),
      fileObj: item._cacheFiles?.[curAdjIdx] || calcState.ultimoArchivo || null,
    };
    item._resultadosSlots[curSlotKey] = resActual;
    guardarProgresoSlotsSesion(item.threadId, item._resultadosSlots);

    const avanzarASlot = (proxSlot, msgAviso) => {
      aviso(msgAviso);
      if (proxSlot.adjIdx === curAdjIdx && (calcState.pdfComprobantes || []).length > 1) {
        seleccionarPdfComprobante(proxSlot.compIdx);
      } else {
        abrirCorreoEnCalculadora(mailState.activoIdx, proxSlot.adjIdx, proxSlot.compIdx);
      }
    };

    // El descarte es control local de la página (nunca se menciona en el correo):
    // - Si quedan más comprobantes por revisar en el correo, pasa al siguiente.
    // - Si era el ÚLTIMO comprobante y ya había otros aprobados/rechazados, envía automáticamente la respuesta de esos válidos y finaliza el correo.
    // - Si TODOS fueron descartados, lo guarda como descartado en localStorage y lo saca de Recibidos sin enviar correo.
    if (esModoDescarte) {
      if ($("chk-calc-auto-archivar")?.checked && !resActual._yaArchivado) {
        resActual._yaArchivado = true;
        guardarProgresoSlotsSesion(item.threadId, item._resultadosSlots);
        archivarResultadosCorreo([resActual], item).catch((e) => console.warn("Auto-archivar descarte:", e));
      }
      const todosSlotsActuales = obtenerSlotsCorreo(item).map((s) => s.res).filter(Boolean);
      const validosPendEnvio = todosSlotsActuales.filter((r) => r && r.modo !== "descartado");
      if (quedanMasSlots) {
        cerrarModalRespuestaCorreo();
        renderPdfComprobantesBar();
        renderBarraCorreoActivo();
        const prox = pendientesOtros[0];
        const proxPos = slots.findIndex((s) => s.slotKey === prox.slotKey) + 1;
        avanzarASlot(prox, `⊘ Descarte guardado en página (${curSlotPos + 1}/${totalSlots}) · Cargando ${proxPos}/${totalSlots}...`);
      } else if (validosPendEnvio.length > 0) {
        const btn = $("btn-mail-resp-confirmar");
        if (btn) { btn.disabled = true; btn.textContent = "Finalizando y enviando..."; }
        try {
          await enviarRespuestaConsolidadaCorreo(item, todosSlotsActuales, validosPendEnvio, true);
        } catch (err) {
          aviso("Error al finalizar y enviar respuesta al correo: " + (err.message || err));
          if (btn) { btn.disabled = false; btn.textContent = `⊘ Descartar este y Enviar (${validosPendEnvio.length})`; }
          renderBarraCorreoActivo();
        }
      } else {
        cerrarModalRespuestaCorreo();
        item.estado = "descartado";
        item.reenvioConAdjunto = false;
        mailState.descartadosPagina.add(item.threadId);
        guardarDescartadosPaginaMail();
        guardarProgresoSlotsSesion(item.threadId, null);
        aviso(`⊘ Correo descartado en página (sin enviar correo): ${item.subject}`);
        avanzarSiguienteCorreoOCerrar(mailState.activoIdx);
      }
      return;
    }

    // Si aún quedan comprobantes/adjuntos pendientes y NO pidió envío inmediato, pasar al siguiente uno a uno
    if (quedanMasSlots && !forzarEnvioInmediato) {
      cerrarModalRespuestaCorreo();
      renderPdfComprobantesBar();
      renderBarraCorreoActivo();
      const prox = pendientesOtros[0];
      const proxPos = slots.findIndex((s) => s.slotKey === prox.slotKey) + 1;
      avanzarASlot(prox, `✓ Comprobante ${curSlotPos + 1}/${totalSlots} (${resActual.datos?.nroComp || "—"}) guardado · Cargando ${proxPos}/${totalSlots}...`);
      return;
    }

    // Todos los comprobantes revisados O usuario activó envío inmediato: consolidar seguimiento completo
    const todosRes = obtenerSlotsCorreo(item).map((s) => s.res).filter(Boolean);
    const resultadosRespuesta = todosRes.filter((r) => r.modo !== "descartado");

    if (resultadosRespuesta.length === 0) {
      item.estado = "descartado";
      item.reenvioConAdjunto = false;
      mailState.descartadosPagina.add(item.threadId);
      guardarDescartadosPaginaMail();
      guardarProgresoSlotsSesion(item.threadId, null);
      cerrarModalRespuestaCorreo();
      if ($("chk-calc-auto-archivar")?.checked) {
        const noArchivadosAun = todosRes.filter((r) => r && !r._yaArchivado);
        if (noArchivadosAun.length > 0) {
          noArchivadosAun.forEach((r) => { r._yaArchivado = true; });
          archivarResultadosCorreo(noArchivadosAun, item).catch((e) => console.warn("Auto-archivar descarte:", e));
        }
      }
      aviso(`⊘ ${todosRes.length} comprobante(s) archivado(s) en Descartados sin enviar correo (${item.subject})`);
      avanzarSiguienteCorreoOCerrar(mailState.activoIdx);
      return;
    }

    const estadoPrev = resultadosRespuesta.some((r) => r.modo === "rechazado") ? "rechazado" : "aprobado";
    const btn = $("btn-mail-resp-confirmar");
    if (btn) { btn.disabled = true; btn.textContent = "Enviando..."; }
    try {
      await enviarRespuestaConsolidadaCorreo(item, todosRes, resultadosRespuesta, enviarCorreo);
      renderPdfComprobantesBar();
    } catch (err) {
      aviso("Error al responder correo: " + (err.message || err));
      if (btn) {
        btn.disabled = false;
        btn.textContent = resultadosRespuesta.length > 1
          ? `✓ Confirmar y Enviar (${resultadosRespuesta.length} comprobantes)`
          : (estadoPrev === "rechazado" ? "✕ Confirmar y Enviar Rechazo" : "✓ Confirmar y Enviar Aprobación");
      }
    }
  });

  // =========================================================================
  // ARCHIVADOR LOCAL EN 3 CARPETAS (Procesados / Rechazados / Descartados)
  // =========================================================================
  const ARCH_CARPETAS = ["Procesados", "Rechazados", "Descartados"];

  function abrirDbArchivador() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error("IndexedDB no disponible"));
      const req = indexedDB.open("beval_archivador_db", 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains("handles")) {
          req.result.createObjectStore("handles");
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function guardarDirHandleArchivador(handle) {
    try {
      const db = await abrirDbArchivador();
      await new Promise((res, rej) => {
        const tx = db.transaction("handles", "readwrite");
        tx.objectStore("handles").put(handle, "carpeta_raiz");
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error);
      });
    } catch (e) {
      console.warn("No se pudo guardar handle en IndexedDB:", e);
    }
  }

  async function asegurarTresCarpetasArchivador(handle) {
    if (!handle) return;
    for (const c of ARCH_CARPETAS) {
      await handle.getDirectoryHandle(c, { create: true });
    }
  }

  async function restaurarDirHandleArchivador() {
    try {
      const db = await abrirDbArchivador();
      const handle = await new Promise((res, rej) => {
        const tx = db.transaction("handles", "readonly");
        const g = tx.objectStore("handles").get("carpeta_raiz");
        g.onsuccess = () => res(g.result || null);
        g.onerror = () => rej(g.error);
      });
      if (handle) {
        archState.dirHandle = handle;
        archState.nombreCarpeta = handle.name || "Carpeta local";
        actualizarUiArchivador();
      }
    } catch {}
  }

  function sanitizarNombreArchivoWin(txt, maxLen = 64) {
    return String(txt || "")
      .replace(/[\\/:*?"<>|]/g, "-")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, maxLen)
      .replace(/[. ]+$/, "") || "SIN_NOMBRE";
  }

  function actualizarUiArchivador() {
    const dot = $("calc-arch-dot");
    const txt = $("calc-arch-txt");
    const lbl = $("calc-arch-carpeta-lbl");
    const btnElegir = $("btn-calc-elegir-carpeta");
    const soportaDir = typeof window.showDirectoryPicker === "function";
    const modoMovilArchivos = !soportaDir && localStorage.getItem("beval_arch_movil_ok") === "1";
    const nHist = archState.historial.length;
    if (dot) dot.className = (archState.dirHandle || modoMovilArchivos) ? "calc-dot ok" : "calc-dot";
    if (txt) {
      txt.textContent = archState.dirHandle
        ? `📁 ${archState.nombreCarpeta} (${nHist})`
        : (modoMovilArchivos
            ? (nHist > 0 ? `📁 Archivos (${nHist})` : "📁 Archivos")
            : (nHist > 0 ? `📁 Archivador (${nHist})` : "📁 Archivador"));
    }
    if (btnElegir && !soportaDir) {
      btnElegir.textContent = modoMovilArchivos ? "✓ Modo Archivos activo (iPhone)" : "📂 Activar Guardar en Archivos";
    }
    if (lbl) {
      if (archState.dirHandle) {
        lbl.innerHTML = `Carpeta activa: <strong>${esc(archState.nombreCarpeta)}</strong> · 3 subcarpetas automáticas: <code>Procesados</code>, <code>Rechazados</code> y <code>Descartados</code>.`;
      } else if (!soportaDir) {
        lbl.innerHTML = modoMovilArchivos
          ? `<strong>Modo Archivos activo:</strong> al tocar <strong>Guardar</strong> en un comprobante se abrirá <em>Guardar en Archivos</em> de tu teléfono para elegir la carpeta exacta (iPhone o iCloud).`
          : `En iPhone/Safari, Apple bloquea el acceso automático a carpetas; activa <strong>Modo Archivos</strong> para elegir tu carpeta en <em>Archivos / iCloud</em> al guardar cada comprobante.`;
      } else {
        lbl.innerHTML = `Elige una carpeta en tu PC para crear <code>Procesados</code>, <code>Rechazados</code> y <code>Descartados</code>, y descargar todo con N° Comprobante y Factura/NC.`;
      }
    }
    renderArchivadorDrawer();
  }

  function renderArchivadorDrawer() {
    const cont = $("calc-arch-historial");
    const cnt = $("calc-arch-conteo");
    document.querySelectorAll("#calc-arch-filtros .calc-mail-ftab").forEach((b) => {
      b.classList.toggle("activa", b.dataset.archFiltro === archState.filtro);
    });
    const lista = (archState.historial || []).filter((h) => {
      if (archState.filtro === "todos") return true;
      return (h.categoria || "Procesados") === archState.filtro;
    });
    if (cnt) cnt.textContent = `${lista.length} archivado${lista.length === 1 ? "" : "s"}`;
    if (!cont) return;
    if (lista.length === 0) {
      cont.innerHTML = `<div class="calc-mail-vacio">No hay comprobantes en <b>${archState.filtro === "todos" ? "esta sesión" : esc(archState.filtro)}</b>.</div>`;
      return;
    }
    cont.innerHTML = lista.slice(0, 50).map((h) => {
      const cat = h.categoria || "Procesados";
      return `
      <div class="calc-arch-row">
        <div class="calc-arch-row-info">
          <strong>${esc(h.nombreArchivo || h.concepto || h.comprobante || "Comprobante")}</strong>
          <span>${esc(h.carpetaRel || "")} · ${esc(h.agente || "")} · ${esc(h.fechaArchivo || "")}${h.motivo ? ` · Motivo: ${esc(h.motivo)}` : ""}</span>
        </div>
        <span class="calc-arch-pill ${esc(cat)}">${esc(cat)} · $${esc(h.montoUsd || "0.00")}</span>
      </div>`;
    }).join("");
  }

  async function elegirCarpetaArchivador() {
    if (!window.showDirectoryPicker) {
      try { localStorage.setItem("beval_arch_movil_ok", "1"); } catch {}
      actualizarUiArchivador();
      aviso("✓ Listo: en iPhone/móvil al tocar Guardar podrás elegir tu carpeta en Archivos / iCloud.");
      return null;
    }
    try {
      const handle = await window.showDirectoryPicker({ mode: "readwrite" });
      await asegurarTresCarpetasArchivador(handle);
      archState.dirHandle = handle;
      archState.nombreCarpeta = handle.name || "Archivador";
      await guardarDirHandleArchivador(handle);
      actualizarUiArchivador();
      aviso(`✓ Carpeta vinculada con Procesados, Rechazados y Descartados: ${archState.nombreCarpeta}`);
      return handle;
    } catch (err) {
      if (err?.name !== "AbortError") {
        aviso("No se pudo abrir la carpeta: " + (err.message || err));
      }
      return null;
    }
  }

  async function verificarPermisoDirArchivador(handle) {
    if (!handle) return false;
    if (typeof handle.queryPermission === "function") {
      const st = await handle.queryPermission({ mode: "readwrite" });
      if (st === "granted") return true;
      if (typeof handle.requestPermission === "function") {
        const req = await handle.requestPermission({ mode: "readwrite" });
        return req === "granted";
      }
    }
    return true;
  }

  function snapshotDatosParaArchivar(modo = "aprobado", motivo = "") {
    const nroComp = ($("calc-nro-comp")?.value || "").trim() || "SIN_COMP";
    const fechaComp = ($("calc-fecha-comp")?.value || "").trim() || new Date().toISOString().slice(0, 10);
    const codCli = ($("calc-codigo-cliente")?.value || "").trim();
    const nomCli = ($("calc-agente-nombre")?.value || "").trim() || "Cliente";
    const concepto = ($("sf-val-concepto")?.value || "").trim() || construirConceptoSugerido(nroComp, calcState.docs, false);
    const montoUsd = ($("sf-val-monto")?.textContent || "0.00").trim();
    const tasaDoc = ($("sf-val-tasa")?.textContent || "0.0000").trim();
    const dMail = obtenerDatosResumenComprobanteMail();
    const docsClon = (calcState.docs || [])
      .filter((d) => d.numero_factura || d.numero_nc || d.retenido_bs > 0)
      .map((d) => ({ ...d }));
    const esSoloNc = docsClon.some((d) => d.tipo_doc === "NC") && !docsClon.some((d) => d.tipo_doc === "FACTURA");
    const nombreFallback = ($("calc-archivo-nombre")?.textContent || "").trim();
    return {
      nroComp: modo === "descartado" && nroComp === "SIN_COMP" ? "DESCARTADO" : nroComp,
      fechaComp,
      codCli,
      agente: nomCli,
      concepto,
      montoUsd,
      tasaDoc,
      tipoImp: dMail.tipoImp,
      montoBsTxt: dMail.montoBsTxt,
      selloEstado: calcState.selloEstado,
      selloDetalle: calcState.selloDetalle,
      motivo: String(motivo || "").trim(),
      nombreFallback: nombreFallback && nombreFallback !== "Sin documento cargado" ? nombreFallback : "",
      ruta: modo === "descartado"
        ? "Descartado (adjunto omitido)"
        : (esSoloNc
          ? `Débito -> Otro Débito (${subtipoSoftlandTexto(calcState.tipoImpuesto, true)})`
          : `Crédito -> Otro Crédito (${subtipoSoftlandTexto(calcState.tipoImpuesto, false)})`),
      docs: docsClon,
      modo,
    };
  }

  function etiquetasDocsParaNombreArchivo(docs) {
    const tokens = [];
    const vistos = new Set();
    (docs || []).forEach((d) => {
      let tk = "";
      if (d.tipo_doc === "NC") {
        const nNc = String(d.numero_nc || "").trim();
        const nFac = String(d.numero_factura || "").trim();
        tk = nNc ? (nFac ? `NC ${nNc} (${nFac})` : `NC ${nNc}`) : (nFac ? `NC (${nFac})` : "");
      } else {
        tk = String(d.numero_factura || "").trim();
      }
      if (tk && !vistos.has(tk)) {
        vistos.add(tk);
        tokens.push(tk);
      }
    });
    return tokens;
  }

  function construirNombreBaseArchivoComprobante(snap, fallbackName = "SIN_FACT") {
    const comp = sanitizarNombreArchivoWin(snap?.nroComp || "SIN_COMP", 24);
    const tks = etiquetasDocsParaNombreArchivo(snap?.docs || []);
    const fbSinExt = String(fallbackName || "SIN_FACT").replace(/\.(pdf|png|jpe?g|jfif|webp|bmp|gif|tiff?|xlsx?|xlsm|ods|csv|docx?)$/i, "");
    const docsStr = tks.length > 0
      ? sanitizarNombreArchivoWin(tks.slice(0, 6).join(" - ") + (tks.length > 6 ? ` (+${tks.length - 6})` : ""), 90)
      : sanitizarNombreArchivoWin(fbSinExt, 60);
    return sanitizarNombreArchivoWin(`${comp} - ${docsStr}`, 130);
  }

  function construirTextoResumenArchivo(snap, categoria) {
    const lineasDocs = (snap.docs || []).map((d, i) => {
      const esNc = d.tipo_doc === "NC";
      const idTxt = esNc ? `N/C ${d.numero_nc || "—"} (Afecta Fact. ${d.numero_factura || "—"})` : `Factura ${d.numero_factura || "—"}`;
      const usdDoc = d.tasa_bcv > 0 ? fmtDot2(d.retenido_bs / d.tasa_bcv) : "0.00";
      return `${i + 1}. ${idTxt} | Fecha Factura: ${d.fecha_emision || "—"} | Tasa BCV: ${fmtDot4(d.tasa_bcv)} | Base Bs: ${fmtBs(d.base_bs)} | %: ${d.porcentaje}% | Ret Bs: ${fmtBs(d.retenido_bs)} | USD: ${esNc ? "-" : ""}$${usdDoc}`;
    });
    return [
      "================================================================",
      `COMPROBANTE ARCHIVADO (${categoria.toUpperCase()}) — PORTAL BEVAL`,
      "================================================================",
      `Carpeta      : ${categoria}`,
      `Archivado el : ${new Date().toLocaleString("es-VE")}`,
      `Concepto     : ${snap.concepto || "—"}`,
      `N° Comprob.  : ${snap.nroComp || "—"}`,
      `Tipo Impuesto: ${snap.tipoImp || "IVA"}`,
      `Ruta Softland: ${snap.ruta || "—"}`,
      `Cliente Cod. : ${snap.codCli || "—"}`,
      `Agente Ret.  : ${snap.agente || "—"}`,
      `Fecha Comp.  : ${snap.fechaComp || "—"}`,
      `Sello Agente : ${snap.selloEstado || "—"} (${snap.selloDetalle || "—"})`,
      `Monto Softl. : $${snap.montoUsd || "0.00"} (Tasa ${snap.tasaDoc || "0.0000"}) · Bs. ${snap.montoBsTxt || "—"}`,
      ...(snap.motivo ? [`Motivo/Nota  : ${snap.motivo}`] : []),
      "",
      "DOCUMENTOS (FACTURAS / NOTAS DE CRÉDITO):",
      ...(lineasDocs.length ? lineasDocs : ["(Sin renglones detallados)"]),
      "================================================================",
    ].join("\r\n");
  }

  async function archivarRegistroEnCarpeta(categoriaRaw, snap, archivosLista = [], opts = {}) {
    const categoria = ARCH_CARPETAS.includes(categoriaRaw) ? categoriaRaw : "Procesados";
    if (categoria === "Procesados") {
      (snap.docs || []).forEach((d) => {
        if (d.tipo_doc === "FACTURA" && d.numero_factura && d.fecha_emision) {
          registrarFacturaEnIndiceLocal(d.numero_factura, d.fecha_emision, snap.codCli || "", snap.agente || "", snap.nroComp || "");
        }
      });
    }

    const baseName = construirNombreBaseArchivoComprobante(snap, snap.nombreFallback || "SIN_FACT");
    const resumenTexto = construirTextoResumenArchivo(snap, categoria);

    // Blindaje anti-duplicados: verificar si este comprobante ya está registrado en la misma carpeta
    const candidatoHist = {
      categoria,
      comprobante: snap.nroComp,
      concepto: snap.concepto,
      nombreArchivo: baseName,
    };
    const claveCand = claveUnicaHistorialArch(candidatoHist);
    const yaEnHistorial = (archState.historial || []).some((h) => claveUnicaHistorialArch(h) === claveCand);

    let handle = archState.dirHandle;
    if (!handle && !opts.silenciosoSiSinCarpeta && window.showDirectoryPicker) {
      handle = await elegirCarpetaArchivador();
    }

    if (yaEnHistorial && !opts.forzarReemplazo) {
      // Si la carpeta local existe, comprobar si el archivo físico también ya existe en disco
      let existeEnDisco = false;
      if (handle && archState.dirHandle) {
        try {
          const okPermCheck = await verificarPermisoDirArchivador(handle);
          if (okPermCheck) {
            const subCheck = await handle.getDirectoryHandle(categoria, { create: false });
            const fObj0 = archivosLista?.[0];
            const mExt0 = String(fObj0?.name || "comprobante.pdf").match(/(\.[a-z0-9]{2,5})$/i);
            const ext0 = mExt0 ? mExt0[1].toLowerCase() : ".pdf";
            const fCheck = archivosLista.length > 1 ? `${baseName}_1${ext0}` : `${baseName}${ext0}`;
            await subCheck.getFileHandle(fCheck, { create: false });
            existeEnDisco = true;
          }
        } catch {}
      }
      if (!handle || existeEnDisco || opts.silenciosoSiSinCarpeta) {
        if (!opts.sinAviso) {
          const etqRef = snap.nroComp && snap.nroComp !== "SIN_COMP" && snap.nroComp !== "DESCARTADO" ? snap.nroComp : baseName;
          aviso(`ℹ Ya estaba archivado en ${categoria} (no se duplicó): ${etqRef}`);
        }
        return false;
      }
    }

    let guardadoEnDisco = false;
    const nombresEscritos = [];
    if (handle) {
      const okPerm = await verificarPermisoDirArchivador(handle);
      if (okPerm) {
        await asegurarTresCarpetasArchivador(handle);
        const subCat = await handle.getDirectoryHandle(categoria, { create: true });

        // Guardar archivo(s) directamente en la carpeta (Procesados / Rechazados / Descartados) sin duplicar por nombre NI por contenido (SHA-256)
        if (!archState.hashesPorCat[categoria]) archState.hashesPorCat[categoria] = {};
        const mapaHashesCat = archState.hashesPorCat[categoria];
        for (let i = 0; i < archivosLista.length; i++) {
          const fObj = archivosLista[i];
          if (!fObj) continue;
          const origName = String(fObj.name || "comprobante.pdf");
          const mExt = origName.match(/(\.[a-z0-9]{2,5})$/i);
          const ext = mExt ? mExt[1].toLowerCase() : ".pdf";
          const suf = archivosLista.length > 1 ? `_${i + 1}` : "";
          const fName = `${baseName}${suf}${ext}`;
          const buf = await fObj.arrayBuffer();
          const fHash = await calcularHashArchivoArch(buf);

          // Si un PDF idéntico (ej. PDF multi-comprobante de 7 u 8 páginas) ya se guardó en esta carpeta, NO duplicarlo para no imprimirlo varias veces
          if (fHash && mapaHashesCat[fHash] && !opts.forzarReemplazo) {
            nombresEscritos.push(mapaHashesCat[fHash]);
            continue;
          }

          let yaExisteArchivo = false;
          try {
            await subCat.getFileHandle(fName, { create: false });
            yaExisteArchivo = true;
          } catch {}
          if (yaExisteArchivo && !opts.forzarReemplazo) {
            if (fHash) mapaHashesCat[fHash] = fName;
            nombresEscritos.push(fName);
            continue;
          }
          const fh = await subCat.getFileHandle(fName, { create: true });
          const wr = await fh.createWritable();
          await wr.write(buf);
          await wr.close();
          if (fHash) mapaHashesCat[fHash] = fName;
          nombresEscritos.push(fName);
        }

        // Guardar ficha Softland ordenada dentro de _Resumenes (reemplaza la misma ficha, nunca duplica)
        const subRes = await subCat.getDirectoryHandle("_Resumenes", { create: true });
        const fhTxt = await subRes.getFileHandle(`${baseName}.txt`, { create: true });
        const wrTxt = await fhTxt.createWritable();
        await wrTxt.write(resumenTexto);
        await wrTxt.close();
        guardadoEnDisco = true;
      }
    }

    const nombreMostrar = nombresEscritos[0] || `${baseName}`;
    const nuevoEntry = {
      categoria,
      comprobante: snap.nroComp,
      concepto: snap.concepto,
      nombreArchivo: nombreMostrar,
      agente: snap.agente,
      montoUsd: snap.montoUsd || "0.00",
      tipoImp: snap.tipoImp || "IVA",
      motivo: snap.motivo || "",
      carpetaRel: guardadoEnDisco ? `${archState.nombreCarpeta}/${categoria}` : `Historial (${categoria})`,
      fechaArchivo: new Date().toLocaleString("es-VE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }),
    };
    // Si existía una entrada con la misma clave, reemplazarla en lugar de duplicarla
    archState.historial = (archState.historial || []).filter((h) => claveUnicaHistorialArch(h) !== claveUnicaHistorialArch(nuevoEntry));
    archState.historial.unshift(nuevoEntry);
    guardarArchivadorLocal();
    actualizarUiArchivador();

    if (guardadoEnDisco && !opts.sinAviso) {
      aviso(`✓ Guardado en ${archState.nombreCarpeta}/${categoria}: ${nombreMostrar}`);
    } else if (!guardadoEnDisco && !opts.silenciosoSiSinCarpeta) {
      // En iPhone / Safari (sin showDirectoryPicker): abrir menú nativo "Guardar en Archivos" para elegir la carpeta exacta
      const filesParaCompartir = [];
      for (let i = 0; i < (archivosLista || []).length; i++) {
        const fObj = archivosLista[i];
        if (!fObj) continue;
        const origName = String(fObj.name || "comprobante.pdf");
        const mExt = origName.match(/(\.[a-z0-9]{2,5})$/i);
        const ext = mExt ? mExt[1].toLowerCase() : ".pdf";
        const suf = archivosLista.length > 1 ? `_${i + 1}` : "";
        try {
          const buf = await fObj.arrayBuffer();
          filesParaCompartir.push(new File([buf], `${categoria}_${baseName}${suf}${ext}`, { type: fObj.type || "application/pdf" }));
        } catch {}
      }
      const txtFile = new File([resumenTexto], `${categoria}_${baseName}_RESUMEN.txt`, { type: "text/plain;charset=utf-8" });
      filesParaCompartir.push(txtFile);

      let compartido = false;
      if (navigator.share && navigator.canShare && navigator.canShare({ files: filesParaCompartir })) {
        try {
          await navigator.share({
            files: filesParaCompartir,
            title: `${categoria} · ${baseName}`,
          });
          compartido = true;
          aviso(`✓ Comprobante listo (${categoria}). Elige "Guardar en Archivos" para guardarlo en tu carpeta.`);
        } catch (errShare) {
          if (errShare?.name === "AbortError") {
            compartido = true; // el usuario cerró el selector
          }
        }
      }
      if (!compartido) {
        for (const fOut of filesParaCompartir) {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(fOut);
          a.download = fOut.name;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 1500);
        }
        aviso(`✓ Descargado (${categoria}): ${filesParaCompartir[0]?.name || baseName}`);
      }
    }
    return guardadoEnDisco;
  }

  async function archivarResultadosCorreo(todosRes, item) {
    if (!Array.isArray(todosRes) || todosRes.length === 0) return;
    let countOk = 0;
    const pendientes = todosRes.filter((r) => r && !r._yaArchivado && !r._archivado);
    for (let i = 0; i < pendientes.length; i++) {
      const r = pendientes[i];
      r._yaArchivado = true;
      r._archivado = true;
      const cat = r.modo === "rechazado" ? "Rechazados" : (r.modo === "descartado" ? "Descartados" : "Procesados");
      const snap = r.snap || snapshotDatosParaArchivar(r.modo, r.mensaje || "");
      if (r.mensaje && !snap.motivo) snap.motivo = r.mensaje;
      if (r.modo === "descartado" && !snap.nombreFallback) snap.nombreFallback = r.nombreArchivo || item?.subject || "desc";
      const fileObj = r.fileObj || item?._cacheFiles?.[r.adjIdx] || calcState.ultimoArchivo;
      const ok = await archivarRegistroEnCarpeta(cat, snap, fileObj ? [fileObj] : [], {
        silenciosoSiSinCarpeta: true,
        sinAviso: pendientes.length > 1,
      });
      if (ok) countOk++;
    }
    if (pendientes.length > 1 && countOk > 0) {
      aviso(`✓ ${countOk} comprobantes del correo archivados en sus carpetas correspondientes`);
    }
  }

  async function archivarCorreoDescartado(item, estabaAbierto = false) {
    if (!item) return;
    const adjs = item.adjuntos || [];
    const files = [];
    if (archState.dirHandle) {
      for (let i = 0; i < adjs.length; i++) {
        if (item._cacheFiles?.[i]) {
          files.push(item._cacheFiles[i]);
        } else {
          try {
            const res = await mailFetchApi(construirPayloadAdjuntoMail(item, adjs[i]));
            files.push(base64AFile(res.base64, res.name || adjs[i].name, res.contentType || adjs[i].contentType));
          } catch {}
        }
      }
    }
    let snap = estabaAbierto ? snapshotDatosParaArchivar("descartado") : null;
    if (!snap || snap.nroComp === "SIN_COMP") {
      snap = {
        nroComp: snap && snap.nroComp !== "SIN_COMP" ? snap.nroComp : "DESCARTADO",
        fechaComp: fmtFechaCorreoCorta(item.date),
        codCli: snap?.codCli || "",
        agente: snap?.agente && snap.agente !== "Cliente" ? snap.agente : (item.from || "Remitente"),
        concepto: snap?.concepto || item.subject || "(Sin asunto)",
        montoUsd: snap?.montoUsd || "0.00",
        tasaDoc: snap?.tasaDoc || "0.0000",
        tipoImp: snap?.tipoImp || "IVA",
        montoBsTxt: snap?.montoBsTxt || "—",
        selloEstado: "pendiente",
        selloDetalle: "Descartado desde bandeja",
        ruta: "Descartado sin responder",
        docs: snap?.docs || [],
        nombreFallback: item.subject || adjs[0]?.name || "correo",
      };
    } else {
      snap.nombreFallback = item.subject || adjs[0]?.name || "correo";
    }
    await archivarRegistroEnCarpeta("Descartados", snap, files, { silenciosoSiSinCarpeta: true });
  }

  async function archivarComprobanteActual(opts = {}) {
    const categoria = opts.categoria || $("calc-arch-destino")?.value || "Procesados";
    const modoArch = categoria === "Rechazados" ? "rechazado" : (categoria === "Descartados" ? "descartado" : "aprobado");
    const snap = snapshotDatosParaArchivar(modoArch);
    const itemMail = mailState.items?.[mailState.activoIdx];
    const fileObj = itemMail?._cacheFiles?.[mailState.activoAdjIdx] || calcState.ultimoArchivo || null;
    const ok = await archivarRegistroEnCarpeta(categoria, snap, fileObj ? [fileObj] : [], opts);
    if ((calcState.pdfComprobantes || []).length > 1) {
      const curCompIdx = calcState.pdfCompIdx || 0;
      if (!calcState.pdfCompEstados) calcState.pdfCompEstados = {};
      calcState.pdfCompEstados[curCompIdx] = {
        modo: modoArch,
        datos: { nroComp: snap.nroComp },
        uiState: capturarUiStateComprobanteActual(),
      };
      renderPdfComprobantesBar();
      if (mailState.activoIdx < 0) {
        const sigLocal = (calcState.pdfComprobantes || []).findIndex((_, i) => i > curCompIdx && !calcState.pdfCompEstados[i]);
        const prevLocal = sigLocal >= 0 ? sigLocal : (calcState.pdfComprobantes || []).findIndex((_, i) => i !== curCompIdx && !calcState.pdfCompEstados[i]);
        if (prevLocal >= 0) {
          seleccionarPdfComprobante(prevLocal);
        }
      }
    }
    return ok;
  }

  $("btn-calc-archivador-toggle")?.addEventListener("click", () => {
    if (toggleDrawerCalculadora("calc-archivar-drawer")) {
      actualizarUiArchivador();
    }
  });
  $("calc-arch-filtros")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-arch-filtro]");
    if (!btn) return;
    archState.filtro = btn.dataset.archFiltro || "todos";
    renderArchivadorDrawer();
  });
  $("btn-calc-elegir-carpeta")?.addEventListener("click", elegirCarpetaArchivador);
  $("btn-calc-archivar")?.addEventListener("click", () => archivarComprobanteActual({ silenciosoSiSinCarpeta: false }));

  iniciar().catch((err) => {
    console.error("Error al iniciar aplicación:", err);
    $("cargando").textContent = "Error: " + err.message;
  });
})();