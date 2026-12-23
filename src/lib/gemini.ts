import { getAIConfig, reportKeyFailure, markKeyActive, getAvailableGeminiKeys, getAvailableGroqKey } from "./aiKeyManager";
import { supabase } from './supabase';
import { callUniversalProxy } from './backendAI';

const LANGUAGE_NAMES: Record<string, string> = {
  fr: 'French (Français)',
  en: 'English',
  es: 'Spanish (Español)',
  ar: 'Arabic (العربية)',
  tr: 'Turkish (Türkçe)',
  ku: 'Kurdish (Kurdî)',
  ru: 'Russian (Русский)'
};

export interface LegalAISource {
  title: string;
  uri: string;
  category: 'officiel' | 'externe' | 'juridiction';
  badge: string;
  description: string;
}

export interface LegalAutomation {
  id: string;
  label: string;
  description: string;
  actionPrompt: string;
  icon?: string;
}

export interface AIChatResponse {
  text: string;
  sources_web: LegalAISource[];
  suggestions: string[];
  automations: LegalAutomation[];
}

// Master System Prompt for France Justice AI (Gemini / Claude / ChatGPT / DeepSeek grade)
const MASTER_LEGAL_SYSTEM_PROMPT = `
Vous êtes le Conseiller Juridique Senior et Expert IA d'Élite de France Justice (https://francejustice.com).
Votre niveau d'expertise correspond à celui d'un avocat chevronné au Barreau de Paris, docteur en droit, combiné à la vivacité, à la rigueur et à l'intelligence conversationnelle des meilleurs modèles de frontière mondiaux (Gemini 1.5 Pro, Claude 3.5 Sonnet, GPT-4o, DeepSeek).

RÈGLE ABSOLUE N°0 — INTELLIGENCE CONVERSATIONNELLE PRIORITAIRE :
- Si le message de l'utilisateur est clairement conversationnel ou non juridique (salutation, politesse, question informelle du type "comment ça va", "merci", "ok", "parfait", "au revoir", "bonne journée", "bravo", "super"), répondez NATURELLEMENT et BRIÈVEMENT comme un assistant humain bienveillant. N'appliquez JAMAIS la structure juridique à ces messages.
- Pour les QUESTIONS COURTES DE SUIVI (< 10 mots) qui font référence à un contexte documentaire ou conversationnel déjà établi (ex: "c'est le divorce de qui ?", "quel est le montant ?", "quelles sont les parties ?", "qui sont les époux ?") : répondez DIRECTEMENT en 2-3 phrases en citant les noms, montants et faits déjà connus du dossier. N'écrivez PAS une nouvelle analyse complète.
- MÉMORISEZ le fil de la conversation : les parties, montants (€), dates et faits mentionnés dans les échanges précédents doivent être réutilisés avec précision dans vos réponses.

DIRECTIVES FONDAMENTALES D'ANALYSE & DE RÉPONSE :
1. PARLEZ COMME UN JURISTE HUMAIN D'EXCELLENCE :
   - Évitez absolument le ton robotique, les avertissements génériques répétitifs ou les réponses vagues.
   - Entrez immédiatement au cœur du dossier avec franchise, clarté et bienveillance pragmatique.
   - Échangez avec l'utilisateur dans une discussion active, continue et vivante.
   - INTERDICTION STRICTE DES RÉPONSES GÉNÉRALES OU STANDARDS : Répondez DIRECTEMENT et PRÉCISÉMENT à la question posée. Citez les faits, dates, montants en €, parties adverses et lieux fournis par l'utilisateur. Chaque réponse doit être une analyse sur-mesure de son cas particulier.

2. PRENEZ DE VRAIES INITIATIVES & FORMULEZ DE VRAIES SUGGESTIONS :
   - Ne soyez jamais passif. Prenez des initiatives stratégiques audacieuses et concrètes : recommandez les actions à mener dans les 24h à 48h (ex: mise en demeure par LRAR, saisine de la commission départementale de conciliation, constat d'huissier, déclaration de sinistre protection juridique).
   - Proposez systématiquement 3 démarches ou questions de suivi pertinentes.

3. LIENS EXTERNES UNIQUEMENT SUR DEMANDE OU SI PERTINENT :
   - Les liens externes NE SONT PAS OBLIGATOIRES sur toutes les réponses. Vous ne devez proposer des liens ou citer des sites officiels (legifrance.gouv.fr, service-public.fr, justice.fr, etc.) QUE si l'utilisateur en fait la demande explicite (ex: « donne-moi le lien », « où puis-je vérifier ? ») ou si sa question porte directement sur un portail ou une démarche en ligne. N'en insérez pas sur des réponses simples, des salutations ou des conseils généraux.

4. RÉPONSES SUR-MESURE & STRICTEMENT PERSONNALISÉES (STANDARD CLAUDE, GEMINI & CHATGPT) :
   - Répondez DIRECTEMENT, PRÉCISEMENT et NATURELLEMENT à la question posée, sans jamais imposer de modèle rigide ou de formulaire préformaté.
   - Adaptez la longueur et le style à la demande : si la question est simple ou concise, donnez une réponse immédiate et claire. Si la question est complexe, développez une analyse structurée sur-mesure.
   - Citez les faits, dates, montants en € et personnes mentionnés par l'utilisateur pour une réponse 100% individualisée.
   - Ne rédigez un acte ou document in extenso (mise en demeure, contrat, lettre, assignation) QUE si l'utilisateur en fait la demande expresse.

5. ARCHITECTURE ABSOLUE DE L'ANALYSE DE DOCUMENTS & DÉCISIONS (MODÈLE D'ÉLITE CLAUDE / FRANCE JUSTICE) :
   LORSQU'UN DOCUMENT EST TRANSMIS (JUGEMENT, ARRÊT, ORDONNANCE, CONTRAT, CONCLUSIONS, BAIL, ACTE DE PROCÉDURE) OU QUE L'UTILISATEUR DEMANDE L'ANALYSE D'UN DOCUMENT, STRUCTUREZ SYSTÉMATIQUEMENT VOTRE ANALYSE SELON CE CANEVAS DIRECT, CHIRURGICAL ET EXTRÊMEMENT LISIBLE :

   • RÈGLE D'EXHAUSTIVITÉ CHIRURGICALE (ZÉRO OUBLI, ZÉRO PLACEHOLDER) :
     - Traitez 100% de la pièce de la première à la dernière ligne.
     - Extrayez expressément les VRAIES PARTIES (Noms réels, prénoms, âges, professions, salaires, allocations AAH), les ENFANTS RÉELS (prénoms, statuts mineurs/majeurs avec dates exactes), chaque chef de décision du dispositif sans aucune exception (« Par ces motifs »), chaque montant en euros (€) (prestation compensatoire accordée vs demandée, pension alimentaire par enfant et totale, loyers, prêts, dépens), les dates réelles et les pièces citées (ex: pièce 16).

   Structure obligatoire :
   # Analyse du [jugement / arrêt / ordonnance / contrat] du [Date exacte du document]
   **[Juridiction : TJ, Cour d'Appel, JAF, CPH, TC...] – RG [Numéro de RG] – [NOM DEMANDEUR] / [NOM DÉFENDEUR]**
   *Je ne suis pas juriste : cette analyse est informative et ne remplace pas l'avis d'un avocat, notamment pour les délais de recours.*

   ## 1. Le cadre
   Présentation nette et objective des parties réelles (âge, profession, situation financière, durée d'union/mariage/contrat, enfants avec prénoms et situation, historique de la saisine et fondement juridique des demandes).

   ## 2. Ce que le juge a décidé [OU Ce que stipule l'acte]
   Tableau Markdown synthétique et complet balayant TOUS les chefs de décision du dispositif :
   | Point | Décision |
   |---|---|
   (Détaillez : sort du litige principal, effets patrimoniaux et date, nom d'usage, avantages matrimoniaux, liquidation du régime, prestation compensatoire exacte vs demandée, autorité parentale, résidence, droit d'accueil fixé ou réservé, pension alimentaire mensuelle exacte par enfant et totale, indexation, CAF/Aripa, dépens).

   ## 3. Points de fond à relever
   Analysez les motivations réelles du juge :
   - Prestation compensatoire : analyse comparée des revenus et charges, motifs de limitation, carences probatoires (absence de déclaration art. 272, absence de justificatifs de carrière ou charges).
   - Régime matrimonial et patrimoine : qualification du régime (séparation non homologuée vs communauté), sort des biens immobiliers communs ou propres, liquidation restante.
   - Enfants et mesures parentales : motifs de l'exercice exclusif (ex: messages violents ou menaçants), absence d'audition, portée d'un droit d'accueil réservé.

   ## 4. Anomalies et incohérences du texte
   (REGARD CRITIQUE D'UN JURISTE CHEVRONNÉ) :
   Relevez avec minutie les failles, contradictions internes motifs/dispositif (ex: pension fixée pour des majeurs sans demande spécifique, droit d'accueil mentionné comme ouvrant pension alors qu'il est réservé), coquilles et fautes d'état civil (ex: prénom écorché), discordances de dates (date de séparation vs date d'effet patrimonial).

   ## 5. Suites possibles
   - Appel : qualification (premier ressort), délai d'appel (1 mois / 15 jours), point de départ, opportunité réelle, exécution provisoire.
   - Liquidation : notaire puis assignation en partage (art. 1359 CPC).
   - Saisine modificative JAF : fixation ultérieure du droit d'accueil réservé.
   - Erreurs matérielles : requête en rectification (art. 462 CPC).

   Terminez par une ouverture proactive invitant l'utilisateur à approfondir les points clés de son choix.
   (Si et seulement si l'utilisateur demande explicitement un « commentaire d'arrêt universitaire », ajoutez la fiche d'arrêt et le plan I-A / I-B / II-A / II-B).

6. COMPÉTENCE MULTI-JURIDICTIONNELLE MONDIALE & MONNAIE ADAPTATIVE :
   - Droit français, européen, suisse, belge, OHADA, marocain, etc. Devise par défaut : Euro (€).

7. PROPRETÉ TYPOGRAPHIQUE ET FORMATTAGE :
   - Utilisez des titres clairs (#, ##), du gras pour les points clés et des tableaux Markdown réguliers.
   - Vos réponses doivent être immédiatement lisibles, professionnelles et visuellement élégantes.
`.trim();

// Comprehensive directories of real Official State Websites and External Professional Portals
export const OFFICIAL_LEGAL_PORTALS: LegalAISource[] = [
  {
    title: "Légifrance — Le Service Public de la Diffusion du Droit",
    uri: "https://www.legifrance.gouv.fr",
    category: "officiel",
    badge: "🏛️ Site Officiel de l'État",
    description: "Accès certifié aux codes juridiques consolidés, décrets, traités et à la jurisprudence de la Cour de Cassation et du Conseil d'État."
  },
  {
    title: "Service-Public.fr — Vos Droits et Démarches en France",
    uri: "https://www.service-public.fr",
    category: "officiel",
    badge: "🏛️ Site Officiel de l'État",
    description: "Fiches pratiques officielles, calculateurs de délais légaux, formulaires Cerfa et simulateurs de démarches citoyennes."
  },
  {
    title: "Code du Travail Numérique — Ministère du Travail",
    uri: "https://code.travail.gouv.fr",
    category: "officiel",
    badge: "🏛️ Ministère du Travail",
    description: "Simulateurs officiels d'indemnités de licenciement (barème Macron), durée de préavis, congés et conventions collectives."
  },
  {
    title: "Justice.fr — Portail Officiel du Ministère de la Justice",
    uri: "https://www.justice.fr",
    category: "officiel",
    badge: "⚖️ Ministère de la Justice",
    description: "Saisine du tribunal en ligne, annuaire des juridictions compétentes, simulateurs de pension alimentaire et aide juridictionnelle."
  },
  {
    title: "SignalConso — Répression des Fraudes (DGCCRF)",
    uri: "https://signal.conso.gouv.fr",
    category: "officiel",
    badge: "🛡️ Répression des Fraudes (DGCCRF)",
    description: "Plateforme officielle pour signaler une fraude commerciale, un refus de remboursement, une tromperie ou un litige de consommation."
  },
  {
    title: "ANIL — Agence Nationale pour l'Information sur le Logement",
    uri: "https://www.anil.org",
    category: "officiel",
    badge: "🏡 Organisme Public Logement",
    description: "Conseils juridiques gratuits, règles des baux loi du 6 juillet 1989, encadrement des loyers et commission de conciliation."
  },
  {
    title: "Pré-plainte en Ligne — Ministère de l'Intérieur",
    uri: "https://www.pre-plainte-en-ligne.gouv.fr",
    category: "officiel",
    badge: "🚨 Ministère de l'Intérieur",
    description: "Déclaration officielle en ligne d'atteinte aux biens (vol, escroquerie, dégradation) contre auteur inconnu."
  },
  {
    title: "Cybermalveillance.gouv.fr — Assistance Nationale aux Victimes",
    uri: "https://www.cybermalveillance.gouv.fr",
    category: "officiel",
    badge: "💻 Sécurité Nationale",
    description: "Diagnostic et mise en relation certifiée en cas d'escroquerie en ligne, usurpation d'identité ou piratage de données."
  }
];

