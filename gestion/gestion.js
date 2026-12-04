/* =========================================================
   La Tijera · app de citas para la dueña
   Ve las solicitudes de la web, las confirma o rechaza
   y avisa a la clienta por WhatsApp.
   ========================================================= */
(function () {
  "use strict";

  /* ---------- Ajustes ---------- */
  const SUPABASE = {
    url: "https://gbybatighiizjnylupxu.supabase.co",
    clave: "sb_publishable_C2OC6wzCijAR2vSKIKHhPg_wZqdHTbW",
  };
  const NEGOCIO = "La Tijera";
  const FIRMA = "María, de La Tijera";
  // Cerrado domingo y lunes. [PENDIENTE] horas reales; mismo horario que en js/reservas.js (0 = domingo).
  const HORARIO = { 0: null, 1: null, 2: ["10:00", "15:00"], 3: ["10:00", "15:00"], 4: ["10:00", "15:00"], 5: ["10:00", "18:30"], 6: ["10:00", "14:00"] };
  const PASO_MIN = 30;
  // [PENDIENTE] mismos servicios que en js/reservas.js
  const SERVICIOS = [
    ["Corte", 45], ["Color natural", 120], ["Mechas o balayage", 180],
    ["Corte y cuidado de rizos", 90], ["Tratamiento", 60],
    ["Recogido o peinado de evento", 60], ["Otro", 30]
  ];
  const REFRESCO_S = 60;

  /* ---------- Utilidades ---------- */
  const $ = s => document.querySelector(s);
  const MESES = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
  const DIAS = ["domingo","lunes","martes","miércoles","jueves","viernes","sábado"];
  const DIAS_C = ["dom","lun","mar","mié","jue","vie","sáb"];
  const pad = n => String(n).padStart(2, "0");
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const deIso = f => new Date(f + "T12:00");
  const hoy = () => iso(new Date());
  const hhmm = t => t.slice(0, 5);
  const finHora = (t, min) => { const [h, m] = t.split(":").map(Number); const x = h * 60 + m + min; return `${pad(Math.floor(x / 60) % 24)}:${pad(x % 60)}`; };
  const fechaLarga = f => { const d = deIso(f); return `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`; };
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const telWa = t => { let n = String(t || "").replace(/\D/g, ""); if (n.length === 9) n = "34" + n; if (n.startsWith("0034")) n = n.slice(2); return n; };
  const waLink = (tel, texto) => `https://wa.me/${telWa(tel)}?text=${encodeURIComponent(texto)}`;
  const primerNombre = n => String(n || "").trim().split(/\s+/)[0];

  const MENSAJES = {
    confirmada: s => `Hola, ${primerNombre(s.nombre)}. Te confirmamos tu cita en ${NEGOCIO} el ${fechaLarga(s.fecha)} a las ${hhmm(s.hora)} (${s.servicio}). ¡Te esperamos! Si al final no puedes venir, avísanos por aquí.\n${FIRMA}`,
    rechazada: s => `Hola, ${primerNombre(s.nombre)}. Sentimos no poder darte cita el ${fechaLarga(s.fecha)} a las ${hhmm(s.hora)}. ¿Te viene bien otro día u otra hora? Dinos y te buscamos un hueco.\n${FIRMA}`,
    cancelada: s => `Hola, ${primerNombre(s.nombre)}. Tenemos que cambiar tu cita del ${fechaLarga(s.fecha)} a las ${hhmm(s.hora)}. ¿Te viene bien que busquemos otra hora?\n${FIRMA}`,
    propuesta: (s, alts) => {
      const op = alts.map(a => `el ${fechaLarga(a.fecha)} a las ${a.hora}`);
      return `Hola, ${primerNombre(s.nombre)}. El ${fechaLarga(s.fecha)} a las ${hhmm(s.hora)} no tenemos hueco, lo siento. ¿Te viene bien ${op.join(" o ")}? Contéstanos por aquí y te la dejamos confirmada.\n${FIRMA}`;
    }
  };
  const esPropuesta = s => s.estado === "pendiente" && s.origen === "salon";

  function toast(txt) {
    const t = $("#toast"); t.textContent = txt; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3000);
  }

  /* ---------- Sesión (Supabase Auth) ---------- */
  const CLAVE_SESION = "latijera-sesion";
  let sesion = null;
  try { sesion = JSON.parse(localStorage.getItem(CLAVE_SESION)); } catch (e) { sesion = null; }
  const guardar = s => { sesion = s; try { s ? localStorage.setItem(CLAVE_SESION, JSON.stringify(s)) : localStorage.removeItem(CLAVE_SESION); } catch (e) {} };

  async function auth(tipo, cuerpo) {
    const r = await fetch(`${SUPABASE.url}/auth/v1/token?grant_type=${tipo}`, {
      method: "POST",
      headers: { apikey: SUPABASE.clave, "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo)
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error_description || j.msg || "error");
    return { access: j.access_token, refresh: j.refresh_token, caduca: Date.now() + (j.expires_in - 60) * 1000, email: j.user && j.user.email };
  }

  async function token() {
    if (!sesion) throw new Error("sin-sesion");
    if (Date.now() > sesion.caduca) {
      try { guardar({ ...await auth("refresh_token", { refresh_token: sesion.refresh }), email: sesion.email }); }
      catch (e) { guardar(null); throw new Error("sin-sesion"); }
    }
    return sesion.access;
  }

  /* Modo prueba: sin Supabase, con citas de ejemplo que no se guardan */
  const DEMO = !SUPABASE.url || !SUPABASE.clave;
  const demoDb = (() => {
    const d = n => { const x = new Date(); x.setDate(x.getDate() + n); while (!HORARIO[x.getDay()]) x.setDate(x.getDate() + 1); return iso(x); };
    let n = 0; const id = () => "demo-" + (++n);
    return [
      { id: id(), servicio: "Color natural", minutos: 120, fecha: d(1), hora: "10:00:00", nombre: "Lucía Pérez", telefono: "600112233", nota: "Tengo el pelo muy fino", estado: "pendiente", origen: "web" },
      { id: id(), servicio: "Corte", minutos: 45, fecha: d(3), hora: "12:30:00", nombre: "Carmen Ruiz", telefono: "611223344", nota: null, estado: "pendiente", origen: "web" },
      { id: id(), servicio: "Corte y cuidado de rizos", minutos: 90, fecha: d(0), hora: "11:00:00", nombre: "Marta", telefono: "622334455", nota: null, estado: "confirmada", origen: "web" },
      { id: id(), servicio: "Bloqueado", minutos: 60, fecha: d(0), hora: "13:00:00", nombre: "Bloqueado", telefono: null, nota: "Médico", estado: "bloqueo", origen: "salon" },
      { id: id(), servicio: "Corte", minutos: 45, fecha: d(1), hora: "13:00:00", nombre: "Rosa", telefono: null, nota: null, estado: "confirmada", origen: "salon" },
      { id: id(), servicio: "Recogido o peinado de evento", minutos: 60, fecha: iso(new Date(Date.now() - 6 * 864e5)), hora: "12:00:00", nombre: "Pilar Gómez", telefono: "633445566", nota: null, estado: "rechazada", origen: "web" },
      { id: id(), servicio: "Corte", minutos: 45, fecha: iso(new Date(Date.now() - 3 * 864e5)), hora: "10:30:00", nombre: "Ana López", telefono: "644556677", nota: null, estado: "confirmada", origen: "web" }
    ].map((r, i) => ({ creada: new Date(Date.now() - (i + 1) * 7 * 36e5).toISOString(), ...r }));
  })();
  const demoCompletos = [];
  async function apiDemo(ruta, o) {
    const m = (o.method || "GET").toUpperCase();
    const idq = (ruta.match(/id=eq\.([^&]+)/) || [])[1];
    if (ruta.startsWith("gestoras")) return [{ user_id: "demo" }];
    if (ruta.startsWith("dias_completos")) {
      if (m === "GET") return demoCompletos.map(fecha => ({ fecha }));
      const f = m === "POST" ? JSON.parse(o.body).fecha : decodeURIComponent((ruta.match(/fecha=eq\.([^&]+)/) || [])[1]);
      if (m === "POST") demoCompletos.push(f); else demoCompletos.splice(demoCompletos.indexOf(f), 1);
      return [];
    }
    if (m === "GET") return demoDb.slice().sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
    if (m === "PATCH") { const r = demoDb.find(x => x.id === decodeURIComponent(idq)); Object.assign(r, JSON.parse(o.body)); return [r]; }
    if (m === "DELETE") { const i = demoDb.findIndex(x => x.id === decodeURIComponent(idq)); demoDb.splice(i, 1); return []; }
    if (m === "POST") { const r = { id: "demo-" + Date.now(), creada: new Date().toISOString(), nota: null, telefono: null, ...JSON.parse(o.body) }; r.hora = r.hora.slice(0, 5) + ":00"; demoDb.push(r); return [r]; }
  }

  async function api(ruta, opciones = {}) {
    if (DEMO) return apiDemo(ruta, opciones);
    const t = await token();
    const r = await fetch(`${SUPABASE.url}/rest/v1/${ruta}`, {
      ...opciones,
      headers: { apikey: SUPABASE.clave, Authorization: `Bearer ${t}`, "Content-Type": "application/json", Prefer: "return=representation", ...(opciones.headers || {}) }
    });
    if (r.status === 401) { guardar(null); throw new Error("sin-sesion"); }
    const txt = await r.text();
    if (!r.ok) { let m = txt; try { m = JSON.parse(txt).message; } catch (e) {} throw new Error(m || "error"); }
    return txt ? JSON.parse(txt) : null;
  }

  /* ---------- Datos ---------- */
  let citas = [];
  let completos = new Set(); // días marcados como completos
  let diaSel = hoy();
  let mesAg = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })();
  const irAMes = f => { const d = deIso(f); mesAg = new Date(d.getFullYear(), d.getMonth(), 1); };

  async function cargar(silencioso) {
    if (silencioso && document.querySelector(".t__wa:not([hidden])")) return; // no borrar un aviso a medias
    const desde = iso(new Date(Date.now() - 365 * 86400000)); // un año de historial
    try {
      citas = await api(`solicitudes?select=*&fecha=gte.${desde}&order=fecha.asc,hora.asc`, { method: "GET", headers: { Prefer: "" } });
      try { completos = new Set((await api(`dias_completos?select=fecha&fecha=gte.${hoy()}`, { method: "GET", headers: { Prefer: "" } })).map(d => d.fecha)); }
      catch (e) { if (e.message === "sin-sesion") throw e; } // si aún no se ha ejecutado actualizar-1.sql, sigue sin días completos
      pintar();
    } catch (e) {
      if (e.message === "sin-sesion") return mostrarLogin();
      if (!silencioso) toast("No se ha podido actualizar. Revisa la conexión.");
    }
  }

  async function cambiarEstado(id, estado) {
    const [s] = await api(`solicitudes?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ estado }) });
    const i = citas.findIndex(c => c.id === id); if (i > -1) citas[i] = s;
    return s;
  }

  /* ---------- Pintar ---------- */
  function tarjeta(s, contexto) {
    const tel = s.telefono ? `<a href="tel:${esc(telWa(s.telefono).replace(/^34/, ""))}">${esc(s.telefono)}</a>` : "";
    const nota = s.nota ? `<p class="t__nota">${esc(s.nota)}</p>` : "";
    const cuando = contexto === "agenda" ? "" : `<p class="t__fecha">${esc(fechaLarga(s.fecha))}</p>`;
    let aviso = "";
    if (s.estado === "pendiente" && !esPropuesta(s)) {
      const ini = aMin(hhmm(s.hora)), fin = ini + s.minutos;
      const choca = citas.filter(c => c.id !== s.id && c.fecha === s.fecha && ["pendiente", "confirmada", "bloqueo"].includes(c.estado)
        && aMin(hhmm(c.hora)) < fin && aMin(hhmm(c.hora)) + c.minutos > ini);
      const conf = choca.filter(c => c.estado !== "pendiente").length, pend = choca.length - conf;
      if (completos.has(s.fecha)) aviso = "Marcaste este día como completo.";
      else if (conf) aviso = "Ya tienes algo apuntado en la app a esa hora.";
      else if (pend) aviso = `Hay ${pend === 1 ? "otra solicitud" : pend + " solicitudes más"} para esa misma hora.`;
    }
    const avisoHtml = aviso ? `<p class="t__aviso">${esc(aviso)}</p>` : "";
    let acciones = "";
    if (esPropuesta(s)) {
      acciones = `<div class="t__acc"><button class="btn btn--sm" data-acc="confirmada" data-id="${s.id}">Ha dicho que sí</button><button class="btn btn--line btn--sm" data-acc="nodice" data-id="${s.id}">Ha dicho que no</button></div>`;
    } else if (s.estado === "pendiente") {
      acciones = `<div class="t__acc"><button class="btn btn--sm" data-acc="confirmada" data-id="${s.id}">Confirmar</button><button class="btn btn--line btn--sm" data-acc="proponer" data-id="${s.id}">Proponer otra hora</button><button class="btn btn--quiet btn--sm" data-acc="rechazada" data-id="${s.id}">Rechazar</button></div>`;
    } else if (s.estado === "confirmada" || s.estado === "bloqueo") {
      acciones = `<div class="t__acc"><button class="btn btn--quiet btn--sm" data-acc="${s.estado === "bloqueo" ? "quitar" : "cancelada"}" data-id="${s.id}">${s.estado === "bloqueo" ? "Quitar bloqueo" : "Anular cita"}</button></div>`;
    }
    const etiqueta = esPropuesta(s) ? "Propuesta" : { pendiente: "Pendiente", confirmada: "Confirmada", rechazada: "Rechazada", cancelada: "Anulada", bloqueo: "Bloqueado" }[s.estado];
    if (s.estado === "bloqueo") {
      return `<article class="t t--bloqueo" id="c-${s.id}">
        <p class="t__hora">${hhmm(s.hora)}<span>–${finHora(s.hora, s.minutos)}</span></p>
        <div class="t__cuerpo"><p class="t__nombre">No disponible</p><p class="t__serv">${esc(s.nota || "Hueco bloqueado")}</p>${acciones}</div></article>`;
    }
    return `<article class="t t--${s.estado}" id="c-${s.id}">
      <p class="t__hora">${hhmm(s.hora)}<span>–${finHora(s.hora, s.minutos)}</span></p>
      <div class="t__cuerpo">
        ${cuando}
        <p class="t__nombre">${esc(s.nombre)} <span class="estado estado--${s.estado}">${etiqueta}</span></p>
        <p class="t__serv">${esc(s.servicio)}${esPropuesta(s) ? " · esperando su respuesta" : s.origen === "salon" ? " · apuntada en el salón" : ""}</p>
        ${tel ? `<p class="t__tel">${tel}</p>` : ""}
        ${nota}
        ${avisoHtml}
        ${acciones}
        <div class="t__wa" hidden></div>
      </div></article>`;
  }

  function pintar() {
    const ahora = hoy();
    const pend = citas.filter(c => c.estado === "pendiente" && c.fecha >= ahora && !esPropuesta(c));
    const props = citas.filter(c => esPropuesta(c) && c.fecha >= ahora);
    // Solicitudes
    $("#sol-sub").textContent = pend.length ? `${pend.length} por contestar` : "";
    $("#sol-lista").innerHTML = (pend.length ? pend.map(s => tarjeta(s, "sol")).join("")
      : `<p class="vacio">No hay solicitudes nuevas.<br>Cuando alguien pida cita en la web, aparecerá aquí.</p>`)
      + (props.length ? `<p class="sep">Esperando respuesta de la clienta</p>` + props.map(s => tarjeta(s, "sol")).join("") : "");
    const b = $("#badge"); b.textContent = pend.length; b.hidden = !pend.length;
    document.title = (pend.length ? `(${pend.length}) ` : "") + "La Tijera · Citas";
    if (navigator.setAppBadge) (pend.length ? navigator.setAppBadge(pend.length) : navigator.clearAppBadge()).catch(() => {});

    // Agenda: mes completo
    const m = mesAg;
    $("#mes-t").textContent = `${MESES[m.getMonth()]} ${m.getFullYear()}`;
    const finMes = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    let celdas = "<span></span>".repeat((m.getDay() + 6) % 7); // lunes primero
    for (let dd = 1; dd <= finMes; dd++) {
      const f = iso(new Date(m.getFullYear(), m.getMonth(), dd));
      const deldia = citas.filter(c => c.fecha === f);
      const n = deldia.filter(c => c.estado === "confirmada").length;
      const p = deldia.some(c => c.estado === "pendiente");
      const cerrado = !HORARIO[deIso(f).getDay()];
      const lleno = completos.has(f);
      const cls = ["dia", f === diaSel && "is-on", f === hoy() && "is-hoy", cerrado && "is-cerrado", f < hoy() && "is-pasado", lleno && "is-lleno"].filter(Boolean).join(" ");
      celdas += `<button type="button" class="${cls}" data-fecha="${f}" aria-pressed="${f === diaSel}" aria-label="${fechaLarga(f)}${n ? `, ${n} citas` : ""}${p ? ", con solicitudes pendientes" : ""}">
        <strong>${dd}</strong><i>${n || ""}${p ? '<b class="dia__p" aria-hidden="true"></b>' : ""}</i></button>`;
    }
    $("#dias").innerHTML = celdas;
    const delDia = citas.filter(c => c.fecha === diaSel && ["pendiente", "confirmada", "bloqueo"].includes(c.estado));
    const conf = delDia.filter(c => c.estado === "confirmada").length;
    $("#ag-sub").textContent = `${fechaLarga(diaSel)}${conf ? ` · ${conf} ${conf === 1 ? "cita" : "citas"}` : ""}`;
    $("#ag-sub").style.textTransform = "none";
    const cerradoSel = !HORARIO[deIso(diaSel).getDay()];
    $("#ag-completo").innerHTML = cerradoSel || diaSel < hoy() ? "" : completos.has(diaSel)
      ? `<p class="completo completo--on"><span><strong>Día completo.</strong> La web no ofrece este día.</span><button type="button" class="btn btn--line btn--sm" data-completo="quitar">Abrir de nuevo</button></p>`
      : `<p class="completo"><span>¿Ya no te cabe nadie este día?</span><button type="button" class="btn btn--line btn--sm" data-completo="poner">Marcar día completo</button></p>`;
    $("#ag-lista").innerHTML = delDia.length ? delDia.map(s => tarjeta(s, "agenda")).join("") : `<p class="vacio">Nada apuntado este día.</p>`;
    pintarHistorial();
  }

  $("#ag-completo").addEventListener("click", async e => {
    const b = e.target.closest("[data-completo]"); if (!b) return;
    b.disabled = true;
    const f = diaSel;
    try {
      if (b.dataset.completo === "poner") {
        await api("dias_completos", { method: "POST", body: JSON.stringify({ fecha: f }), headers: { Prefer: "return=minimal" } });
        completos.add(f); toast("Día marcado como completo");
      } else {
        await api(`dias_completos?fecha=eq.${f}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
        completos.delete(f); toast("Día abierto otra vez");
      }
      pintar();
    } catch (ex) {
      if (ex.message === "sin-sesion") return mostrarLogin();
      b.disabled = false;
      toast(/dias_completos|relation|schema/i.test(ex.message) ? "Falta ejecutar actualizar-1.sql en Supabase." : "No se ha podido guardar. Prueba otra vez.");
    }
  });

  /* ---------- Acciones ---------- */
  document.addEventListener("click", async e => {
    const b = e.target.closest("[data-acc]"); if (!b) return;
    const id = b.dataset.id, acc = b.dataset.acc;
    const s = citas.find(c => c.id === id); if (!s) return;
    const caja = b.closest(".t");
    caja.querySelectorAll("[data-acc]").forEach(x => { x.disabled = true; });
    try {
      if (acc === "proponer") { caja.querySelectorAll("[data-acc]").forEach(x => { x.disabled = false; }); return abrirPropuesta(s); }
      if (acc === "nodice") {
        await cambiarEstado(id, "cancelada"); pintar(); toast("Propuesta anulada"); return;
      }
      if (acc === "quitar") {
        await api(`solicitudes?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
        citas = citas.filter(c => c.id !== id); pintar(); toast(s.estado === "bloqueo" ? "Bloqueo quitado" : "Propuesta quitada"); return;
      }
      const eraPropuesta = esPropuesta(s);
      const nuevo = await cambiarEstado(id, acc);
      if (eraPropuesta && acc === "confirmada") {
        // libera las otras horas que se le propusieron a la misma clienta
        const otras = citas.filter(c => c.id !== id && esPropuesta(c) && c.telefono === s.telefono);
        for (const o of otras) { await cambiarEstado(o.id, "cancelada"); }
        otras.forEach(o => { const el = document.getElementById(`c-${o.id}`); if (el) el.remove(); });
      }
      const texto = { confirmada: "Cita confirmada", rechazada: "Solicitud rechazada", cancelada: "Cita anulada" }[acc];
      // Mostrar el aviso por WhatsApp en la misma tarjeta (abrirlo solo con un toque, así el móvil no lo bloquea)
      caja.querySelector(".t__acc").remove();
      const est = caja.querySelector(".estado");
      if (est) { est.className = `estado estado--${acc}`; est.textContent = { confirmada: "Confirmada", rechazada: "Rechazada", cancelada: "Anulada" }[acc]; }
      const wa = caja.querySelector(".t__wa");
      if (wa && nuevo.telefono) {
        wa.innerHTML = `<p>${texto}. ¿Se lo dices?</p>
          <a class="btn btn--wa btn--sm" href="${esc(waLink(nuevo.telefono, MENSAJES[acc](nuevo)))}" target="_blank" rel="noopener">Avisar por WhatsApp</a>
          <button type="button" class="btn btn--quiet btn--sm" data-hecho>Hecho</button>`;
        wa.hidden = false;
      } else { toast(texto); pintar(); }
    } catch (err) {
      if (err.message === "sin-sesion") return mostrarLogin();
      caja.querySelectorAll("[data-acc]").forEach(x => { x.disabled = false; });
      toast(/ocupada/i.test(err.message) ? "Esa hora ya está ocupada por otra cita." : "No se ha podido guardar. Prueba otra vez.");
    }
  });
  document.addEventListener("click", e => { if (e.target.closest("[data-hecho]") || e.target.closest(".btn--wa")) setTimeout(pintar, 300); });

  document.querySelectorAll("[data-mes]").forEach(b => b.addEventListener("click", () => {
    mesAg = new Date(mesAg.getFullYear(), mesAg.getMonth() + Number(b.dataset.mes), 1); pintar();
  }));
  $("#hoy-btn").addEventListener("click", () => { diaSel = hoy(); irAMes(diaSel); pintar(); });
  $("#dias").addEventListener("click", e => {
    const b = e.target.closest(".dia"); if (!b) return;
    diaSel = b.dataset.fecha; pintar();
    setTimeout(() => $("#ag-sub").scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  });

  /* ---------- Historial ---------- */
  const FILTROS = [["todas", "Todas"], ["pendiente", "Pendientes"], ["confirmada", "Confirmadas"], ["cambiada", "Cambiadas"], ["propuesta", "Propuestas"], ["rechazada", "Rechazadas"], ["cancelada", "Anuladas"]];
  const ETIQ = { pendiente: "Pendiente", confirmada: "Confirmada", cambiada: "Cambiada", propuesta: "Propuesta", rechazada: "Rechazada", cancelada: "Anulada" };
  let filtro = "todas", borrando = null;
  // "Cambiada" = rechazada a la que se le propuso otra hora (las propuestas guardan en la nota la cita original)
  function estadoHist(s) {
    if (esPropuesta(s)) return "propuesta";
    if (s.estado === "rechazada" && s.telefono) {
      const marca = `Propuesta a cambio del ${fechaLarga(s.fecha)} a las ${hhmm(s.hora)}`;
      if (citas.some(c => c.telefono === s.telefono && c.nota === marca)) return "cambiada";
    }
    return s.estado;
  }
  const creadaTxt = c => { if (!c) return ""; const d = new Date(c); return `${d.getDate()} ${MESES[d.getMonth()].slice(0, 3)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  function pintarHistorial() {
    const todas = citas.filter(c => c.estado !== "bloqueo").map(c => ({ c, e: estadoHist(c) }));
    const q = $("#hi-buscar").value.trim().toLowerCase(), qd = q.replace(/\D/g, "");
    const cuenta = e => todas.filter(x => e === "todas" || x.e === e).length;
    $("#hi-filtros").innerHTML = FILTROS.filter(([k]) => k === "todas" || cuenta(k))
      .map(([k, t]) => `<button type="button" class="filtro${k === filtro ? " is-on" : ""}" data-f="${k}" aria-pressed="${k === filtro}">${t}<b>${cuenta(k)}</b></button>`).join("");
    const lista = todas
      .filter(x => filtro === "todas" || x.e === filtro)
      .filter(x => !q || x.c.nombre.toLowerCase().includes(q) || (qd.length > 2 && String(x.c.telefono || "").replace(/\D/g, "").includes(qd)))
      .sort((a, b) => String(b.c.creada || b.c.fecha).localeCompare(String(a.c.creada || a.c.fecha)));
    $("#hi-sub").textContent = `${lista.length} ${lista.length === 1 ? "solicitud" : "solicitudes"} · último año`;
    $("#hi-lista").innerHTML = lista.length ? lista.map(({ c, e }) => `
      <article class="h" id="h-${c.id}">
        <div class="h__fila"><p class="h__nombre">${esc(c.nombre)}</p><span class="estado estado--${e}">${ETIQ[e] || e}</span></div>
        <p class="h__cita">${esc(fechaLarga(c.fecha))} a las ${hhmm(c.hora)} · ${esc(c.servicio)}</p>
        <p class="h__meta">${c.origen === "salon" ? (e === "propuesta" ? "Propuesta por ti" : "Apuntada en el salón") : "Pedida en la web"}${c.creada ? " el " + creadaTxt(c.creada) : ""}${c.nota && e !== "propuesta" ? " · " + esc(c.nota) : ""}</p>
        <div class="h__acc">
          ${c.telefono ? `<a href="${esc(waLink(c.telefono, `Hola, ${primerNombre(c.nombre)}. `))}" target="_blank" rel="noopener">WhatsApp</a>` : ""}
          ${borrando === c.id
            ? `<span class="h__seguro">¿Borrar para siempre?${["pendiente", "confirmada"].includes(c.estado) && c.fecha >= hoy() ? " La hora quedará libre en la web." : ""}</span>
               <button type="button" class="btn btn--sm btn--borrar-si" data-borrar-si="${c.id}">Sí, borrar</button>
               <button type="button" class="btn btn--quiet btn--sm" data-borrar-no>No</button>`
            : `<button type="button" class="btn btn--quiet btn--sm btn--borrar" data-borrar="${c.id}">Borrar</button>`}
        </div>
      </article>`).join("") : `<p class="vacio">${q ? "No hay resultados." : "Todavía no hay solicitudes."}</p>`;
  }
  $("#hi-filtros").addEventListener("click", e => { const b = e.target.closest("[data-f]"); if (b) { filtro = b.dataset.f; pintarHistorial(); } });
  $("#hi-buscar").addEventListener("input", pintarHistorial);
  $("#hi-lista").addEventListener("click", async e => {
    const b = e.target.closest("[data-borrar]");
    if (b) { borrando = b.dataset.borrar; return pintarHistorial(); }
    if (e.target.closest("[data-borrar-no]")) { borrando = null; return pintarHistorial(); }
    const si = e.target.closest("[data-borrar-si]");
    if (si) {
      si.disabled = true;
      try {
        await api(`solicitudes?id=eq.${encodeURIComponent(si.dataset.borrarSi)}`, { method: "DELETE" });
        citas = citas.filter(c => c.id !== si.dataset.borrarSi); borrando = null; pintar(); toast("Borrada");
      } catch (ex) {
        if (ex.message === "sin-sesion") return mostrarLogin();
        si.disabled = false; toast("No se ha podido borrar. Prueba otra vez.");
      }
    }
  });

  /* ---------- Proponer otra hora ---------- */
  const dp = $("#d-propuesta");
  let prop = null; // { s, alts: [{fecha, hora}] }
  const aMin = t => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  function horasLibres(fecha, min, excluirId) {
    const h = HORARIO[deIso(fecha).getDay()]; if (!h) return [];
    const ocup = citas.filter(c => c.fecha === fecha && c.id !== excluirId && ["pendiente", "confirmada", "bloqueo"].includes(c.estado))
      .map(c => [aMin(hhmm(c.hora)), aMin(hhmm(c.hora)) + c.minutos]);
    const ahora = new Date(), esHoy = fecha === hoy(), lim = ahora.getHours() * 60 + ahora.getMinutes() + 60;
    const out = [];
    for (let t = aMin(h[0]); t + min <= aMin(h[1]); t += PASO_MIN) {
      if (esHoy && t < lim) continue;
      if (!ocup.some(([a, b]) => t < b && t + min > a)) out.push(`${pad(Math.floor(t / 60))}:${pad(t % 60)}`);
    }
    return out;
  }
  function pintarPropuesta() {
    const f = dp.querySelector("[name=pfecha]").value;
    const libres = f ? horasLibres(f, prop.s.minutos, prop.s.id).filter(h => !(f === prop.s.fecha && h === hhmm(prop.s.hora))) : [];
    const cerrado = f && !HORARIO[deIso(f).getDay()];
    dp.querySelector(".p-horas").innerHTML = !f ? "" : cerrado ? `<p class="vacio vacio--sm">Ese día está cerrado.</p>`
      : libres.length ? libres.map(h => { const on = prop.alts.some(a => a.fecha === f && a.hora === h); return `<button type="button" class="chip${on ? " is-on" : ""}" data-h="${h}" aria-pressed="${on}">${h}</button>`; }).join("")
      : `<p class="vacio vacio--sm">No queda hueco de ${prop.s.minutos} min ese día.</p>`;
    dp.querySelector(".p-elegidas").innerHTML = prop.alts.length
      ? prop.alts.map((a, i) => `<li><span>${esc(fechaLarga(a.fecha))} a las ${a.hora}</span> <button type="button" class="btn btn--quiet btn--sm" data-quitar="${i}">quitar</button></li>`).join("")
      : `<li class="p-ayuda">Elige un día y una hora. Puedes proponer hasta 2.</li>`;
    dp.querySelector("[data-enviar]").disabled = !prop.alts.length;
  }
  function abrirPropuesta(s) {
    prop = { s, alts: [] };
    dp.querySelector(".p-paso1").hidden = false; dp.querySelector(".p-paso2").hidden = true;
    dp.querySelector(".p-pidio").textContent = `${s.nombre} pidió ${s.servicio.toLowerCase()} (${s.minutos} min) el ${fechaLarga(s.fecha)} a las ${hhmm(s.hora)}.`;
    const fi = dp.querySelector("[name=pfecha]"); fi.min = hoy();
    // empieza en el día que pidió (o el siguiente con hueco)
    let f = s.fecha < hoy() ? hoy() : s.fecha;
    for (let i = 0; i < 30 && !horasLibres(f, s.minutos, s.id).length; i++) { const d = deIso(f); d.setDate(d.getDate() + 1); f = iso(d); }
    fi.value = f;
    pintarPropuesta(); dp.showModal();
  }
  dp.querySelector("[name=pfecha]").addEventListener("change", pintarPropuesta);
  dp.addEventListener("click", async e => {
    const c = e.target.closest(".chip");
    if (c) {
      const f = dp.querySelector("[name=pfecha]").value, h = c.dataset.h;
      const i = prop.alts.findIndex(a => a.fecha === f && a.hora === h);
      if (i > -1) prop.alts.splice(i, 1);
      else if (prop.alts.length < 2) prop.alts.push({ fecha: f, hora: h });
      else toast("Máximo 2 propuestas");
      prop.alts.sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
      return pintarPropuesta();
    }
    const q = e.target.closest("[data-quitar]");
    if (q) { prop.alts.splice(Number(q.dataset.quitar), 1); return pintarPropuesta(); }
    if (e.target.closest("[data-cerrar]")) { dp.close(); pintar(); return; }
    const env = e.target.closest("[data-enviar]");
    if (env) {
      env.disabled = true;
      try {
        const s = prop.s;
        const nuevas = [];
        for (const a of prop.alts) {
          const [n] = await api("solicitudes", { method: "POST", body: JSON.stringify({
            servicio: s.servicio, minutos: s.minutos, fecha: a.fecha, hora: a.hora, nombre: s.nombre, telefono: s.telefono,
            nota: `Propuesta a cambio del ${fechaLarga(s.fecha)} a las ${hhmm(s.hora)}`, estado: "pendiente", origen: "salon" }) });
          nuevas.push(n);
        }
        await cambiarEstado(s.id, "rechazada");
        citas.push(...nuevas); citas.sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
        const msg = MENSAJES.propuesta(s, prop.alts);
        dp.querySelector(".p-msg").textContent = msg;
        const wa = dp.querySelector(".p-wa");
        if (s.telefono) { wa.href = waLink(s.telefono, msg); wa.hidden = false; } else wa.hidden = true;
        dp.querySelector(".p-paso1").hidden = true; dp.querySelector(".p-paso2").hidden = false;
      } catch (ex) {
        if (ex.message === "sin-sesion") { dp.close(); return mostrarLogin(); }
        env.disabled = false;
        toast(/ocupada/i.test(ex.message) ? "Alguna de esas horas se acaba de ocupar. Elige otra." : "No se ha podido guardar. Prueba otra vez.");
        pintarPropuesta();
      }
    }
  });
  dp.addEventListener("close", () => pintar());

  /* ---------- Navegación ---------- */
  function ir(vista) {
    document.querySelectorAll(".vista").forEach(v => { v.hidden = v.id !== `v-${vista}`; });
    document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("is-on", b.dataset.vista === vista));
    window.scrollTo(0, 0);
  }
  $("#tabs").addEventListener("click", e => { const b = e.target.closest("button"); if (b) ir(b.dataset.vista); });

  function mostrarLogin() {
    $("#tabs").hidden = true; $("#recargar").hidden = true;
    document.querySelectorAll(".vista").forEach(v => { v.hidden = v.id !== "v-login"; });
  }
  function mostrarApp() {
    $("#tabs").hidden = false; $("#recargar").hidden = false;
    $("#mi-email").textContent = sesion.email || "";
    ir("solicitudes");
    cargar();
  }

  /* ---------- Entrar / salir ---------- */
  $("#f-login").addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target, err = $("#login-error"), btn = f.querySelector("button");
    err.hidden = true; btn.disabled = true; btn.textContent = "Entrando...";
    try {
      guardar(await auth("password", { email: f.email.value.trim(), password: f.password.value }));
      const g = await api("gestoras?select=user_id", { method: "GET", headers: { Prefer: "" } });
      if (!g.length) { guardar(null); throw new Error("permiso"); }
      f.reset(); mostrarApp();
    } catch (ex) {
      err.textContent = ex.message === "permiso" ? "Esta cuenta no tiene permiso para ver las citas."
        : /invalid/i.test(ex.message) ? "Email o contraseña incorrectos." : "No se ha podido entrar. Revisa la conexión.";
      err.hidden = false;
    } finally { btn.disabled = false; btn.textContent = "Entrar"; }
  });

  $("#salir").addEventListener("click", async () => {
    if (DEMO) return toast("En modo prueba no hay sesión");
    try { await fetch(`${SUPABASE.url}/auth/v1/logout`, { method: "POST", headers: { apikey: SUPABASE.clave, Authorization: `Bearer ${sesion.access}` } }); } catch (e) {}
    guardar(null); citas = []; mostrarLogin();
  });

  $("#recargar").addEventListener("click", () => { cargar(); toast("Actualizado"); });

  /* ---------- Añadir cita o bloqueo ---------- */
  const dlg = $("#d-nueva"), fn = $("#f-nueva");
  fn.servicio.innerHTML = SERVICIOS.map(([n, m]) => `<option value="${esc(n)}" data-min="${m}">${esc(n)}</option>`).join("");
  fn.servicio.addEventListener("change", () => { fn.minutos.value = fn.servicio.selectedOptions[0].dataset.min; });
  fn.addEventListener("change", e => {
    if (e.target.name !== "tipo") return;
    const bloqueo = fn.tipo.value === "bloqueo";
    fn.querySelectorAll(".solo-cita").forEach(x => { x.hidden = bloqueo; });
    fn.querySelectorAll(".solo-bloqueo").forEach(x => { x.hidden = !bloqueo; });
  });
  $("#abrir-nueva").addEventListener("click", () => {
    fn.reset(); fn.fecha.value = diaSel; fn.minutos.value = SERVICIOS[0][1];
    fn.querySelectorAll(".solo-cita").forEach(x => { x.hidden = false; });
    fn.querySelectorAll(".solo-bloqueo").forEach(x => { x.hidden = true; });
    $("#nueva-error").hidden = true;
    dlg.showModal();
  });
  $("#cerrar-nueva").addEventListener("click", () => dlg.close());
  fn.addEventListener("submit", async e => {
    e.preventDefault();
    const bloqueo = fn.tipo.value === "bloqueo", err = $("#nueva-error");
    if (!bloqueo && !fn.nombre.value.trim()) { err.textContent = "Pon el nombre de la clienta."; err.hidden = false; return; }
    const fila = bloqueo
      ? { servicio: "Bloqueado", nombre: "Bloqueado", nota: fn.motivo.value.trim() || null, estado: "bloqueo" }
      : { servicio: fn.servicio.value, nombre: fn.nombre.value.trim(), telefono: fn.telefono.value.trim() || null, estado: "confirmada" };
    Object.assign(fila, { fecha: fn.fecha.value, hora: fn.hora.value, minutos: Number(fn.minutos.value), origen: "salon" });
    try {
      const [n] = await api("solicitudes", { method: "POST", body: JSON.stringify(fila) });
      citas.push(n); citas.sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
      diaSel = n.fecha; irAMes(diaSel); dlg.close(); pintar(); toast(bloqueo ? "Hueco bloqueado" : "Cita apuntada");
    } catch (ex) {
      if (ex.message === "sin-sesion") { dlg.close(); return mostrarLogin(); }
      err.textContent = /ocupada/i.test(ex.message) ? "Ya hay algo apuntado a esa hora." : "No se ha podido guardar. Revisa los datos.";
      err.hidden = false;
    }
  });

  /* ---------- Arranque ---------- */
  if (DEMO) {
    document.body.insertAdjacentHTML("afterbegin", `<p class="config">Modo prueba: citas de ejemplo, no se guarda nada.</p>`);
    sesion = { email: "modo prueba" };
  }
  if (sesion) mostrarApp(); else mostrarLogin();
  setInterval(() => { if (sesion && document.visibilityState === "visible") cargar(true); }, REFRESCO_S * 1000);
  document.addEventListener("visibilitychange", () => { if (sesion && document.visibilityState === "visible") cargar(true); });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
