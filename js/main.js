/* =========================================================
   BioPeluquería La Tijera — comportamiento
   Cambia aquí los datos de contacto y se actualizan en toda la web.
   ========================================================= */
const DATOS = {
  whatsapp: "34000000000",          // [PENDIENTE] móvil de WhatsApp con prefijo 34, sin espacios ni + (el 952 31 88 26 es fijo)
  mensajeWhatsapp: "¡Hola! Me gustaría pedir cita en La Tijera.",
  instagram: "https://www.instagram.com/la_tijera_biopeluqueria/",
  facebook: "https://www.facebook.com/",   // [PENDIENTE] enlace a su página
  mapaEmbed: "https://www.google.com/maps?q=Calle+Arganda+70,+29002+M%C3%A1laga&output=embed",
  maps: "https://www.google.com/maps?cid=16217639351109447756", // ficha de Google del salón
  // Reseñas: abre la ficha de Google. [PENDIENTE] cambiar por el enlace directo «Pedir reseñas» del perfil de empresa
  resenas: "https://maps.app.goo.gl/gicFQVES3v31Nya88"
};

const waLink = `https://wa.me/${DATOS.whatsapp}?text=${encodeURIComponent(DATOS.mensajeWhatsapp)}`;
document.querySelectorAll(".js-wa").forEach(a => { a.href = waLink; a.target = "_blank"; a.rel = "noopener"; });
document.querySelectorAll(".js-insta").forEach(a => { a.href = DATOS.instagram; a.target = "_blank"; a.rel = "noopener"; });
document.querySelectorAll(".js-fb").forEach(a => { a.href = DATOS.facebook; a.target = "_blank"; a.rel = "noopener"; });
document.querySelectorAll(".js-maps").forEach(a => { a.href = DATOS.maps; a.target = "_blank"; a.rel = "noopener"; });
document.querySelectorAll(".js-resenas").forEach(a => { a.href = DATOS.resenas; a.target = "_blank"; a.rel = "noopener"; });
const y = document.getElementById("year");
if (y) y.textContent = new Date().getFullYear();

/* Cabecera: se vuelve sólida al bajar */
const header = document.getElementById("top");
const onScroll = () => header && !document.body.classList.contains("page-legal") && header.classList.toggle("is-solid", window.scrollY > window.innerHeight * 0.6);
onScroll();
window.addEventListener("scroll", onScroll, { passive: true });

/* Menú móvil */
const btn = document.querySelector(".menu-btn");
const menu = document.getElementById("menu");
if (btn && menu) {
const setMenu = open => {
  btn.setAttribute("aria-expanded", open);
  btn.setAttribute("aria-label", open ? "Cerrar menú" : "Abrir menú");
  menu.hidden = !open;
  header.classList.toggle("menu-open", open);
  document.body.style.overflow = open ? "hidden" : "";
};
btn.addEventListener("click", () => setMenu(menu.hidden));
menu.querySelectorAll("a").forEach(a => a.addEventListener("click", () => setMenu(false)));
document.addEventListener("keydown", e => { if (e.key === "Escape" && !menu.hidden) setMenu(false); });
}

/* Aparición suave al hacer scroll */
const io = new IntersectionObserver(entries => {
  entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); } });
}, { threshold: 0.15 });
document.querySelectorAll(".reveal").forEach(el => io.observe(el));

/* Puntos del carrusel "Lo que nos distingue" */
const track = document.querySelector(".distinct__track");
const dots = document.querySelectorAll(".dots span");
if (track) {
  track.addEventListener("scroll", () => {
    const panels = [...track.children];
    const mid = track.scrollLeft + track.clientWidth / 2;
    let idx = 0, best = Infinity;
    panels.forEach((p, i) => {
      const d = Math.abs(p.offsetLeft + p.offsetWidth / 2 - mid);
      if (d < best) { best = d; idx = i; }
    });
    dots.forEach((d, i) => d.classList.toggle("on", i === idx));
  }, { passive: true });
}

/* Mapa: solo se carga si la persona lo pide (así no hay cookies de Google sin avisar) */
const loadMap = document.querySelector(".js-loadmap");
if (loadMap) loadMap.addEventListener("click", () => {
  const f = document.createElement("iframe");
  f.title = "Mapa de La Tijera en Huelin, Málaga";
  f.src = DATOS.mapaEmbed;
  f.loading = "lazy";
  f.referrerPolicy = "no-referrer-when-downgrade";
  document.getElementById("map").replaceWith(f);
});

/* Filtro de productos por necesidad */
const chips = document.querySelectorAll(".chip");
chips.forEach(ch => ch.addEventListener("click", () => {
  const f = ch.dataset.f;
  chips.forEach(c => { const on = c === ch; c.classList.toggle("is-on", on); c.setAttribute("aria-pressed", on); });
  document.querySelectorAll(".prod").forEach(p => { p.hidden = f !== "todos" && p.dataset.need !== f; });
  const list = document.querySelector(".prods"); if (list) list.scrollLeft = 0;
}));

// Vídeo de Secretos del Agua: se carga y reproduce solo cuando se ve, sin sonido hasta que se pulse
(() => {
  const v = document.querySelector(".js-sda-video");
  const btn = document.querySelector(".js-sda-sound");
  if (!v) return;
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { v.play().catch(() => {}); } else { v.pause(); }
  }), { threshold: .4 });
  io.observe(v);
  if (btn) btn.addEventListener("click", () => {
    v.muted = !v.muted;
    if (!v.muted) v.play().catch(() => {});
    btn.textContent = v.muted ? "Activar sonido" : "Quitar sonido";
    btn.setAttribute("aria-pressed", String(!v.muted));
  });
})();