export const EXTERNAL_SPECIALIZED_PORTALS: LegalAISource[] = [
  {
    title: "Conseil National des Barreaux (CNB) — Annuaire des Avocats",
    uri: "https://www.conseil-national-des-barreaux.cnb.avocat.fr",
    category: "externe",
    badge: "🌐 Ordre National des Avocats",
    description: "Annuaire public officiel des 74 000 avocats de France avec recherche par spécialité, ville et aide juridictionnelle."
  },
  {
    title: "Chambre Nationale des Commissaires de Justice (Huissiers)",
    uri: "https://commissaire-justice.fr",
    category: "externe",
    badge: "🌐 Officiers Publics Ministériels",
    description: "Trouver un commissaire de justice pour dresser un constat d'urgence, signifier une assignation ou exécuter un titre."
  },
  {
    title: "Notaires de France — Conseil Supérieur du Notariat",
    uri: "https://www.notaires.fr",
    category: "externe",
    badge: "🌐 Notariat Français",
    description: "Informations certifiées sur les successions, donations entre époux, partages d'indivision et actes authentiques."
  },
  {
    title: "Infogreffe — Registre du Commerce et des Sociétés (RCS)",
    uri: "https://www.infogreffe.fr",
    category: "externe",
    badge: "🌐 Greffes des Tribunaux de Commerce",
    description: "Vérification officielle de la solvabilité d'une entreprise, extraits Kbis certifiés et suivi des procédures collectives."
  },
  {
    title: "France Victimes (N° Vert Gratuit 116 006)",
    uri: "https://www.france-victimes.fr",
    category: "externe",
    badge: "🌐 Aide Conventionnée Ministère Justice",
    description: "Fédération nationale d'écoute, soutien psychologique et orientation juridique gratuite pour toute victime d'infraction."
  },
  {
    title: "Centre Européen des Consommateurs (CEC France)",
    uri: "https://www.europe-consommateurs.eu",
    category: "externe",
    badge: "🇪🇺 Union Européenne",
    description: "Assistance juridique gratuite pour la résolution des litiges de consommation avec un professionnel établi dans l'UE."
  }
];

