/* Filon — l'écran étudiant.
   Lit donnees/index.json puis, selon la ville et le rayon, les fichiers de département (donnees/dep/<dep>.json)
   exportés par moteur/collecte.py. Carte vectorielle en relief (MapLibre + OpenFreeMap, sans clé), habillée aux couleurs
   de Filon. Sans serveur (config.js vide), rien n'est envoyé : profil, candidatures et signalements restent dans ce
   navigateur (localStorage). Avec un serveur (serveur/), seuls partent les retours anonymes (type, entreprise, délai)
   et trois compteurs de mesure ; le profil, le CV et les candidatures ne quittent jamais le navigateur. */
(function () {
  'use strict';
  var INDEX = null, DEPS = {}, carte = null, carteChargee = false, toiMarqueur = null, villeCoords = null;
  var tous = [], resultats = [], affichees = 30, genre = 'o', nbRec = 0, FORMATIONS = null, setDiplome = null;
  var $ = function (s) { return document.querySelector(s); }, $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var echap = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var sansAcc = function (s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
  var euros = function (n) { return Number(n).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: n % 1 ? 2 : 0 }); };
  var nombre = function (n) { return Number(n || 0).toLocaleString('fr-FR'); };
  var lire = function (k, d) { try { var v = JSON.parse(localStorage.getItem('filon.' + k)); return v == null ? d : v; } catch (e) { return d; } };
  var ecrire = function (k, v) { try { localStorage.setItem('filon.' + k, JSON.stringify(v)); } catch (e) {} };
  // ---------------------------------------------------------------- le serveur (facultatif : voir config.js et serveur/)
  var SERVEUR = String(window.FILON_SERVEUR || '').replace(/\/+$/, ''), SRV = null;
  function envoyer(chemin, corps) {
    if (!SERVEUR) return;
    try { fetch(SERVEUR + chemin, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(corps), keepalive: true }).catch(function () {}); } catch (e) {}
  }
  // Compteurs de la Mesure : un événement, sans identifiant ni cookie. « visite » : une fois par session de navigateur.
  // D'où vient la visite : le « ?d= » du lien du lancement (promo, linkedin, iut…), gardé le temps de la session. Aucun identifiant.
  function venuDe() {
    var d = '';
    try { d = new URLSearchParams(location.search).get('d') || sessionStorage.getItem('filon.canal') || ''; if (d) sessionStorage.setItem('filon.canal', d); } catch (e) {}
    return String(d).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24);
  }
  function mesurer(evenement) {
    if (evenement === 'visite') { try { if (sessionStorage.getItem('filon.visite')) return; sessionStorage.setItem('filon.visite', '1'); } catch (e) {} }
    var d = venuDe();
    envoyer('/mesure', d ? { evenement: evenement, canal: d } : { evenement: evenement });
  }
  // Identifiant d'appareil tiré au hasard : il sert au serveur à ne compter qu'une fois le même étudiant (il n'en garde qu'une empreinte).
  function appareil() {
    var a = lire('appareil', null);
    if (!a) { var t = new Uint8Array(18); crypto.getRandomValues(t); a = Array.prototype.map.call(t, function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); ecrire('appareil', a); }
    return a;
  }
  var sombre = function () { return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches; };

  // ---------------------------------------------------------------- icônes (trait de 1,7, maison)
  var ICO = {
    recherche: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
    lieu: '<path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    batiment: '<path d="M4 21V6l8-3 8 3v15M9 21v-4h6v4M8 9h.01M12 9h.01M16 9h.01M8 13h.01M12 13h.01M16 13h.01"/>',
    ecole: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2.5 9 2.5 12 0v-5"/>',
    pieces: '<ellipse cx="9" cy="7" rx="6" ry="2.5"/><path d="M3 7v4c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V7"/><path d="M9 16.2c.9 1 3 1.8 6 1.8 3.3 0 6-1.1 6-2.5v-4c0-1.4-2.7-2.5-6-2.5"/>',
    equipe: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c.6-3.4 3-5.3 6-5.3s5.4 1.9 6 5.3"/><circle cx="17.5" cy="9" r="2.4"/><path d="M16.5 14.6c2.4.2 4 1.8 4.5 4.4"/>',
    repete: '<path d="M4 12a8 8 0 0 1 13.7-5.6L20 9M20 4v5h-5M20 12a8 8 0 0 1-13.7 5.6L4 15M4 20v-5h5"/>',
    plume: '<path d="M20 4c-6 0-12 4-13 13l-3 3M7 17c5-1 9-4 10-9"/>',
    externe: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    signal: '<path d="M12 20v-4M6.5 14.5a7.8 7.8 0 0 1 11 0M3.5 11a12 12 0 0 1 17 0"/><circle cx="12" cy="18" r=".8"/>',
    envoi: '<path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/>',
    bulle: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12z"/>',
    silence: '<path d="M4 9v6h4l5 4V5L8 9zM17 9l4 6M21 9l-4 6"/>',
    poignee: '<path d="M3 11l4-4 4 2 3-3 4 1 3 4-6 6-5-1-3 2z"/><path d="M8 14l3 3"/>',
    etoile: '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/>',
    fantome: '<path d="M6 20V10a6 6 0 0 1 12 0v10l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5z"/><path d="M10 10h.01M14 10h.01"/>',
    carte: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
    cible: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    suivi: '<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    salaire: '<rect x="3" y="6" width="18" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6.5 9v.01M17.5 15v.01"/>',
    horloge: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
    pilote: '<path d="M3 11l18-8-8 18-2-8z"/><path d="M11 13l10-10"/>',
    courrier: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7l8.5 6 8.5-6"/>',
    formulaire: '<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h5M8 16h8"/>',
    eclair: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    telephone: '<path d="M6.5 3h3l1.6 4.2-2 1.5a12 12 0 0 0 6.2 6.2l1.5-2 4.2 1.6v3A2.5 2.5 0 0 1 18.5 20 15.5 15.5 0 0 1 4 5.5 2.5 2.5 0 0 1 6.5 3z"/>',
    cv: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
    pioche: '<path d="M4 20l9-9"/><path d="M8 5c4.5-2 9-1 12 3"/><path d="M8 5l5 6 7-3"/>',
    annonce: '<path d="M4 10v4h3l8 5V5l-8 5z"/><path d="M18 9.5a4 4 0 0 1 0 5"/>',
    refus: '<circle cx="12" cy="12" r="8"/><path d="M8.6 8.6l6.8 6.8M15.4 8.6l-6.8 6.8"/>',
    contact_ok: '<path d="M3 5h18v11H3z"/><path d="M3 6l9 6 9-6"/><path d="M14 19l2.5 2.5L21 17"/>',
    contact_mort: '<path d="M3 5h18v11H3z"/><path d="M3 6l9 6 9-6"/><path d="M15 17.5l5 5M20 17.5l-5 5"/>'
  };
  var ico = function (n) { return '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' + (ICO[n] || '') + '</svg>'; };
  function poserIcones(racine) { (racine || document).querySelectorAll('[data-ico]').forEach(function (el) { if (!el.firstChild) el.innerHTML = ico(el.dataset.ico); }); }

  var DOMAINES = [
    ['tous', 'Tout', []],
    ['info', 'Informatique & réseaux', ['informat', 'reseau', 'telecom', 'developpe', 'logiciel', 'systeme', 'cyber', 'cloud', 'devops', 'data', 'support', 'helpdesk', 'web', 'numerique', 'infrastructure', 'administrateur']],
    ['commerce', 'Commerce & vente', ['vente', 'vendeu', 'commerc', 'conseill', 'magasin', 'caissi', 'boutique', 'negociat', 'libre-service', 'libre service']],
    ['resto', 'Hôtellerie & restauration', ['cuisin', 'serveu', 'restaura', 'hotel', 'boulang', 'patiss', 'barman', 'commis', 'reception', 'boucher']],
    ['btp', 'Bâtiment', ['macon', 'electric', 'plomb', 'chauffag', 'menuis', 'peintre', 'carrel', 'charpent', 'couvreur', 'batiment', 'chantier', 'travaux', 'genie civil', 'calorifug', 'echafaud']],
    ['industrie', 'Industrie', ['maintenance', 'mecani', 'usinage', 'product', 'industri', 'soud', 'automat', 'electrotech', 'qualite']],
    ['gestion', 'Gestion & RH', ['compta', 'gestion', 'paie', 'ressources humaines', 'assistant', 'administratif', 'secretari', 'finance', 'immobili']],
    ['com', 'Com & design', ['communication', 'marketing', 'graphis', 'design', 'multimedia', 'reseaux sociaux', 'contenu', 'redact', 'evenementiel', 'community']],
    ['sante', 'Santé, social, beauté', ['soign', 'sante', 'pharma', 'social', 'educat', 'esthetic', 'coiff', 'manucure', 'petite enfance', 'auxiliaire', 'optic']],
    ['logistique', 'Logistique', ['logisti', 'magasinier', 'cariste', 'transport', 'chauffeur', 'livr', 'supply', 'entrepot', 'preparateur']]
  ];
  // Une couleur de minerai par domaine : silicium, cuivre, sel, granit, fer, ardoise, améthyste, jade, turquoise ; l'or pour « Mon diplôme ».
  var MINERAIS = { info: '#6FD3FF', commerce: '#FF9A62', resto: '#FFB3C7', btp: '#C9C2B6', industrie: '#E0694F', gestion: '#8FA3C8', com: '#C59BFF', sante: '#5FE0A8', logistique: '#3FD0C9', diplome: '#FFC93C' };
  function minerai(o) {
    if (!o.dm) return '#8593A0';
    var choisi = DOMAINES.findIndex(function (d) { return d[0] === P.domaine; });
    if (choisi > 0 && ((o.dm >> (choisi - 1)) & 1)) return MINERAIS[P.domaine];
    for (var i = 1; i < DOMAINES.length; i++) if ((o.dm >> (i - 1)) & 1) return MINERAIS[DOMAINES[i][0]];
    return '#8593A0';
  }
  var TYPES = [['candidature', 'envoi', "J'ai postulé"], ['reponse', 'bulle', 'Ils ont répondu'], ['entretien', 'poignee', "J'ai un entretien"], ['embauche', 'etoile', 'Je suis pris'], ['refus', 'refus', 'Ils ont dit non'], ['sans_reponse_15j', 'silence', 'Rien après 15 jours'], ['offre_fantome', 'fantome', 'Annonce fantôme']];
  // Retours sur le moyen de contact : ils servent à garder la base juste (le serveur les range à part, hors des taux de réponse).
  var TYPES_CONTACT = [['contact_ok', 'contact_ok', 'Le contact est bon'], ['contact_mort', 'contact_mort', 'Adresse ou numéro mort']];
  var NOMS = { a_envoyer: 'À envoyer' }; TYPES.concat(TYPES_CONTACT).forEach(function (t) { NOMS[t[0]] = t[2]; });

  var P = Object.assign({ ville: 'Colmar', rayon: 30, domaine: 'tous', mots: '', niveau: 6, age: 20, annee: 1, filtres: {}, tri: 'indice', relief: true, mode: 'a' }, lire('profil', {}));
  var PIL = Object.assign({ etape: 1, prenom: '', nom: '', email: '', tel: '', formation: '', rncp: '', romes: '', domaine: '', ecole: '', rythme: '', debut: '', n: 10, ecoles: false, message: '' }, lire('pilote', {}));
  function sauverPilote() { ecrire('pilote', PIL); }
  function sauver() { ecrire('profil', P); }

  // ---------------------------------------------------------------- règles officielles
  function salaire() {
    var R = INDEX.regles, t = P.age < 18 ? 0 : P.age <= 20 ? 1 : P.age <= 25 ? 2 : 3, pct = R.salaire_apprenti.pourcentages[String(P.annee)][t];
    return { pct: pct, montant: R.smic.mensuel_brut * pct / 100, tranche: R.salaire_apprenti.tranches_age[t] };
  }
  // La date du jour écrite à la main (AAAA-MM-JJ) : jamais toISOString() d'une date locale (décalage de fuseau).
  function aujourdhui() { var d = new Date(), z = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); }
  // Début du contrat par rapport à la limite de l'aide exceptionnelle (regles.json : contrat qui commence avant le 1er janvier 2027).
  // 'avant', 'apres', ou '' si on ne sait pas. L'année écrite dans le Pilote (« septembre 2027 ») passe avant le choix de l'onglet Salaire.
  function debutContrat() {
    var lim = (INDEX && INDEX.regles.aides_employeur.exceptionnelle_debut_avant) || '2027-01-01';
    if (aujourdhui() >= lim) return 'apres';
    var m = /\b(20\d\d)\b/.exec(PIL.debut || '');
    if (m) return m[1] + '-01-01' < lim ? 'avant' : 'apres';
    return P.debut === 'avant' || P.debut === 'apres' ? P.debut : '';
  }
  // L'aide que Filon peut AFFIRMER pour cette entreprise et ce diplôme, ou null. Règle du Cerveau (26/11) et du Coach (F23556) :
  // pas d'aide citée pour une école, une entreprise de 250 salariés et plus, une taille inconnue, un stage ;
  // niveaux 5 à 7 : seulement pour un contrat qui commence avant le 1er janvier 2027 (aucun montant publié pour après).
  function aide(o) {
    if (P.mode === 's') return null;
    if (o && (o.g || o.cab || o.pub || estEcole(o) || !(o.ef && /\d/.test(o.ef)))) return null; // 250 et plus, cabinet de recrutement, organisme public, école, taille inconnue
    var A = INDEX.regles.aides_employeur.moins_de_250, n = +P.niveau;
    if (n <= 4) return A.niveau_4_ou_moins;
    return debutContrat() === 'avant' ? (n === 5 ? A.niveau_5 : A.niveau_6_ou_7) : null;
  }
  // École ou organisme de formation : la marque « ec » de l'export (NAF 85 ou nom, règle de moteur/collecte.py, 26/11) ;
  // pour un export plus ancien (sans stats.ecoles), l'ancienne règle par mots.
  var estEcole = function (o) {
    if (INDEX && INDEX.stats && INDEX.stats.ecoles != null) return !!o.ec;
    return /enseignement|formation/i.test(o.n || '') || /formation|ecole|école|campus|academy|institut|\bcfa\b|aftral|afpa|greta/i.test(o.e || '');
  };

  // ---------------------------------------------------------------- données par département
  function depsAutour(lat, lon, km) {
    var dl = km / 111, dlo = km / (111 * Math.cos(lat * Math.PI / 180));
    return Object.keys(INDEX.deps).filter(function (d) { var b = INDEX.deps[d].b; return !(b[0] > lat + dl || b[2] < lat - dl || b[1] > lon + dlo || b[3] < lon - dlo); });
  }
  function chargerDeps(liste) {
    return Promise.all(liste.filter(function (d) { return !DEPS[d]; }).map(function (d) {
      return fetch('donnees/dep/' + encodeURIComponent(d) + '.json?v=' + (INDEX.version || '')).then(function (r) { return r.json(); }).then(function (l) { DEPS[d] = l; }).catch(function () { DEPS[d] = []; });
    })).then(function () { tous = [].concat.apply([], liste.map(function (d) { return DEPS[d] || []; })); });
  }

  // ---------------------------------------------------------------- géographie
  function localiser() {
    var cache = lire('geo', {}), cle = sansAcc(P.ville);
    if (cache[cle]) { villeCoords = cache[cle]; return Promise.resolve(); }
    return fetch('https://geo.api.gouv.fr/communes?nom=' + encodeURIComponent(P.ville) + '&fields=nom,centre,codesPostaux&boost=population&limit=6')
      .then(function (r) { return r.json(); })
      .then(function (l) {
        $('#villes').innerHTML = l.map(function (c) { return '<option value="' + echap(c.nom) + '">' + echap((c.codesPostaux || [])[0] || '') + '</option>'; }).join('');
        if (l.length) { villeCoords = { lat: l[0].centre.coordinates[1], lon: l[0].centre.coordinates[0], nom: l[0].nom }; cache[cle] = villeCoords; ecrire('geo', cache); }
      }).catch(function () { if (!villeCoords) villeCoords = { lat: 48.0794, lon: 7.3585, nom: 'Colmar' }; });
  }
  function distance(a, b, c, d) { var r = Math.PI / 180, x = Math.sin((c - a) * r / 2), y = Math.sin((d - b) * r / 2); return 12742 * Math.asin(Math.sqrt(x * x + Math.cos(a * r) * Math.cos(c * r) * y * y)); }

  // ---------------------------------------------------------------- filtrage
  function correspond(o, domaine) {
    var texte = sansAcc([o.t, o.d, o.e, o.n].join(' '));
    var idDom = domaine || P.domaine;
    if (idDom === 'diplome') { if (!setDiplome || !aCode(o, setDiplome)) return false; idDom = 'tous'; }
    var dom = DOMAINES.filter(function (d) { return d[0] === idDom; })[0] || DOMAINES[0];
    // « dm » : domaines calculés à l'export (codes métier ROME + titre + activité, moteur/domaines.json) ; sinon, les mots-clés.
    if (dom[2].length && (o.dm != null ? !((o.dm >> (DOMAINES.indexOf(dom) - 1)) & 1) : !dom[2].some(function (m) { return texte.indexOf(m) >= 0; }))) return false;
    if (P.mots) { var ms = sansAcc(P.mots).split(/[,;]+/).map(function (s) { return s.trim(); }).filter(Boolean); if (ms.length && !ms.some(function (m) { return texte.indexOf(m) >= 0; })) return false; }
    if (o.k === 'o') {
      if ((o.c || 'a') !== P.mode) return false;
      if (P.filtres.employeurs && estEcole(o)) return false;
      if (P.filtres.nouvelles && o.a > 3) return false;
    }
    if (P.filtres.aide && (estEcole(o) || !aide(o))) return false;
    if (P.filtres.direct && !(o.ap || o.m || o.tl)) return false;
    return true;
  }
  // Seuil d'affichage qui protège l'étudiant qui signale (décision du 24/11) : 5 retours pour une entreprise de moins
  // de 50 salariés, de taille inconnue ou à une seule offre ; 3 au-delà. Même règle que serveur/src/worker.js.
  function seuil(o) {
    var m = /^\s*(\d[\d\s]*)/.exec(String(o.ef || '')), mini = m ? +m[1].replace(/\s/g, '') : null;
    return mini != null && mini >= 50 && o.no > 1 ? 3 : 5;
  }
  // total = étudiants qui ont une issue connue (réponse, ou rien après 15 jours) ; un refus est une réponse ;
  // une candidature toute seule n'a pas encore d'issue. Avec un serveur, c'est lui qui compte et qui décide de l'affichage.
  function communaute(o) {
    if (estEcole(o)) return { total: 0, taux: null, delai: null, affichable: false, ecole: true }; // une école n'a pas de taux d'employeur
    var t = SRV && o.sir && SRV.entreprises[o.sir];
    if (t) return { total: t.retours, taux: t.taux, delai: t.delai_median, affichable: true };
    var s = Object.assign({}, (!SRV && o.sir && INDEX.signalements[o.sir]) || {});
    if (!SRV) lire('signalements', []).forEach(function (x) { if (x.siren && x.siren === o.sir) s[x.type] = (s[x.type] || 0) + 1; });
    var rep = (s.reponse || 0) + (s.refus || 0) + (s.entretien || 0) + (s.embauche || 0), total = rep + (s.sans_reponse_15j || 0);
    return { total: total, taux: total ? rep / total : null, delai: null, affichable: total >= seuil(o) };
  }
  // L'indice Filon : un classement des pistes où une réponse est la plus probable, fait de faits connus. Pas une probabilité.
  function indice(o) {
    var s = 46;
    if (o.k === 'o') s += o.a <= 3 ? 16 : o.a <= 10 ? 9 : o.a <= 30 ? 2 : -10; else s += 6;
    if (o.ap) s += 14; else if (o.m) s += 9; else if (o.pc) s += 4;
    if (!o.g && aide(o) && !estEcole(o)) s += 6;
    if (o.no > 1) s += Math.min(10, o.no * 2);
    if (estEcole(o)) s -= 22;
    if (o._km != null) s -= Math.min(8, o._km / 6);
    var c = communaute(o); if (c.affichable) s = s * .45 + c.taux * 100 * .55;
    return Math.max(4, Math.min(97, Math.round(s)));
  }
  function cadran(v) { return '<span class="indice-boite" title="Indice Filon : classe les pistes selon la fraîcheur, le moyen de les joindre, l\'aide de l\'État, l\'historique de l\'entreprise et les retours des étudiants. Ce n\'est pas une probabilité."><span class="indice" style="--v:' + v + '"><b>' + v + '</b></span><small>indice</small></span>'; }

  function calculer() {
    var proches = tous.filter(function (o) { o._km = distance(villeCoords.lat, villeCoords.lon, o.la, o.lo); return o._km <= P.rayon && correspond(o); });
    var o = proches.filter(function (x) { return x.k === 'o'; }), r = proches.filter(function (x) { return x.k === 'r'; });
    $('#nb-o').textContent = nombre(o.length); $('#nb-r').textContent = nombre(r.length);
    resultats = genre === 'o' ? o : r; nbRec = r.length;
    resultats.forEach(function (x) { x._i = indice(x); });
    resultats.sort(P.tri === 'proche' ? function (a, b) { return a._km - b._km; } : P.tri === 'recent' && genre === 'o' ? function (a, b) { return (a.a - b.a) || (a._km - b._km); } : function (a, b) { return (b._i - a._i) || (a._km - b._km); });
    var ecoles = o.filter(estEcole).length, s = salaire();
    $('#resume').innerHTML = genre === 'o'
      ? '<b>' + nombre(o.length) + ' offre' + (o.length > 1 ? 's' : '') + '</b> à moins de ' + P.rayon + ' km de ' + echap(villeCoords.nom) + (ecoles && !P.filtres.employeurs ? ', dont ' + ecoles + ' publiée' + (ecoles > 1 ? 's' : '') + ' par une école' : '') + (P.mode === 's' ? '. Au-delà de 2 mois de stage, l\'entreprise doit te verser une <b>gratification</b> chaque mois (Code de l\'éducation, art. L124-6).' : '. Ton salaire minimum : <b>' + euros(s.montant) + '</b> brut par mois.')
      : '<b>' + nombre(r.length) + ' entreprise' + (r.length > 1 ? 's' : '') + '</b> à moins de ' + P.rayon + ' km ' + (P.mode === 's'
        ? 'accueillent souvent des jeunes en alternance selon La bonne alternance (service public) : de bonnes cibles pour une demande de stage spontanée.'
        : 'ont un fort potentiel d\'embauche en alternance selon La bonne alternance (service public), même sans offre publiée : c\'est là qu\'une candidature spontanée a le plus de chances.');
    affichees = 30; dessinerListe(); dessinerCarte(resultats);
  }

  // ---------------------------------------------------------------- liste
  function initiales(n) { var m = String(n || '?').replace(/\(.*?\)/g, '').trim().split(/[\s\-']+/).filter(function (x) { return /[A-Za-zÀ-ÿ0-9]/.test(x) && !/^(de|du|des|la|le|les|et|sa|sas|sarl)$/i.test(x); }); return ((m[0] || '?')[0] + (m[1] ? m[1][0] : (m[0] || '?')[1] || '')).toUpperCase(); }
  function quand(j) { return j <= 0 ? "aujourd'hui" : j === 1 ? 'hier' : j < 30 ? 'il y a ' + j + ' j' : 'il y a ' + Math.round(j / 30) + ' mois'; }
  function carteOffre(o) {
    var a = aide(o), c = communaute(o), ecole = estEcole(o), nom = o.e || 'Entreprise', rec = o.k === 'r';
    var et = [];
    if (rec) et.push('<span class="etiquette violet">' + ico('repete') + 'Fort potentiel d\'embauche en alternance</span>');
    if (!rec && ecole) et.push('<span class="etiquette brique">' + ico('ecole') + 'Publiée par une école</span>');
    else if (a) et.push('<span class="etiquette or">' + ico('pieces') + 'L\'État lui verse ' + euros(a) + ' si elle te prend</span>');
    if (o.ap) et.push('<span class="etiquette direct">' + ico('eclair') + 'Candidature directe depuis Filon</span>');
    else if (o.m) et.push('<span class="etiquette">' + ico('courrier') + 'Adresse de contact publiée</span>');
    if (o.ef && /\d/.test(o.ef)) et.push('<span class="etiquette">' + ico('equipe') + echap(String(o.ef).replace('-', ' à ')) + ' salariés</span>');
    if (o.no > 1) et.push('<span class="etiquette">' + ico('repete') + o.no + ' offres vues chez elle</span>');
    var niveau = c.taux == null ? 0 : Math.max(1, Math.round(c.taux * 5));
    var rep = c.affichable
      ? '<span class="filon-jauge n' + niveau + '"><i></i><i></i><i></i><i></i><i></i></span>' + (c.total < 20 ? '<span><b>Répond à ' + Math.round(c.taux * c.total) + ' étudiant' + (Math.round(c.taux * c.total) > 1 ? 's' : '') + ' sur ' + c.total + '</b>' : '<span><b>Répond à ' + Math.round(c.taux * 100) + ' %</b> des étudiants, sur ' + c.total + ' retours') + (c.delai != null ? ', en ' + c.delai + ' jour' + (c.delai > 1 ? 's' : '') + ' le plus souvent' : '') + '</span>'
      : '<span class="filon-jauge"><i></i><i></i><i></i><i></i><i></i></span><span><b>Pas encore de retour.</b> Postule, puis dis-nous si elle répond : tu ouvres le filon aux suivants.</span>';
    var titre = rec ? 'Candidature spontanée chez ' + echap(nom) : echap(o.t);
    var lieu = (o.v || (o.adr ? String(o.adr).replace(/^.*\d{5}\s*/, '') : '')) + ' · ' + (o._km < 1 ? 'sur place' : Math.round(o._km) + ' km');
    return '<li class="offre' + (!rec && o.a <= 3 ? ' nouv' : '') + '" id="o-' + echap(o.id) + '" data-id="' + echap(o.id) + '" style="--min:' + minerai(o) + '">' +
      '<div class="tete"><span class="monogramme">' + echap(initiales(nom)) + '</span><div style="min-width:0;flex:1"><h3>' + titre + '</h3>' +
      '<div class="meta">' + (rec ? (o.n ? '<span>' + echap(o.n) + '</span>' : '') : '<span><b>' + echap(nom) + '</b></span>') + '<span>' + ico('lieu') + echap(lieu) + '</span></div></div>' +
      cadran(o._i != null ? o._i : indice(o)) + '</div>' +
      (rec ? '' : '<div class="quand-ligne' + (o.a <= 3 ? ' nouv' : '') + '">Publiée ' + quand(o.a) + '</div>') +
      '<div class="etiquettes">' + et.join('') + '</div>' +
      '<div class="reponse">' + rep + '</div>' +
      '<div class="actions"><button class="bouton or" data-action="candidater" data-id="' + echap(o.id) + '">' + ico('plume') + (rec ? 'Écrire ma candidature' : 'Postuler avec Filon') + '</button>' +
      (o.u ? '<a class="bouton ligne" href="' + echap(o.u) + '" target="_blank" rel="noopener">' + (rec ? 'Leur page' : 'Voir l\'offre') + ico('externe') + '</a>' : '') +
      (o.pc ? '<a class="bouton discret" href="' + echap(o.pc) + '" target="_blank" rel="noopener">Page carrières' + ico('externe') + '</a>' : '') +
      (o.tl ? '<a class="bouton discret" href="tel:' + echap(String(o.tl).replace(/\s/g, '')) + '">' + ico('telephone') + echap(o.tl) + '</a>' : '') +
      '<button class="bouton signal" data-action="signaler" data-id="' + echap(o.id) + '">' + ico('signal') + 'Signaler</button></div></li>';
  }
  function dessinerListe() {
    var html = resultats.slice(0, affichees).map(carteOffre).join('');
    if (!resultats.length) html = P.mode === 's' && genre === 'o'
      ? '<li class="vide"><b>Les stages arrivent</b>Nos agents découvrent chaque jour de nouvelles pages carrières d\'entreprises et y relèvent les stages. En attendant, l\'onglet « Entreprises sans annonce » liste celles qui accueillent des jeunes près de chez toi : une demande de stage spontanée y a de vraies chances, et le Pilote peut l\'écrire pour toi.</li>'
      : genre === 'o' && nbRec
      // Aucune offre publiée, mais des entreprises du domaine qui prennent des alternants sans annonce : c'est le travail du Pilote.
      ? '<li class="vide"><b>Aucune offre publiée ici' + (P.domaine === 'diplome' ? ' pour ton diplôme' : P.domaine !== 'tous' ? ' en ' + echap(nomDomaine(P.domaine).toLowerCase()) : '') + '</b>Mais <strong>' + nombre(nbRec) + ' entreprise' + (nbRec > 1 ? 's' : '') + '</strong> ' + (P.domaine === 'diplome' ? 'à fort potentiel d\'embauche sur les métiers de ton diplôme' : 'de ce domaine') + ' ' + (nbRec > 1 ? 'prennent' : 'prend') + ' des alternants autour de toi, même sans annonce. Le Pilote peut leur écrire, quelques-unes par jour, après ta validation.' +
        '<span class="actions" style="justify-content:center;margin-top:14px"><button class="bouton ligne" id="b-vers-ent">Voir ' + (nbRec > 1 ? 'les ' + nombre(nbRec) + ' entreprises' : 'l\'entreprise') + '</button><button class="bouton or" id="b-vers-pilote">' + ico('pilote') + 'Les confier au Pilote</button></span></li>'
      : '<li class="vide"><b>Rien à creuser ici pour l\'instant</b>Élargis le rayon, change de domaine' + (genre === 'o' ? ', ou regarde l\'onglet « Entreprises sans annonce » : elles prennent des alternants même sans annonce.' : '.') + '</li>';
    else if (resultats.length > affichees) html += '<li><button class="bouton ligne plus" id="b-plus">Voir ' + Math.min(30, resultats.length - affichees) + ' de plus</button></li>';
    $('#liste').innerHTML = html;
    var b = $('#b-plus'); if (b) b.onclick = function () { affichees += 30; dessinerListe(); };
    b = $('#b-vers-ent'); if (b) b.onclick = function () { var t = $('.onglets-resultats button[data-genre=r]'); if (t) t.click(); };
    b = $('#b-vers-pilote'); if (b) b.onclick = function () { if (P.domaine !== 'tous' && P.domaine !== 'diplome' && !PIL.domaine && !PIL.romes && !domaineDeFormation(PIL.formation)) { PIL.domaine = P.domaine; sauverPilote(); } tirage = []; allerA('pilote'); };
    $$('#liste [data-action]').forEach(function (b) { b.onclick = function () { var o = tous.filter(function (x) { return x.id === b.dataset.id; })[0]; (b.dataset.action === 'candidater' ? candidater : signaler)(o); }; });
    $$('#liste .offre').forEach(function (li) { li.onmouseenter = function () { surligner(li.dataset.id); }; });
  }

  // ---------------------------------------------------------------- carte en relief, aux couleurs de Filon
  function palette() {
    return { fond: '#0E1216', terre: '#12181D', eau: '#0B2231', parc: '#11201A', route: '#232C35', routeMaj: '#3A4753', texte: '#93A1AD', halo: '#0E1216', bati: '#1A222A', batiHaut: '#2B3743', contour: '#2B353F' };
  }
  // Les points de la carte sont des losanges (la pépite), dessinés une fois par couleur.
  function losange(nom, plein, contour, taille) {
    var t = taille || 44, c = document.createElement('canvas'); c.width = c.height = t;
    var x = c.getContext('2d'), m = t / 2, r = t / 2 - 5;
    x.beginPath(); x.moveTo(m, m - r); x.lineTo(m + r, m); x.lineTo(m, m + r); x.lineTo(m - r, m); x.closePath();
    x.fillStyle = plein; x.fill(); x.lineWidth = 4; x.strokeStyle = contour; x.lineJoin = 'miter'; x.stroke();
    carte.addImage(nom, x.getImageData(0, 0, t, t), { pixelRatio: 2 });
  }
  function habiller(style) {
    var c = palette();
    style.layers = style.layers.filter(function (l) { return l.id !== 'building'; }).map(function (l) {
      var p = l.paint = l.paint || {};
      if (l.type === 'background') p['background-color'] = c.fond;
      else if (l.type === 'fill') {
        if (/water/.test(l.id)) p['fill-color'] = c.eau;
        else if (/park|wood|grass|landcover/.test(l.id)) p['fill-color'] = c.parc;
        else p['fill-color'] = c.terre;
        delete p['fill-pattern'];
      } else if (l.type === 'line') {
        if (/water/.test(l.id)) p['line-color'] = c.eau;
        else if (/boundary/.test(l.id)) p['line-color'] = c.contour;
        else if (/motorway|major|trunk|primary/.test(l.id)) p['line-color'] = c.routeMaj;
        else if (/rail/.test(l.id)) p['line-color'] = c.contour;
        else p['line-color'] = c.route;
      } else if (l.type === 'symbol' && l.layout && l.layout['text-field']) {
        p['text-color'] = c.texte; p['text-halo-color'] = c.halo; p['text-halo-width'] = 1.4;
        if (/shield/.test(l.id)) l.layout.visibility = 'none';
      }
      return l;
    });
    var premierSymbole = (style.layers.filter(function (l) { return l.type === 'symbol'; })[0] || {}).id;
    var bati = { id: 'bati-3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 13,
      paint: { 'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6], 0, c.bati, 40, c.batiHaut],
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, ['coalesce', ['get', 'render_height'], 6]],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': .88 } };
    var i = style.layers.findIndex(function (l) { return l.id === premierSymbole; });
    style.layers.splice(i < 0 ? style.layers.length : i, 0, bati);
    return style;
  }
  function creerCarte() {
    if (!window.maplibregl) { $('#carte').innerHTML = '<p class="petit" style="padding:16px">Carte indisponible hors ligne.</p>'; return Promise.resolve(); }
    return fetch('https://tiles.openfreemap.org/styles/positron').then(function (r) { return r.json(); }).then(function (style) {
      carte = new maplibregl.Map({ container: 'carte', style: habiller(style), center: [villeCoords.lon, villeCoords.lat], zoom: 10.5, pitch: P.relief ? 52 : 0, bearing: P.relief ? -14 : 0, attributionControl: { compact: true }, maxPitch: 70 });
      carte.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
      // La carte naît parfois dans un cadre encore caché (taille 0) : elle suit ensuite la taille réelle de son cadre.
      if (window.ResizeObserver) new ResizeObserver(function () { if (carte) carte.resize(); }).observe($('#carte'));
      return new Promise(function (ok) {
        carte.on('load', function () {
          losange('p-nouv', '#FFC93C', '#0E1216'); losange('p-offre', '#F2F4EE', '#0E1216'); losange('p-rec', 'rgba(14,18,22,.6)', '#B79CFF'); losange('p-ecole', '#6F7C88', '#0E1216'); losange('p-bon', '#3DDC97', '#0E1216');
          losange('p-amas', '#FFC93C', '#0E1216', 96); losange('p-amas-c', '#F2F4EE', '#0E1216', 96);
          carte.addSource('pts', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, cluster: true, clusterRadius: 46, clusterMaxZoom: 13, clusterProperties: { nouv: ['+', ['case', ['==', ['get', 'cat'], 'nouv'], 1, 0]] } });
          carte.addLayer({ id: 'amas', type: 'symbol', source: 'pts', filter: ['has', 'point_count'], layout: { 'icon-image': ['case', ['>', ['get', 'nouv'], 0], 'p-amas', 'p-amas-c'], 'icon-size': ['step', ['get', 'point_count'], .74, 10, .92, 50, 1.14, 500, 1.34], 'icon-allow-overlap': true, 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 12.5, 'text-allow-overlap': true }, paint: { 'text-color': '#0E1216' } });
          carte.addLayer({ id: 'pt', type: 'symbol', source: 'pts', filter: ['!', ['has', 'point_count']], layout: { 'icon-image': ['concat', 'p-', ['get', 'cat']], 'icon-size': ['match', ['get', 'cat'], 'nouv', 1, 'bon', 1, .84], 'icon-allow-overlap': true } });
          carte.addLayer({ id: 'pt-actif', type: 'circle', source: 'pts', filter: ['==', ['get', 'id'], ''], paint: { 'circle-radius': 15, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#FFC93C', 'circle-stroke-width': 3 } });
          carte.on('click', 'amas', function (e) {
            var f = e.features[0];
            carte.getSource('pts').getClusterExpansionZoom(f.properties.cluster_id).then(function (z) { carte.easeTo({ center: f.geometry.coordinates, zoom: z + .3 }); });
          });
          carte.on('click', 'pt', function (e) { var id = e.features[0].properties.id; ouvrirPopup(id); allerCarte(id); });
          ['amas', 'pt'].forEach(function (l) { carte.on('mouseenter', l, function () { carte.getCanvas().style.cursor = 'pointer'; }); carte.on('mouseleave', l, function () { carte.getCanvas().style.cursor = ''; }); });
          carteChargee = true; ok();
        });
      });
    }).catch(function () { $('#carte').innerHTML = '<p class="petit" style="padding:16px">La carte n\'a pas pu se charger.</p>'; });
  }
  var popup = null;
  function ouvrirPopup(id) {
    var o = tous.filter(function (x) { return x.id === id; })[0]; if (!o || !carte) return;
    if (popup) popup.remove();
    popup = new maplibregl.Popup({ offset: 12, closeButton: true }).setLngLat([o.lo, o.la])
      .setHTML('<b>' + echap(o.k === 'r' ? o.e : o.t) + '</b><br>' + (o.k === 'r' ? 'Fort potentiel d\'embauche en alternance' : echap(o.e)) + '<br><span style="opacity:.7">' + echap(o.v || '') + '</span>').addTo(carte);
  }
  function surligner(id) { if (carteChargee) carte.setFilter('pt-actif', ['==', ['get', 'id'], id]); }
  function allerCarte(id) {
    var i = resultats.findIndex(function (x) { return x.id === id; });
    if (i < 0) return;
    if (i >= affichees) { affichees = i + 10; dessinerListe(); }
    var el = document.getElementById('o-' + id);
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.add('surbrillance'); setTimeout(function () { el.classList.remove('surbrillance'); }, 1800); }
  }
  function dessinerCarte(points) {
    if (!carte) return;
    var go = function () {
      carte.getSource('pts').setData({ type: 'FeatureCollection', features: points.map(function (o) {
        var c = communaute(o), cat = c.affichable && c.taux >= .5 ? 'bon' : o.k === 'r' ? 'rec' : estEcole(o) ? 'ecole' : o.a <= 3 ? 'nouv' : 'offre';
        return { type: 'Feature', geometry: { type: 'Point', coordinates: [o.lo, o.la] }, properties: { id: o.id, cat: cat } };
      }) });
      if (!toiMarqueur) { var el = document.createElement('div'); el.className = 'toi'; toiMarqueur = new maplibregl.Marker({ element: el }).setLngLat([villeCoords.lon, villeCoords.lat]).addTo(carte); }
      else toiMarqueur.setLngLat([villeCoords.lon, villeCoords.lat]);
      recentrer();
    };
    if (carteChargee) go(); else carte.once('load', go);
  }
  function recentrer() {
    if (!carte) return;
    var dl = P.rayon / 111, dlo = P.rayon / (111 * Math.cos(villeCoords.lat * Math.PI / 180));
    carte.fitBounds([[villeCoords.lon - dlo, villeCoords.lat - dl], [villeCoords.lon + dlo, villeCoords.lat + dl]], { padding: 20, pitch: P.relief ? 52 : 0, bearing: P.relief ? -14 : 0, duration: 900 });
  }

  // ---------------------------------------------------------------- Plume : les modèles v1 du 25/11 (référence exécutable : plume/generer.py)
  // Rien d'inventé sur l'étudiant : un champ vide retire sa phrase. L'aide n'est citée que si aide(o) l'affirme.
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  function dateFr(iso) { var d = /^(\d{4})-(\d\d)-(\d\d)/.exec(iso || ''); return d ? (+d[3] === 1 ? '1er' : String(+d[3])) + ' ' + MOIS[d[2] - 1] + ' ' + d[1] : ''; }
  function titrePropre(t) {
    t = String(t || '').replace(/\s*[-–(]?\s*\b[HF]\s*\/\s*[HF]\b\)?/gi, '').replace(/^\s*(alternance|apprentissage|apprenti\(?e?\)?)\s*[-–:]?\s*/i, '').replace(/^[\s\-–]+|[\s\-–]+$/g, '');
    if (/[A-Z]/.test(t) && t === t.toUpperCase()) t = t.charAt(0) + t.slice(1).toLowerCase(); // une annonce écrite tout en capitales
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  function villeTitre(v) { return String(v || '').toLowerCase().replace(/(^|[\s\-'’])(\S)/g, function (m, a, b) { return a + b.toUpperCase(); }); }
  function diplomeTexte() { return PIL.formation || ({ 3: 'un CAP', 4: 'un bac professionnel', 5: 'un BTS', 6: 'un BUT', 7: 'un master' }[P.niveau] || 'un diplôme'); }
  function signaturePlume() { var n = (PIL.prenom + ' ' + PIL.nom).trim(); return (n || '[Prénom Nom]') + '\n' + (PIL.tel || '[Téléphone]') + ' · ' + (PIL.email || '[E-mail]'); }
  function quandAide() { return +P.niveau <= 4 ? '' : ' qui commence avant le 1er janvier 2027'; }
  // Corrections de la Plume du 26/11 (plume/modeles.md) : « Paris, France » → « Paris » ; « près d'Ostwald » (10,0 % des lieux de l'export
  // commencent par une voyelle) ; et, mesuré par la Fabrique le 26/11, « au Mans », « près du Havre », « aux Ulis » (3,6 % des lieux : Le, Les).
  function villeLettre(v) { return villeTitre(String(v || '').replace(/,\s*France\s*$/i, '')); }
  function article(v) { return /^(Le|Les) (.+)$/.exec(v); }
  function aVille(v) { v = villeLettre(v); var m = article(v); return m ? (m[1] === 'Le' ? 'au ' : 'aux ') + m[2] : 'à ' + v; }
  function presDe(v) { v = villeLettre(v); var m = article(v); return ', près ' + (m ? (m[1] === 'Le' ? 'du ' : 'des ') + m[2] : (/^[AEIOUÉÈÊÎÂ]/.test(v) ? 'd\'' : 'de ') + v); }
  // « à partir de septembre 2027 », mais « à partir du 1er décembre 2026 » quand l'étudiant écrit un jour.
  function aPartir(t) { t = String(t || '').trim(); return t ? (/^(1er|\d{1,2})\b/.test(t) ? 'à partir du ' : 'à partir de ') + t : ''; }
  function sansAnnonce(o) { return o.k === 'r' || !o.t; }
  // Le mode d'une candidature du carnet : celui du jour où elle est partie (x.mode), sinon son modèle, sinon le mode affiché.
  function modeDe(x) { return x && (x.mode || (x.modele === 'stage-v1' ? 's' : '')) || P.mode; }
  function lePoste(o, x) { return sansAnnonce(o) ? (modeDe(x) === 's' ? 'un stage chez vous' : 'une alternance chez vous') : 'le poste « ' + titrePropre(o.t) + ' »'; }
  function objetPlume(o) { return sansAnnonce(o) ? (P.mode === 's' ? 'Demande de stage' : 'Candidature spontanée en alternance') : (P.mode === 's' ? 'Candidature de stage — ' : 'Candidature en alternance — ') + titrePropre(o.t); }
  function spontanee(o, mode) {
    var t = ['Bonjour,', '', 'Je prépare ' + diplomeTexte() + (PIL.ecole ? ' à ' + PIL.ecole : '') + ' et je cherche ' + (mode === 's' ? 'un stage' : 'une entreprise pour mon alternance') +
      (PIL.debut ? ' ' + aPartir(PIL.debut) : '') + (o.v ? presDe(o.v) : '') + '.'];
    if (PIL.message) t.push(PIL.message);
    t.push('Prenez-vous des ' + (mode === 's' ? 'stagiaires' : 'apprentis') + ' cette année ? Si oui, à qui puis-je envoyer mon CV ?');
    var m = mode === 's' ? null : aide(o);
    if (m) t.push('(Aide de l\'État à l\'employeur : ' + euros(m) + ' la première année' + (quandAide() ? ' pour un contrat' + quandAide() : '') + '.)');
    t.push('', signaturePlume());
    return t.join('\n');
  }
  var PLUME = {
    'offre-v1': function (o) {
      var t = ['Madame, Monsieur,', '', 'Je réponds à votre annonce « ' + titrePropre(o.t) + ' »' + (o.v ? ' ' + aVille(o.v) : '') + '. Je prépare ' + diplomeTexte() + (PIL.ecole ? ' à ' + PIL.ecole : '') +
        (P.mode === 's' ? '' : ' en alternance') + (PIL.debut ? ', et je peux commencer ' + aPartir(PIL.debut) : '') + '.'];
      if (PIL.message) t.push('', PIL.message);
      if (PIL.rythme) t.push('', 'Mon rythme : ' + PIL.rythme + '.');
      if (o.p && o.a > 90) t.push('', 'Votre annonce date du ' + dateFr(o.p) + ' : si le poste est déjà pourvu, je reste candidat(e) pour une prochaine ouverture.');
      var m = aide(o);
      if (m) t.push('', 'Un point pratique : pour un contrat d\'apprentissage' + quandAide() + ', une entreprise de moins de 250 salariés reçoit de l\'État ' + euros(m) + ' la première année (service-public.gouv.fr, fiche F23556).');
      t.push('', 'Mon CV est joint. Je peux venir vous rencontrer ou vous appeler quand cela vous arrange.', '', signaturePlume());
      return t.join('\n');
    },
    'spontanee-v1': function (o) { return spontanee(o, 'a'); },
    'stage-v1': function (o) { return spontanee(o, 's'); },
    'relance-j7-v1': function (o, x) {
      return ['Bonjour,', '', 'Je vous ai envoyé ma candidature le ' + (x && dateFr(x.depuis) || '[date d\'envoi]') + ' pour ' + lePoste(o, x) + '.',
        'Pouvez-vous me confirmer que vous l\'avez bien reçue ? Je reste disponible pour un échange, par téléphone ou sur place.', '', signaturePlume()].join('\n');
    },
    'relance-j15-v1': function (o, x) {
      // Sans annonce, il n'y a pas de « poste pourvu » : on demande si l'entreprise prend quelqu'un cette année.
      var non = sansAnnonce(o) ? 'Si vous ne prenez pas ' + (modeDe(x) === 's' ? 'de stagiaire' : 'd\'apprenti') + ' cette année' : 'Si le poste est pourvu';
      return ['Bonjour,', '', 'Je reviens une dernière fois vers vous au sujet de ma candidature du ' + (x && dateFr(x.depuis) || '[date d\'envoi]') + ' (' + lePoste(o, x) + ').',
        non + ', un simple « non » me suffit : il m\'aide à avancer dans mes recherches. Sinon, je suis toujours candidat(e).', '', signaturePlume()].join('\n');
    },
    'merci-entretien-v1': function (o, x) {
      return ['Bonjour [Nom de la personne rencontrée],', '', 'Merci pour notre échange du [date de l\'entretien] au sujet ' + (sansAnnonce(o) ? (modeDe(x) === 's' ? 'du stage' : 'de l\'alternance') : 'du poste « ' + titrePropre(o.t) + ' »') + '.',
        '[Une phrase : ce que tu as retenu de précis sur le poste ou l\'équipe. Si tu n\'as rien de précis, supprime cette ligne.]',
        'Je confirme mon intérêt' + (PIL.debut ? ' et ma disponibilité ' + aPartir(PIL.debut) : '') + '. Je reste joignable si vous avez besoin d\'un document.', '', signaturePlume()].join('\n');
    }
  };
  // Le modèle de la première candidature : une annonce, ou une entreprise sans annonce (alternance ou stage).
  function modeleDe(o) { return o.k === 'r' || !o.t ? (P.mode === 's' ? 'stage-v1' : 'spontanee-v1') : 'offre-v1'; }
  function candidater(o) {
    var nom = o.e, mod = modeleDe(o), texte = PLUME[mod](o), a = aide(o);
    var objet = objetPlume(o);
    ouvrir('<h2>Ta candidature chez <em>' + echap(nom) + '</em></h2><p class="petit">Préparée par la Plume avec les faits de la base' + (a ? ', dont l\'aide de l\'État que touche l\'entreprise' : '') + '. Relis-la, complète les crochets, puis envoie-la toi-même.</p>' +
      '<p class="petit">Objet proposé : <b>' + echap(objet) + '</b></p>' +
      '<div class="texte-candidature">' + echap(texte) + '</div><div class="actions"><button class="bouton or" id="b-copier">' + ico('plume') + 'Copier la lettre</button><button class="bouton ligne" id="b-suivre">' + ico('horloge') + 'J\'ai envoyé, rappelle-moi de relancer</button>' + (o.u ? '<a class="bouton discret" href="' + echap(o.u) + '" target="_blank" rel="noopener">Ouvrir' + ico('externe') + '</a>' : '') + '</div>' +
      '<details style="margin-top:16px"><summary class="petit" style="cursor:pointer">La relance, prête pour dans 7 jours</summary><div class="texte-candidature">' + echap(PLUME['relance-j7-v1'](o, null)) + '</div></details>');
    $('#b-copier').onclick = function () { if (navigator.clipboard) navigator.clipboard.writeText(texte); this.lastChild.textContent = 'Copiée'; };
    $('#b-suivre').onclick = function () { if (!lire('suivi', {})[o.id]) enregistrer(o, 'candidature', { canal: canal(o).cle, modele: mod, k: o.k, mode: P.mode }); this.lastChild.textContent = 'Ajoutée à ton suivi'; };
  }

  // ---------------------------------------------------------------- le principe de Waze
  // Ce qu'un retour dit en plus de son type (demande du Réseau, décision du Cerveau du 26/11) : la famille du diplôme (liste fermée),
  // le moyen d'envoi, le modèle de lettre (seulement un des 6 modèles de la Plume), le délai depuis la candidature. Rien d'autre.
  var CANAL_SERVEUR = { direct: 'officiel', mail: 'mail', tel: 'telephone', formulaire: 'site' };
  var MODELES = ['offre-v1', 'spontanee-v1', 'stage-v1', 'relance-j7-v1', 'relance-j15-v1', 'merci-entretien-v1'];
  var REPONSES = ['reponse', 'refus', 'entretien', 'embauche'];
  function familleDiplome() {
    var t = ' ' + sansAcc(PIL.formation || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ') + ' ';
    var m = [[/ CAPA? /, 'CAP'], [/ BAC PRO(FESSIONNEL)? /, 'BAC PRO'], [/ BP | BREVET PROFESSIONNEL /, 'BP'], [/ BTSA? /, 'BTS'], [/ BUT /, 'BUT'], [/ LICENCE /, 'LICENCE'], [/ MASTER /, 'MASTER'], [/ INGENIEUR /, 'INGENIEUR']].filter(function (x) { return x[0].test(t); })[0];
    if (m) return m[1];
    if (String(PIL.formation || '').trim()) return 'AUTRE';
    return { 3: 'CAP', 5: 'BTS' }[P.niveau] || null; // « Bac pro, BP », « BUT, licence », « master, ingénieur » : plusieurs familles, on n'envoie rien plutôt que deviner
  }
  function joursDepuis(jour) { var d = /^(\d{4})-(\d\d)-(\d\d)$/.exec(jour || ''); return d ? Math.floor((new Date() - new Date(+d[1], d[2] - 1, +d[3])) / 864e5) : null; }
  function corpsRetour(o, type, x) {
    var c = { type: type, siren: o.sir, offre: o.id, appareil: appareil() }, f = familleDiplome();
    if (f) c.famille = f;
    if (x && x.canal && CANAL_SERVEUR[x.canal]) c.canal = CANAL_SERVEUR[x.canal];
    else if (x && x.origine === 'pilote') c.canal = 'pilote';
    if (x && MODELES.indexOf(x.modele) >= 0) c.modele = x.modele;
    if (x && REPONSES.indexOf(type) >= 0) { var j = joursDepuis(x.depuis); if (j != null && j >= 0 && j <= 365) c.delai_jours = j; }
    return c;
  }
  function enregistrer(o, type, extra) {
    var l = lire('signalements', []), contact = /^contact_/.test(type);
    l.push({ offre: o.id, siren: o.sir, type: type, le: new Date().toISOString() }); ecrire('signalements', l);
    if (!contact) ajouterSuivi(o, type, extra);
    if (o.sir) envoyer('/signalement', corpsRetour(o, type, lire('suivi', {})[o.id]));
    $('#stat-signalements').textContent = nombre(SRV ? SRV.retours_total + 1 : INDEX.stats.signalements + l.length);
  }
  function signaler(o) {
    var bouton = function (t) { return '<button data-t="' + t[0] + '">' + ico(t[1]) + t[2] + '</button>'; };
    var x = lire('suivi', {})[o.id], j = x ? joursDepuis(x.depuis) : null;
    var types = TYPES.filter(function (t) { return t[0] !== 'sans_reponse_15j' || j == null || j >= 15; });
    ouvrir('<h2>Que s\'est-il passé avec <em>' + echap(o.e) + '</em> ?</h2><p class="petit">Anonyme : Filon ne reçoit ni ton nom, ni ton e-mail, ni ton école ; il n\'affiche jamais ta formation ni la date pour une entreprise (<a href="confidentialite.html" target="_blank">ce qu\'il garde</a>). Le taux de réponse de cette entreprise ne s\'affiche qu\'à partir de ' + seuil(o) + ' retours d\'étudiants différents, pour que personne ne puisse deviner qui a répondu quoi.</p><div class="choix">' +
      types.map(bouton).join('') + '</div>' +
      '<p class="aide-retour">' + (types.length < TYPES.length ? '« Rien après 15 jours » apparaîtra 15 jours après ta candidature.' : '« Rien après 15 jours » : à cocher seulement 15 jours après ta candidature.') + '</p>' +
      '<p class="aide-retour">« Annonce fantôme » : l\'annonce est encore en ligne, mais l\'entreprise dit que le poste est pourvu ou n\'existe pas.</p>' + (o.m || o.tl || o.pc || o.si ? '<p class="choix-titre">Le moyen de les joindre</p><div class="choix">' + TYPES_CONTACT.map(bouton).join('') + '</div>' : '') + '<p class="merci" id="merci"></p>');
    $$('.choix button').forEach(function (b) {
      b.onclick = function () {
        enregistrer(o, b.dataset.t); b.classList.add('choisi');
        $('#merci').textContent = /^contact_/.test(b.dataset.t) ? (SERVEUR ? 'Noté. Ce retour sert à corriger le moyen de contact pour les suivants.' : 'Noté. Pour l\'instant, ce retour reste dans ton navigateur ; bientôt, il corrigera le moyen de contact pour les suivants.')
          : SERVEUR ? (SRV && SRV.retours_total >= 100 ? 'Merci. Ton retour rejoint les ' + nombre(SRV.retours_total) + ' déjà partagés par des étudiants sur Filon.' : 'Merci. Ton retour aide tous ceux qui visent cette entreprise.') : 'Merci. Pour l\'instant, ton retour reste dans ton navigateur ; bientôt, il aidera tous ceux qui visent cette entreprise.';
        rendreReseau();
      };
    });
  }
  var RANGS = [[0, 'Nouveau'], [1, 'Éclaireur'], [5, 'Prospecteur'], [15, 'Orpailleur'], [40, 'Maître du filon']];
  function rang() {
    var n = lire('signalements', []).length, i = 0; RANGS.forEach(function (r, j) { if (n >= r[0]) i = j; });
    var suivant = RANGS[i + 1];
    return { n: n, nom: RANGS[i][1], niveau: i, suivant: suivant, part: suivant ? (n - RANGS[i][0]) / (suivant[0] - RANGS[i][0]) : 1 };
  }
  // La gemme gagne une facette à chaque rang.
  function gemme(niveau) {
    var f = ['M20 3L37 20L20 37L3 20Z', 'M20 3L28 20L20 37L12 20Z', 'M3 20H37', 'M11.5 11.5L20 20L28.5 11.5', 'M11.5 28.5L20 20L28.5 28.5'], s = '';
    for (var i = 1; i <= niveau; i++) s += '<path d="' + f[i] + '" fill="none" stroke="#1B1400" stroke-width="1.3" opacity=".6"/>';
    return '<svg class="gemme" viewBox="0 0 40 40" aria-hidden="true"><path d="' + f[0] + '" fill="' + (niveau ? '#FFC93C' : '#2B353F') + '" stroke="' + (niveau ? '#FFE48A' : '#4A5A68') + '" stroke-width="1.5"/>' + s + '</svg>';
  }
  // La candidature la plus ancienne sans issue : c'est elle que Filon demande, comme Waze demande « toujours là ? ».
  function questionDuJour() {
    var s = lire('suivi', {}), auj = new Date(), mieux = null;
    Object.keys(s).forEach(function (k) { var x = s[k]; if (x.etat !== 'candidature') return; var j = joursDepuis(x.depuis); if (j >= 7 && !(x.plus_tard && j < 15) && (!mieux || j > mieux.j)) mieux = { x: x, j: j }; });
    return mieux;
  }
  function boutonsRetour(id, types) { return '<div class="retours">' + types.map(function (t) { var d = TYPES.filter(function (x) { return x[0] === t; })[0]; return '<button data-retour="' + t + '" data-id="' + echap(id) + '">' + ico(d[1]) + d[2] + '</button>'; }).join('') + '</div>'; }
  // Un retour en un clic depuis le carnet ou la question du jour : même chemin que la fenêtre « Signaler ».
  function brancherRetours(racine) {
    racine.querySelectorAll('[data-retour]').forEach(function (b) {
      b.onclick = function () {
        var x = lire('suivi', {})[b.dataset.id]; if (!x) return;
        var o = tous.filter(function (p) { return p.id === x.id; })[0] || { id: x.id, sir: x.siren, e: x.entreprise, t: x.titre, u: x.url, k: 'o' };
        enregistrer(o, b.dataset.retour); rendreReseau();
      };
    });
  }
  function rendreReseau() {
    if (!INDEX) return;
    var r = rang(), q = questionDuJour(), total = SRV ? SRV.retours_total : INDEX.stats.signalements, html = '';
    $('#rang-nom').textContent = r.nom; $('#rang-n').textContent = r.n;
    // Textes du Réseau (regles-signalements.md, partie 3) : J+7 « des nouvelles ? » avec « Pas encore » ; J+15 « 15 jours sans nouvelles ? ».
    if (q) html += '<div class="reseau-bloc question"><div><h3>' + echap(q.x.entreprise) + (q.j >= 15 ? ' : 15 jours sans nouvelles ?' : ' : des nouvelles ?') + '</h3><p>Tu as postulé il y a ' + q.j + ' jours. Un clic, et les suivants savent à quoi s\'attendre.</p>' +
      boutonsRetour(q.x.id, q.j >= 15 ? ['reponse', 'entretien', 'refus', 'sans_reponse_15j'] : ['reponse', 'entretien', 'refus']).replace(/<\/div>$/, q.j >= 15 ? '</div>' : '<button data-plus-tard="' + echap(q.x.id) + '">' + ico('horloge') + 'Pas encore</button></div>') + '</div></div>';
    html += '<div class="reseau-bloc">' + gemme(r.niveau) + '<div><h3>' + (r.n ? 'Tu es ' + echap(r.nom) + ' : ' + r.n + ' retour' + (r.n > 1 ? 's' : '') + ' donné' + (r.n > 1 ? 's' : '') : 'Le réseau commence avec toi') + '</h3><p>' +
      (total ? nombre(total) + ' retour' + (total > 1 ? 's' : '') + ' d\'étudiants dans la base. ' : 'Aucun retour d\'étudiant dans la base pour l\'instant : Filon vient d\'ouvrir. ') +
      'Quand tu dis « ils ont répondu » ou « rien après 15 jours », l\'entreprise gagne son taux de réponse, visible par tous les suivants.</p></div></div>';
    $('#reseau').innerHTML = html; brancherRetours($('#reseau'));
    // « Pas encore » n'envoie rien : il repousse la question au 15e jour.
    $$('#reseau [data-plus-tard]').forEach(function (b) { b.onclick = function () { var s = lire('suivi', {}), x = s[b.dataset.plusTard]; if (x) { x.plus_tard = aujourdhui(); ecrire('suivi', s); } rendreReseau(); }; });
  }
  function ajouterSuivi(o, etat, extra) {
    var s = lire('suivi', {}), x = s[o.id] || Object.assign({ id: o.id, titre: o.k === 'r' ? 'Candidature spontanée' : o.t, entreprise: o.e, siren: o.sir, url: o.u, depuis: aujourdhui(), historique: [] }, extra || {});
    if (etat === 'candidature' && (!s[o.id] || s[o.id].etat === 'a_envoyer')) { mesurer('candidature_suivie'); if (s[o.id]) x.depuis = aujourdhui(); }
    x.etat = etat; x.historique.push({ etat: etat, le: new Date().toISOString().slice(0, 10) }); s[o.id] = x; ecrire('suivi', s); rendreSuivi();
  }
  // Le texte de la Plume dont la candidature a besoin maintenant : relance à J+7, dernière relance à J+15, merci après un entretien.
  function texteCarnet(x, j) {
    var o = { t: x.k === 'r' || x.titre === 'Candidature spontanée' ? null : x.titre, k: x.k || (x.titre === 'Candidature spontanée' ? 'r' : 'o') };
    var mod = x.etat === 'entretien' ? 'merci-entretien-v1' : x.etat === 'candidature' && j >= 15 ? 'relance-j15-v1' : x.etat === 'candidature' && j >= 7 ? 'relance-j7-v1' : null;
    if (!mod) return '';
    return '<details class="texte-carnet"><summary>' + { 'merci-entretien-v1': 'Le message de remerciement, prêt', 'relance-j15-v1': 'La dernière relance, prête', 'relance-j7-v1': 'La relance, prête' }[mod] + '</summary><div class="texte-candidature">' + echap(PLUME[mod](o, x)) + '</div></details>';
  }
  function rendreSuivi() {
    var s = lire('suivi', {}), l = Object.keys(s).map(function (k) { return s[k]; });
    $$('[data-compteur]').forEach(function (n) { n.hidden = !l.length; n.textContent = l.length; });
    var r = rang(); $('#rang-carte').innerHTML = gemme(r.niveau) + '<div style="flex:1"><h3>' + echap(r.nom) + ' · ' + r.n + ' retour' + (r.n > 1 ? 's' : '') + '</h3><p>' + (r.suivant ? 'Encore ' + (r.suivant[0] - r.n) + ' pour devenir ' + r.suivant[1] + '. ' : '') + 'Tes retours sont anonymes ; ils servent à calculer le taux de réponse de chaque entreprise.</p><div class="rang-barre"><span style="width:' + Math.round(r.part * 100) + '%"></span></div></div>';
    if (!l.length) { $('#suivi').innerHTML = '<div class="vide"><b>Aucune candidature suivie</b>Dans « Explorer », clique « Postuler avec Filon » : on te rappelle quand relancer.</div>'; return; }
    var ordre = ['candidature', 'reponse', 'entretien', 'embauche'], auj = new Date();
    var suite = { a_envoyer: ['candidature'], candidature: ['reponse', 'entretien', 'refus', 'sans_reponse_15j'], reponse: ['entretien', 'embauche', 'refus'], entretien: ['embauche', 'refus'] };
    $('#suivi').innerHTML = l.map(function (x) {
      var j = joursDepuis(x.depuis) || 0, rang = ordre.indexOf(x.etat), rappel = '';
      if (x.etat === 'a_envoyer') rappel = '<span class="etiquette or">' + ico('envoi') + 'À envoyer : ouvre la piste, envoie ta candidature, puis clique « J\'ai postulé »</span>';
      if (x.etat === 'candidature') rappel = j >= 15 ? '<span class="etiquette brique">15 jours sans nouvelles : signale-le, puis passe à la suivante</span>' : j >= 7 ? '<span class="etiquette or">' + ico('horloge') + 'C\'est le moment de relancer</span>' : '<span class="etiquette">' + ico('horloge') + 'Relance dans ' + (7 - j) + ' j</span>';
      var etapes = ordre.map(function (e, i) { return '<i class="' + (x.etat === 'embauche' ? 'ok' : i <= rang ? 'fait' : '') + '"></i>'; }).join('');
      return '<div class="suivi-carte"><span class="monogramme">' + echap(initiales(x.entreprise)) + '</span><div class="txt"><b>' + echap(x.titre) + '</b><div class="petit">' + echap(x.entreprise) + ' · ' + (NOMS[x.etat] || x.etat) + ' · ' + quand(j) + '</div><div class="parcours">' + etapes + '</div><div style="margin-top:10px">' + rappel + '</div>' + texteCarnet(x, j) + (suite[x.etat] ? boutonsRetour(x.id, suite[x.etat].filter(function (t) { return t !== 'sans_reponse_15j' || j >= 15; })) : '') + '</div>' + (x.url ? '<a class="bouton ligne" href="' + echap(x.url) + '" target="_blank" rel="noopener" aria-label="Ouvrir">' + ico('externe') + '</a>' : '') + '</div>';
    }).join('');
    brancherRetours($('#suivi'));
  }

  // ---------------------------------------------------------------- salaire et aides
  function rendreDroits() {
    var s = salaire(), R = INDEX.regles, A = R.aides_employeur.moins_de_250;
    $('#v-age').textContent = P.age + ' ans';
    $('#salaire').textContent = euros(s.montant);
    $('#jauge').style.width = s.pct + '%';
    $('#salaire-detail').textContent = s.pct + ' % du Smic (' + euros(R.smic.mensuel_brut) + ' brut), ' + s.tranche + ', ' + P.annee + (P.annee == 1 ? 're' : 'e') + ' année.' + (P.age >= 21 ? ' Au moins le même pourcentage du minimum de ta convention collective s\'il est plus élevé.' : '');
    // Niveaux 5 à 7 : aide exceptionnelle, seulement pour un contrat qui commence avant le 1er janvier 2027 (Coach, F23556).
    var deb = debutContrat(), apres = deb === 'apres', excep = function (m) { return apres ? null : m; };
    var lignes = [['CAP, bac pro', A.niveau_4_ou_moins, P.niveau <= 4, 'aide unique, sans date limite'],
      ['BTS', excep(A.niveau_5), P.niveau == 5, 'seulement si le contrat commence avant le 1er janvier 2027'],
      ['BUT, licence, master, ingénieur', excep(A.niveau_6_ou_7), P.niveau >= 6, 'seulement si le contrat commence avant le 1er janvier 2027'],
      ['Apprenti en situation de handicap', R.aides_employeur.handicap, false, 'au plus, quelle que soit la taille']];
    $('#aides').innerHTML = lignes.map(function (l) { return '<div class="aide-ligne' + (l[2] ? ' toi' : '') + '"><span>' + l[0] + (l[2] ? '<small>ton cas</small>' : '') + '<small class="condition">' + l[3] + '</small></span><b>' + (l[1] == null ? 'aucun montant publié' : euros(l[1])) + '</b></div>'; }).join('') +
      '<p class="petit">' + (P.niveau >= 5 && !deb ? '<b>Ton contrat commence quand ?</b> Avant le 1er janvier 2027, l\'entreprise touche l\'aide ci-dessus. Pour un contrat qui commence en 2027, aucun montant n\'est publié à ce jour : Filon ne le cite pas dans tes lettres tant que tu ne l\'as pas dit. '
        : P.niveau >= 5 && apres ? 'Pour un contrat qui commence en 2027, aucun montant n\'est publié à ce jour pour ton niveau (fiche officielle relue le ' + new Date(R.aides_employeur.lu_le + 'T12:00:00').toLocaleDateString('fr-FR') + ') : Filon n\'en cite aucun dans tes lettres. ' : '') +
      'Versée la 1re année, pour une entreprise de moins de 250 salariés. 250 salariés et plus : montants plus bas et conditions particulières.</p>';
    $$('#p-debut button').forEach(function (b) { b.classList.toggle('actif', b.dataset.v === deb); b.setAttribute('aria-pressed', b.dataset.v === deb ? 'true' : 'false'); });
    var noteDebut = $('#debut-pilote'); if (noteDebut) { var an = /\b(20\d\d)\b/.exec(PIL.debut || ''); noteDebut.hidden = !an; noteDebut.textContent = an ? 'Ton Pilote dit « ' + PIL.debut + ' » : c\'est cette date qui compte.' : ''; }
    $('#src-salaire').href = R.salaire_apprenti.source; $('#src-smic').href = R.smic.source; $('#src-aides').href = R.aides_employeur.source;
  }

  // ---------------------------------------------------------------- la coupe de terrain du héros : des strates, une faille, et la veine d'or qui les traverse
  function strates() {
    var svg = $('#strates'), w = 1400, h = 640, html = '<rect width="1400" height="640" fill="#10151A"/>', k, x;
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    var motifs = '<defs><pattern id="m-points" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.1" fill="#F2F4EE"/><circle cx="10" cy="10" r="1.1" fill="#F2F4EE"/></pattern>' +
      '<pattern id="m-tirets" width="26" height="12" patternUnits="userSpaceOnUse"><path d="M2 4h10M15 10h9" stroke="#F2F4EE" stroke-width="1.1"/></pattern>' +
      '<pattern id="m-croix" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M6 3v6M3 6h6M17 14v6M14 17h6" stroke="#F2F4EE" stroke-width="1.1"/></pattern>' +
      '<pattern id="m-briques" width="34" height="18" patternUnits="userSpaceOnUse"><path d="M0 .5h34M0 9.5h34M9 .5v9M26 9.5v9" stroke="#F2F4EE" stroke-width="1"/></pattern>' +
      '<pattern id="m-obliques" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M0 12L12 0" stroke="#F2F4EE" stroke-width="1"/></pattern>' +
      '<linearGradient id="g-veine" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1400" y2="0"><stop offset="0" stop-color="#FF9D1B" stop-opacity="0"/><stop offset=".14" stop-color="#FF9D1B"/><stop offset=".6" stop-color="#FFC93C"/><stop offset="1" stop-color="#FFE48A"/></linearGradient>' +
      '<filter id="f-lueur" filterUnits="userSpaceOnUse" x="-50" y="-50" width="1500" height="740"><feGaussianBlur stdDeviation="10"/></filter>' +
      '<linearGradient id="g-voile" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0E1216" stop-opacity=".94"/><stop offset=".5" stop-color="#0E1216" stop-opacity=".66"/><stop offset="1" stop-color="#0E1216" stop-opacity=".2"/></linearGradient></defs>';
    var tons = ['#11171C', '#161D24', '#1B242D', '#151C22', '#1E2832', '#141B21', '#1A232B'], remplis = ['m-points', 'm-tirets', '', 'm-briques', 'm-croix', 'm-obliques', 'm-points'];
    // Chaque limite de couche monte doucement vers la droite ; une faille décale tout ce qui est à droite de x = 880.
    var limite = function (k) { var p = []; for (x = 0; x <= w; x += 50) p.push([x, 60 + k * 100 + Math.sin(x / 190 + k * 1.3) * 22 + Math.sin(x / 67 + k * 2.1) * 8 - x * .1 + (x > 880 ? 30 : 0)]); return p; };
    for (k = 0; k < 7; k++) {
      var d = 'M' + limite(k).concat(limite(k + 1).reverse()).map(function (p) { return p[0] + ' ' + p[1].toFixed(1); }).join(' L') + ' Z';
      html += '<path d="' + d + '" fill="' + tons[k] + '"/>' + (remplis[k] ? '<path d="' + d + '" fill="url(#' + remplis[k] + ')" opacity=".085"/>' : '');
    }
    var veine = 'M-20 ' + (h - 30) + ' L210 ' + (h - 92) + ' L330 ' + (h - 66) + ' L560 ' + (h - 190) + ' L700 ' + (h - 166) + ' L880 ' + (h - 292) + ' L880 ' + (h - 322) + ' L1040 ' + (h - 424) + ' L1150 ' + (h - 398) + ' L' + (w + 20) + ' ' + (h - 566);
    html += '<path d="M880 0V' + h + '" stroke="#0A0E11" stroke-width="2.5"/><rect width="' + w + '" height="' + h + '" fill="url(#g-voile)"/>' +
      '<path d="' + veine + '" fill="none" stroke="#FFB52E" stroke-width="13" opacity=".5" filter="url(#f-lueur)"/><path d="' + veine + '" fill="none" stroke="url(#g-veine)" stroke-width="3.4" stroke-linejoin="miter"/>';
    [[560, h - 190, 9], [1040, h - 424, 13], [1150, h - 398, 7]].forEach(function (p) { html += '<path d="M' + p[0] + ' ' + (p[1] - p[2]) + 'l' + p[2] + ' ' + p[2] + 'l-' + p[2] + ' ' + p[2] + 'l-' + p[2] + '-' + p[2] + 'z" fill="#FFE48A"/>'; });
    svg.innerHTML = motifs + html;
  }

  // Le plan de prospection : toi au centre, les pistes du jour à leur vraie place, et la veine qui les relie de proche en proche.
  function plan() {
    var l = tirage.filter(function (x) { return x.coche; }).map(function (x) { return x.o; }); if (!l.length) return '';
    var R = 150, c = 170, kx = Math.cos(villeCoords.lat * Math.PI / 180), ech = R / P.rayon;
    var pts = l.map(function (o) { return { o: o, x: c + (o.lo - villeCoords.lon) * 111 * kx * ech, y: c - (o.la - villeCoords.lat) * 111 * ech }; });
    var reste = pts.slice(), chemin = [{ x: c, y: c }];
    while (reste.length) { var d = chemin[chemin.length - 1], i = 0, m = 1e9; reste.forEach(function (p, j) { var q = (p.x - d.x) * (p.x - d.x) + (p.y - d.y) * (p.y - d.y); if (q < m) { m = q; i = j; } }); chemin.push(reste.splice(i, 1)[0]); }
    var km = 0; for (var j = 1; j < chemin.length; j++) km += Math.hypot(chemin[j].x - chemin[j - 1].x, chemin[j].y - chemin[j - 1].y) / ech;
    var cercles = [1 / 3, 2 / 3, 1].map(function (f) { return '<circle cx="' + c + '" cy="' + c + '" r="' + (R * f).toFixed(1) + '" fill="none" stroke="#33404B" stroke-dasharray="2 5"/><text x="' + (c + 5) + '" y="' + (c - R * f + 12).toFixed(1) + '" fill="#8593A0" font-size="9.5">' + Math.round(P.rayon * f) + ' km</text>'; }).join('');
    return '<div class="plan-boite"><div><h3>Ton filon du jour</h3><p>' + l.length + ' entreprise' + (l.length > 1 ? 's' : '') + ' autour de ' + echap(villeCoords.nom) + ', la plus loin à ' + Math.round(Math.max.apply(null, l.map(function (o) { return o._km; }))) + ' km. La veine les relie de proche en proche : si tu vas déposer ton CV sur place, c\'est l\'ordre le plus court, environ ' + Math.round(km) + ' km à vol d\'oiseau.</p></div>' +
      '<svg class="plan" viewBox="0 0 340 340" role="img" aria-label="Plan des pistes du jour"><defs><linearGradient id="g-plan" gradientUnits="userSpaceOnUse" x1="0" y1="340" x2="340" y2="0"><stop offset="0" stop-color="#FF9D1B"/><stop offset="1" stop-color="#FFE48A"/></linearGradient></defs>' + cercles +
      '<path d="M' + chemin.map(function (p) { return p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join(' L') + '" fill="none" stroke="url(#g-plan)" stroke-width="2.4" stroke-linejoin="miter"/>' +
      pts.map(function (p) { return '<path d="M' + p.x.toFixed(1) + ' ' + (p.y - 7).toFixed(1) + 'l7 7l-7 7l-7-7z" fill="' + minerai(p.o) + '" stroke="#0E1216" stroke-width="1.5"><title>' + echap(p.o.e) + '</title></path>'; }).join('') +
      '<circle cx="' + c + '" cy="' + c + '" r="5.5" fill="#F2F4EE" stroke="#FFC93C" stroke-width="2.5"/></svg></div>';
  }

  // Le diplôme choisi dans la liste officielle règle d'un coup la recherche (« Mon diplôme ») et le Pilote.
  function poserDiplome(f) {
    PIL.rncp = f[0]; PIL.romes = f[4]; PIL.formation = f[5] === 'le diplôme' ? 'le diplôme « ' + f[2] + ' »' : f[5] + ' ' + f[2]; PIL.domaine = '';
    if (f[3] >= 3 && f[3] <= 7) { P.niveau = f[3]; var pn = $('#p-niveau'); if (pn) pn.value = P.niveau; }
    P.domaine = 'diplome'; sauver(); sauverPilote(); majDiplome(); dessinerDomaines(); tirage = [];
  }
  function diplomeAccueil() {
    var champ = $('#q-diplome'), liste = $('#q-diplomes'), l = [];
    // Le trou de la phrase s'élargit avec le nom du diplôme.
    function ajuster() { champ.style.width = champ.value ? 'min(' + Math.max(18, Math.min(58, champ.value.length * 1.02 + 1)) + 'ch,74vw)' : ''; }
    champ.value = PIL.rncp ? PIL.formation : ''; ajuster();
    chargerFormations().then(function (d) {
      function choisir(f) { poserDiplome(f); champ.value = PIL.formation; ajuster(); liste.hidden = true; champ.setAttribute('aria-expanded', 'false'); if (villeCoords) calculer(); }
      champ.addEventListener('input', function () {
        if (PIL.rncp) { PIL.rncp = ''; PIL.romes = ''; sauverPilote(); majDiplome(); dessinerDomaines(); tirage = []; if (villeCoords) calculer(); }
        l = chercherDiplomes(d, champ.value);
        liste.innerHTML = l.map(function (f, i) { return '<li role="option" data-i="' + i + '"><b>' + echap(f[1] || 'Diplôme') + '</b> ' + echap(f[2]) + (f[3] ? ' <small>niveau ' + f[3] + '</small>' : '') + '</li>'; }).join('');
        liste.hidden = !l.length; champ.setAttribute('aria-expanded', String(!!l.length));
        liste.querySelectorAll('li').forEach(function (li) { li.onmousedown = function (e) { e.preventDefault(); choisir(l[+li.dataset.i]); }; });
      });
      champ.addEventListener('keydown', function (e) { if (e.key === 'Enter' && l.length && !liste.hidden) { e.preventDefault(); choisir(l[0]); } else if (e.key === 'Escape') liste.hidden = true; });
      champ.addEventListener('blur', function () { setTimeout(function () { liste.hidden = true; champ.setAttribute('aria-expanded', 'false'); }, 150); });
    });
  }


  // ---------------------------------------------------------------- le Pilote : il postule à ta place, tu valides
  var tirage = [];
  function etapePilote(e) { PIL.etape = e; sauverPilote(); rendrePilote(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  function canal(o) {
    if (o.ap) return { cle: 'direct', ico: 'eclair', txt: 'Envoi direct par l\'API officielle de La bonne alternance' };
    if (o.m) return { cle: 'mail', ico: 'courrier', txt: 'E-mail à l\'adresse de contact publiée par l\'entreprise' };
    if (o.tl) return { cle: 'tel', ico: 'telephone', txt: 'À appeler au ' + o.tl + ' : Filon te donne quoi dire' };
    return { cle: 'formulaire', ico: 'formulaire', txt: 'Sur le site de l\'entreprise : Filon ouvre la page et copie ta lettre' };
  }
  // Ce que l'étudiant dit au téléphone : court, poli, une question à la fin. Pour les artisans, c'est souvent le seul canal qui marche.
  function appel(o) {
    var dip = PIL.formation || 'un diplôme en alternance', quoi = P.mode === 's' ? 'un stage' : 'une alternance';
    return 'Bonjour, je m\'appelle ' + ((PIL.prenom + ' ' + PIL.nom).trim() || '[prénom nom]') + '. Je prépare ' + dip + (PIL.ecole ? ' à ' + PIL.ecole : '') + ' et je cherche ' + quoi + (PIL.debut ? ' ' + aPartir(PIL.debut) : '') + '.' +
      '\n\nEst-ce que vous prenez des ' + (P.mode === 's' ? 'stagiaires' : 'apprentis') + ' ? À qui puis-je envoyer mon CV, ou quand puis-je passer vous voir ?' +
      '\n\nSi la personne n\'est pas là : « À quel moment puis-je rappeler ? » Note le nom et l\'heure, puis dis à Filon ce qui s\'est passé.';
  }
  function lettre(o) { return PLUME[modeleDe(o)](o); }
  // Le domaine du Pilote : celui que l'étudiant a choisi, sinon celui que dit sa formation (« BUT Réseaux et Télécoms » → informatique), sinon celui de « Chercher ».
  function domaineDeFormation(f) {
    var t = sansAcc(f || '');
    if (!t) return '';
    var d = DOMAINES.filter(function (x) { return x[2].some(function (m) { return t.indexOf(m) >= 0; }); })[0];
    return d ? d[0] : '';
  }
  // Le diplôme officiel (RNCP, France compétences) : ses codes métier ROME, collés par 5 caractères, comme « r » dans les pistes.
  function codesDe(str) { var e = {}; for (var i = 0; i + 5 <= (str || '').length; i += 5) e[str.substr(i, 5)] = 1; return e; }
  function aCode(o, ens) { var r = o.r || ''; for (var i = 0; i + 5 <= r.length; i += 5) if (ens[r.substr(i, 5)]) return true; return false; }
  function majDiplome() { setDiplome = PIL.romes ? codesDe(PIL.romes) : null; if (!setDiplome && P.domaine === 'diplome') { P.domaine = 'tous'; sauver(); } }
  function domaineDeCodes(str) {
    var mieux = '', n = 0;
    (INDEX.domaines || []).forEach(function (d) {
      var k = 0; for (var i = 0; i + 5 <= (str || '').length; i += 5) { var c = str.substr(i, 5); if (d.rome.some(function (p) { return c.indexOf(p) === 0; })) k++; }
      if (k > n) { n = k; mieux = d.id; }
    });
    return mieux;
  }
  function chargerFormations() {
    if (!FORMATIONS) FORMATIONS = fetch('donnees/formations.json?v=' + (INDEX.version || '')).then(function (r) { return r.json(); }).then(function (d) {
      d.f.forEach(function (f) { f._s = sansAcc(f[1] + ' ' + f[2]); }); return d;
    }).catch(function () { FORMATIONS = null; return { f: [], romes: {} }; });
    return FORMATIONS;
  }
  function chercherDiplomes(d, saisie) {
    var mots = sansAcc(saisie).split(/[^a-z0-9&]+/).filter(function (m) { return m.length > 1 && !/^(un|une|le|la|les|de|du|des|en|et)$/.test(m); });
    if (!mots.length) return [];
    var l = []; for (var i = 0; i < d.f.length && l.length < 8; i++) if (mots.every(function (m) { return d.f[i]._s.indexOf(m) >= 0; })) l.push(d.f[i]);
    return l;
  }
  function metiersDuDiplome(d) {
    if (!PIL.romes) return 'Choisis ton diplôme dans la liste officielle : le Pilote visera d\'abord les entreprises qui recrutent sur les métiers de ce diplôme.';
    var noms = Object.keys(codesDe(PIL.romes)).map(function (c) { return d.romes[c] || c; });
    return '<b>Métiers officiels de ce diplôme :</b> ' + noms.map(echap).join(' · ') + '. <span style="opacity:.7">Source : France compétences (RNCP).</span>';
  }
  function domainePilote() { return PIL.domaine || (PIL.romes && domaineDeCodes(PIL.romes)) || domaineDeFormation(PIL.formation) || P.domaine || 'tous'; }
  function nomDomaine(id) { return id === 'diplome' ? 'Mon diplôme' : (DOMAINES.filter(function (d) { return d[0] === id; })[0] || DOMAINES[0])[1]; }
  function faireTirage() {
    var dejaVu = lire('suivi', {}), dom = domainePilote(), ens = PIL.romes && !PIL.domaine ? codesDe(PIL.romes) : null;
    if (dom === 'diplome') dom = 'tous';
    var c = tous.filter(function (o) {
      o._km = distance(villeCoords.lat, villeCoords.lon, o.la, o.lo);
      if (!(o._km <= P.rayon) || dejaVu[o.id] || (!PIL.ecoles && estEcole(o)) || !(o.k === 'r' || (o.c || 'a') === P.mode)) return false;
      // Palier 1 : la piste porte un code métier du diplôme de l'étudiant. Palier 2 et 3 : le domaine (activité, puis codes).
      o._d = ens && aCode(o, ens) ? 1 : 0;
      return o._d ? correspond(o, 'tous') : correspond(o, dom);
    });
    // D'abord les pistes dont le titre ou l'activité est dans le domaine (« Programmation informatique »), puis celles qui n'y
    // entrent que par leurs codes métier (une imprimerie qui recrute aussi un informaticien) ; dans chaque groupe, l'indice Filon.
    var motsDom = (DOMAINES.filter(function (d) { return d[0] === dom; })[0] || DOMAINES[0])[2];
    c.forEach(function (o) { o._i = indice(o); var t = sansAcc((o.t || '') + ' ' + (o.n || '')); o._f = motsDom.some(function (m) { return t.indexOf(m) >= 0; }) ? 1 : 0; });
    c.sort(function (a, b) { return (b._d - a._d) || (b._f - a._f) || (b._i - a._i); });
    var vusEnt = {}; tirage = [];
    for (var i = 0; i < c.length && tirage.length < PIL.n; i++) { var k = sansAcc(String(c[i].e || '').split(' - ')[0]).trim(); if (vusEnt[k]) continue; vusEnt[k] = 1; tirage.push({ o: c[i], coche: true }); }
  }
  function libelleCible() {
    if (PIL.romes) return 'Ceux de mon diplôme, puis le domaine « ' + nomDomaine(domaineDeCodes(PIL.romes) || P.domaine) + ' » pour compléter';
    var df = domaineDeFormation(PIL.formation);
    return df ? 'Ceux de ma formation : ' + nomDomaine(df) : 'Ceux choisis dans « Explorer » : ' + nomDomaine(P.domaine === 'diplome' ? 'tous' : P.domaine);
  }
  function rendrePilote() {
    $$('#pilote-etapes li').forEach(function (li) { var e = +li.dataset.e; li.classList.toggle('actif', e === PIL.etape); li.classList.toggle('fait', e < PIL.etape); });
    var z = $('#pilote');
    if (PIL.etape === 1) {
      var cv = lire('cv', null);
      var champs = function (l) { return l.map(function (f) { var ac = { prenom: 'given-name', nom: 'family-name', email: 'email', tel: 'tel' }[f[0]] || 'off'; return '<label' + (f[3] ? ' class="large"' : '') + '>' + f[1] + '<input data-p="' + f[0] + '" type="' + (f[2] || 'text') + '" autocomplete="' + ac + '" aria-label="' + echap(f[1]) + '" value="' + echap(PIL[f[0]]) + '"></label>'; }).join(''); };
      z.innerHTML = '<div class="panneau"><div class="formulaire">' +
        champs([['prenom', 'Prénom'], ['nom', 'Nom'], ['email', 'E-mail', 'email'], ['tel', 'Téléphone', 'tel']]) +
        '<div class="large diplome"><label>Ton diplôme (tape quelques lettres, puis choisis dans la liste officielle)<input data-p="formation" id="p-formation" type="text" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="p-diplomes" aria-label="Ton diplôme" placeholder="ex. : BUT réseaux, CAP pâtissier, BTS MCO…" value="' + echap(PIL.formation) + '"></label>' +
        '<ul id="p-diplomes" class="suggestions" role="listbox" aria-label="Diplômes officiels" hidden></ul><p id="p-metiers" class="petit metiers-diplome"></p></div>' +
        '<label class="large">Les métiers visés (le Pilote ne postule que là)<select data-p="domaine" aria-label="Les métiers visés"><option value="">' + echap(libelleCible()) + '</option>' +
          DOMAINES.slice(1).map(function (d) { return '<option value="' + d[0] + '">' + echap(d[1]) + '</option>'; }).join('') + '<option value="tous">Tous les métiers (déconseillé)</option></select></label>' +
        champs([['ecole', 'École ou CFA'], ['debut', 'Début souhaité (ex. : septembre 2027)'], ['rythme', 'Rythme (ex. : 3 semaines en entreprise, 1 semaine à l\'école)', '', 1]]) +
        '<label class="large">Ce que tu veux que chaque entreprise sache (2 ou 3 phrases, le Pilote l\'ajoute à chaque lettre)<textarea data-p="message" rows="3" aria-label="Ce que tu veux que chaque entreprise sache">' + echap(PIL.message) + '</textarea></label>' +
        '<label class="large depot' + (cv ? ' ok' : '') + '" for="cv">' + ico('cv') + '<span><b>' + (cv ? echap(cv.nom) : 'Dépose ton CV (PDF)') + '</b><br><span class="petit">' + (cv ? 'Prêt à être joint à chaque candidature.' : 'Il reste dans ce navigateur : Filon ne l\'envoie nulle part.') + '</span></span></label><input id="cv" type="file" accept="application/pdf" hidden>' +
        '<label>Candidatures par jour<select data-p="n"><option>5</option><option>10</option><option>15</option></select></label>' +
        '<label>Les offres publiées par une école<select data-p="ecoles"><option value="">Ne pas y postuler</option><option value="1">Y postuler aussi</option></select></label></div>' +
        '<div class="regles-pilote"><div><b>Tu gardes la main</b>Rien ne part sans ta validation du tirage du jour.</div><div><b>Jamais deux fois</b>Une entreprise ne reçoit qu\'une candidature de toi, et une relance à 7 jours.</div><div><b>Le bon canal</b>Envoi direct officiel quand il existe, sinon l\'adresse publiée par l\'entreprise, sinon sa page.</div></div>' +
        '<div class="actions"><button class="bouton or" id="p-suivant">' + ico('pilote') + 'Préparer mon tirage du jour</button></div></div>';
      z.querySelector('[data-p=n]').value = String(PIL.n); z.querySelector('[data-p=ecoles]').value = PIL.ecoles ? '1' : ''; z.querySelector('[data-p=domaine]').value = PIL.domaine || '';
      z.querySelectorAll('[data-p]').forEach(function (i) { i.addEventListener('input', function () { PIL[i.dataset.p] = i.dataset.p === 'n' ? +i.value : i.dataset.p === 'ecoles' ? !!i.value : i.value; sauverPilote();
        }); });
      // Le diplôme : suggestions tirées du répertoire officiel ; tant que rien n'est choisi dans la liste, le texte libre sert quand même à la lettre.
      var champ = $('#p-formation'), liste = $('#p-diplomes');
      function poserCible() { z.querySelector('[data-p=domaine] option').textContent = libelleCible(); }
      function choisir(f) {
        poserDiplome(f);
        champ.value = PIL.formation; z.querySelector('[data-p=domaine]').value = ''; liste.hidden = true; champ.setAttribute('aria-expanded', 'false'); poserCible();
        var q = $('#q-diplome'); if (q) { q.value = PIL.formation; q.style.width = 'min(' + Math.max(18, Math.min(58, PIL.formation.length * 1.02 + 1)) + 'ch,74vw)'; }
        chargerFormations().then(function (d) { $('#p-metiers').innerHTML = metiersDuDiplome(d); });
      }
      chargerFormations().then(function (d) {
        $('#p-metiers').innerHTML = metiersDuDiplome(d);
        champ.addEventListener('input', function () {
          if (PIL.rncp) { PIL.rncp = ''; PIL.romes = ''; sauverPilote(); majDiplome(); dessinerDomaines(); tirage = []; $('#p-metiers').innerHTML = metiersDuDiplome(d); }
          poserCible();
          var l = chercherDiplomes(d, champ.value);
          liste.innerHTML = l.map(function (f, i) { return '<li role="option" data-i="' + i + '"><b>' + echap(f[1] || 'Diplôme') + '</b> ' + echap(f[2]) + (f[3] ? ' <small>niveau ' + f[3] + '</small>' : '') + '</li>'; }).join('');
          liste.hidden = !l.length; champ.setAttribute('aria-expanded', String(!!l.length));
          liste.querySelectorAll('li').forEach(function (li) { li.onmousedown = function (e) { e.preventDefault(); choisir(l[+li.dataset.i]); }; });
          champ.onkeydown = function (e) { if (e.key === 'Enter' && l.length && !liste.hidden) { e.preventDefault(); choisir(l[0]); } else if (e.key === 'Escape') { liste.hidden = true; } };
        });
        champ.addEventListener('blur', function () { setTimeout(function () { liste.hidden = true; champ.setAttribute('aria-expanded', 'false'); }, 150); });
      });
      $('#cv').onchange = function () {
        var f = this.files[0]; if (!f) return;
        var r = new FileReader(); r.onload = function () { try { ecrire('cv', { nom: f.name, taille: f.size, data: f.size < 2e6 ? r.result : null }); } catch (e) {} rendrePilote(); }; r.readAsDataURL(f);
      };
      $('#p-suivant').onclick = function () {
        if (!PIL.prenom || !PIL.nom || !PIL.email) { alert('Il faut au moins ton prénom, ton nom et ton e-mail : ils signent chaque candidature.'); return; }
        faireTirage(); etapePilote(2);
      };
    } else if (PIL.etape === 2) {
      if (!tirage.length) faireTirage();
      var parCanal = { direct: 0, mail: 0, tel: 0, formulaire: 0 };
      tirage.forEach(function (x) { if (x.coche) parCanal[canal(x.o).cle]++; });
      var n = tirage.filter(function (x) { return x.coche; }).length;
      z.innerHTML = (tirage.length ? '<p class="resume">Le Pilote a choisi les <b>' + tirage.length + ' meilleures pistes</b> autour de ' + echap(villeCoords.nom) + ' (' + P.rayon + ' km, ' + (P.mode === 's' ? 'stage' : 'alternance') + ', ' + (PIL.romes && !PIL.domaine ? 'les métiers de ton diplôme d\'abord, puis ' : '') + echap(nomDomaine(domainePilote()).toLowerCase()) + '), classées par indice Filon, une seule par entreprise. Décoche celles que tu ne veux pas.</p>' : '<div class="vide"><b>Aucune piste nouvelle</b>Élargis le rayon ou le domaine dans « Explorer ».</div>') +
        plan() + '<div class="tirage">' + tirage.map(function (x, i) {
          var o = x.o, c = canal(o);
          return '<div class="piste' + (x.coche ? ' coche' : '') + '"><input type="checkbox" data-i="' + i + '"' + (x.coche ? ' checked' : '') + ' aria-label="Garder cette piste"><div><h3>' + echap(o.k === 'r' ? 'Candidature spontanée chez ' + o.e : o.t) + '</h3><div class="meta">' + (o.k === 'r' ? (o.n ? '<span>' + echap(o.n) + '</span>' : '') : '<span><b>' + echap(o.e) + '</b></span>') + '<span>' + ico('lieu') + echap(o.v || '') + ' · ' + Math.round(o._km) + ' km</span></div>' +
            (o._d ? '<div class="raison fort">' + (o.k === 'r' ? 'Fort potentiel d\'embauche sur un métier de ton diplôme' : 'Offre dans un métier de ton diplôme') + '</div>' : o._f ? '<div class="raison">Son activité est dans ton domaine</div>' : '') +
            '<div class="canal' + (c.cle === 'direct' ? ' direct' : '') + '">' + ico(c.ico) + c.txt + '</div><details><summary>' + (c.cle === 'tel' ? 'Voir quoi dire au téléphone' : 'Voir la lettre') + '</summary><div class="texte-candidature">' + echap(c.cle === 'tel' ? appel(o) : lettre(o)) + '</div></details></div>' + cadran(o._i) + '</div>';
        }).join('') + '</div>' +
        (tirage.length ? '<div class="barre-envoi"><span><b>' + n + '</b> candidature' + (n > 1 ? 's' : '') + ' prête' + (n > 1 ? 's' : '') + ' · ' + parCanal.direct + ' en direct, ' + parCanal.mail + ' par e-mail, ' + (parCanal.tel ? parCanal.tel + ' à appeler, ' : '') + parCanal.formulaire + ' sur leur site</span><span class="actions" style="margin:0"><button class="bouton ligne" id="p-retour" style="border-color:currentColor;color:inherit">Modifier mon profil</button><button class="bouton or" id="p-envoyer">' + ico('suivi') + 'Mettre ces pistes dans mon carnet</button></span></div>' : '');
      z.querySelectorAll('input[type=checkbox]').forEach(function (c) { c.onchange = function () { tirage[+c.dataset.i].coche = c.checked; rendrePilote(); }; });
      var b = $('#p-retour'); if (b) b.onclick = function () { etapePilote(1); };
      b = $('#p-envoyer'); if (b) b.onclick = function () {
        var envoi = tirage.filter(function (x) { return x.coche; });
        // Une piste du Pilote n'envoie pas de « J'ai postulé » (question 9) ; ses retours suivants partent avec canal « pilote » (demande du Réseau du 26/11).
        envoi.forEach(function (x) { ajouterSuivi(x.o, 'a_envoyer', { origine: 'pilote', k: x.o.k, mode: P.mode }); });  // avis de l'Intendance du 26/11 : rien n'est envoyé, donc rien n'est « postulé »
        ecrire('dernier-envoi', { n: envoi.length, le: new Date().toISOString(), canaux: parCanal });
        tirage = []; etapePilote(3);
      };
    } else {
      var d = lire('dernier-envoi', { n: 0, canaux: {} });
      z.innerHTML = '<div class="panneau envoye"><div class="gros">' + d.n + '</div><h2>piste' + (d.n > 1 ? 's' : '') + ' dans ton carnet</h2><p class="petit">Rien n\'est parti : ouvre chaque piste, envoie ta candidature par le canal indiqué, puis clique « J\'ai postulé ». Filon te rappellera de relancer à 7 jours.</p>' +
        '<div class="demo"><b>Mode démonstration.</b> Rien n\'est encore réellement envoyé aux entreprises. Bientôt, les candidatures directes partiront par l\'API officielle de La bonne alternance (accès demandé), les autres par l\'adresse de recrutement publiée par l\'entreprise ou sur sa page, toujours après ta validation.</div>' +
        '<div class="actions" style="justify-content:center"><button class="bouton" id="p-suivi">Voir mes candidatures</button><button class="bouton or" id="p-nouveau">' + ico('pilote') + 'Préparer un nouveau tirage</button></div></div>';
      $('#p-suivi').onclick = function () { allerA('suivi'); };
      $('#p-nouveau').onclick = function () { faireTirage(); etapePilote(2); };
    }
  }

  // ---------------------------------------------------------------- navigation et événements
  function ouvrir(html) { $('#fenetre-corps').innerHTML = html; $('#fenetre').showModal(); }
  function allerA(v) {
    $$('[data-vue]').forEach(function (b) { b.classList.toggle('actif', b.dataset.vue === v); });
    ['offres', 'pilote', 'suivi', 'droits'].forEach(function (x) { $('#vue-' + x).hidden = x !== v; });
    if (v === 'pilote') rendrePilote();
    if (v === 'offres' && carte) setTimeout(function () { carte.resize(); }, 60);
    if (v === 'droits') rendreDroits();
    if (v === 'suivi') rendreSuivi();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  var minuteur = null;
  function chercher(defiler) {
    clearTimeout(minuteur);
    minuteur = setTimeout(function () {
      P.ville = $('#p-ville').value.trim() || 'Colmar'; P.rayon = +$('#p-rayon').value; P.mots = $('#p-mots').value.trim(); sauver();
      localiser().then(function () { return chargerDeps(depsAutour(villeCoords.lat, villeCoords.lon, P.rayon)); }).then(function () { calculer(); if (defiler) { mesurer('recherche'); $('#resultats').scrollIntoView({ behavior: 'smooth' }); } });
    }, defiler ? 0 : 350);
  }
  function dessinerDomaines() {
    var l = DOMAINES.slice(); if (setDiplome) l.splice(1, 0, ['diplome', 'Mon diplôme', []]);
    $('#domaines').innerHTML = l.map(function (d) { return '<button class="domaine' + (d[0] === 'diplome' ? ' diplome' : '') + '" role="radio" data-d="' + d[0] + '" style="--min:' + (MINERAIS[d[0]] || '#F2F4EE') + '" aria-checked="' + (P.domaine === d[0]) + '">' + d[1] + '</button>'; }).join('');
    $('#aide-diplome').textContent = setDiplome ? 'Ton diplôme règle la recherche. Tu peux aussi regarder un domaine entier :' : 'Pas encore de diplôme précis ? Choisis un domaine :';
    $$('.domaine').forEach(function (b) { b.onclick = function () { P.domaine = b.dataset.d; $$('.domaine').forEach(function (x) { x.setAttribute('aria-checked', x === b); }); sauver(); calculer(); }; });
  }
  function initialiser() {
    poserIcones(); strates();
    $('#p-ville').value = P.ville; $('#p-rayon').value = P.rayon; $('#p-mots').value = P.mots; $('#tri').value = P.tri; $('#p-niveau').value = P.niveau; $('#p-age').value = P.age;
    $$('[data-vue]').forEach(function (b) { b.addEventListener('click', function (e) { e.preventDefault(); allerA(b.dataset.vue); }); });
    majDiplome(); dessinerDomaines(); diplomeAccueil();
    $$('[data-filtre]').forEach(function (b) { b.setAttribute('aria-pressed', !!P.filtres[b.dataset.filtre]); b.onclick = function () { P.filtres[b.dataset.filtre] = !P.filtres[b.dataset.filtre]; b.setAttribute('aria-pressed', P.filtres[b.dataset.filtre]); sauver(); calculer(); }; });
    $$('.onglets-resultats button').forEach(function (b) { b.onclick = function () { genre = b.dataset.genre; $$('.onglets-resultats button').forEach(function (x) { x.classList.toggle('actif', x === b); }); calculer(); }; });
    $('#tri').onchange = function () { P.tri = this.value; sauver(); calculer(); };
    $('#b-carte').onclick = function () { var d = $('.disposition'), on = !d.classList.contains('voir-carte'); d.classList.toggle('voir-carte', on); this.setAttribute('aria-pressed', on); if (on && carte) setTimeout(function () { carte.resize(); recentrer(); }, 60); };
    $('#b-3d').setAttribute('aria-pressed', !!P.relief);
    $('#b-3d').onclick = function () { P.relief = !P.relief; sauver(); this.setAttribute('aria-pressed', P.relief); if (carte) carte.easeTo({ pitch: P.relief ? 52 : 0, bearing: P.relief ? -14 : 0, duration: 800 }); };
    $('#b-recentrer').onclick = recentrer;
    function poserMode() {
      $$('[data-mode]').forEach(function (b) { b.setAttribute('aria-checked', b.dataset.mode === P.mode); });
      $('#mot-mode').textContent = P.mode === 's' ? 'stage' : 'alternance';
      document.title = 'Filon — trouve ton ' + (P.mode === 's' ? 'stage' : 'alternance') + ', sache qui répond';
    }
    $$('[data-mode]').forEach(function (b) { b.onclick = function () { P.mode = b.dataset.mode; sauver(); poserMode(); tirage = []; calculer(); }; });
    poserMode();
    ['#p-ville', '#p-rayon', '#p-mots'].forEach(function (s) { $(s).addEventListener('input', function () { chercher(false); }); });
    $('#b-chercher').onclick = function () { chercher(true); };
    $('#p-age').oninput = function () { P.age = +this.value; sauver(); rendreDroits(); };
    $('#p-niveau').onchange = function () { P.niveau = +this.value; sauver(); rendreDroits(); };
    $$('#p-debut button').forEach(function (b) { b.onclick = function () { P.debut = b.dataset.v; sauver(); rendreDroits(); }; });
    $$('#p-annee button').forEach(function (b) { b.classList.toggle('actif', +b.dataset.v === P.annee); b.onclick = function () { P.annee = +b.dataset.v; $$('#p-annee button').forEach(function (x) { x.classList.toggle('actif', x === b); }); sauver(); rendreDroits(); }; });
  }

  fetch('donnees/index.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
    INDEX = d;
    $('#stat-offres').textContent = nombre(d.stats.offres_actives);
    $('#stat-recruteurs').textContent = nombre(d.stats.recruteurs);
    $('#stat-signalements').textContent = nombre(d.stats.signalements + lire('signalements', []).length);
    var min = Math.max(0, Math.round((Date.now() - new Date(d.stats.maj)) / 6e4));
    $('#stat-maj').textContent = 'Base mise à jour ' + (min < 1 ? 'à l\'instant' : min < 60 ? 'il y a ' + min + ' min' : 'le ' + new Date(d.stats.maj).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }));
    $('#stat-contacts').textContent = nombre(d.stats.joignables); $('#stat-contacts').parentNode.hidden = !d.stats.joignables;
    initialiser(); rendreSuivi(); rendreReseau(); mesurer('visite');
    // Les taux de réponse calculés par le serveur (seulement ceux qui ont atteint leur seuil). Sans réponse : comme sans serveur.
    var taux = SERVEUR ? fetch(SERVEUR + '/taux').then(function (r) { return r.json(); }).then(function (t) { if (t && t.entreprises) { SRV = t; $('#stat-signalements').textContent = nombre(t.retours_total); rendreReseau(); } }).catch(function () {}) : Promise.resolve();
    return taux.then(localiser).then(function () { return Promise.all([chargerDeps(depsAutour(villeCoords.lat, villeCoords.lon, P.rayon)), creerCarte()]); }).then(calculer);
  }).catch(function (e) { $('#resume').textContent = 'Impossible de lire les données : lance « collecte.py exporter ». (' + e + ')'; });
})();
