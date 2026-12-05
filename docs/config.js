// ====================================================================
//  RÉGLAGES DE L'APPLICATION HELIX VEILLE
//  À compléter une seule fois (voir le guide de mise en ligne, étape 3).
// ====================================================================
window.HELIX_CONFIG = {
  // Base de données partagée (Supabase → Project Settings → API)
  supabaseUrl: "https://ekekuwbbndgctawbgwau.supabase.co",
  supabaseAnonKey: "sb_publishable_bOvnXRMypgLhKy7gBtAxrA_fB-5-I0Z",    // ← coller ici la « Publishable key » (Supabase → Project Settings → API Keys)

  // Assistant Claude : adresse du relais (Supabase → Edge Functions → claude).
  // Laissez vide pour utiliser automatiquement <supabaseUrl>/functions/v1/claude.
  claudeUrl: "",

  // Alertes sur téléphone (application ntfy)
  ntfyServer: "https://ntfy.sh",
  ntfyTopic: "",           // laissez vide : le sujet se saisit dans ⚙ Coordonnées (gardé privé)

  // Prénoms affichés à côté des décisions (e-mail de connexion → prénom)
  users: {
    // "jamael@exemple.fr": "Jamael",
    // "boumedien@exemple.fr": "Boumedien"
  }
};