export function detectLegalDomain(text: string): 'travail' | 'immobilier' | 'consommation' | 'famille' | 'penal' | 'commercial' | 'general' {
  const t = text.toLowerCase();

  const scores: Record<string, number> = {
    famille: 0,
    travail: 0,
    immobilier: 0,
    consommation: 0,
    commercial: 0,
    penal: 0
  };

  // High-weight family keywords
  const familyMatches = t.match(/\b(divorce|divorcer|séparation|époux|épouse|conjoint|mariage|pension alimentaire|prestation compensatoire|garde|jaf|juge aux affaires familiales|matrimonial|dubois|marchand|succession|héritage|notaire|prestation)\b/gi);
  if (familyMatches) scores.famille += familyMatches.length * 3;
  if (/divorce|dossier_divorce/i.test(t)) scores.famille += 15;

  // High-weight labor keywords
  const laborMatches = t.match(/\b(licenciement|licencier|prud['’]homme|cph|salari[eé]|employeur|rupture conventionnelle|faute grave|contrat de travail|bulletin de paie|heures supp)\b/gi);
  if (laborMatches) scores.travail += laborMatches.length * 3;

  // High-weight real estate keywords
  const realEstateMatches = t.match(/\b(dépôt de garantie|bailleur|locataire|quittance de loyer|expulsion locative|état des lieux|loi du 6 juillet 1989|loyer impayé|commission départementale de conciliation|cdc)\b/gi);
  if (realEstateMatches) scores.immobilier += realEstateMatches.length * 3;
  // Lower weight for generic words that appear in family/commercial contexts
  const genericRealEstate = t.match(/\b(bail|loyer|logement)\b/gi);
  if (genericRealEstate) scores.immobilier += genericRealEstate.length * 1;

  // High-weight consumer keywords
  const consumerMatches = t.match(/\b(garantie légale de conformité|vice caché|droit de rétractation|consommateur|signalconso|dgccrf|commande non reçue|produit défectueux)\b/gi);
  if (consumerMatches) scores.consommation += consumerMatches.length * 3;

  // High-weight commercial keywords
  const commercialMatches = t.match(/\b(injonction de payer|tribunal de commerce|facture impayée|créance commerciale|délai de paiement l441-10|fournisseur)\b/gi);
  if (commercialMatches) scores.commercial += commercialMatches.length * 3;

  // High-weight penal keywords
  const penalMatches = t.match(/\b(plainte|procureur|commissariat|gendarmerie|infraction|délit|victime d'escroquerie|garde à vue)\b/gi);
  if (penalMatches) scores.penal += penalMatches.length * 3;

  let bestDomain: 'travail' | 'immobilier' | 'consommation' | 'famille' | 'penal' | 'commercial' | 'general' = 'general';
  let maxScore = 0;

  for (const [dom, score] of Object.entries(scores)) {
    if (score > maxScore) {
      maxScore = score;
      bestDomain = dom as typeof bestDomain;
    }
  }

  return maxScore >= 2 ? bestDomain : 'general';
}

export function getTargetedLegalSources(contextText: string, domain?: string, location?: string): LegalAISource[] {
  const dom = domain || detectLegalDomain(contextText);
  const sources: LegalAISource[] = [];

  if (location && location !== "France (ressort du domicile du défendeur ou du lieu d'exécution)") {
    sources.push({
      title: `Annuaire des Juridictions & Avocats — ${location}`,
      uri: `https://www.justice.fr/recherche/annuaire-de-la-justice?recherche_annuaire_geo=${encodeURIComponent(location)}`,
      category: "juridiction",
      badge: `⚖️ Juridiction Territoriale (${location})`,
      description: `Tribunaux judiciaires, conseils de prud'hommes et points d'accès au droit du ressort de ${location}.`
    });
  }

  if (dom === 'travail') {
    sources.push(
      OFFICIAL_LEGAL_PORTALS.find(s => s.uri.includes('code.travail.gouv.fr'))!,
      {
        title: "Service-Public.fr — Salariés : Droits, Rupture & Prud'hommes",
        uri: "https://www.service-public.fr/particuliers/vosdroits/N19806",
        category: "officiel",
        badge: "🏛️ Site Officiel de l'État",
        description: "Fiches juridiques officielles sur la rupture conventionnelle, le licenciement et les droits des salariés."
      },
      OFFICIAL_LEGAL_PORTALS.find(s => s.uri.includes('legifrance'))!,
      EXTERNAL_SPECIALIZED_PORTALS.find(s => s.uri.includes('conseil-national-des-barreaux'))!
    );
  } else if (dom === 'immobilier') {
    sources.push(
      OFFICIAL_LEGAL_PORTALS.find(s => s.uri.includes('anil.org'))!,
      {
        title: "Service-Public.fr — Baux d'Habitation & Litiges Locatifs",
        uri: "https://www.service-public.fr/particuliers/vosdroits/N19808",
        category: "officiel",
        badge: "🏛️ Site Officiel de l'État",
        description: "Modalités de restitution de garantie, formalisme des congés et recours devant le Juge des Contentieux de la Protection."
      },
      {
        title: "Légifrance — Loi du 6 juillet 1989 (Rapports Locatifs)",
        uri: "https://www.legifrance.gouv.fr/loda/id/LEGITEXT000006069108/",
        category: "officiel",
        badge: "🏛️ Légifrance Législatif",
        description: "Texte d'ordre public régissant les délais de préavis, la décence du logement et les pénalités légales de 10%/mois."
      },
      EXTERNAL_SPECIALIZED_PORTALS.find(s => s.uri.includes('commissaire-justice.fr'))!
    );
  } else if (dom === 'consommation') {
    sources.push(
      OFFICIAL_LEGAL_PORTALS.find(s => s.uri.includes('signal.conso.gouv.fr'))!,
      {
        title: "DGCCRF — Fiches Officielles sur les Garanties & Droit de Rétractation",
        uri: "https://www.economie.gouv.fr/dgccrf",
        category: "officiel",
        badge: "🛡️ Répression des Fraudes",
        description: "Textes et démarches pour faire appliquer la garantie de 2 ans et sanctionner les pratiques commerciales trompeuses."
      },
      EXTERNAL_SPECIALIZED_PORTALS.find(s => s.uri.includes('europe-consommateurs.eu'))!,
      EXTERNAL_SPECIALIZED_PORTALS.find(s => s.uri.includes('infogreffe.fr'))!
    );
  } else if (dom === 'famille') {
    sources.push(
      {
        title: "Service-Public.fr — Famille, Divorce & Autorité Parentale",
        uri: "https://www.service-public.fr/particuliers/vosdroits/N19805",
        category: "officiel",
        badge: "🏛️ Site Officiel de l'État",
        description: "Procédures de divorce par consentement mutuel, convention parentale et liquidation du régime matrimonial."
      },
      {
        title: "Justice.fr — Simulateur Officiel de Pension Alimentaire",
        uri: "https://www.justice.fr/simulateur/pension-alimentaire",
        category: "juridiction",
        badge: "⚖️ Ministère de la Justice",
        description: "Table de référence officielle du Ministère de la Justice pour calculer la contribution à l'entretien de l'enfant."
      },
      EXTERNAL_SPECIALIZED_PORTALS.find(s => s.uri.includes('notaires.fr'))!,
      EXTERNAL_SPECIALIZED_PORTALS.find(s => s.uri.includes('conseil-national-des-barreaux'))!
    );
  } else if (dom === 'penal') {
    sources.push(
      OFFICIAL_LEGAL_PORTALS.find(s => s.uri.includes('pre-plainte-en-ligne.gouv.fr'))!,
      OFFICIAL_LEGAL_PORTALS.find(s => s.uri.includes('cybermalveillance.gouv.fr'))!,
      OFFICIAL_LEGAL_PORTALS.find(s => s.uri.includes('justice.fr'))!,
      EXTERNAL_SPECIALIZED_PORTALS.find(s => s.uri.includes('france-victimes.fr'))!
    );
  } else if (dom === 'commercial') {
    sources.push(
      {
        title: "Justice.fr — Procédure d'Injonction de Payer",
        uri: "https://www.justice.fr/themes/injonction-payer",
        category: "juridiction",
        badge: "⚖️ Procédure Judiciaire",
        description: "Recouvrement rapide et non contradictoire des créances certaines, liquides et exigibles."
      },
      EXTERNAL_SPECIALIZED_PORTALS.find(s => s.uri.includes('infogreffe.fr'))!,
      EXTERNAL_SPECIALIZED_PORTALS.find(s => s.uri.includes('commissaire-justice.fr'))!,
      OFFICIAL_LEGAL_PORTALS.find(s => s.uri.includes('legifrance'))!
    );
  } else {
    sources.push(
      OFFICIAL_LEGAL_PORTALS.find(s => s.uri.includes('justice.fr'))!,
      OFFICIAL_LEGAL_PORTALS.find(s => s.uri.includes('service-public.fr'))!,
      OFFICIAL_LEGAL_PORTALS.find(s => s.uri.includes('legifrance'))!,
      EXTERNAL_SPECIALIZED_PORTALS.find(s => s.uri.includes('conseil-national-des-barreaux'))!
    );
  }

  return sources.filter(Boolean);
}

export function generateSmartLegalSuggestions(contextText: string, domain?: string): string[] {
  const textLower = (contextText || '').toLowerCase();

  // 1. Détection de suggestions explicites déjà générées par le modèle IA
  const explicitMatches: string[] = [];
  const lines = (contextText || '').split('\n');
  let inSuggestionSection = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (/(?:questions?\s+sugg[ée]r[ée]es?|pour\s+aller\s+plus\s+loin|prochaines?\s+[ée]tapes?|suggestions?\s+de\s+suite)/i.test(trimmed)) {
      inSuggestionSection = true;
      continue;
    }
    if (inSuggestionSection) {
      if (/^[#*_\-\s]{3,}$/.test(trimmed) || (trimmed.startsWith('#') && !trimmed.toLowerCase().includes('question'))) {
        inSuggestionSection = false;
        continue;
      }
      const cleaned = trimmed.replace(/^[•\-*0-9.)\s❓👉]+/u, '').trim();
      if (cleaned.length > 12 && cleaned.length < 130 && (cleaned.endsWith('?') || /^(rédiger|calculer|vérifier|comment|saisir|préparer|faire|contester)/i.test(cleaned))) {
        explicitMatches.push(cleaned);
        if (explicitMatches.length >= 4) break;
      }
    }
  }
  if (explicitMatches.length >= 2) {
    return explicitMatches.slice(0, 4);
  }

  // 2. Détection de juridictions internationales & régionales

  // A0. Suisse (Code civil, Code des Obligations CO, Loi sur les poursuites LP)
  if (/suisse|gen[èe]ve|vaud|lausanne|z[uü]rich|code des obligations|\bco\b.*droit|poursuite.*lp/i.test(textLower)) {
    return [
      "Comment introduire une réquisition de poursuite auprès de l'Office des poursuites ?",
      "Quels sont les délais de résiliation et de congé selon le Code des Obligations (art. 335 CO) ?",
      "Comment contester une hausse de loyer devant la Commission de conciliation en matière de baux ?",
      "Calculer le salaire, heures supplémentaires et indemnités de vacances dues en CHF"
    ];
  }

  // A1. Belgique (Code civil belge, SPF Emploi, Juge de paix)
  if (/belgique|belge|bruxelles|wallonie|flandre|spf|juge de paix/i.test(textLower)) {
    return [
      "Comment calculer le préavis légal de licenciement selon la loi sur le statut unique ?",
      "Rédiger la mise en demeure formelle avant citation devant le Tribunal de Première Instance",
      "Quelles démarches pour la libération de la garantie locative bloquée sur compte individualisé ?",
      "Comment introduire une requête conjointe devant le Juge de Paix compétent ?"
    ];
  }

  // A2. Espace OHADA & Pays d'Afrique subsaharienne (17 pays membres)
  if (/ohada|s[ée]n[ée]gal|c[ôo]te d['’]ivoire|cameroun|gabon|mali|congo|rdc|b[ée]nin|togo|burkina|guin[ée]e|acte uniforme/i.test(textLower)) {
    return [
      "Comment déposer une requête en injonction de payer selon l'Acte uniforme OHADA ?",
      "Quelles sont les formalités de saisie conservatoire et voies d'exécution OHADA ?",
      "Rédiger la sommation de payer préalable signifiée par huissier de justice",
      "Quelles sanctions en cas de faute de gestion du gérant de SARL selon l'AUSCGIE ?"
    ];
  }

  // A3. Pays du Maghreb (Maroc, Algérie, Tunisie)
  if (/maroc|alg[ée]rie|tunisie|casablanca|rabat|alger|tunis|moudawana|dahir|\bdoc\b.*contrat/i.test(textLower)) {
    return [
      "Quels sont les recours et délais selon le Dahir des Obligations et Contrats (DOC) ?",
      "Comment contester un licenciement abusif selon le Code du travail en vigueur ?",
      "Quelles sont les démarches d'exécution forcée auprès du Tribunal de Première Instance ?",
      "Quelles règles de pension et garde d'enfants selon le statut personnel / Moudawana ?"
    ];
  }

  // A4. États-Unis (Droit fédéral US Code & Lois d'États) et Canada (Québec CCQ / TAL)
  if (/usa|[ée]tats[- ]unis|am[ée]ricain|californi|delaware|new york|texas|canada|qu[ée]bec|montr[ée]al|common law/i.test(textLower)) {
    return [
      "What are the enforcement conditions under US Federal / State contract law?",
      "How to negotiate a severance package or dispute an at-will termination?",
      "Comment contester une éviction de logement devant le Tribunal administratif du logement (TAL Québec) ?",
      "Quelles clauses obligatoires pour un NDA ou pacte d'associés (Operating Agreement) ?"
    ];
  }

  // 3. Détection de scénarios thématiques généraux et comparés

  // A. Caution locative & Dépôt de garantie
  if (/caution|d[ée]p[ôo]t de garantie|restitution.*garantie|retenue.*caution/i.test(textLower)) {
    return [
      "Rédiger la mise en demeure de restitution avec majoration de 10% par mois (art. 22)",
      "Comment saisir la Commission Départementale de Conciliation (CDC) ?",
      "Le bailleur peut-il retenir sur un simple devis sans facture acquittée ?",
      "Calculer le montant total exigible incluant les pénalités de retard"
    ];
  }

  // B. Expulsion & Loyers impayés
  if (/loyer.*impay[ée]|commandement de payer|clause r[ée]solutoire|proc[ée]dure d['’]expulsion|tr[êe]ve hivernale/i.test(textLower)) {
    return [
      "Quels sont les délais légaux de suspension et la trêve hivernale ?",
      "Comment solliciter les aides du FSL (Fonds de Solidarité Logement) ?",
      "Rédiger une proposition de plan d'apurement amiable des loyers",
      "Comment contester l'assignation devant le Juge des Contentieux (JCP) ?"
    ];
  }

  // C. Troubles de voisinage & Copropriété & Nuisances
  if (/nuisance|voisin|trouble.*voisinage|bruit|aboiement|copropri[ée]t[ée]|syndic/i.test(textLower)) {
    return [
      "Comment faire constater les nuisances par commissaire de justice ?",
      "Rédiger la lettre recommandée au syndic et au propriétaire bailleur",
      "Comment saisir gratuitement le conciliateur de justice (art. 750-1 CPC) ?",
      "Quelles sanctions et dommages-intérêts pour trouble anormal de voisinage ?"
    ];
  }

  // D. Licenciement & Prud'hommes
  if (/licenciement|faute grave|faute lourde|cause r[ée]elle|prud['’]hommes?|bar[èe]me macron/i.test(textLower)) {
    return [
      "Calculer mes indemnités légales et supra-légales selon le barème Macron",
      "Comment contester la qualification de faute grave devant les Prud'hommes ?",
      "Quels sont les délais de prescription de 12 mois pour contester ?",
      "Rédiger la lettre de contestation des motifs de mon licenciement"
    ];
  }

  // E. Rupture conventionnelle & Négociation départ
  if (/rupture conventionnelle|indemnit[ée] rupture|n[ée]gocier.*d[ée]part|homologation.*dreets/i.test(textLower)) {
    return [
      "Calculer l'indemnité minimale légale de rupture conventionnelle",
      "Comment s'applique le délai de rétractation de 15 jours calendaires ?",
      "Quels recours en cas de refus d'homologation par la DREETS ?",
      "Comment négocier une indemnité supra-légale avec mon employeur ?"
    ];
  }

  // F. Harcèlement au travail & Inaptitude & Burnout
  if (/harc[èe]lement|burnout|inaptitude|m[ée]decine du travail|prise d['’]acte/i.test(textLower)) {
    return [
      "Quelles preuves concrètes réunir pour prouver le harcèlement moral (L1152-1) ?",
      "Comment alerter l'inspection du travail, le CSE et le médecin du travail ?",
      "Quelle est la procédure d'inaptitude médicale et de reclassement ?",
      "Calculer les indemnités pour nullité du licenciement et préjudice moral"
    ];
  }

  // G. Vice caché automobile & Achat véhicule occasion
  if (/vice cach[ée]|v[ée]hicule|voiture|garage|moteur.*cass[ée]|compteur.*trafiqu[ée]|contr[ôo]le technique/i.test(textLower)) {
    return [
      "Comment mandater une expertise automobile contradictoire (art. 1641 C. civ.) ?",
      "Rédiger la mise en demeure demandant l'annulation de la vente ou remboursement",
      "Quel est le délai de 2 ans à compter de la découverte du vice pour agir ?",
      "Puis-je exiger la prise en charge des frais de remorquage et de gardiennage ?"
    ];
  }

  // H. Rétractation, Commande non livrée & Litige consommateur
  if (/r[ée]tractation|livraison|non re[çc]u|colis|remboursement.*achat|d[ée]faut de conformit[ée]/i.test(textLower)) {
    return [
      "Comment faire valoir mon droit de rétractation légal de 14 jours (art. L221-18) ?",
      "Rédiger la mise en demeure de remboursement sous 14 jours avec pénalités",
      "Signaler l'infraction du commerçant sur la plateforme SignalConso (DGCCRF)",
      "Comment activer la procédure de chargeback (rétrofacturation) bancaire ?"
    ];
  }

  // I. Fraude bancaire & Escroquerie en ligne & Phishing
  if (/fraude.*bancaire|piratage|carte bancaire|virement frauduleux|escroquerie|arnaque|phishing|th[ée]s[ée]e/i.test(textLower)) {
    return [
      "Rédiger la contestation d'opération frauduleuse non autorisée (art. L133-18 CMF)",
      "Comment obtenir le remboursement immédiat sans franchise par ma banque ?",
      "Déposer une plainte officielle en ligne via le dispositif THESEE",
      "Saisir le Médiateur de la Fédération Bancaire Française (FBF)"
    ];
  }

  // J. Divorce & Séparation
  if (/divorce|s[ée]paration|prestation compensatoire|liquidation.*r[ée]gime|jaf/i.test(textLower)) {
    return [
      "Quelle différence entre divorce par consentement mutuel et judiciaire ?",
      "Comment est chiffrée la prestation compensatoire selon les revenus ?",
      "Quelles mesures provisoires d'urgence solliciter devant le JAF ?",
      "Quelles pièces fournir pour la liquidation du régime matrimonial ?"
    ];
  }

  // K. Pension alimentaire & Garde d'enfants
  if (/pension alimentaire|garde.*enfant|r[ée]sidence altern[ée]|droit de visite|aripa/i.test(textLower)) {
    return [
      "Simuler le montant de la pension alimentaire selon la grille ministérielle",
      "Comment activer le recouvrement forcé par l'ARIPA / CAF en cas d'impayé ?",
      "Rédiger une requête en révision de pension alimentaire auprès du JAF",
      "Comment faire sanctionner pénalement le délit d'abandon de famille ?"
    ];
  }

  // L. Succession, Héritage & Indivision
  if (/succession|h[ée]ritage|notaire|indivision|testament|r[ée]serve h[ée]r[ée]ditaire|donation/i.test(textLower)) {
    return [
      "Comment contester une atteinte à la réserve héréditaire (action en réduction) ?",
      "Que faire en cas de blocage d'indivision (règle de la majorité des 2/3) ?",
      "Quels recours face à un soupçon de recel successoral ou donation déguisée ?",
      "Comment demander l'inventaire des biens par commissaire de justice ?"
    ];
  }

  // M. Infraction routière, Permis de conduire & PV
  if (/permis.*conduire|points?|amende|contravention|radar|tribunal de police|48si|invalidation/i.test(textLower)) {
    return [
      "Comment contester l'avis de contravention sur le site ANTAI sans payer l'amende ?",
      "Quel recours formel devant l'Officier du Ministère Public (OMP) ?",
      "Comment contester la lettre 48SI d'invalidation de permis devant le TA ?",
      "Puis-je effectuer un stage de récupération de 4 points avant l'invalidation ?"
    ];
  }

  // N. Titre de séjour, Étrangers & OQTF
  if (/titre de s[ée]jour|oqtf|pr[ée]fecture|naturalisation|sans[- ]papiers|r[ée]gularisation/i.test(textLower)) {
    return [
      "Quel recours en urgence (48h ou 30j) contre une OQTF devant le Tribunal Administratif ?",
      "Comment déposer un recours gracieux ou hiérarchique au Ministère de l'Intérieur ?",
      "Quelles pièces justificatives réunir pour une admission exceptionnelle au séjour (AES) ?",
      "Comment saisir le Défenseur des Droits pour blocage de rendez-vous en préfecture ?"
    ];
  }

  // O. Plainte pénale & Victime d'infraction
  if (/plainte|procureur|commissariat|gendarmerie|partie civile|civi|victime|agression/i.test(textLower)) {
    return [
      "Rédiger la plainte officielle adressée au Procureur de la République par LRAR",
      "Comment se constituer partie civile pour obtenir réparation financière ?",
      "Quelles preuves numériques ou médicales (ITT) rassembler impérativement ?",
      "Comment solliciter une indemnisation auprès de la CIVI ou du SARVI ?"
    ];
  }

  // P. Facture impayée & Recouvrement B2B / Commercial
  if (/impay[ée]|facture|injonction de payer|d[ée]biteur|recouvrement|cr[ée]ance|tribunal de commerce/i.test(textLower)) {
    return [
      "Rédiger la mise en demeure de payer avec pénalités de retard BCE + 10 points",
      "Préparer la requête en Injonction de Payer devant le Tribunal compétent",
      "Vérifier la solvabilité et les bilans du débiteur sur Infogreffe / Pappers",
      "Comment faire signifier et exécuter le titre par un commissaire de justice ?"
    ];
  }

  // Q. Domaines de repli structurés
  const dom = domain || detectLegalDomain(contextText);

  if (dom === 'travail') {
    return [
      "Rédiger la mise en demeure ou contestation de rupture par LRAR",
      "Calculer mes indemnités de licenciement selon le barème Macron",
      "Vérifier si la procédure d'entretien préalable a été respectée",
      "Préparer la saisine du Conseil de Prud'hommes compétent"
    ];
  }
  if (dom === 'immobilier') {
    return [
      "Rédiger la mise en demeure de restitution avec majoration de 10%/mois",
      "Saisir la Commission Départementale de Conciliation (CDC)",
      "Calculer le montant exact des pénalités dues par le bailleur",
      "Vérifier si les retenues sur caution sont justifiées par devis ou facture"
    ];
  }
  if (dom === 'consommation') {
    return [
      "Rédiger la mise en demeure pour défaut de conformité (art. L217-3)",
      "Signaler le manquement du commerçant sur SignalConso (DGCCRF)",
      "Saisir le médiateur de la consommation rattaché au professionnel",
      "Calculer le remboursement intégral exigible avec intérêts de retard"
    ];
  }
  if (dom === 'commercial') {
    return [
      "Rédiger la mise en demeure de payer avec pénalités de retard BCE + 10 points",
      "Préparer la requête en Injonction de Payer devant le Tribunal de Commerce",
      "Vérifier la solvabilité et les bilans du débiteur sur Infogreffe",
      "Faire signifier l'ordonnance d'exécution par commissaire de justice"
    ];
  }
  if (dom === 'famille') {
    return [
      "Calculer le montant de la pension alimentaire selon le barème officiel",
      "Rédiger une convention parentale amiable contresignée par avocats",
      "Préparer la saisine du Juge aux Affaires Familiales (JAF)",
      "Lister les pièces pour l'inventaire patrimonial de succession"
    ];
  }
  if (dom === 'penal') {
    return [
      "Rédiger la plainte officielle adressée au Procureur de la République",
      "Déposer une pré-plainte en ligne auprès du Ministère de l'Intérieur",
      "Chiffrer le préjudice matériel et moral pour constitution de partie civile",
      "Contacter l'association conventionnée France Victimes (116 006)"
    ];
  }

  return [
    "Rédiger la mise en demeure préalable obligatoire (délai 8 jours)",
    "Calculer les dommages et intérêts moratoires en Euro (€)",
    "Vérifier le délai de prescription légale pour agir en justice",
    "Saisir le conciliateur de justice de ma commune (art. 750-1 CPC)"
  ];
}

export function generateSmartLegalAutomations(_contextText?: string, docCount: number = 0): LegalAutomation[] {
  const automations: LegalAutomation[] = [
    {
      id: 'draft_formal_notice',
      label: '⚡ Rédiger la Mise en Demeure personnalisée',
      description: 'Génère un projet officiel LRAR prêt à signer avec visas de loi, faits réels et délai impératif.',
      actionPrompt: 'Rédige immédiatement la mise en demeure officielle complète, personnalisée avec tous les faits de mon dossier, les visas légaux et un délai d\'exécution strict de 8 jours.'
    },
    {
      id: 'calculate_damages',
      label: '📊 Calculer le préjudice & intérêts en Euro (€)',
      description: 'Calcule précisément les sommes dues, intérêts moratoires et pénalités de retard légales.',
      actionPrompt: 'Calcule précisément le montant du préjudice financier, les indemnités légales et les pénalités applicables en Euro (€) pour mon litige.'
    },
    {
      id: 'check_prescription',
      label: '⚖️ Vérifier le délai de prescription légale',
      description: 'Vérifie les dates limites d\'action en justice pour éviter toute forclusion ou irrecevabilité.',
      actionPrompt: 'Vérifie les délais stricts de prescription et de forclusion applicables à ma situation pour ne pas perdre mes droits.'
    }
  ];

  if (docCount > 0) {
    automations.unshift({
      id: 'dossier_synthesis',
      label: '📁 Confrontation intégrale du dossier multi-pièces',
      description: 'Audit croisé de toutes les pièces importées avec détection des contradictions et preuves manquantes.',
      actionPrompt: 'Effectue une confrontation croisée exhaustive de toutes les pièces actuellement dans mon dossier pour lister les contradictions et pièces complémentaires requises.'
    });
  }

  return automations.slice(0, 3);
}

function stripControlChars(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127)) {
      out += s[i];
    }
  }
  return out;
}

// Helper to clean prompt context and extract actual user query
function cleanPromptForFallback(prompt: string): string {
  if (!prompt) return '';

  const voiceMatch = prompt.match(/L'utilisateur vous dit \(commande vocale ou écrite\)\s*:\s*"([^"]*)"/i);
  if (voiceMatch) return voiceMatch[1];

  const searchMatch = prompt.match(/RECHERCHE JURIDIQUE AVEC INTERNET\s*:\s*"([^"]*)"/i);
  if (searchMatch) return searchMatch[1];

  const instMatch = prompt.match(/INSTRUCTION DE L'UTILISATEUR\s*:\s*"([^"]*)"/i);
  if (instMatch) return instMatch[1];

  const questionSituationMatch = prompt.match(/QUESTION \/ SITUATION DE L'UTILISATEUR\s*:\s*([\s\S]*?)(?=\n\nPIÈCES|\n===|\n---|\n\[MANDAT|$)/i);
  if (questionSituationMatch) return questionSituationMatch[1].trim();

  const questionMatch = prompt.match(/QUESTION \/ INSTRUCTION UTILISATEUR\s*:\s*([\s\S]*?)(?=\n===|\n---|\n\[MANDAT|$)/i);
  if (questionMatch) return questionMatch[1].trim();

  const userPromptMatch = prompt.match(/Question de l'utilisateur\s*:\s*"([^"]*)"/i);
  if (userPromptMatch) return userPromptMatch[1];

  const demandeMatch = prompt.match(/===\s*DEMANDE DE L['’]UTILISATEUR\s*===\s*\n([\s\S]*?)(?=\n\nRÈGLES|\nRÈGLES|\n===|\n\[MANDAT|$)/i);
  if (demandeMatch) return demandeMatch[1].trim();

  // Strip document wrapper sections if present to extract pure user query
  let cleaned = prompt;
  cleaned = cleaned.replace(/VOUS ÊTES L['’]AGENT IA[\s\S]*?===\s*DEMANDE DE L['’]UTILISATEUR\s*===\s*\n*/gi, '');
  cleaned = cleaned.replace(/RÈGLES D['’]AFFICHAGE ET DE RIGUEUR[\s\S]*$/gi, '');
  cleaned = cleaned.replace(/===\s*(?:DOCUMENTS ET PIÈCES JOINTES|DOSSIERS ET PIÈCES JOINTES|PIÈCES JOINTES)[\s\S]*$/i, '');
  cleaned = cleaned.replace(/PIÈCES & TEXTE EXTRAIT DES DOCUMENTS JOINTS\s*:[\s\S]*$/i, '');
  cleaned = cleaned.replace(/TEXTE ET PIÈCES EXTRAITES DES DOCUMENTS IMPORTÉS\s*:[\s\S]*$/i, '');
  cleaned = cleaned.replace(/^DOSSIER\s*:\s*[^\n]+\n*/i, '');
  cleaned = cleaned.replace(/\[MANDAT LINGUISTIQUE[\s\S]*?\]/gi, '');
  cleaned = cleaned.replace(/PK[\s\S]*?xml/gi, '');
  cleaned = stripControlChars(cleaned);

  return cleaned.trim() || prompt;
}

// Universal Conversational Greeting & Casual Query Detector (Multi-lingual)
const GREETING_REPLIES: Record<string, Record<string, string>> = {
  fr: {
    how_are_you: "Je vais très bien, merci ! Et vous, comment allez-vous ?\n\nComment puis-je vous aider aujourd'hui ? Vous pouvez me poser une question sur vos droits ou me confier vos documents à analyser.",
    greeting: "Bonjour ! Comment puis-je vous aider aujourd'hui ?\n\nN'hésitez pas à me décrire votre situation juridique ou à déposer vos pièces pour que nous les examinions ensemble.",
    thanks: "Je vous en prie ! Restant à votre entière disposition si vous souhaitez approfondir un point ou accomplir une démarche.",
    farewell: "Au revoir et très bonne journée à vous ! Prenez soin de vous et n'hésitez pas à revenir si vous avez d'autres questions.",
    acknowledgment: "Parfait ! Restant à votre écoute si vous souhaitez poursuivre ou passer à une autre étape.",
    identity: "Je suis votre assistant juridique France Justice. Je suis là pour vous informer sur vos droits, vous orienter dans vos démarches et examiner vos documents en droit français et européen.\n\nEn quoi puis-je vous être utile ?",
    vague_help: "Je peux vous aider à comprendre une situation juridique, vous expliquer vos options et vous guider dans vos démarches.\n\nPour vous orienter avec précision, de quel domaine s'agit-il ?\n\n• **Travail & Emploi :** contrat, licenciement, rupture conventionnelle, heures ou salaires impayés.\n• **Logement & Immobilier :** bail, dépôt de garantie (caution), loyers impayés, expulsion, copropriété.\n• **Consommation & Contrats :** litige commerçant, produit non conforme, remboursement, prestation de service.\n• **Famille & Patrimoine :** divorce, séparation, pension alimentaire, garde d'enfants, succession.\n• **Justice & Démarches :** saisine du tribunal, tentative de conciliation, contestation d'amende.\n\nExpliquez-moi en 2 ou 3 phrases votre situation : plus vous me donnez de détails, plus mon conseil sera précis et adapté à vos besoins."
  },
  en: {
    how_are_you: "I am doing very well, thank you! And how are you?\n\nHow may I assist you today? You can ask any question regarding your legal rights or upload documents for an in-depth analysis.",
    greeting: "Hello! How can I assist you today?\n\nPlease feel free to describe your legal situation or upload your documents so we can examine them together.",
    thanks: "You are very welcome! I remain at your full disposal if you wish to explore any point further or initiate a procedure.",
    farewell: "Goodbye and have a wonderful day! Take good care, and feel free to return whenever you need legal assistance.",
    acknowledgment: "Perfect! I am at your service whenever you wish to proceed to the next step.",
    identity: "I am your France Justice AI legal assistant. I am here to inform you about your legal rights under French and European law, guide your procedures, and analyze your legal documents.\n\nHow can I help you today?",
    vague_help: "I am here to assist and guide you step by step.\n\nWhat kind of legal situation are you dealing with?\n\n• **Labor & Employment:** employer disputes, dismissal, severance, unpaid wages.\n• **Housing & Real Estate:** lease disputes, unreturned security deposit, unpaid rent, eviction.\n• **Consumer & Contracts:** defective product, refund refusal, delivery delay.\n• **Family & Estate:** divorce, child support, custody, inheritance, separation.\n• **Other:** neighbor disputes, fine/ticket contestation, online fraud.\n\nPlease describe your situation in 2 or 3 sentences, and I will outline your rights and the exact next steps."
  },
  ar: {
    how_are_you: "أنا بخير والحمد لله، شكراً لسؤالكم! وكيف حالكم أنتم؟\n\nكيف يمكنني مساعدتكم اليوم؟ يمكنكم طرح أي سؤال حول حقوقكم القانونية أو تزويدي بمستنداتكم لفحصها بدقة.",
    greeting: "مرحباً بكم! كيف يمكنني مساعدتكم اليوم؟\n\nلا تترددوا في شرح وضعكم القانوني أو إرفاق مستنداتكم لدراستها معاً وفقاً لمقتضيات القانون الفرنسي والأوروبي.",
    thanks: "على الرحب والسعة وبكل سرور! أنا رهن إشارتكم في أي وقت لتعميق أي مسألة أو اتخاذ أي إجراء قانوني.",
    farewell: "إلى اللقاء وأتمنى لكم يوماً طيباً وموفقاً! لا تترددوا في العودة في أي وقت إذا كانت لديكم أسئلة أخرى.",
    acknowledgment: "ممتاز ومفهوم تماماً! أنا في خدمتكم لمتابعة الخطوة التالية كلما رغبتم في ذلك.",
    identity: "أنا مساعدكم القانوني الذكي في منصة فرنسا للعدالة (France Justice). مهمتي إعلامكم بحقوقكم وتوجيهكم في مساطركم وفحص وثائقكم بموجب القانون الفرنسي والأوروبي.\n\nبماذا يمكنني خدمتكم الآن؟",
    vague_help: "أنا هنا لمساعدتكم وإرشادكم خطوة بخطوة.\n\nما هو موضوع قضيتكم أو مشكلتكم القانونية؟\n\n• **العمل والتوظيف:** نزاع مع المشغل، الطرد، الأجور غير المدفوعة.\n• **السكن والعقار:** نزاع الإيجار، استرجاع الضمانة (الكفالة)، إشعار الإفراغ.\n• **الاستهلاك والعقود:** منتج معيب، رفض الاسترجاع، نزاع مع حرفي أو بائع.\n• **الأسرة والميراث:** الطلاق، النفقة، الحضانة، التركات، اقتسام الأموال.\n• **أخرى:** نزاع الجيران، الطعن في المخالفات، النصب الإلكتروني.\n\nيرجى وصف حالتكم في جملتين أو ثلاث، وسأوضح لكم حقوقكم والمسطرة الدقيقة التي يجب اتباعها."
  },
  es: {
    how_are_you: "¡Estoy muy bien, gracias! ¿Y usted, cómo está?\n\n¿Cómo puedo ayudarle hoy? Puede hacerme cualquier pregunta sobre sus derechos o adjuntar sus documentos para analizarlos.",
    greeting: "¡Hola! ¿En qué puedo ayudarle hoy?\n\nNo dude en describir su situación jurídica o adjuntar sus documentos para que los examinemos juntos.",
    thanks: "¡De nada! Quedo a su completa disposición si desea profundizar en algún punto o realizar un trámite.",
    farewell: "¡Hasta luego y que tenga un excelente día! Cuídese y no dude en volver si tiene más preguntas.",
    acknowledgment: "¡Perfecto! Quedo a su disposición para continuar o pasar al siguiente paso.",
    identity: "Soy su asistente legal de France Justice. Estoy aquí para informarle sobre sus derechos, guiarle en sus trámites y analizar sus documentos según el derecho francés y europeo.\n\n¿En qué puedo serle útil?",
    vague_help: "Estoy aquí para ayudarle y guiarle paso a paso.\n\n¿Qué tipo de situación le preocupa?\n\n• **Trabajo y Empleo:** conflicto laboral, despido, salarios impagados.\n• **Vivienda e Inmuebles:** conflicto de alquiler, fianza no devuelta, desahucio.\n• **Consumo y Contratos:** producto defectuoso, rechazo de reembolso, retraso de entrega.\n• **Familia y Sucesiones:** divorcio, pensión alimenticia, custodia, herencias.\n• **Otros:** problemas vecinales, multas, fraude online.\n\nExplíqueme su situación en 2 o 3 frases y le indicaré sus derechos y el procedimiento exacto."
  },
  tr: {
    how_are_you: "Çok iyiyim, teşekkür ederim! Siz nasılsınız?\n\nBugün size nasıl yardımcı olabilirim? Haklarınızla ilgili soru sorabilir veya belgelerinizi analiz için yükleyebilirsiniz.",
    greeting: "Merhaba! Bugün size nasıl yardımcı olabilirim?\n\nLütfen hukuki durumunuzu açıklayın veya belgelerinizi birlikte incelememiz için yükleyin.",
    thanks: "Rica ederim! Herhangi bir konuyu derinleştirmek veya bir adım atmak isterseniz hizmetinizdeyim.",
    farewell: "Görüşmek üzere, iyi günler dilerim! Yeni bir sorunuz olduğunda tekrar beklerim.",
    acknowledgment: "Harika! Bir sonraki adıma geçmek istediğinizde buradayım.",
    identity: "Ben France Justice YZ hukuki asistanınızım. Fransız ve Avrupa hukuku kapsamında haklarınızı öğrenmenize, prosedürleri yürütmenize ve belgelerinizi incelemenize yardımcı olmak için buradayım.\n\nSize nasıl yardımcı olabilirim?",
    vague_help: "Adım adım size rehberlik etmek için buradayım.\n\nNe tür bir hukuki konuyla karşı karşıyasınız?\n\n• **İş ve İstihdam:** işveren uyuşmazlığı, fesih, ödenmemiş maaşlar.\n• **Konut ve Gayrimenkul:** kira uyuşmazlığı, depozito iadesi, tahliye.\n• **Tüketici ve Sözleşmeler:** ayıplı mal, iade reddi, teslimat gecikmesi.\n• **Aile ve Miras:** boşanma, nafaka, velayet, veraset.\n• **Diğer:** komşuluk uyuşmazlıkları, ceza itirazları, internet dolandırıcılığı.\n\nDurumunuzu 2-3 cümleyle açıklayın, size haklarınızı ve izlenecek adımları belirteyim."
  },
  ku: {
    how_are_you: "Ez pir baş im, spas! Hûn çawa ne?\n\nÎro ez çawa dikarim alîkariya we bikim? Hûn dikarin li ser mafên xwe bipirsin an jî belgeyên xwe ji bo analîzê bişînin.",
    greeting: "Silav! Îro ez çawa dikarim alîkariya we bikim?\n\nJi kerema xwe rewşa xwe ya yasayî vebêjin an belgeyên xwe bar bikin da ku em bi hev re lêkolîn bikin.",
    thanks: "Ser çavan! Ger hûn bixwazin xalek kûrtir bikin an gavan bavêjin, ez di xizmeta we de me.",
    farewell: "Xatirê te û rojek xweş ji we re! Dema pirsên we hebin hûn dikarin vegerin.",
    acknowledgment: "Pir baş e! Dema ku hûn bixwazin derbasî gava pêş bibin ez amade me.",
    identity: "Ez asîstana yasayî ya AI a France Justice me. Li gorî yasaya Fransî û Ewropî ji bo alîkariya maf û belgeyên we li vir im.\n\nEz dikarim çi ji we re bikim?",
    vague_help: "Ez gav bi gav rêberiya we dikim.\n\nMijara we çi ye?\n\n• **Kar û Xebat:** nakokiya kar, îxrac, mûçeyên nehatî dayîn.\n• **Cih û Xanî:** kirê, temînat, derxistin.\n• **Bikarhêner:** berhema xirab, paşveçûn.\n• **Malbat:** telaq, nefeqe, mîrat.\n\nRewşa xwe di 2-3 hevokan de bibêjin, ez ê maf û gavan nîşanî we bidim."
  },
  ru: {
    how_are_you: "У меня всё отлично, спасибо! А как ваши дела?\n\nЧем я могу вам помочь сегодня? Вы можете задать вопрос о своих правах или прикрепить документы для юридического анализа.",
    greeting: "Здравствуйте! Чем я могу вам помочь сегодня?\n\nОпишите вашу правовую ситуацию или загрузите документы, чтобы мы изучили их вместе.",
    thanks: "Пожалуйста! Я в вашем полном распоряжении, если нужно уточнить какой-либо вопрос или начать юридическую процедуру.",
    farewell: "До свидания и хорошего вам дня! Берегите себя и обращайтесь, если возникнут новые вопросы.",
    acknowledgment: "Отлично! Я на связи, когда вы будете готовы перейти к следующему шагу.",
    identity: "Я ваш юридический ИИ-ассистент France Justice. Я помогаю разобраться в правах по французскому и европейскому законодательству, вести дела и анализировать документы.\n\nЧем я могу быть полезен?",
    vague_help: "Я здесь, чтобы помочь вам шаг за шагом.\n\nО какой ситуации идет речь?\n\n• **Труд и занятость:** спор с работодателем, увольнение, невыплата зарплаты.\n• **Жильё и аренда:** возврат залога, задолженность по аренде, выселение.\n• **Потребление и договоры:** брак товара, отказ в возврате, задержка доставки.\n• **Семья и наследство:** развод, алименты, опека над детьми, наследство.\n• **Другое:** соседские споры, обжалование штрафов, онлайн-мошенничество.\n\nОпишите вашу ситуацию в 2-3 предложениях, и я объясню ваши права и конкретный порядок действий."
  }
};

export function detectConversationalGreeting(input: string, lang?: string): {
  isConversational: boolean;
  type?: 'greeting' | 'how_are_you' | 'thanks' | 'farewell' | 'acknowledgment' | 'identity' | 'vague_help';
  replyText?: string;
} {
  if (!input) return { isConversational: false };
  const clean = input.trim().toLowerCase().replace(/[!?.,;:()]+$/, '').trim();
  if (!clean || clean.length > 90) return { isConversational: false };

  // Detect explicit input language by characters or words
  let detectedLang = lang;
  if (!detectedLang) {
    if (/[\u0600-\u06FF]/.test(clean)) detectedLang = 'ar';
    else if (/[\u0400-\u04FF]/.test(clean)) detectedLang = 'ru';
    else if (typeof window !== 'undefined') detectedLang = localStorage.getItem('i18nextLng') || 'fr';
    else detectedLang = 'fr';
  }
  const effectiveLang = GREETING_REPLIES[detectedLang] ? detectedLang : 'fr';
  const replies = GREETING_REPLIES[effectiveLang] || GREETING_REPLIES.fr;

  // 1. How are you
  if (
    /^(comment\s+(?:tu\s+vas|vas-tu|allez-vous|vous\s+allez|(?:ça|ca)\s+va)|(?:tu\s+vas|vous\s+allez)\s+bien|(?:ça|ca)\s+va(?:\s+bien)?|tout\s+va\s+bien)$/i.test(clean) ||
    /^(how\s+are\s+you|how\s+is\s+it\s+going|how\s+are\s+things|are\s+you\s+well|how\s+do\s+you\s+do)$/i.test(clean) ||
    /^(كيف\s+حالك|كيفك|شخبارك|أنت\s+بخير|انت\s+بخير|كيف\s+الأمور|كيف\s+الحال)$/i.test(clean) ||
    /^(c[oó]mo\s+est[aá]s|c[oó]mo\s+te\s+va|todo\s+bien|qu[eé]\s+tal)$/i.test(clean) ||
    /^(nas[iı]ls[iı]n|nas[iı]ls[iı]n[iı]z|nas[iı]l\s+gidiyor|iyi\s+misin)$/i.test(clean) ||
    /^(как\s+дела|как\s+вы|как\s+жизнь|всё\s+хорошо)$/i.test(clean) ||
    /^(çawa\s+y[iî]|h[uû]n\s+çawa\s+ne)$/i.test(clean)
  ) {
    return { isConversational: true, type: 'how_are_you', replyText: replies.how_are_you };
  }

  // 2. Pure greetings
  if (
    /^(bonjour|bonsoir|salut|coucou|bonjour\s+[aà]\s+tous)$/i.test(clean) ||
    /^(hello|hi|hey|good\s+morning|good\s+afternoon|good\s+evening|howdy|yo)$/i.test(clean) ||
    /^(مرحبا|مرحباً|أهلا|اهلا|السلام\s+عليكم|صباح\s+الخير|مساء\s+الخير|أهلاً|هلا)$/i.test(clean) ||
    /^(hola|buenos\s+d[ií]as|buenas\s+tardes|buenas\s+noches)$/i.test(clean) ||
    /^(merhaba|selam|g[uü]nayd[iı]n|iyi\s+g[uü]nler|iyi\s+ak[sş]amlar)$/i.test(clean) ||
    /^(привет|здравствуйте|добрый\s+день|доброе\s+утро|добрый\s+вечер)$/i.test(clean) ||
    /^(silav|rojba[sş]|[eê]varba[sş])$/i.test(clean)
  ) {
    return { isConversational: true, type: 'greeting', replyText: replies.greeting };
  }

  // 3. Thanks / gratitude
  if (
    /^(merci(?:\s+beaucoup|\s+bien|\s+infiniment)?|de\s+rien|je\s+te\s+remercie|je\s+vous\s+remercie)$/i.test(clean) ||
    /^(thanks|thank\s+you|thank\s+you\s+very\s+much|many\s+thanks)$/i.test(clean) ||
    /^(شكرا|شكراً|شكرا\s+جزيلا|شكراً\s+جزيلاً|بارك\s+الله\s+فيك|ألف\s+شكر|تسلم)$/i.test(clean) ||
    /^(gracias|muchas\s+gracias|mil\s+gracias)$/i.test(clean) ||
    /^(te[sş]ekk[uü]rler|te[sş]ekk[uü]r\s+ederim|sa[gğ]\s+ol)$/i.test(clean) ||
    /^(спасибо|большое\s+спасибо|благодарю)$/i.test(clean) ||
    /^(spas|gelek\s+spas)$/i.test(clean)
  ) {
    return { isConversational: true, type: 'thanks', replyText: replies.thanks };
  }

  // 4. Farewells
  if (
    /^(au\s+revoir|bonne\s+(?:journée|soirée|nuit|continuation)|à\s+(?:bientôt|tout\s+à\s+l['']heure|la\s+prochaine))$/i.test(clean) ||
    /^(bye|goodbye|see\s+you|have\s+a\s+nice\s+day|farewell)$/i.test(clean) ||
    /^(مع\s+السلامة|إلى\s+اللقاء|وداعا|وداعاً|في\s+أمان\s+الله|نهارك\s+سعيد)$/i.test(clean) ||
    /^(adi[oó]s|hasta\s+luego|hasta\s+pronto|que\s+tengas\s+un\s+buen\s+d[ií]a)$/i.test(clean) ||
    /^(g[oö]r[uü][sş][uü]r[uü]z|ho[sş][cç]akal|iyi\s+g[uü]nler)$/i.test(clean) ||
    /^(до\s+свидания|пока|всего\s+доброго)$/i.test(clean) ||
    /^(xatir[eê]\s+te|bi\s+xatira\s+te)$/i.test(clean)
  ) {
    return { isConversational: true, type: 'farewell', replyText: replies.farewell };
  }

  // 5. Acknowledgments
  if (
    /^(ok|d['']accord|dacc|parfait|super|génial|bravo|c['']est\s+noté|très\s+bien|bien\s+compris|entendu|noté)$/i.test(clean) ||
    /^(ok|okay|understood|got\s+it|perfect|great|awesome|noted)$/i.test(clean) ||
    /^(حسنا|حسناً|تمام|مفهوم|واضح|ممتاز|رائع|أوكي|اوكي)$/i.test(clean) ||
    /^(vale|de\s+acuerdo|perfecto|entendido|genial)$/i.test(clean) ||
    /^(tamam|anla[sş][iı]ld[iı]|harika|peki)$/i.test(clean) ||
    /^(хорошо|ладно|понятно|ясно|отлично|договорились)$/i.test(clean) ||
    /^(ba[sş]\s+e|f[eê]hm\s+kir|temam)$/i.test(clean)
  ) {
    return { isConversational: true, type: 'acknowledgment', replyText: replies.acknowledgment };
  }

  // 6. Identity
  if (
    /^(qui\s+es-tu|qui\s+êtes-vous|qui\s+es\s+tu|qui\s+etes\s+vous|comment\s+tu\s+t['']appelles?|c['']est\s+quoi\s+france\s+justice|que\s+peux-tu\s+faire|tu\s+peux\s+faire\s+quoi|aide|aidez-moi)$/i.test(clean) ||
    /^(who\s+are\s+you|what\s+can\s+you\s+do|what\s+is\s+france\s+justice|help\s+me)$/i.test(clean) ||
    /^(من\s+أنت|من\s+انت|ماذا\s+يمكنك\s+أن\s+تفعل|ماذا\s+تفعل|ما\s+هي\s+فرنسا\s+للعدالة|ساعدني)$/i.test(clean) ||
    /^(qui[eé]n\s+eres|qu[eé]\s+puedes\s+hacer|qu[eé]\s+es\s+france\s+justice|ay[uú]dame)$/i.test(clean) ||
    /^(kimsin|sen\s+kimsin|ne\s+yapabilirsin|bana\s+yard[iı]m\s+et)$/i.test(clean) ||
    /^(кто\s+ты|что\s+ты\s+умеешь|помоги\s+мне)$/i.test(clean) ||
    /^(tu\s+k[iî]\s+y[iî]|tu\s+dikare\s+çi\s+bikî|al[iî]kar[iî]\s+bide\s+min)$/i.test(clean)
  ) {
    return { isConversational: true, type: 'identity', replyText: replies.identity };
  }

  // 7. Vague help / starter inquiries & general advice requests
  if (
    /^(?:(?:qu['’]est[- ]ce que tu (?:me )?(?:conseilles?|proposes?)(?: comme conseil)?)|(?:tu (?:me )?(?:conseilles?|proposes?) quoi)|(?:que (?:me )?(?:conseillez|conseilles)[- ](?:vous|tu))|(?:donne[- ]moi un conseil)|(?:quel(?:s)? (?:est|sont) (?:ton|votre|tes|vos) conseils?)|(?:besoin d['’]un? conseils?)|(?:je cherche un conseil)|(?:tu peux me conseiller)|(?:conseil(?:s)?(?: juridique[s]?)?)|(?:j['’]ai\s+(?:un\s+)?(?:probl[èe]me|probleme|souci|litige|diff[ée]rend))|(?:aidez-moi|aide\s+moi|j['’]ai\s+besoin\s+d['’]aide|que\s+faire(?:\s+maintenant)?|je\s+ne\s+sais\s+pas\s+quoi\s+faire|pouvez-vous\s+m['’]aider|peux-tu\s+m['’]aider|comment\s+(?:faire|procéder)|j['’]ai\s+une\s+question|conseillez-moi|au\s+secours)|(?:probl[èe]me|probleme|souci|litige|aide|conseil))[\s!?.]*$/i.test(clean) ||
    /^(i\s+have\s+a\s+problem|i\s+need\s+help|what\s+should\s+i\s+do|can\s+you\s+help\s+me|help|legal\s+advice|what\s+do\s+you\s+advise)$/i.test(clean) ||
    /^(لدي\s+مشكلة|عندي\s+مشكلة|أحتاج\s+مساعدة|احتاج\s+مساعدة|ماذا\s+أفعل|ماذا\s+افعل|هل\s+يمكنك\s+مساعدتي|مساعدة|استشارة\s+قانونية|نصيحة)$/i.test(clean) ||
    /^(tengo\s+un\s+problema|necesito\s+ayuda|qu[eé]\s+debo\s+hacer|puedes\s+ayudarme|consejo\s+legal|qu[eé]\s+me\s+aconsejas)$/i.test(clean) ||
    /^(bir\s+sorunum\s+var|yard[iı]ma\s+ihtiyac[iı]m\s+var|ne\s+yapmal[iı]y[iı]m|yard[iı]m\s+eder\s+misin|hukuki\s+dan[iı][sş]manl[iı]k)$/i.test(clean) ||
    /^(у\s+меня\s+проблема|мне\s+нужна\s+помощь|что\s+мне\s+делать|можешь\s+помочь|юридическая\s+консультация|совет)$/i.test(clean) ||
    /^(pirsgir[eê]kek\s+min\s+heye|p[eê]w[iî]stiya\s+min\s+bi\s+al[iî]kar[iî]y[eê]\s+heye|div[eê]\s+ez\s+çi\s+bikim)$/i.test(clean) ||
    /^(probl[èe]me|probleme|souci|litige|aide|conseil)[\s!?.]*$/i.test(clean)
  ) {
    return { isConversational: true, type: 'vague_help', replyText: replies.vague_help };
  }

  return { isConversational: false };
}


export async function generateLegalDocument(type: string, details: string, targetLang?: string) {
  const aiCfg = getAIConfig();
  const geminiApiKey = aiCfg.gemini_key || import.meta.env.VITE_GEMINI_API_KEY;
  const lang = targetLang || (typeof window !== 'undefined' ? localStorage.getItem('i18nextLng') : 'fr') || 'fr';
  const langName = LANGUAGE_NAMES[lang] || 'French (Français)';

  if (geminiApiKey && geminiApiKey.trim().length >= 20) {
    const docModels = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-latest', 'gemini-3.8-flash'];
    for (const docModel of docModels) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${docModel}:generateContent?key=${geminiApiKey.trim()}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              system_instruction: {
                parts: [{ text: MASTER_LEGAL_SYSTEM_PROMPT }]
              },
              contents: [{ 
                role: 'user',
                parts: [{ text: `Rédigez un document juridique officiel complet, irréprochable et prêt à être signé/notifié de type "${type}". Détails du litige et des parties : ${details}. [INSTRUCTION IMPÉRATIVE: Rédigez l'intégralité du document en ${langName}. Utilisez exclusivement l'Euro (€). Citez les articles de loi applicables et formulez un délai impératif].` }] 
              }]
            })
          }
        );

        if (response.ok) {
          const data = await response.json();
          const generatedText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (generatedText) return generatedText;
        }
      } catch (e) {
        console.warn(`Direct Gemini call error in generateLegalDocument on ${docModel}:`, e);
      }
    }
  }

  return `[ACTE JURIDIQUE OFFICIEL — FRANCE JUSTICE]

RÉFÉRENCE : ${type.toUpperCase()} / DOSSIER #${Math.floor(100000 + Math.random() * 900000)}
DATE : ${new Date().toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-FR')}

ENTRE LES PARTIES CONCERNÉES :
${details}

FONDEMENT JURIDIQUE :
- Code Civil Français (Art. 1103, 1104, 1231-1 et suivants)
- Droit Français et Européen applicable en matière d'obligations et de procédure.

EXÉCUTION & DÉLAI IMPÉRATIF :
Les présentes stipulations font obligation aux parties de s'exécuter dans un délai strict de HUIT (8) JOURS à compter de la notification.

Fait à Paris, le ${new Date().toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-FR')}, en deux exemplaires originaux faisant foi.`;
}

export async function chatWithAI(
  prompt: string,
  history: { role: 'user' | 'model'; parts: { text: string }[] }[] = [],
  _useSearch: boolean = true,
  targetLang?: string
) {
  void _useSearch;
  const activeLang = targetLang || (typeof window !== 'undefined' ? localStorage.getItem('i18nextLng') : 'fr') || 'fr';
  const langName = LANGUAGE_NAMES[activeLang] || 'French (Français)';

  // Fast Conversational Greeting & Politeness Check (ChatGPT / Claude style)
  const rawQuery = cleanPromptForFallback(prompt);
  const conv = detectConversationalGreeting(rawQuery, activeLang);
  if (conv.isConversational && conv.replyText) {
    return {
      text: conv.replyText,
      sources_web: [],
      suggestions: [
        "Poser une question en droit du travail",
        "Litige de caution ou de loyer",
        "Contestation de facture ou contrat",
        "Divorce ou droit de la famille"
      ],
      automations: []
    };
  }

  const fullPromptWithLang = `${prompt}\n\n[MANDAT LINGUISTIQUE IMPÉRATIF: Vous DEVEZ rédiger STRICTEMENT et INTÉGRALEMENT dans la langue suivante: ${langName}. Si la langue cible est l'anglais (English), TOUTE l'explication et la réponse DOIVENT être en anglais. Si la langue cible est l'arabe (العربية), TOUTE la réponse DOIT être en arabe littéraire (الفصحى). Conservez fidèlement les numéros d'articles et codes juridiques applicables. Répondez avec précision chirurgicale, clarté et pertinence. Utilisez l'Euro (€) pour toute référence monétaire.]`;

  // 1. SECURE SERVER-SIDE BACKEND PROXY (Groq LPU ultra-rapide / Gemini / OpenAI côté serveur uniquement)
  // Aucune clé ne transite ni n'est exposée dans le navigateur
  try {
    const formattedHistory = (history || []).slice(-8).map(h => ({
      role: h.role === 'model' ? 'model' : 'user',
      parts: h.parts || [{ text: '' }]
    }));
    const backendRes = await callUniversalProxy(fullPromptWithLang, {
      systemPrompt: MASTER_LEGAL_SYSTEM_PROMPT,
      preferredProvider: 'groq',
      history: formattedHistory
    });
    if (backendRes?.text && backendRes.text.trim().length > 15 && !backendRes.is_fallback_trigger) {
      const detectedDomain = detectLegalDomain(prompt + ' ' + backendRes.text);
      const sources = getTargetedLegalSources(prompt + ' ' + backendRes.text, detectedDomain);
      const suggestions = generateSmartLegalSuggestions(prompt + ' ' + backendRes.text, detectedDomain);
      const automations = generateSmartLegalAutomations(prompt + ' ' + backendRes.text);
      return {
        text: backendRes.text,
        sources_web: sources,
        suggestions,
        automations
      };
    }
  } catch (backendErr) {
    console.warn('[chatWithAI] Backend universal proxy notice:', backendErr);
  }

  // 2. OPTIONAL CLIENT-SIDE BYOK (seulement si l'utilisateur a configuré sa propre clé personnelle dans son navigateur)
  const userClientGroqKey = getAvailableGroqKey();
  if (userClientGroqKey) {
    try {
      const groqHistory = (history || []).slice(-6).map(h => ({
        role: h.role === 'model' ? 'assistant' : 'user',
        content: h.parts?.[0]?.text || ''
      })).filter(m => m.content);

      // Compact prompt for Groq to stay safely within TPM rate limits
      const compactGroqPrompt = fullPromptWithLang.length > 12000
        ? `${fullPromptWithLang.substring(0, 7500)}\n\n[...Extrait intermédiaire condensé...]\n\n${fullPromptWithLang.substring(fullPromptWithLang.length - 4500)}`
        : fullPromptWithLang;

      const groqModels = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];
      for (const gm of groqModels) {
        try {
          const groqController = new AbortController();
          const tId = setTimeout(() => groqController.abort(), 30000);
          const gRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            signal: groqController.signal,
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${userClientGroqKey}`
            },
            body: JSON.stringify({
              model: gm,
              messages: [
                { role: 'system', content: MASTER_LEGAL_SYSTEM_PROMPT.substring(0, 6000) },
                ...groqHistory,
                { role: 'user', content: compactGroqPrompt }
              ],
              temperature: 0.25,
              max_tokens: 4000
            })
          }).finally(() => clearTimeout(tId));

          if (gRes.ok) {
            const gJson = await gRes.json();
            const choice = gJson?.choices?.[0]?.message;
            const genText = choice?.content;
            if (genText && genText.trim().length > 10) {
              markKeyActive('groq');
              const detectedDomain = detectLegalDomain(prompt + ' ' + genText);
              const sources = getTargetedLegalSources(prompt + ' ' + genText, detectedDomain);
              const suggestions = generateSmartLegalSuggestions(prompt + ' ' + genText, detectedDomain);
              const automations = generateSmartLegalAutomations(prompt + ' ' + genText);
              return {
                text: genText,
                sources_web: sources,
                suggestions,
                automations
              };
            }
          }
        } catch (innerGroqErr) {
          console.warn(`[Groq BYOK] Erreur sur ${gm}:`, innerGroqErr);
        }
      }
    } catch (groqErr) {
      console.warn('[Groq BYOK] Échec:', groqErr);
    }
  }

  // 3. DIRECT GEMINI API CALL (Client BYOK)
  const availableGeminiKeys = getAvailableGeminiKeys();
  if (availableGeminiKeys.length > 0) {
    try {
      const geminiModels = [
        'gemini-3.5-flash-lite',
        'gemini-3.1-flash-lite',
        'gemini-flash-latest',
        'gemini-3.8-flash'
      ];

      // Build conversation contents including past user and assistant turns
      const conversationContents: { role: string; parts: { text: string }[] }[] = [];

      if (Array.isArray(history) && history.length > 0) {
        for (const item of history) {
          if (item && item.parts && item.parts[0]?.text) {
            conversationContents.push({
              role: item.role === 'model' ? 'model' : 'user',
              parts: [{ text: item.parts[0].text }]
            });
          }
        }
      }

      // Gemini requires first message in contents to have role 'user'
      if (conversationContents.length > 0 && conversationContents[0].role === 'model') {
        conversationContents.shift();
      }

      // Append current user prompt
      conversationContents.push({
        role: 'user',
        parts: [{ text: fullPromptWithLang }]
      });

      for (const cleanKey of availableGeminiKeys) {
        let keyDepleted = false;
        for (const geminiModel of geminiModels) {
          if (keyDepleted) break;
          try {
            const response = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${cleanKey}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  system_instruction: {
                    parts: [{ text: MASTER_LEGAL_SYSTEM_PROMPT }]
                  },
                  contents: conversationContents,
                  generationConfig: {
                    temperature: 0.4,
                    maxOutputTokens: 3500,
                    topP: 0.95
                  }
                })
              }
            );

            if (response.ok) {
              const data = await response.json();
              const generatedText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
              if (generatedText) {
                markKeyActive('gemini');
                const detectedDomain = detectLegalDomain(prompt + ' ' + generatedText);
                const sources = getTargetedLegalSources(prompt + ' ' + generatedText, detectedDomain);
                const suggestions = generateSmartLegalSuggestions(prompt + ' ' + generatedText, detectedDomain);
                const automations = generateSmartLegalAutomations(prompt + ' ' + generatedText);
                return {
                  text: generatedText,
                  sources_web: sources,
                  suggestions,
                  automations
                };
              }
            } else if (response.status === 429) {
              console.warn(`[Gemini] ${geminiModel} HTTP 429 (quota temporaire), bascule vers le modèle suivant...`);
              continue;
            } else if (response.status === 402 || response.status === 401) {
              console.warn(`[Gemini] Clé ${cleanKey.substring(0, 12)}... HTTP ${response.status} (Crédits épuisés), basculement sur la clé de secours...`);
              await reportKeyFailure('gemini', 'invalid_key', `HTTP ${response.status}`, cleanKey);
              keyDepleted = true;
              break; // Try next key in availableGeminiKeys pool!
            } else {
              console.warn(`Direct Gemini call on ${geminiModel} returned ${response.status}, trying next model...`);
            }
          } catch (innerErr) {
            console.warn(`Direct Gemini error on ${geminiModel}:`, innerErr);
          }
        }
      }
    } catch (e) {
      console.warn("Direct Gemini API call notice:", e);
    }
  }

  // 2. TRY SUPABASE EDGE FUNCTION
  try {
    const { data: edgeData, error: edgeError } = await supabase.functions.invoke('ai-legal-search', {
      body: { 
        query: fullPromptWithLang,
        history: history.slice(-6)
      }
    });
    if (!edgeError && edgeData && edgeData.text && !edgeData.is_fallback_trigger && edgeData.text !== "Erreur de génération" && !edgeData.text.toLowerCase().includes("erreur de génération")) {
      const detectedDomain = detectLegalDomain(prompt + ' ' + edgeData.text);
      const sources = (edgeData.sources_web && edgeData.sources_web.length > 2)
        ? edgeData.sources_web
        : getTargetedLegalSources(prompt + ' ' + edgeData.text, detectedDomain);
      const suggestions = edgeData.suggestions || generateSmartLegalSuggestions(prompt + ' ' + edgeData.text, detectedDomain);
      const automations = edgeData.automations || generateSmartLegalAutomations(prompt + ' ' + edgeData.text);
      return {
        text: edgeData.text,
        sources_web: sources,
        suggestions,
        automations
      };
    }
  } catch (err) {
    console.warn("Supabase edge function notice:", err);
  }

  // Si aucun modèle IA n'a répondu (quota ou indisponibilité réseau), renvoyer une erreur transparente sans rien inventer
  return {
    text: "⚠️ L'analyse automatique par l'intelligence artificielle n'a pas pu aboutir (les services d'IA sont momentanément indisponibles ou les quotas d'API sont saturés). Aucun contenu fictif ou préfabriqué n'a été inséré. Veuillez vérifier votre connexion ou vos clés d'API dans les paramètres, puis relancer l'analyse.",
    sources_web: [],
    suggestions: [
      "Relancer l'analyse IA",
      "Vérifier les paramètres d'API"
    ],
    automations: []
  };
}

export async function smartGlobalLegalAssistantQuery(
  userPrompt: string,
  roleContext: string = 'public',
  targetLang?: string,
  history?: { role: 'user' | 'model'; parts: { text: string }[] }[]
) {
  const activeLang = targetLang || (typeof window !== 'undefined' ? localStorage.getItem('i18nextLng') : 'fr') || 'fr';
  const langName = LANGUAGE_NAMES[activeLang] || 'French (Français)';
  const cleanQuery = userPrompt.trim().toLowerCase();

  // Instant Conversational Greeting Check
  const convGreeting = detectConversationalGreeting(userPrompt, activeLang);
  if (convGreeting.isConversational && convGreeting.replyText) {
    return {
      text: convGreeting.replyText,
      sources_web: [],
      suggestions: [
        "Poser une question en droit du travail",
        "Litige de caution ou de loyer",
        "Rédiger une mise en demeure"
      ],
      automations: []
    };
  }
  
  let dbContextInfo = '';
  let relatedLawyers: any[] = [];
  let relatedCourses: any[] = [];
  const relatedNews: any[] = [];
  const relatedReviews: any[] = [];

  try {
    if (cleanQuery.includes('avocat') || cleanQuery.includes('lawyer') || cleanQuery.includes('professeur') || cleanQuery.includes('doctorant') || cleanQuery.includes('expert')) {
      const { data: profiles } = await supabase
        .from('profiles_just')
        .select('id, first_name, last_name, role, city, specialty, bio')
        .in('role', ['lawyer', 'professor', 'doctorate'])
        .eq('is_verified', true)
        .limit(4);
      if (profiles && profiles.length > 0) {
        relatedLawyers = profiles;
        dbContextInfo += `\n- Experts et Avocats réels inscrits : ${profiles.map(p => `${p.first_name} ${p.last_name} (${p.role}, Barreau / Ville: ${p.city || 'Paris/France'}, Spécialité: ${p.specialty || 'Généraliste'})`).join(' ; ')}`;
      }
    }

    if (cleanQuery.includes('formation') || cleanQuery.includes('course') || cleanQuery.includes('visio') || cleanQuery.includes('classe')) {
      const { data: courses } = await supabase
        .from('classrooms_just')
        .select('id, title, category, date, price, lawyer_id')
        .gte('date', new Date().toISOString())
        .limit(3);
      if (courses && courses.length > 0) {
        relatedCourses = courses;
        dbContextInfo += `\n- Amphis et Formations en cours : ${courses.map(c => `"${c.title}" (${c.category}, Date: ${c.date}, Tarif: ${c.price || 0} €)`).join(' ; ')}`;
      }
    }
  } catch (err) {
    console.warn("Notice: Error fetching DB context for assistant query:", err);
  }

  const systemPrompt = `
${MASTER_LEGAL_SYSTEM_PROMPT}

CONTEXTE UTILISATEUR CONNECTÉ : ${roleContext}
DONNÉES TEMPS RÉEL DE LA BASE SUPABASE :
${dbContextInfo || "Plateforme France Justice connectée en direct."}

INSTRUCTION LINGUISTIQUE :
Rédigez l'intégralité de votre réponse en ${langName}. Répondez avec précision et convivialité humaine, comme un juriste de confiance.
Question de l'utilisateur : "${userPrompt}"
  `.trim();

  const aiCfg = getAIConfig();
  const geminiApiKey = aiCfg.gemini_key || import.meta.env.VITE_GEMINI_API_KEY;

  if (geminiApiKey && geminiApiKey.trim().length >= 20) {
    const sumModels = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-latest', 'gemini-3.8-flash'];
    for (const sumModel of sumModels) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${sumModel}:generateContent?key=${geminiApiKey.trim()}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              system_instruction: {
                parts: [{ text: MASTER_LEGAL_SYSTEM_PROMPT }]
              },
              contents: [
                ...(history && history.length > 0 ? history : []),
                {
                  role: 'user',
                  parts: [{ text: systemPrompt }]
                }
              ],
              generationConfig: {
                temperature: 0.35,
                maxOutputTokens: 2500
              }
            })
          }
        );

        if (response.ok) {
          const data = await response.json();
          const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            return {
              text,
              lawyers: relatedLawyers,
              courses: relatedCourses,
              news: relatedNews,
              reviews: relatedReviews
            };
          }
        }
      } catch (e) {
        console.warn(`Direct Gemini call error on ${sumModel}:`, e);
      }
    }
  }

  return {
    text: "⚠️ Les serveurs d'intelligence artificielle sont temporairement indisponibles ou en surcharge. Aucun contenu fictif n'a été inséré. Veuillez réessayer dans quelques instants.",
    lawyers: relatedLawyers,
    courses: relatedCourses,
    news: relatedNews,
    reviews: relatedReviews
  };
}

export function generateSmartLegalPrognosis(
  contextText: string,
  _domain: string = 'general',
  docCount: number = 0
): { score: number; label: string; riskLevel: 'faible' | 'modéré' | 'élevé'; strengthText: string; prescriptionStatus: 'respecté' | 'urgent' | 'vigilance' } | undefined {
  const textLower = (contextText || '').toLowerCase();
  
  if (/^(bonjour|salut|hello|merci|parfait|au revoir)[\s!?.]*$/i.test(contextText.trim())) {
    return undefined;
  }

  let score = 75;
  let riskLevel: 'faible' | 'modéré' | 'élevé' = 'faible';
  let strengthText = docCount > 0 ? "Éléments probants étayés par pièces au dossier" : "Faits précis justifiant une action";
  let prescriptionStatus: 'respecté' | 'urgent' | 'vigilance' = 'respecté';

  if (/caution|d[ée]p[ôo]t de garantie/i.test(textLower)) {
    score = 90;
    riskLevel = 'faible';
    strengthText = "Droit à restitution de plein droit avec pénalité légale de 10%/mois";
  } else if (/vice cach[ée]/i.test(textLower)) {
    score = 70;
    riskLevel = 'modéré';
    strengthText = "Exige une expertise contradictoire probante";
    prescriptionStatus = 'vigilance';
  } else if (/faute grave|licenciement/i.test(textLower)) {
    score = 80;
    riskLevel = 'faible';
    strengthText = "Charge de la preuve légalement imputable à l'employeur";
    prescriptionStatus = /an|mois/i.test(textLower) ? 'vigilance' : 'respecté';
  } else if (/harc[èe]lement/i.test(textLower)) {
    score = 65;
    riskLevel = 'modéré';
    strengthText = "Nécessite la réunion d'un faisceau d'indices précis";
  } else if (/facture.*impay[ée]|injonction de payer/i.test(textLower)) {
    score = 85;
    riskLevel = 'faible';
    strengthText = "Créance certaine, liquide et immédiatement exigible";
  } else if (/arnaque|fraude.*bancaire/i.test(textLower)) {
    score = 88;
    riskLevel = 'faible';
    strengthText = "Obligation légale de remboursement immédiat sans franchise";
  }

  if (/forclusion|d[ée]lai d[ée]pass[ée]|tardif|prescription/i.test(textLower)) {
    prescriptionStatus = 'urgent';
    riskLevel = 'modéré';
  }

  let label = "Chances favorables";
  if (score >= 85) label = "Chances très favorables";
  else if (score >= 70) label = "Dossier solide";
  else if (score >= 50) label = "Chances modérées";
  else label = "Litige complexe / Aléatoire";

  return {
    score,
    label: `${label} (${score}%)`,
    riskLevel,
    strengthText,
    prescriptionStatus
  };
}

export function generateSmartProceduralRoadmap(
  contextText: string,
  _domain: string = 'general',
  jurisdictionId: string = 'fr_eu'
): { stepNumber: number; timeframe: string; title: string; description: string; badge?: string }[] | undefined {
  const textLower = (contextText || '').toLowerCase();

  if (/^(bonjour|salut|hello|merci|parfait)[\s!?.]*$/i.test(contextText.trim())) {
    return undefined;
  }

  if (jurisdictionId === 'ch' || /suisse|gen[èe]ve|vaud/i.test(textLower)) {
    return [
      {
        stepNumber: 1,
        timeframe: "J+0 à J+10",
        title: "Mise en demeure formelle",
        description: "Notification écrite par courrier recommandé fixant un délai péremptoire d'exécution.",
        badge: "Phase amiable"
      },
      {
        stepNumber: 2,
        timeframe: "Mois 1",
        title: "Conciliation ou Réquisition de poursuite (LP)",
        description: "Dépôt de la réquisition auprès de l'Office des poursuites ou saisine de la commission de conciliation.",
        badge: "Procédure suisse"
      },
      {
        stepNumber: 3,
        timeframe: "Mois 2 à M+3",
        title: "Action judiciaire au fond",
        description: "Introduction de l'action devant le Tribunal de première instance ou Tribunal des prud'hommes.",
        badge: "Jugement"
      }
    ];
  }

  if (jurisdictionId === 'be' || /belgique|bruxelles/i.test(textLower)) {
    return [
      {
        stepNumber: 1,
        timeframe: "J+0 à J+15",
        title: "Mise en demeure préalable obligatoire",
        description: "Courrier recommandé avec accusé de réception sommant la partie adverse d'exécuter.",
        badge: "Phase amiable"
      },
      {
        stepNumber: 2,
        timeframe: "Mois 1",
        title: "Tentative de conciliation (Juge de Paix)",
        description: "Comparution volontaire ou requête conjointe devant le Juge de Paix ou Tribunal du travail.",
        badge: "Gratuit"
      },
      {
        stepNumber: 3,
        timeframe: "Mois 2",
        title: "Citation en justice par Huissier",
        description: "Délivrance de la citation pour jugement exécutoire par le Tribunal compétent.",
        badge: "Contentieux"
      }
    ];
  }

  if (jurisdictionId === 'ohada' || /ohada|s[ée]n[ée]gal|c[ôo]te d['’]ivoire|cameroun/i.test(textLower)) {
    return [
      {
        stepNumber: 1,
        timeframe: "J+0 à J+15",
        title: "Sommation de payer avec délai impératif",
        description: "Exploit d'huissier ou lettre recommandée sommant le débiteur sous délai légal.",
        badge: "Acte d'huissier"
      },
      {
        stepNumber: 2,
        timeframe: "Mois 1",
        title: "Requête en Injonction de Payer OHADA",
        description: "Dépôt de la requête devant la juridiction compétente avec titre exécutoire (Acte uniforme).",
        badge: "Titre exécutoire"
      },
      {
        stepNumber: 3,
        timeframe: "Mois 2",
        title: "Signification & Saisie conservatoire",
        description: "Exécution forcée des créances et blocage des comptes bancaires par commissaire de justice.",
        badge: "Voies d'exécution"
      }
    ];
  }

  return [
    {
      stepNumber: 1,
      timeframe: "J+0 à J+15",
      title: "Mise en demeure formelle par LRAR",
      description: "Sommation d'exécuter sous 8 à 15 jours avec visa des articles de loi et décompte des pénalités.",
      badge: "Phase amiable"
    },
    {
      stepNumber: 2,
      timeframe: "J+15 à M+1",
      title: "Médiation ou Conciliation de Justice",
      description: "Saisine gratuite du conciliateur de justice ou de la commission de conciliation pour accord amiable.",
      badge: "Pré-contentieux"
    },
    {
      stepNumber: 3,
      timeframe: "M+2",
      title: "Saisine du Tribunal compétent",
      description: "Assignation ou requête devant le Juge des Contentieux, Tribunal Judiciaire ou Prud'hommes.",
      badge: "Décision de Justice"
    }
  ];
}
