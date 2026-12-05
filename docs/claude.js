// Helix Veille — onglet Claude : discussion avec l'assistant.
// La page n'appelle pas Claude directement : elle passe par le relais Supabase
// (supabase/functions/claude), qui garde la clé API.

const CFG = window.HELIX_CONFIG || {};
const URL_RELAIS = CFG.claudeUrl || (CFG.supabaseUrl ? CFG.supabaseUrl.replace(/\/$/, "") + "/functions/v1/claude" : "");
const CLE_CODE = "helix-claude-code", CLE_HISTO = "helix-claude-histo";
const SUGGESTIONS = [
  "Quelles offres ouvertes valent le coup en priorité ?",
  "Lesquelles ferment cette semaine ?",
  "Résume-moi l'offre la mieux classée",
  "Quels acheteurs relancer en priorité ?"
];

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Mise en forme légère : gras, listes, paragraphes.
const enHtml = t => esc(t)
  .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
  .replace(/^#{1,4} (.+)$/gm, "<b>$1</b>")
  .replace(/^\s*[-•*] (.+)$/gm, "<li>$1</li>")
  .replace(/(<li>.*<\/li>\n?)+/g, m => "<ul>" + m.replace(/\n/g, "") + "</ul>")
  .replace(/\n{2,}/g, "</p><p>").replace(/\n/g, "<br>");

let histo = [];
try { histo = JSON.parse(localStorage.getItem(CLE_HISTO) || "[]"); } catch (e) { histo = []; }
const sauver = () => { try { localStorage.setItem(CLE_HISTO, JSON.stringify(histo.slice(-40))); } catch (e) { } };
const code = () => { try { return localStorage.getItem(CLE_CODE) || ""; } catch (e) { return ""; } };

let el = null, contexte = () => "", occupe = false;

function bulles() {
  if (!histo.length) return `<div class="ai-vide"><b>Posez une question sur vos offres, vos acheteurs ou un message à écrire.</b>
    <div class="ai-sugg">${SUGGESTIONS.map(s => `<button class="chip" type="button" data-ai-sugg="${esc(s)}">${esc(s)}</button>`).join("")}</div></div>`;
  return histo.map(m => `<div class="ai-msg ${m.role === "user" ? "moi" : "lui"}"><div class="ai-bulle">${m.role === "user" ? esc(m.content).replace(/\n/g, "<br>") : "<p>" + enHtml(m.content) + "</p>"}</div>
    ${m.role === "assistant" ? `<button class="pill sm ai-copy" type="button" data-ai-copy>Copier</button>` : ""}</div>`).join("")
    + (occupe ? `<div class="ai-msg lui"><div class="ai-bulle ai-attente"><i></i><i></i><i></i></div></div>` : "");
}

function dessiner() {
  const fil = el.querySelector(".ai-fil");
  fil.innerHTML = bulles();
  fil.scrollTop = fil.scrollHeight;
  el.querySelector(".ai-code").hidden = !!code();
  el.querySelector(".ai-form").hidden = !code();
  el.querySelector("[data-ai-envoyer]").disabled = occupe;
}

async function envoyer(question) {
  question = question.trim();
  if (!question || occupe) return;
  if (!URL_RELAIS) { alert("Le relais Claude n'est pas configuré (config.js)."); return; }
  histo.push({ role: "user", content: question }); occupe = true; sauver(); dessiner();
  let reponse;
  try {
    const r = await fetch(URL_RELAIS, {
      method: "POST",
      headers: { "content-type": "application/json", "x-helix-code": code() },
      body: JSON.stringify({ messages: histo, contexte: contexte() })
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) { try { localStorage.removeItem(CLE_CODE); } catch (e) { } histo.pop(); reponse = null; alert("Code d'accès refusé. Saisissez-le à nouveau."); }
    else reponse = r.ok ? j.texte : "⚠ " + (j.erreur || "Erreur " + r.status);
  } catch (e) { reponse = "⚠ Connexion impossible. Vérifiez le réseau."; }
  if (reponse) histo.push({ role: "assistant", content: reponse });
  occupe = false; sauver(); dessiner();
}

function creer() {
  el = document.createElement("div");
  el.className = "ai";
  el.innerHTML = `<div class="ai-tete">
      <div><div class="eyebrow">Assistant · Claude</div><h2>Demandez à Claude</h2>
      <p class="sub">Il voit les offres, le suivi et vos coordonnées affichés dans Helix Veille.</p></div>
      <button class="pill sm" type="button" data-ai-raz>Nouvelle discussion</button>
    </div>
    <div class="ai-fil" aria-live="polite"></div>
    <form class="ai-code" hidden>
      <p class="sub">Entrez le code d'accès de l'assistant (une seule fois sur cet appareil).</p>
      <div class="ai-ligne"><input type="password" autocomplete="off" placeholder="Code d'accès" required><button class="pill gold" type="submit">Valider</button></div>
    </form>
    <form class="ai-form ai-ligne">
      <textarea rows="2" placeholder="Votre question… (Entrée pour envoyer, Maj+Entrée pour aller à la ligne)"></textarea>
      <button class="pill gold" type="submit" data-ai-envoyer>Envoyer</button>
    </form>`;
  const zone = el.querySelector(".ai-form textarea");
  el.querySelector(".ai-form").addEventListener("submit", e => { e.preventDefault(); const q = zone.value; zone.value = ""; envoyer(q); });
  zone.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); el.querySelector(".ai-form").requestSubmit(); } });
  el.querySelector(".ai-code").addEventListener("submit", e => {
    e.preventDefault(); const v = e.target.querySelector("input").value.trim(); if (!v) return;
    try { localStorage.setItem(CLE_CODE, v); } catch (_) { } e.target.querySelector("input").value = ""; dessiner();
  });
  el.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.aiSugg) { e.stopPropagation(); envoyer(b.dataset.aiSugg); }
    else if (b.hasAttribute("data-ai-raz")) { e.stopPropagation(); histo = []; sauver(); dessiner(); }
    else if (b.hasAttribute("data-ai-copy")) {
      e.stopPropagation(); const i = [...el.querySelectorAll(".ai-msg")].indexOf(b.closest(".ai-msg"));
      navigator.clipboard?.writeText(histo[i]?.content || "").then(() => { b.textContent = "Copié"; setTimeout(() => b.textContent = "Copier", 1500); });
    }
  });
}

// Renvoie l'élément de l'onglet (le même à chaque fois, pour garder la saisie en cours).
export function claudeView(construireContexte) {
  contexte = construireContexte;
  if (!el) creer();
  dessiner();
  return el;
}
