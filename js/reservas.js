/* =========================================================
   BioPeluquería La Tijera — calendario para pedir cita
   La clienta elige servicio, día y hora libres y envía una SOLICITUD.
   La dueña la confirma después desde su app.

   Mientras SUPABASE.url esté vacío funciona en MODO DEMO:
   las horas ocupadas son de mentira y no se guarda nada.
   ========================================================= */
(function () {
  "use strict";

  /* ---------- Ajustes (lo único que hay que tocar) ---------- */
  const SUPABASE = {
    url: "https://gbybatighiizjnylupxu.supabase.co",
    clave: "sb_publishable_C2OC6wzCijAR2vSKIKHhPg_wZqdHTbW",
  };

  // [PENDIENTE] servicios y duración real (en minutos)
  const SERVICIOS = [
    { id: "corte",       nombre: "Corte",                         min: 45 },
    { id: "color",       nombre: "Color natural",                 min: 120 },
    { id: "mechas",      nombre: "Mechas o balayage",             min: 180 },
    { id: "rizos",       nombre: "Corte y cuidado de rizos",      min: 90 },
    { id: "tratamiento", nombre: "Tratamiento (detox, cuero cabelludo...)", min: 60 },
    { id: "recogido",    nombre: "Recogido o peinado de evento",  min: 60 },
    { id: "otro",        nombre: "No lo tengo claro, asesórame",  min: 30 }
  ];

  // Cerrado domingo y lunes (confirmado). [PENDIENTE] horas reales de martes a sábado.
  // 0 = domingo, 1 = lunes ... 6 = sábado. null = cerrado.
  const HORARIO = {
    0: null,
    1: null,
    2: ["10:00", "15:00"],
    3: ["10:00", "15:00"],
    4: ["10:00", "15:00"],
    5: ["10:00", "18:30"],
    6: ["10:00", "14:00"]
  };
  // [PENDIENTE] confirmar festivos locales y vacaciones. Formato "AAAA-MM-DD".
  const CERRADO = ["2026-12-08", "2026-12-25", "2027-01-01", "2027-01-06"];
  const PASO_MIN = 30;     // cada cuánto empieza una cita
  const DIAS_VISTA = 60;   // hasta cuántos días por delante se puede pedir
  const ANTELACION_H = 2;  // no se puede pedir para dentro de menos de 2 horas

  /* ---------- Utilidades ---------- */
  const DEMO = !SUPABASE.url || !SUPABASE.clave;
  const MESES = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
  const DIAS = ["domingo","lunes","martes","miércoles","jueves","viernes","sábado"];
  const pad = n => String(n).padStart(2, "0");
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const aMin = hhmm => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
  const aHora = min => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
  const hoy0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fechaLarga = f => { const d = new Date(f + "T12:00"); return `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`; };

  const abierto = d => HORARIO[d.getDay()] && !CERRADO.includes(iso(d));

  /* ---------- Datos: horas ocupadas y envío ---------- */
  // Devuelve [{fecha:"2026-12-10", hora:"10:30", minutos:60}, ...]
  async function ocupadas(desde, hasta) {
    if (DEMO) return ocupadasDemo(desde, hasta);
    const r = await fetch(`${SUPABASE.url}/rest/v1/rpc/huecos_ocupados`, {
      method: "POST",
      headers: { apikey: SUPABASE.clave, "Content-Type": "application/json" },
      body: JSON.stringify({ desde, hasta })
    });
    if (!r.ok) throw new Error("No se pudo consultar la disponibilidad");
    return r.json();
  }

  async function enviar(solicitud) {
    if (DEMO) { await new Promise(r => setTimeout(r, 700)); return; }
    const r = await fetch(`${SUPABASE.url}/rest/v1/solicitudes`, {
      method: "POST",
      headers: { apikey: SUPABASE.clave, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify(solicitud)
    });
    if (!r.ok) {
      const t = await r.text();
      throw new Error(t.includes("ocupad") ? "ocupada" : t.includes("completo") ? "completo" : t.includes("Demasiadas") ? "demasiadas" : "error");
    }
  }

  // Ocupación inventada pero estable (siempre la misma para cada día)
  function ocupadasDemo(desde, hasta) {
    const res = [];
    for (let d = new Date(desde + "T12:00"); iso(d) <= hasta; d.setDate(d.getDate() + 1)) {
      const h = HORARIO[d.getDay()]; if (!h) continue;
      let seed = d.getDate() * 31 + d.getMonth() * 7;
      const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
      const ini = aMin(h[0]), fin = aMin(h[1]);
      const n = 1 + Math.floor(rnd() * 4);
      for (let i = 0; i < n; i++) {
        const t = ini + Math.floor(rnd() * ((fin - ini) / PASO_MIN)) * PASO_MIN;
        res.push({ fecha: iso(d), hora: aHora(t), minutos: [30, 60, 90][Math.floor(rnd() * 3)] });
      }
    }
    return res;
  }

  /* ---------- Cálculo de horas libres ---------- */
  function horasDelDia(fecha, duracion, ocup) {
    const d = new Date(fecha + "T12:00");
    const h = HORARIO[d.getDay()]; if (!h) return [];
    const ini = aMin(h[0]), fin = aMin(h[1]);
    const bloques = ocup.filter(o => o.fecha === fecha).map(o => [aMin(o.hora), aMin(o.hora) + o.minutos]);
    const ahora = new Date(); const esHoy = fecha === iso(ahora);
    const limite = ahora.getHours() * 60 + ahora.getMinutes() + ANTELACION_H * 60;
    const out = [];
    for (let t = ini; t + duracion <= fin; t += PASO_MIN) {
      const libre = !bloques.some(([a, b]) => t < b && t + duracion > a) && !(esHoy && t < limite);
      out.push({ hora: aHora(t), libre });
    }
    return out;
  }

  /* ---------- Interfaz ---------- */
  const raiz = document.getElementById("reservas");
  if (!raiz) return;

  const estado = { servicio: null, mes: null, fecha: null, hora: null, ocup: [] };
  const primerDia = hoy0();
  const ultimoDia = new Date(primerDia); ultimoDia.setDate(ultimoDia.getDate() + DIAS_VISTA);
  estado.mes = new Date(primerDia.getFullYear(), primerDia.getMonth(), 1);

  raiz.classList.add("rv");
  raiz.innerHTML = `
    ${DEMO ? '<p class="rv__demo">Modo prueba: las horas ocupadas son de ejemplo y no se envía nada.</p>' : ""}
    <form class="rv__form" novalidate>
      <fieldset class="rv__step" data-paso="servicio">
        <legend class="rv__title">¿Qué te hacemos?</legend>
        <div class="rv__services">
          ${SERVICIOS.map(s => `
            <label class="rv__service">
              <input type="radio" name="servicio" value="${s.id}">
              <span class="rv__service-name">${esc(s.nombre)}</span>
              <span class="rv__service-time">${s.min >= 60 ? (s.min / 60).toString().replace(".", ",") + " h" : s.min + " min"} aprox.</span>
            </label>`).join("")}
        </div>
      </fieldset>

      <fieldset class="rv__step" data-paso="dia" hidden>
        <legend class="rv__title">Elige el día</legend>
        <div class="rv__cal">
          <div class="rv__cal-head">
            <button type="button" class="rv__nav" data-mes="-1" aria-label="Mes anterior">&#8249;</button>
            <p class="rv__mes" aria-live="polite"></p>
            <button type="button" class="rv__nav" data-mes="1" aria-label="Mes siguiente">&#8250;</button>
          </div>
          <div class="rv__dow" aria-hidden="true"><span>L</span><span>M</span><span>X</span><span>J</span><span>V</span><span>S</span><span>D</span></div>
          <div class="rv__grid" role="group" aria-label="Días del mes"></div>
        </div>
      </fieldset>

      <fieldset class="rv__step" data-paso="hora" hidden>
        <legend class="rv__title">¿A qué hora te viene mejor?</legend>
        <p class="rv__fecha"></p>
        <p class="rv__ayuda">María lo mira en su agenda y te confirma esa hora o te propone otra cercana.</p>
        <div class="rv__horas" role="group" aria-label="Horas"></div>
      </fieldset>

      <fieldset class="rv__step" data-paso="datos" hidden>
        <legend class="rv__title">Tus datos</legend>
        <p class="rv__resumen"></p>
        <label class="rv__field">Nombre
          <input name="nombre" autocomplete="name" required maxlength="80">
        </label>
        <label class="rv__field">Teléfono (te confirmamos por WhatsApp)
          <input name="telefono" type="tel" inputmode="tel" autocomplete="tel" required maxlength="20">
        </label>
        <label class="rv__field">¿Algo que debamos saber? <span class="rv__opt">(opcional)</span>
          <textarea name="nota" rows="2" maxlength="300"></textarea>
        </label>
        <label class="rv__check">
          <input type="checkbox" name="acepto" required>
          <span>He leído la <a href="legal/privacidad.html" target="_blank" rel="noopener">política de privacidad</a> y acepto que usen mis datos para gestionar la cita.</span>
        </label>
        <p class="rv__error" role="alert" hidden></p>
        <button type="submit" class="rv__send">Enviar solicitud</button>
        <p class="rv__nota">Es una solicitud: la cita queda reservada cuando María te la confirme por WhatsApp.</p>
      </fieldset>
    </form>
    <div class="rv__ok" hidden tabindex="-1"></div>`;

  const $ = s => raiz.querySelector(s);
  const form = $(".rv__form");
  const paso = n => raiz.querySelector(`[data-paso="${n}"]`);
  const mostrar = (n, scroll) => {
    const el = paso(n); el.hidden = false;
    if (scroll) setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };
  const ocultar = (...ns) => ns.forEach(n => { paso(n).hidden = true; });
  const servicio = () => SERVICIOS.find(s => s.id === estado.servicio);

  /* Servicio */
  form.addEventListener("change", e => {
    if (e.target.name !== "servicio") return;
    estado.servicio = e.target.value;
    estado.fecha = null; estado.hora = null;
    ocultar("hora", "datos");
    mostrar("dia", true);
    pintarMes();
  });

  /* Calendario */
  raiz.querySelectorAll(".rv__nav").forEach(b => b.addEventListener("click", () => {
    estado.mes.setMonth(estado.mes.getMonth() + Number(b.dataset.mes));
    pintarMes();
  }));

  let peticion = 0;
  async function pintarMes() {
    const m = estado.mes;
    $(".rv__mes").textContent = `${MESES[m.getMonth()]} ${m.getFullYear()}`;
    const [prev, next] = raiz.querySelectorAll(".rv__nav");
    prev.disabled = m <= new Date(primerDia.getFullYear(), primerDia.getMonth(), 1);
    next.disabled = new Date(m.getFullYear(), m.getMonth() + 1, 1) > ultimoDia;

    const grid = $(".rv__grid");
    grid.classList.add("is-loading");
    const finMes = new Date(m.getFullYear(), m.getMonth() + 1, 0);
    const yo = ++peticion;
    try {
      estado.ocup = await ocupadas(iso(m), iso(finMes));
    } catch (err) {
      grid.innerHTML = `<p class="rv__fallo">No hemos podido cargar los huecos. Prueba otra vez o escríbenos por WhatsApp.</p>`;
      grid.classList.remove("is-loading");
      return;
    }
    if (yo !== peticion) return;

    const huecos = (m.getDay() + 6) % 7; // lunes primero
    let html = "<span></span>".repeat(huecos);
    for (let d = 1; d <= finMes.getDate(); d++) {
      const f = new Date(m.getFullYear(), m.getMonth(), d);
      const fiso = iso(f);
      const enRango = f >= primerDia && f <= ultimoDia;
      const hayHueco = enRango && abierto(f) && horasDelDia(fiso, servicio().min, estado.ocup).some(h => h.libre);
      const etiqueta = `${fechaLarga(fiso)}${hayHueco ? "" : ", sin huecos"}`;
      html += `<button type="button" class="rv__day${fiso === estado.fecha ? " is-sel" : ""}${fiso === iso(primerDia) ? " is-hoy" : ""}" data-fecha="${fiso}" ${hayHueco ? "" : "disabled"} aria-label="${etiqueta}" aria-pressed="${fiso === estado.fecha}">${d}</button>`;
    }
    grid.innerHTML = html;
    grid.classList.remove("is-loading");
  }

  $(".rv__grid").addEventListener("click", e => {
    const b = e.target.closest(".rv__day"); if (!b || b.disabled) return;
    estado.fecha = b.dataset.fecha; estado.hora = null;
    raiz.querySelectorAll(".rv__day").forEach(x => { const on = x === b; x.classList.toggle("is-sel", on); x.setAttribute("aria-pressed", on); });
    ocultar("datos");
    pintarHoras();
    mostrar("hora", true);
  });

  /* Horas */
  function pintarHoras() {
    $(".rv__fecha").textContent = fechaLarga(estado.fecha);
    const horas = horasDelDia(estado.fecha, servicio().min, estado.ocup);
    $(".rv__horas").innerHTML = horas.map(h =>
      `<button type="button" class="rv__hora" data-hora="${h.hora}" ${h.libre ? "" : "disabled"} aria-label="${h.hora}${h.libre ? "" : ", ocupada"}" aria-pressed="false">${h.hora}</button>`
    ).join("");
  }

  $(".rv__horas").addEventListener("click", e => {
    const b = e.target.closest(".rv__hora"); if (!b || b.disabled) return;
    estado.hora = b.dataset.hora;
    raiz.querySelectorAll(".rv__hora").forEach(x => { const on = x === b; x.classList.toggle("is-sel", on); x.setAttribute("aria-pressed", on); });
    $(".rv__resumen").innerHTML = `<strong>${esc(servicio().nombre)}</strong><br>${esc(fechaLarga(estado.fecha))} a las ${estado.hora}`;
    mostrar("datos", true);
  });

  /* Envío */
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const err = $(".rv__error");
    const nombre = form.nombre.value.trim();
    const telefono = form.telefono.value.replace(/[^\d+]/g, "");
    let msg = "";
    if (!nombre) msg = "Pon tu nombre, por favor.";
    else if (telefono.replace(/\D/g, "").length < 9) msg = "Revisa el teléfono, parece incompleto.";
    else if (!form.acepto.checked) msg = "Tienes que aceptar la política de privacidad para enviar la solicitud.";
    if (msg) { err.textContent = msg; err.hidden = false; return; }
    err.hidden = true;

    const btn = $(".rv__send");
    btn.disabled = true; btn.textContent = "Enviando...";
    try {
      await enviar({
        servicio: servicio().nombre,
        minutos: servicio().min,
        fecha: estado.fecha,
        hora: estado.hora,
        nombre,
        telefono,
        nota: form.nota.value.trim() || null
      });
      form.hidden = true;
      const demo = raiz.querySelector(".rv__demo"); if (demo) demo.hidden = true;
      const ok = $(".rv__ok");
      ok.innerHTML = `
        <p class="rv__ok-title">Solicitud enviada</p>
        <p>Gracias, ${esc(nombre.split(" ")[0])}. Nos ha llegado tu solicitud para el <strong>${esc(fechaLarga(estado.fecha))} a las ${estado.hora}</strong>.</p>
        <p>María la mira en su agenda y te escribe por WhatsApp para confirmártela o proponerte otra hora.</p>
        <button type="button" class="rv__again">Pedir otra cita</button>`;
      ok.hidden = false; ok.focus();
      ok.querySelector(".rv__again").addEventListener("click", () => {
        form.reset(); form.hidden = false; ok.hidden = true;
        const demo = raiz.querySelector(".rv__demo"); if (demo) demo.hidden = false;
        Object.assign(estado, { servicio: null, fecha: null, hora: null });
        ocultar("dia", "hora", "datos");
        btn.disabled = false; btn.textContent = "Enviar solicitud";
        paso("servicio").scrollIntoView({ behavior: "smooth", block: "start" });
      });
    } catch (ex) {
      btn.disabled = false; btn.textContent = "Enviar solicitud";
      err.textContent = ex.message === "ocupada"
        ? "Vaya, alguien acaba de pedir esa hora. Elige otra, por favor."
        : ex.message === "completo"
        ? "Ese día se acaba de llenar. Elige otro, por favor."
        : ex.message === "demasiadas"
        ? "Ya tienes varias solicitudes pendientes. Espera a que te contestemos o escríbenos por WhatsApp."
        : "No se ha podido enviar. Prueba otra vez o escríbenos por WhatsApp.";
      err.hidden = false;
      if (ex.message === "ocupada" || ex.message === "completo") { await pintarMes(); if (ex.message === "ocupada") pintarHoras(); }
    }
  });
})();
