(() => {
  const C = window.APP_CONFIG || {};
  const sb = C.SUPABASE_URL && C.SUPABASE_KEY && typeof supabase !== "undefined"
    ? supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY)
    : null;
  const $ = (id) => document.getElementById(id);
  const POR_PAGINA = 50;
  const STORAGE_KEY_WS = "beval_ws_enviados_v1";
  const STORAGE_KEY_TEMA = "beval_tema";
  const STORAGE_KEY_TELS = "beval_telefonos_vendedores_custom";
  const STORAGE_KEY_COMPROBANTES = "beval_comprobantes_asociados_v1";
  const STORAGE_KEY_SESION = "beval_sesion_local_v1";
  const STORAGE_KEY_PAPELERA = "beval_papelera_facturas_v1";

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
  const cargarWsEnviados = () => {
    try {
      const guardado = localStorage.getItem(STORAGE_KEY_WS);
      return guardado ? new Set(JSON.parse(guardado)) : new Set();
    } catch {
      return new Set();
    }
  };

  const guardarWsEnviados = (set) => {
    try {
      localStorage.setItem(STORAGE_KEY_WS, JSON.stringify([...set]));
    } catch (e) {
      console.warn("No se pudo guardar en localStorage", e);
    }
  };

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

  let canalCredencialesRealtime = null;

  async function cargarCredencialesDesdeSupabase() {
    if (!sb) return false;
    try {
      const { data, error } = await sb
        .from("credenciales_vendedores")
        .select("asesor_key, usuario, clave, nombre, zona");
      if (error) {
        return false;
      }
      if (Array.isArray(data) && data.length > 0) {
        const g = cargarCredencialesCustom();
        data.forEach((row) => {
          const k = String(row.asesor_key || "").trim().toUpperCase();
          const u = String(row.usuario || "").trim();
          const c = String(row.clave || "").trim();
          if (!k || !u || !c) return;
          const item = {
            usuario: u,
            clave: c,
            nombre: row.nombre || k,
            zona: row.zona || "",
            fecha: new Date().toISOString()
          };
          g[k] = item;
          if (row.nombre && String(row.nombre).trim().toUpperCase() !== k) {
            g[String(row.nombre).trim().toUpperCase()] = item;
          }
          if (row.zona && String(row.zona).trim().toUpperCase() !== k) {
            g[String(row.zona).trim().toUpperCase()] = item;
          }
        });
        try {
          localStorage.setItem(STORAGE_KEY_CREDENCIALES, JSON.stringify(g));
        } catch {}
        if ($("vista-app") && !$("vista-app").hidden) {
          pintarVendedores();
          if (!$("modal-todos-accesos")?.hidden) pintarTablaTodosAccesos();
        }
      } else if (Array.isArray(data) && $("vista-app") && !$("vista-app").hidden) {
        pintarVendedores();
        if (!$("modal-todos-accesos")?.hidden) pintarTablaTodosAccesos();
      }
      return true;
    } catch {
      return false;
    }
  }

  async function guardarCredencialEnSupabase(nomOcod, usuario, clave, asesorNom, zona) {
    if (!sb) return { ok: false, tablaFaltante: false };
    const k = String(asesorNom || nomOcod || "").trim().toUpperCase();
    const fila = {
      asesor_key: k,
      usuario: String(usuario || "").trim(),
      clave: String(clave || "").trim(),
      nombre: asesorNom || nomOcod || k,
      zona: zona || "",
      actualizado_por: estado.perfil?.nombre || "admin"
    };
    try {
      const { error } = await sb
        .from("credenciales_vendedores")
        .upsert([fila], { onConflict: "asesor_key" });
      if (error) {
        const msg = String(error.message || "");
        const code = String(error.code || "");
        const tablaFaltante = code === "42P01" || code === "PGRST205" || /does not exist|schema cache|Could not find the table/i.test(msg);
        return { ok: false, tablaFaltante, error };
      }
      return { ok: true, tablaFaltante: false };
    } catch (err) {
      return { ok: false, tablaFaltante: false, error: err };
    }
  }

  async function eliminarCredencialEnSupabase(nomOcod, asesorNom, zona) {
    if (!sb) return { ok: false };
    const keys = [...new Set([nomOcod, asesorNom, zona].map((x) => String(x || "").trim().toUpperCase()).filter(Boolean))];
    if (keys.length === 0) return { ok: true };
    try {
      const { error } = await sb
        .from("credenciales_vendedores")
        .delete()
        .in("asesor_key", keys);
      return { ok: !error, error };
    } catch (err) {
      return { ok: false, error: err };
    }
  }

  function suscribirCredencialesRealtime() {
    if (!sb || canalCredencialesRealtime) return;
    canalCredencialesRealtime = sb
      .channel("credenciales-vendedores-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "credenciales_vendedores" },
        async (payload) => {
          if (payload?.eventType === "DELETE" && payload.old?.asesor_key) {
            eliminarCredencialCustom(payload.old.asesor_key, payload.old.nombre);
          }
          await cargarCredencialesDesdeSupabase();
        }
      )
      .subscribe();
  }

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

    // Papelera interna (exclusión local de cálculos y logística)
    papelera: cargarPapelera(),
    seleccionadasPapelera: new Set(),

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
    wsAnalistasEnviados: new Set(),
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

  function aviso(txt, duracion = 3200) {
    const a = $("aviso");
    if (!a) return;
    a.textContent = txt;
    a.hidden = false;
    clearTimeout(aviso.t);
    aviso.t = setTimeout(() => { a.hidden = true; }, duracion);
  }

  // Normalización de texto para coincidencia inteligente de nombres
  function normalizarTexto(txt) {
    if (!txt) return "";
    return txt.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[.,\-_()]/g, " ").toUpperCase().replace(/\s+/g, " ").trim();
  }

  // Buscador inteligente de asesor (por nombre completo, parcial, zona, código o primer nombre)
  function buscarVendedor(nomOcodigo, dbList, zonaOpcional) {
    if (!nomOcodigo && !zonaOpcional) return { codigo: "", nombre: "", telefono: "" };
    const k = String(nomOcodigo || "").trim().toUpperCase();
    
    // 0. Si tiene teléfono guardado manualmente en localStorage
    const telsCustom = cargarTelefonosCustom();
    const telCustom = telsCustom[k];

    const list = dbList || (estado.vendedores && estado.vendedores.size > 0 ? [...estado.vendedores.values()] : (C.VENDEDORES_DEFAULT || []));

    // 1. Si ya está en Map por clave exacta y TIENE TELÉFONO
    if (estado.vendedores && estado.vendedores.has(k)) {
      const v = estado.vendedores.get(k);
      if (v.telefono || telCustom) {
        return { ...v, telefono: telCustom || v.telefono || "" };
      }
    }

    // 2. Coincidencia por zona opcional (ej. Z054 -> Sócrates Aguilera)
    if (zonaOpcional) {
      const zNorm = String(zonaOpcional).replace(/^Z0*/, "").toUpperCase();
      for (const v of list) {
        const vZona = String(v.zona || "").replace(/^Z0*/, "").toUpperCase();
        const vCod = String(v.codigo || "").replace(/^Z0*/, "").toUpperCase();
        if ((vZona === zNorm || vCod === zNorm) && (v.telefono || telCustom)) {
          return { ...v, telefono: telCustom || v.telefono || "" };
        }
      }
    }

    const sClean = normalizarTexto(k);
    const sWords = sClean.split(" ").filter((w) => w.length >= 2);

    // 3. Coincidencia exacta limpia
    for (const v of list) {
      if (normalizarTexto(v.nombre) === sClean) {
        return { ...v, telefono: telCustom || v.telefono || "" };
      }
    }

    // 4. Coincidencia por código numérico de zona o vendedor (ej. Z075 -> 75, o 103)
    const numZona = k.replace(/^Z0*/, "").trim();
    if (numZona && /^\d+$/.test(numZona)) {
      for (const v of list) {
        const codLimpio = String(v.codigo || "").replace(/^Z0*/, "").trim();
        const zonaLimpia = String(v.zona || "").replace(/^Z0*/, "").trim();
        if (codLimpio === numZona || zonaLimpia === numZona) {
          return { ...v, telefono: telCustom || v.telefono || "" };
        }
      }
    }

    // 5. Coincidencia por PRIMER NOMBRE (ej. 'SOCRATES', 'ANGEL', 'RONNY', 'LISETH', 'MIGUEL')
    if (sWords.length === 1 && sWords[0].length >= 3) {
      const pNom = sWords[0];
      for (const v of list) {
        const vParts = normalizarTexto(v.nombre).split(" ");
        if (vParts[0] === pNom && (v.telefono || telCustom)) {
          return { ...v, telefono: telCustom || v.telefono || "" };
        }
      }
      for (const v of list) {
        const vParts = normalizarTexto(v.nombre).split(" ");
        if (vParts[0] === pNom) {
          return { ...v, telefono: telCustom || v.telefono || "" };
        }
      }
    }

    // 6. Subconjuntos de palabras (ej. 'SOCRATES AGUILERA' con 'SOCRATES AGUILERAS')
    for (const v of list) {
      const vWords = normalizarTexto(v.nombre).split(" ").filter((w) => w.length >= 2);
      if (vWords.length >= 2 && sWords.length >= 2) {
        const matchAll = sWords.every((w) => vWords.some((vw) => vw.includes(w) || w.includes(vw)));
        if (matchAll) {
          return { ...v, telefono: telCustom || v.telefono || "" };
        }
      }
    }

    // 7. Primer nombre y algún apellido
    for (const v of list) {
      const vParts = normalizarTexto(v.nombre).split(" ");
      const sParts = sClean.split(" ");
      if (vParts.length >= 2 && sParts.length >= 2) {
        if (vParts[0] === sParts[0] && (vParts[1] === sParts[1] || vParts[vParts.length - 1] === sParts[sParts.length - 1])) {
          return { ...v, telefono: telCustom || v.telefono || "" };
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
      return { ...v, telefono: telFinal };
    }

    // 9. Respaldo directo en C.VENDEDORES_DEFAULT
    let telDirecto = telCustom || "";
    if (!telDirecto && Array.isArray(C.VENDEDORES_DEFAULT)) {
      const zNorm = String(zonaOpcional || "").replace(/^Z0*/, "").toUpperCase();
      for (const defV of C.VENDEDORES_DEFAULT) {
        if (!defV.telefono) continue;
        const defNom = normalizarTexto(defV.nombre).toUpperCase();
        const defZona = String(defV.zona || "").replace(/^Z0*/, "").toUpperCase();
        if (defNom === sClean || (zNorm && defZona === zNorm) || defNom.includes(sClean) || sClean.includes(defNom)) {
          telDirecto = defV.telefono;
          return { codigo: defV.codigo || numZona || k, nombre: nomOcodigo, telefono: telDirecto, zona: defV.zona || zonaOpcional || "" };
        }
      }
    }

    return { codigo: numZona || k, nombre: nomOcodigo, telefono: telDirecto || "" };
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
    { campo: "factura", titulo: "Factura", ancho: "105px" },
    { campo: "fecha_emision", titulo: "Emisión", ancho: "94px", fmt: fecha },
    { campo: "fecha_vence", titulo: "Vence", ancho: "94px", fmt: fecha },
    { campo: "dias_vencida", titulo: "Días V.", ancho: "62px", num: true, fmt: (v) => (v > 0 ? `<span class="vencida">${ent(v)}</span>` : ent(v)), html: true },
    { campo: "cliente_consolidado", titulo: "Cliente / Razón Social", ancho: "auto", noSort: true, html: true },
    { campo: "analista", titulo: "Analista", ancho: "125px" },
    { campo: "vendedor", titulo: "Vend.", ancho: "115px" },
    { campo: "zona", titulo: "Zona", ancho: "50px" },
    { campo: "monto_dolar", titulo: "Monto USD", ancho: "86px", num: true, fmt: usd },
    { campo: "saldo_usd", titulo: "Saldo USD", ancho: "86px", num: true, fmt: usd },
    { campo: "monto_estimado", titulo: "Estimado USD", ancho: "92px", num: true, fmt: usd },
  ];

  // Definición de Columnas para Pendiente por Procesar
  const COLUMNAS_POR_PROCESAR = [
    { campo: "sel", titulo: "", ancho: "62px", noSort: true },
    { campo: "factura", titulo: "Factura", ancho: "105px" },
    { campo: "fecha_emision", titulo: "Emisión", ancho: "94px", fmt: fecha },
    { campo: "fecha_vence", titulo: "Vence", ancho: "94px", fmt: fecha },
    { campo: "dias_vencida", titulo: "Días V.", ancho: "62px", num: true, fmt: (v) => (v > 0 ? `<span class="vencida">${ent(v)}</span>` : ent(v)), html: true },
    { campo: "cliente_consolidado", titulo: "Cliente / Razón Social", ancho: "auto", noSort: true, html: true },
    { campo: "retencion", titulo: "Comprobante Retención", ancho: "155px", html: true },
    { campo: "monto_retencion", titulo: "Monto Ret. USD", ancho: "95px", num: true, fmt: usd },
    { campo: "saldo_usd", titulo: "Saldo USD", ancho: "85px", num: true, fmt: usd },
    { campo: "analista", titulo: "Analista", ancho: "125px" },
    { campo: "vendedor", titulo: "Vendedor", ancho: "120px" },
    { campo: "zona", titulo: "Zona", ancho: "50px" },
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
    suscribirPapeleraRealtime();
    suscribirCredencialesRealtime();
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
    if (sb) {
      try {
        const { data } = await sb.auth.getSession();
        if (data?.session) {
          await entrar();
          $("cargando").hidden = true;
          return;
        }
      } catch {}
    }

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
    if (sb) {
      await cargarCredencialesDesdeSupabase().catch(() => {});
    }
    const credsCustom = cargarCredencialesCustom();
    let asesorEncontrado = null;
    let claveEsperadaCustom = null;

    // 2.0 Revisar si userInput coincide con algún nombre de usuario personalizado guardado
    for (const [vKey, c] of Object.entries(credsCustom)) {
      if (c && c.usuario && c.usuario.trim().toLowerCase() === userLower) {
        asesorEncontrado = buscarVendedor(vKey) || (c.nombre ? buscarVendedor(c.nombre, null, c.zona) : null);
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
    if (sb) {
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
    }

    if (btn) btn.disabled = false;
    $("login-error").textContent = "Acceso incorrecto. Asesor: escribe tu primer nombre (ej. angel, ronny) y tu contraseña (tu primer nombre o beval).";
    $("login-error").hidden = false;
  });

  $("btn-salir")?.addEventListener("click", async () => {
    limpiarSesionLocal();
    if (sb) {
      try { await sb.auth.signOut(); } catch {}
    }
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
    if (!sb) {
      mostrarLogin();
      return;
    }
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
    suscribirPapeleraRealtime();
    suscribirCredencialesRealtime();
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
        codigo_cliente: codCliente,
        razon_social: razonSocial,
        rif: codCliente,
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
    if (!sb) return filas;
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
      if (!C.GOOGLE_SHEET_CSV_URL) throw new Error("Sin URL de Google Sheets configurada");
      const urlCsv = C.GOOGLE_SHEET_CSV_URL + (C.GOOGLE_SHEET_CSV_URL.includes("?") ? "&" : "?") + "t=" + Date.now();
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
      if ((!facturasCargadas || facturasCargadas.length === 0) && sb) {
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
          correo: f.correo_vendedor || match.correo || yaExistente?.correo || ""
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
    inicializarComboboxVendedor();
    inicializarComboboxBuscar();

    await Promise.all([
      cargarPapeleraDesdeSupabase(),
      cargarCredencialesDesdeSupabase(),
    ]);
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
  // ---------- PAPELERA INTERNA DE FACTURAS ----------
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
  }

  let canalPapeleraRealtime = null;
  let avisoErrorPapeleraMostrado = false;

  function esErrorTablaPapeleraFaltante(error) {
    const code = String(error?.code || "").trim();
    const msg = String(error?.message || error?.details || error?.hint || "").trim();
    return code === "42P01" || code === "PGRST205" || /does not exist|schema cache|Could not find the table/i.test(msg);
  }

  function formatearErrorSupabasePapelera(error, accion = "sincronizar") {
    const code = String(error?.code || "").trim();
    const msg = String(error?.message || error?.details || error?.hint || "").trim();
    if (esErrorTablaPapeleraFaltante(error)) {
      return "Falta crear la tabla papelera_facturas en Supabase (SQL Editor)";
    }
    if (code === "42501" || /permission denied|row-level security/i.test(msg)) {
      return "Sin permisos en Supabase: ejecuta el SQL de GRANT y RLS para papelera_facturas";
    }
    if (code === "42703" || code === "PGRST204" || /column .* does not exist/i.test(msg)) {
      return `Estructura incompleta en papelera_facturas: ${msg}`;
    }
    const detalle = [code, msg].filter(Boolean).join(" - ");
    return detalle
      ? `Error Supabase al ${accion}: ${detalle}`
      : `Error al ${accion} papelera con Supabase`;
  }

  async function cargarPapeleraDesdeSupabase() {
    if (!sb) return;
    try {
      const { data, error } = await sb
        .from("papelera_facturas")
        .select("factura_id");

      if (error) {
        console.warn("Papelera Supabase aún no disponible:", error);
        if (!esErrorTablaPapeleraFaltante(error) && !avisoErrorPapeleraMostrado && esAdmin()) {
          avisoErrorPapeleraMostrado = true;
          aviso(formatearErrorSupabasePapelera(error, "leer"), 6500);
        }
        return;
      }

      const ids = (data || [])
        .map((row) => String(row.factura_id || "").trim())
        .filter(Boolean);

      estado.papelera = new Set(ids);
      guardarPapelera(estado.papelera);

      ids.forEach((id) => {
        estado.seleccionadas?.delete(id);
        estado.seleccionadasProc?.delete(id);
      });

      if (estado.facturas && estado.facturas.length > 0) {
        aplicarFiltros();
        if (estado.tabActiva === "papelera") pintarPapelera();
        if (!$("modal-masivo")?.hidden) {
          actualizarModalMasivo();
          actualizarModalAnalistas();
        }
      } else {
        actualizarBadgePapelera();
      }
    } catch (err) {
      console.error("Error inesperado cargando papelera:", err);
    }
  }

  function suscribirPapeleraRealtime() {
    if (!sb || canalPapeleraRealtime) return;
    canalPapeleraRealtime = sb
      .channel("papelera-facturas-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "papelera_facturas" },
        async (payload) => {
          await cargarPapeleraDesdeSupabase();
          if (payload?.eventType === "INSERT" && payload.new?.factura_id) {
            aviso(`Factura #${payload.new.factura_id} movida a papelera`);
          } else if (payload?.eventType === "DELETE") {
            aviso("Papelera actualizada en tiempo real");
          }
        }
      )
      .subscribe();
  }

  async function moverAFacturasPapelera(numeros) {
    if (!esAdmin()) return;
    const lista = [...new Set((Array.isArray(numeros) ? numeros : [numeros])
      .map((n) => String(n || "").trim())
      .filter(Boolean))];
    if (lista.length === 0) return;

    let soloLocal = false;
    if (sb) {
      const movidoPor = estado.perfil?.nombre || "admin";
      const filas = lista.map((id) => ({
        factura_id: id,
        movido_por: movidoPor,
      }));

      let { error } = await sb
        .from("papelera_facturas")
        .upsert(filas, { onConflict: "factura_id" });

      if (error && (String(error.code) === "42703" || String(error.code) === "PGRST204" || /movido_por/i.test(error.message || ""))) {
        const resSoloId = await sb
          .from("papelera_facturas")
          .upsert(lista.map((id) => ({ factura_id: id })), { onConflict: "factura_id" });
        error = resSoloId.error;
      }

      if (error && (String(error.code) === "42P10" || String(error.code) === "42501")) {
        const pendientes = lista.filter((id) => !estado.papelera.has(id));
        if (pendientes.length === 0) {
          error = null;
        } else {
          let resIns = await sb
            .from("papelera_facturas")
            .insert(pendientes.map((id) => ({ factura_id: id, movido_por: movidoPor })));
          if (resIns.error && (String(resIns.error.code) === "42703" || String(resIns.error.code) === "PGRST204" || /movido_por/i.test(resIns.error.message || ""))) {
            resIns = await sb
              .from("papelera_facturas")
              .insert(pendientes.map((id) => ({ factura_id: id })));
          }
          if (!resIns.error || String(resIns.error.code) === "23505") {
            error = null;
          } else {
            error = resIns.error;
          }
        }
      }

      if (error) {
        if (esErrorTablaPapeleraFaltante(error)) {
          soloLocal = true;
          console.warn("Tabla papelera_facturas no existe en Supabase; guardando localmente:", error);
        } else {
          console.error("No se pudo mover a la papelera:", error);
          aviso(formatearErrorSupabasePapelera(error, "enviar a papelera"), 6500);
          return;
        }
      }
    }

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
    if (soloLocal) {
      aviso(lista.length === 1
        ? `Factura #${lista[0]} movida en este equipo (crea papelera_facturas en Supabase para sincronizar)`
        : `${ent(lista.length)} facturas movidas en este equipo (falta tabla en Supabase)`, 5500);
    } else {
      aviso(lista.length === 1
        ? `Factura #${lista[0]} movida a Papelera`
        : `${ent(lista.length)} facturas movidas a Papelera`);
    }
  }

  async function restaurarDesdePapelera(numeros) {
    if (!esAdmin()) return;
    const lista = [...new Set((Array.isArray(numeros) ? numeros : [numeros])
      .map((n) => String(n || "").trim())
      .filter(Boolean))];
    if (lista.length === 0) return;

    let soloLocal = false;
    if (sb) {
      const { error } = await sb
        .from("papelera_facturas")
        .delete()
        .in("factura_id", lista);

      if (error) {
        if (esErrorTablaPapeleraFaltante(error)) {
          soloLocal = true;
          console.warn("Tabla papelera_facturas no existe en Supabase; restaurando localmente:", error);
        } else {
          console.error("No se pudo restaurar de la papelera:", error);
          aviso(formatearErrorSupabasePapelera(error, "restaurar"), 6500);
          return;
        }
      }
    }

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
    aviso(soloLocal
      ? (lista.length === 1
          ? `Factura #${lista[0]} restaurada localmente`
          : `${ent(lista.length)} facturas restauradas localmente`)
      : (lista.length === 1
          ? `Factura #${lista[0]} restaurada al sistema`
          : `${ent(lista.length)} facturas restauradas al sistema`));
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

  // ---------- SEMÁFORO DE COBRANZA INTELIGENTE Y EQUITATIVO ----------
  function calcularSemaforo(total, cobrado, saldoVencido, saldoPendiente) {
    const totalVal = Math.max(0, Number(total) || 0);
    const cobradoVal = Math.max(0, Number(cobrado) || 0);
    const vencidoVal = Math.max(0, Number(saldoVencido) || 0);

    const avance = totalVal > 0 ? (cobradoVal / totalVal) * 100 : 0;
    // Ratio de mora medido contra la cartera objetivo total (no contra el saldo residual)
    const ratioMoraTotal = totalVal > 0 ? (vencidoVal / totalVal) * 100 : 0;

    // 1. Asesor en Meta / Cumplimiento Excelente:
    // Si ya cobró el 65% o más de su meta corporativa
    if (avance >= 65) {
      if (ratioMoraTotal <= 30) {
        return { nivel: "estable", label: "Estable", clase: "estable" };
      }
      return { nivel: "precaucion", label: "En precaución", clase: "precaucion" };
    }

    // 2. Cartera sana sin mora vencida significativa (<= 5% en mora sobre el total):
    if (vencidoVal <= 0 || ratioMoraTotal <= 5) {
      if (avance >= 35) return { nivel: "estable", label: "Estable", clase: "estable" };
      return { nivel: "precaucion", label: "En precaución", clase: "precaucion" };
    }

    // 3. Avance sólido (50% a 64%) con mora controlada (<= 25% del total):
    if (avance >= 50 && ratioMoraTotal <= 25) {
      return { nivel: "estable", label: "Estable", clase: "estable" };
    }

    // 4. Situación real de RIESGO:
    // Solo cuando el cobro está rezagado (< 35%) y la mora representa una porción importante de su cartera (> 25% del total)
    // o cuando el cobro es crítico (< 15%) con mora presente activa.
    if ((avance < 35 && ratioMoraTotal > 25) || (avance < 15 && vencidoVal > 0)) {
      return { nivel: "riesgo", label: "En riesgo", clase: "riesgo" };
    }

    // 5. Todos los demás casos intermedios (precaución):
    return { nivel: "precaucion", label: "En precaución", clase: "precaucion" };
  }

  // ---------- TARJETA EJECUTIVA HERO CARD ----------
  function pintarHeroCard() {
    const hero = $("vendor-hero");
    if (!hero) return;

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
        nombreVendedor = "Centro de Mando Comercial · Beval";
      }
    }

    hero.hidden = false;

    // ALCANCE Y REACTIVIDAD:
    // 1. Si hay facturas seleccionadas manualmente con checkboxes (en Sin Retención o Por Procesar), el alcance se ciñe a ellas.
    // 2. Si no, evalúa el universo filtrado activo completo (Sin Retención + Retención Cargada No Aplicada),
    //    respetando asesor, analista, zona, vencimiento, montos, comprobante y búsqueda.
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
    const facturasVencidas = facturasHeroTotal.filter((f) => Number(f.dias_vencida) > 0);
    const facturasAlDia = facturasHeroTotal.filter((f) => Number(f.dias_vencida) <= 0);

    // Semáforo evaluado sobre la gestión real de retenciones
    const sem = calcularSemaforo(mGlobal.retTotal, mGlobal.retCobrada, mGlobal.retPendienteVencida, mGlobal.retPendiente);
    const semEl = $("vh-semaforo");
    if (semEl) {
      semEl.className = `badge-semaforo ${sem.clase}`;
      semEl.textContent = esGlobal ? `Cartera ${sem.label}` : `Asesor ${sem.label}`;
    }

    // Porcentajes reales de distribución de la retención del 75%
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
    let avancePct = 0;
    let proyPct = 0;
    let tituloAvance = "Avance & Proyección Cierre";

    if (vista === "completa") {
      tituloAvance = "Avance & Proyección Cierre (Retención 75%)";
      avancePct = mGlobal.pctCobrado;
      // Proyección basada en retención real: lo cobrado (100%) + recuperación esperada de lo que está al día (85%) + recuperabilidad de mora (25%)
      const retProyectada = mGlobal.retCobrada + (mGlobal.retPendienteAlDia * 0.85) + (mGlobal.retPendienteVencida * 0.25);
      proyPct = mGlobal.retTotal > 0 ? Math.min(100, Math.round((retProyectada / mGlobal.retTotal) * 100)) : 0;
      $("vh-avance-txt").textContent = `${avancePct}% (Proy. Cierre ${proyPct}%)`;
    } else if (vista === "vencida") {
      tituloAvance = "Recuperación de Retención Vencida (Mora)";
      const mVenc = calcularMetricasRetencion(facturasVencidas, setLocal);
      avancePct = mVenc.pctCobrado;
      proyPct = mVenc.retTotal > 0 ? Math.min(100, Math.round(((mVenc.retCobrada + (mVenc.retPendiente * 0.30)) / mVenc.retTotal) * 100)) : 0;
      $("vh-avance-txt").textContent = `${avancePct}% recuperado (Proy. ${proyPct}%)`;
    } else if (vista === "aldia") {
      tituloAvance = "Avance de Retención al Día (Por Vencer)";
      const mDia = calcularMetricasRetencion(facturasAlDia, setLocal);
      avancePct = mDia.pctCobrado;
      proyPct = mDia.retTotal > 0 ? Math.min(100, Math.round(((mDia.retCobrada + (mDia.retPendiente * 0.90)) / mDia.retTotal) * 100)) : 0;
      $("vh-avance-txt").textContent = `${avancePct}% (Proy. Cierre ${proyPct}%)`;
    }

    const codObj = buscarVendedor(codVendedor);
    const codDisplay = codObj?.codigo || (facturasHeroTotal[0]?.zona ? facturasHeroTotal[0].zona.replace(/^Z0*/, "") : (codVendedor || ""));
    $("vh-tag").textContent = esGlobal ? "Consolidado Ejecutivo Beval" : `Asesor Comercial Beval · ${codDisplay}`;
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
    if (subCobrado) subCobrado.textContent = `${pctCobrado}% del objetivo`;

    // Tarjeta 3: Falta / Saldo (retención estimada pendiente sin comprobante)
    $("vh-saldo").textContent = `$${usd(mGlobal.retPendiente)}`;
    const subSaldo = $("vh-saldo-sub");
    if (subSaldo) subSaldo.textContent = `Pendiente por gestionar`;

    // Tarjeta 4: Retención Estimada 75% (Objetivo / Base del 100%)
    $("vh-retencion").textContent = `$${usd(mGlobal.retTotal)}`;
    const subRet = $("vh-retencion-sub");
    if (subRet) subRet.textContent = `Meta objetivo 100%`;

    const titAvEl = $("vh-avance-titulo");
    if (titAvEl) titAvEl.textContent = tituloAvance;

    const fillBar = $("vh-gauge-fill");
    if (fillBar) {
      fillBar.style.width = `${Math.min(100, Math.max(0, avancePct))}%`;
      fillBar.style.background = avancePct >= 65
        ? "linear-gradient(90deg, #f59e0b, #22c55e)"
        : avancePct >= 35
          ? "linear-gradient(90deg, #ea580c, #f59e0b)"
          : "linear-gradient(90deg, #b91c1c, #ef4444)";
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

    return `<tr data-fac="${esc(f.factura)}">
      <td style="width: 62px; text-align: center;">
        <div class="celda-sel-papelera">
          <input type="checkbox" class="chk-factura" data-factura="${esc(f.factura)}" ${isChecked ? "checked" : ""}>
          <button type="button" class="btn-fila-papelera solo-admin" data-mover-papelera="${esc(f.factura)}" title="Sacar factura #${esc(f.factura)} a Papelera" aria-label="Mover a papelera" ${!esAdmin() ? "hidden" : ""}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>
          </button>
        </div>
      </td>
      <td style="width: 105px;">
        <button type="button" class="btn-copiar-factura" data-copiar-codigo="${esc(f.factura)}" data-tipo="Factura" title="Clic para copiar factura #${esc(f.factura)}">
          <span class="cod-txt">#${esc(f.factura)}</span>
          <span class="cod-icono"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></span>
        </button>
      </td>
      <td class="celda-fecha" style="width: 94px;">${fecha(f.fecha_emision)}</td>
      <td class="celda-fecha" style="width: 94px;">${fecha(f.fecha_vence)}</td>
      <td class="num" style="width: 62px;">${diasV > 0 ? `<span class="vencida">${ent(diasV)}</span>` : ent(diasV)}</td>
      <td style="width: auto;">${clienteHtml}</td>
      <td style="width: 125px; font-size: 11.5px;">${esc(f.analista)}</td>
      <td style="width: 115px; font-size: 11.5px;" title="${esc(f.vendedor)}">${esc(f.vendedor)}</td>
      <td style="width: 50px; text-align: center;">${esc(f.zona)}</td>
      <td class="num" style="width: 86px;">${usd(f.monto_dolar)}</td>
      <td class="num" style="width: 86px;">${usd(f.saldo_usd)}</td>
      <td class="num celda-estimado" style="width: 92px;">${usd(f.monto_estimado)}</td>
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

    return `<tr data-fac="${esc(f.factura)}">
      <td style="width: 62px; text-align: center;">
        <div class="celda-sel-papelera">
          <input type="checkbox" class="chk-factura-proc" data-factura="${esc(f.factura)}" ${isChecked ? "checked" : ""}>
          <button type="button" class="btn-fila-papelera solo-admin" data-mover-papelera="${esc(f.factura)}" title="Sacar factura #${esc(f.factura)} a Papelera" aria-label="Mover a papelera" ${!esAdmin() ? "hidden" : ""}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>
          </button>
        </div>
      </td>
      <td style="width: 105px;">
        <button type="button" class="btn-copiar-factura" data-copiar-codigo="${esc(f.factura)}" data-tipo="Factura" title="Clic para copiar factura #${esc(f.factura)}">
          <span class="cod-txt">#${esc(f.factura)}</span>
          <span class="cod-icono"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></span>
        </button>
      </td>
      <td class="celda-fecha" style="width: 94px;">${fecha(f.fecha_emision)}</td>
      <td class="celda-fecha" style="width: 94px;">${fecha(f.fecha_vence)}</td>
      <td class="num" style="width: 62px;">${diasV > 0 ? `<span class="vencida">${ent(diasV)}</span>` : ent(diasV)}</td>
      <td style="width: auto;">${clienteHtml}</td>
      <td style="width: 155px;">${comprobanteHtml}</td>
      <td class="num" style="width: 95px; font-weight: 700; color: #a3b018;">$${usd(f.monto_retencion || f.monto_estimado)}</td>
      <td class="num" style="width: 85px;">${usd(f.saldo_usd)}</td>
      <td style="width: 125px; font-size: 11.5px;">${esc(f.analista)}</td>
      <td style="width: 120px; font-size: 11.5px;" title="${esc(f.vendedor)}">${esc(f.vendedor)}</td>
      <td style="width: 50px; text-align: center;">${esc(f.zona)}</td>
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
      lineas.join("\n");
    await navigator.clipboard.writeText(texto);
    aviso(`Copiada lista completa de ${ent(lista.length)} facturas por procesar`);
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

    let cntRiesgo = 0, cntPrecaucion = 0, cntEstable = 0;

    const listaConSemaforo = listaGrupos.map((g) => {
      const fsPortfolio = carteraPorAsesor.get(g.cod) || g.fs;
      const m = calcularMetricasRetencion(fsPortfolio, setLocal);
      const sem = calcularSemaforo(m.retTotal, m.retCobrada, m.retPendienteVencida, m.retPendiente);

      if (sem.nivel === "riesgo") cntRiesgo++;
      else if (sem.nivel === "precaucion") cntPrecaucion++;
      else cntEstable++;

      return { ...g, avancePct: m.pctCobrado, sem };
    });

    const elR = $("count-sem-riesgo"), elP = $("count-sem-precaucion"), elE = $("count-sem-estable");
    if (elR) elR.textContent = cntRiesgo;
    if (elP) elP.textContent = cntPrecaucion;
    if (elE) elE.textContent = cntEstable;

    const semFiltro = estado.filtroSemaforo || "todos";
    const listaMostrada = semFiltro === "todos"
      ? listaConSemaforo
      : listaConSemaforo.filter((g) => g.sem.nivel === semFiltro);

    const tbody = $("tabla-vendedores")?.querySelector("tbody");
    if (!tbody) return;

    tbody.innerHTML = listaMostrada.map(({ cod, fs, r, avancePct, zona, sem }) => {
      const v = buscarVendedor(cod, null, zona);
      const codIdent = v.codigo || (zona ? zona.replace(/^Z0*/, "") : cod);
      const yaEnviado = estado.wsEnviados.has(codIdent) || estado.wsEnviados.has(cod);
      const statusBadge = yaEnviado
        ? `<span class="badge-ws enviado">Enviado</span>`
        : `<span class="badge-ws espera">⏳ En espera</span>`;

      const colorAvance = avancePct >= 65 ? "#22c55e" : avancePct >= 35 ? "#f59e0b" : "#ef4444";

      const avanceHtml = `
        <div class="avance-cell">
          <div class="avance-mini-gauge">
            <div class="avance-mini-fill" style="width: ${avancePct}%; background: ${colorAvance};"></div>
            <div class="avance-mini-target"></div>
          </div>
          <span class="avance-mini-txt" style="color: ${colorAvance};">${avancePct}%</span>
        </div>`;

      const nombreLimpio = v.nombre || cod;
      const tieneTel = !!v.telefono;
      const telBtnHtml = tieneTel
        ? `<button type="button" class="btn-editar-tel" data-editar-tel="${esc(cod)}" title="Clic para editar número de WhatsApp">${esc(v.telefono)} </button>`
        : `<button type="button" class="btn-editar-tel sin-tel" data-editar-tel="${esc(cod)}" title="Clic para registrar número de WhatsApp">Sin tel. [+ Tel]</button>`;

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
          ${telBtnHtml}
          ${credBtnHtml}
        </div>`;

      const waButtonsHtml = `
        <div class="acciones-wa-grupo">
          <button type="button" class="btn btn-wa-pill btn-wa-vencidas" data-wa="${esc(cod)}" data-modo="vencidas" title="Enviar WhatsApp solo de facturas vencidas (${r.vencidas}) y generar imagen">
            Vencidas (${r.vencidas})
          </button>
          <button type="button" class="btn btn-wa-pill btn-wa-todas" data-wa="${esc(cod)}" data-modo="todas" title="Enviar WhatsApp de cartera completa (${r.facturas}) y generar imagen">
            Todas (${r.facturas})
          </button>
        </div>`;

      return `<tr>
        <td style="text-align: center;">
          <span class="dot-semaforo ${sem.clase}" title="Asesor ${sem.label}"></span>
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
    const limpio = String(tel || "").replace(/\D/g, "");
    if (!limpio) return "";
    if (limpio.startsWith("58")) return limpio;
    if (limpio.startsWith("0")) return "58" + limpio.slice(1);
    return "58" + limpio;
  }

  function construirUrlWhatsApp(tel, textoUrl) {
    const telWs = normalizarTelefonoWs(tel);
    const enc = encodeURIComponent(textoUrl);
    return telWs ? `https://wa.me/${telWs}?text=${enc}` : `https://wa.me/?text=${enc}`;
  }

  function ordenarFacturasParaReporte(lista) {
    return [...(lista || [])].sort((a, b) => {
      const da = Number(a.dias_vencida) || 0;
      const db = Number(b.dias_vencida) || 0;
      if (db !== da) return db - da;
      const fa = String(a.fecha_vence || "");
      const fb = String(b.fecha_vence || "");
      if (fa !== fb) return fa.localeCompare(fb);
      return String(a.factura || "").localeCompare(String(b.factura || ""), "es", { numeric: true });
    });
  }

  function construirTextoWhatsAppSeguro(encabezado, lineasDetalle, pie, maxEncodedChars = 7200) {
    const completo = [encabezado, ...lineasDetalle, "", pie].filter((x) => x !== undefined).join("\n");
    if (encodeURIComponent(completo).length <= maxEncodedChars) {
      return { textoUrl: completo, completo, truncadoPorUrl: false, incluidas: lineasDetalle.length };
    }
    const avisoPie = `\n_(Mostrando las primeras __INC__ de ${lineasDetalle.length} facturas en texto por límite de enlace; TODAS las ${lineasDetalle.length} facturas están en la imagen adjunta.)_\n\n${pie}`;
    const lineasIncluidas = [];
    for (let i = 0; i < lineasDetalle.length; i++) {
      const candidato = [encabezado, ...lineasIncluidas, lineasDetalle[i], avisoPie.replace("__INC__", String(i + 1))].join("\n");
      if (encodeURIComponent(candidato).length > maxEncodedChars) break;
      lineasIncluidas.push(lineasDetalle[i]);
    }
    const textoUrl = [encabezado, ...lineasIncluidas, avisoPie.replace("__INC__", String(lineasIncluidas.length))].join("\n");
    return { textoUrl, completo, truncadoPorUrl: true, incluidas: lineasIncluidas.length };
  }

  function obtenerFacturasAnalistaReporte(analistaNombre, listaPersonalizada = null, soloVencidas = false) {
    let sinRet = Array.isArray(listaPersonalizada)
      ? listaPersonalizada.filter((f) => f.estado === "SIN RETENCION" && (!analistaNombre || f.analista === analistaNombre))
      : obtenerFacturasActivas().filter((f) => f.estado === "SIN RETENCION" && f.analista === analistaNombre);
    if (soloVencidas) {
      sinRet = sinRet.filter((f) => Number(f.dias_vencida) > 0);
    }
    return ordenarFacturasParaReporte(sinRet);
  }

  function generarReporteAnalista(analistaNombre, listaPersonalizada = null, soloVencidas = false) {
    const sinRet = obtenerFacturasAnalistaReporte(analistaNombre, listaPersonalizada, soloVencidas);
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
    const fechaHoy = new Date().toLocaleDateString("es-VE", { day: "2-digit", month: "2-digit", year: "numeric" });
    const cantZonas = zonasOrdenadas.length;
    const etiquetaZonas = cantZonas === 1 ? "1 zona asignada" : `${cantZonas} zonas asignadas`;

    const lineas = [];
    lineas.push(`*BEVAL*`);
    lineas.push(soloVencidas
      ? `*CONTROL DE RETENCIONES IVA 75% — SOLO FACTURAS VENCIDAS*`
      : `*CONTROL DE RETENCIONES IVA 75%*`);
    lineas.push(`📅 Fecha: ${fechaHoy}`);
    lineas.push(``);
    lineas.push(`Hola *${analistaNombre}*, te compartimos el resumen de retenciones pendientes en tus *${etiquetaZonas}*:`);
    lineas.push(``);
    lineas.push(`📊 *RESUMEN DE TUS ZONAS:*`);
    lineas.push(`• Facturas pendientes por retención: ${totalFacturas}`);
    lineas.push(`• Facturas vencidas: ${totalVencidas}`);
    lineas.push(`• Retención 75% estimada por cobrar: $${usd(totalEstimado)} USD`);
    if (totalVencido > 0) {
      lineas.push(`• Monto en mora vencida: $${usd(totalVencido)} USD`);
    }
    lineas.push(``);
    lineas.push(`📍 *DESGLOSE POR ZONA Y ASESOR:*`);
    zonasOrdenadas.forEach((zm) => {
      const vendsStr = Array.from(zm.vendedores).join(", ") || "Asesor";
      lineas.push(`• *${zm.zona}* (${vendsStr}): ${zm.facturas} facturas · Ret. $${usd(zm.estimado)} USD${zm.vencidas > 0 ? ` (${zm.vencidas} vencidas)` : ""}`);
    });
    lineas.push(``);
    lineas.push(`⚠️ *Gestión requerida:* Por favor coordinar con los asesores el seguimiento y la carga de comprobantes pendientes para asegurar el cumplimiento de la meta.`);
    lineas.push(``);
    lineas.push(`_Beval - Departamento de Cobranzas_`);

    return lineas.join("\n");
  }

  function generarMacroReporteAnalistas() {
    const lista = obtenerResumenAnalistas();
    const fechaHoy = new Date().toLocaleDateString("es-VE", { day: "2-digit", month: "2-digit", year: "numeric" });
    const totalFacturas = lista.reduce((s, a) => s + a.facturasSinRet, 0);
    const totalVencidas = lista.reduce((s, a) => s + a.vencidasSinRet, 0);
    const totalEstimado = lista.reduce((s, a) => s + a.estimadoSinRet, 0);

    let lineas = [];
    lineas.push(`*BEVAL*`);
    lineas.push(`*MACRO-REPORTE GERENCIAL: RETENCIONES IVA 75%*`);
    lineas.push(`📅 Fecha: ${fechaHoy}`);
    lineas.push(``);
    lineas.push(`*TOTALES GENERALES:*`);
    lineas.push(`• Facturas pendientes por retención: ${totalFacturas}`);
    lineas.push(`• Facturas vencidas en mora: ${totalVencidas}`);
    lineas.push(`• Cartera retención 75% objetivo: $${usd(totalEstimado)} USD`);
    lineas.push(``);
    lineas.push(`*CONSOLIDADO POR ANALISTA DE COBRANZAS:*`);
    lista.forEach((a) => {
      lineas.push(`• *${a.nombre}* (${a.zonas.length} zonas): ${a.facturasSinRet} facturas · Ret. $${usd(a.estimadoSinRet)} USD · ${a.vencidasSinRet} vencidas · Cobrado: ${a.pctCobrado}%`);
    });
    lineas.push(``);
    lineas.push(`_Beval - Gerencia de Cobranzas y Finanzas_`);
    return lineas.join("\n");
  }

  async function enviarWhatsAppAnalista(analistaNombre, listaPersonalizada = null, soloVencidas = false) {
    const sinRet = obtenerFacturasAnalistaReporte(analistaNombre, listaPersonalizada, soloVencidas);
    if (sinRet.length === 0) {
      aviso(soloVencidas
        ? `${analistaNombre} no tiene facturas vencidas pendientes en este alcance`
        : `${analistaNombre} no tiene facturas pendientes en este alcance`);
      return;
    }

    const texto = generarReporteAnalista(analistaNombre, listaPersonalizada, soloVencidas);
    const tel = obtenerTelefonoAnalista(analistaNombre);

    const { copiadaAlPortapapeles } = await copiarODescargarImagenCobranza(
      `Analista_${analistaNombre}`,
      sinRet,
      soloVencidas,
      { descargarSiempre: true }
    );

    if (!copiadaAlPortapapeles) {
      try {
        await navigator.clipboard.writeText(texto);
      } catch {}
    }

    const lineasTexto = texto.split("\n");
    const idxDetalle = lineasTexto.findIndex((l) => l.startsWith("*DETALLE DE FACTURAS"));
    const idxPie = lineasTexto.findIndex((l) => l.startsWith("*Gestión requerida:*"));
    const encabezadoStr = idxDetalle >= 0 ? lineasTexto.slice(0, idxDetalle + 1).join("\n") : texto;
    const detalleArr = idxDetalle >= 0 && idxPie > idxDetalle ? lineasTexto.slice(idxDetalle + 1, idxPie - 1) : [];
    const pieStr = idxPie >= 0 ? lineasTexto.slice(idxPie).join("\n") : "";

    const { textoUrl } = idxDetalle >= 0
      ? construirTextoWhatsAppSeguro(encabezadoStr, detalleArr, pieStr)
      : { textoUrl: texto };

    const url = construirUrlWhatsApp(tel, textoUrl);
    window.open(url, "_blank", "noopener");
    estado.wsAnalistasEnviados.add(analistaNombre);
    actualizarModalAnalistas();
    renderizarVistaAnalistas();
    aviso(copiadaAlPortapapeles
      ? `WhatsApp abierto para ${analistaNombre} (${sinRet.length} facturas). Imagen descargada y copiada (pega con Ctrl+V).`
      : `WhatsApp abierto para ${analistaNombre} (${sinRet.length} facturas). Imagen PNG descargada.`);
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

  $("btn-reset-ws")?.addEventListener("click", () => {
    estado.wsEnviados.clear();
    guardarWsEnviados(estado.wsEnviados);
    pintarVendedores();
    aviso("Estados de WhatsApp reiniciados para hoy");
  });

  // ---------- GENERADOR DE IMAGEN / TARJETA VISUAL DE COBRANZA (CANVAS PNG) ----------
  async function generarImagenReporteCobranza(vendedorNom, listaFacturas, esSoloVencidas) {
    const listaFiltrada = esSoloVencidas
      ? (listaFacturas || []).filter((f) => Number(f.dias_vencida) > 0)
      : [...(listaFacturas || [])];
    const filasOrdenadas = ordenarFacturasParaReporte(listaFiltrada);

    const width = 880;
    const padding = 28;
    const rowHeight = 28;
    const headerHeight = 148;
    const tableHeaderHeight = 32;
    const totalRows = filasOrdenadas.length;
    const height = Math.max(380, headerHeight + tableHeaderHeight + (totalRows * rowHeight) + 92);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    // Fondo general blanco
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);

    // Cabecera superior Beval (#1d1d1b)
    ctx.fillStyle = "#1d1d1b";
    ctx.fillRect(0, 0, width, 128);

    // Línea de acento verde Beval (#ccdb2a)
    ctx.fillStyle = "#ccdb2a";
    ctx.fillRect(0, 128, width, 5);

    // Título Principal
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 20px 'Inter', sans-serif, Arial";
    ctx.textAlign = "left";
    ctx.fillText("BEVAL", padding, 36);

    // Subtítulo según modo
    ctx.fillStyle = esSoloVencidas ? "#f87171" : "#ccdb2a";
    ctx.font = "bold 13px 'Inter', sans-serif, Arial";
    const subTit = esSoloVencidas
      ? "REPORTE DE RETENCIONES DE IVA · SOLO FACTURAS VENCIDAS"
      : "ESTADO DE CUENTA DE RETENCIONES · CARTERA COMPLETA";
    ctx.fillText(subTit, padding, 60);

    // Datos del Asesor / Analista y Fecha
    ctx.fillStyle = "#e5e5e5";
    ctx.font = "13px 'Inter', sans-serif, Arial";
    const hoyStr = new Date().toLocaleDateString("es-VE", { year: "numeric", month: "short", day: "numeric" });
    const zonaTxt = filasOrdenadas[0]?.zona ? `Zona: ${filasOrdenadas[0].zona}   |   ` : "";
    const cantVenc = filasOrdenadas.filter((f) => Number(f.dias_vencida) > 0).length;
    const cantAlDia = totalRows - cantVenc;
    const resumenDocs = esSoloVencidas
      ? `Total Facturas Vencidas: ${totalRows} documento(s)`
      : `Cartera Completa: ${totalRows} documento(s) (${cantVenc} vencidas · ${cantAlDia} al día)`;
    ctx.fillText(`Responsable: ${vendedorNom}   |   ${zonaTxt}Fecha de Corte: ${hoyStr}`, padding, 86);
    ctx.fillText(resumenDocs, padding, 108);

    // Cabecera de la tabla
    const tableY = 148;
    ctx.fillStyle = "#f4f4f4";
    ctx.fillRect(padding, tableY, width - (padding * 2), tableHeaderHeight);

    ctx.fillStyle = "#2a2a2a";
    ctx.font = "bold 11px 'Inter', sans-serif, Arial";
    ctx.textAlign = "left";
    ctx.fillText("FACTURA", padding + 10, tableY + 20);
    ctx.fillText("CLIENTE / RAZÓN SOCIAL", padding + 100, tableY + 20);
    ctx.fillText("VENCE", padding + 495, tableY + 20);
    ctx.fillText("ESTADO / DÍAS", padding + 585, tableY + 20);
    ctx.textAlign = "right";
    ctx.fillText("ESTIMADO RET.", width - padding - 12, tableY + 20);
    ctx.textAlign = "left";

    // Filas de todas y cada una de las facturas
    let curY = tableY + tableHeaderHeight;
    for (let i = 0; i < totalRows; i++) {
      const f = filasOrdenadas[i];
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
      ctx.textAlign = "left";
      ctx.fillText(String(f.factura || ""), padding + 10, curY + 18);

      // Cliente
      ctx.font = "11px 'Inter', sans-serif, Arial";
      ctx.fillStyle = "#404040";
      const nomCliente = String(f.razon_social || f.codigo_cliente || "").substring(0, 48);
      ctx.fillText(nomCliente, padding + 100, curY + 18);

      // Vence
      ctx.fillStyle = "#6b6b6b";
      ctx.fillText(fecha(f.fecha_vence) || "—", padding + 495, curY + 18);

      // Días Vencida
      const dias = Number(f.dias_vencida) || 0;
      if (dias > 0) {
        ctx.fillStyle = "#dc2626";
        ctx.font = "bold 11px 'Inter', sans-serif, Arial";
        ctx.fillText(`${dias}d vencida`, padding + 585, curY + 18);
      } else {
        ctx.fillStyle = "#16a34a";
        ctx.font = "11px 'Inter', sans-serif, Arial";
        ctx.fillText("Al día", padding + 585, curY + 18);
      }

      // Estimado
      ctx.fillStyle = "#15803d";
      ctx.font = "bold 11px 'Inter', sans-serif, Arial";
      ctx.textAlign = "right";
      ctx.fillText(`$${usd(obtenerMontoRetencionFactura(f))}`, width - padding - 12, curY + 18);
      ctx.textAlign = "left";

      curY += rowHeight;
    }

    // Pie con totales y marca Beval
    curY += 12;
    ctx.fillStyle = "#1d1d1b";
    ctx.fillRect(padding, curY, width - (padding * 2), 46);

    const totalEstimado = filasOrdenadas.reduce((s, f) => s + obtenerMontoRetencionFactura(f), 0);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 12px 'Inter', sans-serif, Arial";
    ctx.textAlign = "left";
    ctx.fillText(`TOTAL: ${totalRows} FACTURA(S)`, padding + 16, curY + 28);

    ctx.fillStyle = "#ccdb2a";
    ctx.font = "bold 15px 'Inter', sans-serif, Arial";
    ctx.textAlign = "right";
    ctx.fillText(`ESTIMADO TOTAL: $${usd(totalEstimado)} USD`, width - padding - 16, curY + 28);
    ctx.textAlign = "left";

    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), "image/png");
    });
  }

  // ---------- MENSAJES & WHATSAPP ----------
  function construirDetalleMensajeVendedor(cod, listaTotal, soloVencidas = false) {
    const zonaAsesor = listaTotal[0]?.zona || "";
    const v = buscarVendedor(cod, null, zonaAsesor);
    const nombreAsesor = v?.nombre || cod || "Asesor Comercial";
    const baseOrdenada = ordenarFacturasParaReporte(
      soloVencidas
        ? (listaTotal || []).filter((f) => Number(f.dias_vencida) > 0)
        : (listaTotal || [])
    );

    if (soloVencidas) {
      const cantVencidas = baseOrdenada.length;
      const totalEstimado = baseOrdenada.reduce((s, f) => s + obtenerMontoRetencionFactura(f), 0);
      const lineasDetalle = baseOrdenada.map((f) => {
        const diasV = Number(f.dias_vencida) || 0;
        return `• Fact. ${f.factura} | ${f.razon_social} | Est. Ret: $${usd(obtenerMontoRetencionFactura(f))} USD (${diasV}d vencida)`;
      });

      const encabezado = `*BEVAL*\n` +
        `*RECORDATORIO DE RETENCIÓN DE IVA — SOLO FACTURAS VENCIDAS*\n\n` +
        `Estimado(a) *${nombreAsesor}*${zonaAsesor ? ` (Zona ${zonaAsesor})` : ""}:\n\n` +
        `Presentas un total de *${cantVencidas} FACTURA(S) VENCIDA(S)* pendientes de entrega de comprobante de retención de IVA, por un monto estimado a recuperar de *$${usd(totalEstimado)} USD*.\n\n` +
        `*DETALLE DE TODAS LAS FACTURAS VENCIDAS (${cantVencidas}):*`;

      const pie = `_Te adjunto la imagen oficial con las ${cantVencidas} factura(s) vencida(s)._\n` +
        `Por favor gestionar los comprobantes con tus clientes a la brevedad posible.\n` +
        `¡Muchas gracias por tu apoyo!`;

      return construirTextoWhatsAppSeguro(encabezado, lineasDetalle, pie);
    } else {
      const cantFacturas = baseOrdenada.length;
      const totalEstimado = baseOrdenada.reduce((s, f) => s + obtenerMontoRetencionFactura(f), 0);
      const cantVencidasTotal = baseOrdenada.filter((f) => Number(f.dias_vencida) > 0).length;
      const cantAlDiaTotal = cantFacturas - cantVencidasTotal;

      const lineasDetalle = baseOrdenada.map((f) => {
        const diasV = Number(f.dias_vencida) || 0;
        const estadoV = diasV > 0 ? ` — *VENCIDA (${diasV}d)*` : ` — Al día`;
        return `• Fact. ${f.factura} | ${f.razon_social} | Est. Ret: $${usd(obtenerMontoRetencionFactura(f))} USD${estadoV}`;
      });

      const encabezado = `*BEVAL*\n` +
        `*ESTADO DE CUENTA DE RETENCIONES DE IVA — CARTERA COMPLETA*\n\n` +
        `Estimado(a) *${nombreAsesor}*${zonaAsesor ? ` (Zona ${zonaAsesor})` : ""}:\n\n` +
        `Compartimos el resumen completo de tu cartera de retenciones de IVA pendientes:\n` +
        `• Facturas pendientes totales: *${cantFacturas}*\n` +
        `• Vencidas: *${cantVencidasTotal}* | Al día: *${cantAlDiaTotal}*\n` +
        `• Monto estimado retención: *$${usd(totalEstimado)} USD*\n\n` +
        `*DETALLE DE TODAS LAS FACTURAS (${cantFacturas}):*`;

      const pie = `_Te adjunto la imagen oficial con las ${cantFacturas} factura(s) de tu cartera._\n` +
        `Agradecemos tu oportuna gestión con cada cliente.\n` +
        `¡Éxito en la cobranza!`;

      return construirTextoWhatsAppSeguro(encabezado, lineasDetalle, pie);
    }
  }

  function mensaje(cod, listaTotal, soloVencidas = false) {
    return construirDetalleMensajeVendedor(cod, listaTotal, soloVencidas).completo;
  }

  function marcarWsEnviado(cod) {
    const v = buscarVendedor(cod);
    const codIdent = v.codigo || cod;
    estado.wsEnviados.add(codIdent);
    estado.wsEnviados.add(cod);
    guardarWsEnviados(estado.wsEnviados);
    pintarVendedores();
  }

  async function copiarODescargarImagenCobranza(nombreVend, lista, soloVencidas, opciones = false) {
    const forzarDescarga = typeof opciones === "boolean" ? opciones : Boolean(opciones?.forzarDescarga);
    const descargarSiempre = typeof opciones === "object" ? Boolean(opciones?.descargarSiempre) : false;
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

      if (forzarDescarga || descargarSiempre || !copiadaAlPortapapeles) {
        const nombreLimpio = (nombreVend || "Asesor").replace(/[^a-zA-Z0-9_-]/g, "_");
        const urlImg = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = urlImg;
        a.download = `Reporte_${nombreLimpio}_${soloVencidas ? "Vencidas" : "Cartera_Completa"}.png`;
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

  // Envío individual de WhatsApp con imagen + todas y cada una de las facturas según el modo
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
    const lista = ordenarFacturasParaReporte(
      soloVencidas
        ? baseVendedor.filter((f) => Number(f.dias_vencida) > 0)
        : baseVendedor
    );

    if (lista.length === 0) {
      aviso(soloVencidas ? `${v.nombre || cod} no tiene facturas vencidas en este alcance` : `${v.nombre || cod} no tiene facturas pendientes en este alcance`);
      return;
    }

    const { textoUrl, completo } = construirDetalleMensajeVendedor(cod, lista, soloVencidas);

    // 1. Generar imagen PNG con todas las facturas del modo seleccionado: copiar al portapapeles (Ctrl+V) y descargar archivo PNG
    const { copiadaAlPortapapeles } = await copiarODescargarImagenCobranza(
      v.nombre || cod,
      lista,
      soloVencidas,
      { descargarSiempre: true }
    );
    if (!copiadaAlPortapapeles) {
      try {
        await navigator.clipboard.writeText(completo);
      } catch (err) {}
    }

    let tel = (v?.telefono || "").replace(/\D/g, "");
    if (!tel && zonaV) {
      const fallbackV = buscarVendedor(zonaV, null, zonaV);
      tel = (fallbackV?.telefono || "").replace(/\D/g, "");
    }
    const url = construirUrlWhatsApp(tel, textoUrl);
    window.open(url, "_blank", "noopener");
    marcarWsEnviado(cod);

    if (tel) {
      aviso(copiadaAlPortapapeles
        ? `WhatsApp abierto para ${v.nombre || cod} (${lista.length} facturas). Imagen descargada y copiada (pega con Ctrl+V).`
        : `WhatsApp abierto para ${v.nombre || cod} (${lista.length} facturas). Imagen PNG descargada.`);
    } else {
      aviso(`WhatsApp abierto para elegir contacto de ${v.nombre || cod} (${lista.length} facturas). Imagen PNG descargada.`);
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
      const telTxt = vObj?.telefono ? ` · ${esc(vObj.telefono)}` : "";
      partesInfo.push(`<strong>${esc(vObj?.nombre || vendObjetivo)}</strong>${telTxt}`);
      botones.push(
        `<button type="button" class="btn btn-wa-pill btn-wa-vencidas" data-rapido-ws="vend-vencidas" ${vencCount === 0 ? "disabled" : ""} title="Enviar por WhatsApp solo las facturas vencidas del filtro actual">Asesor · Vencidas (${ent(vencCount)})</button>`,
        `<button type="button" class="btn btn-wa-pill btn-wa-todas" data-rapido-ws="vend-todas" ${totalCount === 0 ? "disabled" : ""} title="Enviar por WhatsApp las facturas visibles del filtro actual">Asesor · Todas (${ent(totalCount)})</button>`,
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

    barra.innerHTML = `
      <div class="envio-rapido-info">
        <span class="envio-rapido-tag">Envío directo</span>
        <span>${partesInfo.join(" &bull; ")}</span>
        <span style="color: var(--tx-3);">(${etiquetaAlcance})</span>
      </div>
      <div class="envio-rapido-acciones">
        ${botones.join("")}
      </div>`;
    barra.hidden = false;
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
      const listaPng = soloV ? baseLista.filter((f) => Number(f.dias_vencida) > 0) : baseLista;
      if (listaPng.length === 0) {
        aviso("No hay facturas en este alcance para generar la imagen");
        return;
      }
      await copiarODescargarImagenCobranza(vObj?.nombre || vendObjetivo, listaPng, soloV, true);
      aviso(`Imagen PNG descargada (${listaPng.length} facturas)`);
    } else if (accion === "ana-vencidas" && anaObjetivo) {
      const soloVenc = baseLista.filter((f) => Number(f.dias_vencida) > 0);
      await enviarWhatsAppAnalista(anaObjetivo, soloVenc, true);
    } else if (accion === "ana-todas" && anaObjetivo) {
      await enviarWhatsAppAnalista(anaObjetivo, baseLista, false);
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

    // Inicializar masivoVendedoresSel si es la primera vez que se abre
    if (estado.masivoVendedoresSel.size === 0 && !estado._masivoVendDesmarcadoManual) {
      listaGrupos.forEach((g) => estado.masivoVendedoresSel.add(g.cod));
    }

    const tbody = $("tbody-masivo-vendedores");

    // Filtrar la lista que se muestra en la tabla
    const listaFiltrada = obtenerGruposMasivoFiltrados(listaGrupos);

    if (tbody) {
      tbody.innerHTML = listaFiltrada.map((g) => {
        const v = buscarVendedor(g.cod, null, g.zona);
        const estaSel = estado.masivoVendedoresSel.has(g.cod);
        const enviado = estado.wsEnviados.has(g.cod) || (v?.codigo && estado.wsEnviados.has(v.codigo));
        const cantFact = esModoVencidas ? g.r.vencidas : g.r.facturas;
        const montoEst = esModoVencidas ? g.r.estimadoVencidas : g.r.estimado;
        const tel = v?.telefono || "";

        return `<tr class="${estaSel ? "" : "fila-desmarcada"}">
          <td style="text-align: center;">
            <input type="checkbox" class="chk-masivo-vend-item" data-cod="${esc(g.cod)}" ${estaSel ? "checked" : ""} style="accent-color: var(--lima-honda); cursor: pointer;" />
          </td>
          <td><span class="chip-zona-analista">${esc(g.zona || "—")}</span></td>
          <td style="font-weight: 700; color: var(--tx);">${esc(v?.nombre || g.cod)}</td>
          <td class="num">${ent(cantFact)}</td>
          <td class="num celda-estimado">$${usd(montoEst)}</td>
          <td style="font-size: 11px; color: ${tel ? "var(--tx-2)" : "var(--aviso)"};">${tel ? esc(tel) : "Sin teléfono"}</td>
          <td style="text-align: center;">
            ${enviado ? `<span class="badge" style="background: rgba(16,185,129,0.15); color: #10b981; font-weight: 700; font-size: 11px;">✓ Enviado</span>` : `<span class="badge" style="background: var(--sup-hundida); color: var(--tx-3); font-size: 11px;">Pendiente</span>`}
          </td>
          <td style="text-align: center;">
            <button type="button" class="btn-mini-ws" data-masivo-enviar-cod="${esc(g.cod)}" ${cantFact <= 0 ? 'disabled style="opacity:0.45;cursor:not-allowed;" title="Sin facturas en esta modalidad"' : 'title="Enviar mensaje e imagen por WhatsApp a este asesor"'}>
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

    // Próximo asesor en cola: debe estar SELECCIONADO, tener facturas en la modalidad activa y no haber sido enviado hoy
    const proximo = listaGrupos.find((g) => {
      if (!estado.masivoVendedoresSel.has(g.cod)) return false;
      if (esModoVencidas && g.r.vencidas <= 0) return false;
      const v = buscarVendedor(g.cod, null, g.zona);
      return !estado.wsEnviados.has(g.cod) && (!v?.codigo || !estado.wsEnviados.has(v.codigo));
    });

    const btnSiguiente = $("btn-enviar-siguiente");
    if (proximo) {
      const v = buscarVendedor(proximo.cod, null, proximo.zona);
      const tel = v.telefono;
      const cantFact = esModoVencidas ? proximo.r.vencidas : proximo.r.facturas;
      const montoEst = esModoVencidas ? proximo.r.estimadoVencidas : proximo.r.estimado;
      const modoLabel = esModoVencidas ? "vencidas" : "totales";

      $("masivo-proximo-nombre").textContent = v.nombre || proximo.cod;
      $("masivo-proximo-detalles").textContent = `Zona ${proximo.zona || "—"} · ${ent(cantFact)} facturas ${modoLabel} · $${usd(montoEst)} USD ${tel ? `· ${tel}` : "· ℹ️ Se abrirá WhatsApp para seleccionar contacto"}`;
      if (btnSiguiente) {
        btnSiguiente.disabled = false;
        btnSiguiente.dataset.codProximo = proximo.cod;
        btnSiguiente.innerHTML = tel
          ? `<span>▶ Enviar a WhatsApp de ${esc(v.nombre || proximo.cod)} (${cantFact} ${modoLabel})</span>`
          : `<span>▶ Abrir WhatsApp para ${esc(v.nombre || proximo.cod)} (${cantFact} ${modoLabel})</span>`;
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
    estado.wsEnviados.clear();
    estado.wsAnalistasEnviados.clear();
    guardarWsEnviados(estado.wsEnviados);
    pintarVendedores();
    actualizarModalMasivo();
    actualizarModalAnalistas();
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
    const cab = COLUMNAS.filter((c) => c.campo !== "sel").map((c) => c.titulo);
    const campos = COLUMNAS.filter((c) => c.campo !== "sel").map((c) => c.campo);
    const filas = estado.filtradas.map((f) => campos.map((campo) => {
      let val = f[campo];
      if (campo === "cliente_consolidado") val = `${f.razon_social || ""} (${f.codigo_cliente || ""})`;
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
    if ((tab === "vendedores" || tab === "papelera") && !esAdmin()) return;
    estado.tabActiva = tab;
    document.querySelectorAll("#pestanas button").forEach((x) => x.classList.toggle("activa", x === b));
    document.querySelectorAll(".tab").forEach((t) => (t.hidden = t.id !== "tab-" + tab));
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
  $("mc-btn-guardar")?.addEventListener("click", async () => {
    if (!asesorEditandoCred) return;
    const u = ($("mc-input-usuario").value || "").trim();
    const c = ($("mc-input-clave").value || "").trim();

    if (!u || !c) {
      aviso("El usuario y la contraseña no pueden estar vacíos");
      return;
    }

    const { cod, v, zona } = asesorEditandoCred;
    const nombreAsesor = v?.nombre || cod;
    guardarCredencialCustom(cod, u, c, nombreAsesor, zona);

    const btnGuardar = $("mc-btn-guardar");
    if (btnGuardar) btnGuardar.disabled = true;
    const resSupa = await guardarCredencialEnSupabase(cod, u, c, nombreAsesor, zona);
    if (btnGuardar) btnGuardar.disabled = false;

    cerrarModalCredencial();
    pintarVendedores();
    if (!$("modal-todos-accesos")?.hidden) pintarTablaTodosAccesos();

    if (resSupa.ok) {
      aviso(`Acceso guardado para ${nombreAsesor}: Usuario "${u}" | Clave "${c}"`);
    } else if (resSupa.tablaFaltante) {
      aviso(`Guardado en este equipo para ${nombreAsesor} (crea credenciales_vendedores en Supabase para guardar globalmente)`, 5500);
    } else {
      aviso(`Acceso guardado en este equipo para ${nombreAsesor}: Usuario "${u}" | Clave "${c}"`);
    }
  });

  // Restablecer por defecto
  $("mc-btn-restablecer")?.addEventListener("click", async () => {
    if (!asesorEditandoCred) return;
    const { cod, v, zona } = asesorEditandoCred;
    const nom = v?.nombre || cod;
    if (confirm(`¿Restablecer el acceso por defecto para ${nom}?\n\nVolverá al primer nombre como usuario y contraseña.`)) {
      eliminarCredencialCustom(cod, v?.nombre);
      await eliminarCredencialEnSupabase(cod, v?.nombre, zona);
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

    const texto = `*BEVAL*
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

  iniciar().catch((err) => {
    console.error("Error al iniciar aplicación:", err);
    $("cargando").textContent = "Error: " + err.message;
  });
})();