// Relais Claude pour Helix Veille (Supabase Edge Function).
// La clé API reste ici, côté serveur : elle n'apparaît jamais dans le site.
//
// Secret à créer dans Supabase (Edge Functions → Secrets) :
//   ANTHROPIC_API_KEY  la clé sk-ant-… créée sur console.anthropic.com
//
// Pas de code d'accès : le relais n'accepte que les demandes venant du site Helix
// et limite le nombre de questions. Fixez aussi une limite de dépense sur
// console.anthropic.com (Settings → Limits).
import Anthropic from "npm:@anthropic-ai/sdk";

const ORIGINS = ["https://helix-veille.github.io", "http://localhost:8080", "http://127.0.0.1:8080"];
const MAX_TOURS = 30;          // messages gardés dans la conversation
const MAX_CONTEXTE = 60_000;   // caractères de contexte envoyés par la page
const PAR_HEURE_IP = 30;       // questions par heure et par adresse
const PAR_HEURE_TOTAL = 200;   // questions par heure pour tout le monde (par instance)

const compteurs = new Map<string, number[]>();
function tropDeDemandes(cle: string, max: number) {
  const maintenant = Date.now(), t = (compteurs.get(cle) || []).filter((x) => maintenant - x < 3_600_000);
  if (t.length >= max) { compteurs.set(cle, t); return true; }
  t.push(maintenant); compteurs.set(cle, t); return false;
}

// La clé n'est rattachée à aucun espace de travail : on indique lequel utiliser (« Default »).
const ESPACE = Deno.env.get("ANTHROPIC_WORKSPACE_ID") || "wrkspc_01VHrEfEjSi6ptRRjNEig3G9";
const client = new Anthropic({ defaultHeaders: { "anthropic-workspace-id": ESPACE } }); // lit ANTHROPIC_API_KEY

const SYSTEME = `Tu es l'assistant de Helix Sécurité, société de sécurité privée basée à Brignoles (Var), dirigée par Jamael et Boumedien.
Tu es intégré à « Helix Veille », leur outil de veille des appels d'offres de sécurité (gardiennage, événementiel, médico-social, SSIAP/sûreté) du Var et des Bouches-du-Rhône.
Tu les aides à : comprendre et résumer une offre, juger si elle vaut le coup (métier, distance depuis Brignoles, taille, habilitations), préparer les messages aux acheteurs, les candidatures et mémoires techniques, prioriser les relances, et répondre à toute question sur la sécurité privée (CNAPS, SSIAP, marchés publics).
Réponds en français, clairement et sans jargon. Va à l'essentiel ; utilise des listes courtes quand c'est utile.
Les données de l'application à l'instant présent sont fournies plus bas. Appuie-toi dessus et ne fabrique ni offre, ni date, ni montant, ni numéro (CNAPS, SIRET) : si une information manque, dis-le.`;

function cors(origin: string | null) {
  const ok = origin && ORIGINS.includes(origin) ? origin : ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": ok,
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

Deno.serve(async (req) => {
  const h = cors(req.headers.get("origin"));
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...h, "content-type": "application/json" } });

  if (req.method === "OPTIONS") return new Response(null, { headers: h });
  if (req.method !== "POST") return json({ erreur: "Méthode non permise" }, 405);

  if (!ORIGINS.includes(req.headers.get("origin") || "")) return json({ erreur: "Accès réservé au site Helix Veille." }, 403);
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "inconnue";
  if (tropDeDemandes("ip:" + ip, PAR_HEURE_IP) || tropDeDemandes("total", PAR_HEURE_TOTAL))
    return json({ erreur: "Trop de questions pour le moment, réessayez dans un moment." }, 429);

  let corps: { messages?: Anthropic.MessageParam[]; contexte?: string };
  try { corps = await req.json(); } catch { return json({ erreur: "Requête illisible" }, 400); }

  const messages = (corps.messages || [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-MAX_TOURS);
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length || messages[messages.length - 1].role !== "user") return json({ erreur: "Aucune question" }, 400);

  const contexte = String(corps.contexte || "").slice(0, MAX_CONTEXTE);

  try {
    const r = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium" },
      system: [
        { type: "text", text: SYSTEME, cache_control: { type: "ephemeral" } },
        { type: "text", text: "Données de l'application Helix Veille :\n" + contexte },
      ],
      messages,
    });
    if (r.stop_reason === "refusal") return json({ texte: "Je ne peux pas répondre à cette demande. Reformule-la autrement." });
    const texte = r.content.filter((b) => b.type === "text").map((b) => (b as Anthropic.Beta.BetaTextBlock).text).join("\n").trim();
    return json({ texte: texte || "(réponse vide)" });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return json({ erreur: "Clé API Claude invalide (secret ANTHROPIC_API_KEY)." }, 500);
    if (e instanceof Anthropic.RateLimitError) return json({ erreur: "Trop de demandes, réessayez dans une minute." }, 429);
    if (e instanceof Anthropic.APIError) {
      console.error("Erreur Claude", e.status, e.message);
      const detail = (e.error as { error?: { message?: string } } | undefined)?.error?.message || "";
      return json({ erreur: `Claude indisponible (${e.status}). ${detail}`.trim() }, 502);
    }
    return json({ erreur: "Relais injoignable." }, 502);
  }
});
