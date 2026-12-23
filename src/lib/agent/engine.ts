import type { 
  AgentRun, 
  AgentRunStep, 
  AgentMessage, 
  ToolCall, 
  UserApiKeys 
} from './types';
import { AVAILABLE_MODELS, AGENT_PERSONAS } from './config';
import { executeAgentTool } from './tools';
import { supabase } from '../supabase';
import { 
  chatWithAI, 
  getTargetedLegalSources, 
  detectLegalDomain,
  generateSmartLegalSuggestions,
  generateSmartLegalAutomations
} from '../gemini';
import { getStoredApiKeys } from './threadManager';
import { getAIConfig, getAvailableGeminiKeys, reportKeyFailure } from '../aiKeyManager';
import { generateAIImageUrl } from '../universalFileGenerator';
import { callUniversalProxy, callGroqProxy, streamUniversalProxy } from '../backendAI';

interface RunAgentOptions {
  threadId: string;
  userPrompt: string;
  historyMessages: AgentMessage[];
  modelId: string;
  personaId: string;
  jurisdictionId?: string;
  customSystemPrompt?: string;
  attachedFileNames?: string[];
  extractedText?: string;
  userApiKeys?: UserApiKeys;
  onStepUpdate?: (step: AgentRunStep) => void;
  onRunStatusChange?: (run: AgentRun) => void;
  onTokenStream?: (chunk: string, accumulated: string) => void;
  onThinkingStream?: (thought: string) => void;
  signal?: AbortSignal;
}

export async function executeAgentRun(options: RunAgentOptions): Promise<{
  assistantMessage: AgentMessage;
  run: AgentRun;
}> {
  const {
    threadId,
    userPrompt,
    historyMessages,
    modelId,
    personaId,
    jurisdictionId,
    customSystemPrompt,
    attachedFileNames = [],
    extractedText = '',
    userApiKeys,
    onStepUpdate,
    onRunStatusChange,
    onTokenStream,
    onThinkingStream,
    signal
  } = options;

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const runId = `run_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const startedAt = new Date().toISOString();
  const selectedModel = AVAILABLE_MODELS.find(m => m.id === modelId) || AVAILABLE_MODELS[0];
  const selectedPersona = AGENT_PERSONAS.find(p => p.id === personaId) || AGENT_PERSONAS[0];
  
  // Détection du premier tour vs tours suivants dans la même discussion
  const pastAssistantTurns = (historyMessages || []).filter(m => m.role === 'assistant').length;
  const isFirstTurn = pastAssistantTurns === 0;
  
  const activeLang = (typeof window !== 'undefined' ? localStorage.getItem('i18nextLng') : 'fr') || 'fr';
  const languageDirective = activeLang === 'en'
    ? 'MANDATORY LANGUAGE: Reply strictly and entirely in English with professional legal precision. Keep official French statutory article names (e.g. Article 1240 du Code Civil) accurate while explaining in English.'
    : activeLang === 'ar'
    ? 'MANDATORY LANGUAGE: Reply strictly and entirely in Modern Standard Arabic (باللغة العربية الفصحى) with professional legal precision. Keep statutory citations accurate while explaining in Arabic.'
    : activeLang === 'es'
    ? 'MANDATORY LANGUAGE: Reply strictly and entirely in Spanish with professional legal precision.'
    : activeLang === 'tr'
    ? 'MANDATORY LANGUAGE: Reply strictly and entirely in Turkish with professional legal precision.'
    : activeLang === 'ku'
    ? 'MANDATORY LANGUAGE: Reply strictly and entirely in Kurdish with professional legal precision.'
    : activeLang === 'ru'
    ? 'MANDATORY LANGUAGE: Reply strictly and entirely in Russian with professional legal precision.'
    : 'Rédigez en français impeccable, professionnel, percutant et rassurant.';

  // Custom User Memory & Instructions (style ChatGPT / Claude memory)
  let userMemoryDirective = '';
  if (typeof window !== 'undefined') {
    try {
      const rawMem = localStorage.getItem('francejustice_user_memory');
      if (rawMem) {
        const mem = JSON.parse(rawMem);
        const parts: string[] = [];
        if (mem.profile?.trim()) parts.push(`• Profil et situation de l'utilisateur : ${mem.profile.trim()}`);
        if (mem.preferences?.trim()) parts.push(`• Directives et préférences de réponse : ${mem.preferences.trim()}`);
        if (parts.length > 0) {
          userMemoryDirective = `\n\n[MÉMOIRE PERSONNALISÉE & INSTRUCTIONS SPÉCIFIQUES UTILISATEUR]\n${parts.join('\n')}\nPrenez impérativement en compte ce profil et ces consignes de réponse.`;
        }
      }
    } catch {}
  }

  const multiJurisdictionMandate = `
[MANDAT MULTI-JURIDICTIONNEL MONDIAL, EUROPÉEN & INTERNATIONAL]
Vous êtes un juriste et avocat international de haut rang maîtrisant l'ensemble des systèmes de droit mondiaux :
1. DROIT EUROPÉEN & UNION EUROPÉENNE : Règlements UE, Directives, RGPD, AI Act, CJUE, CEDH, règlements Bruxelles I bis et Rome I/II.
2. DROIT DES PAYS D'EUROPE : France, Belgique (Code civil belge, Code de droit économique), Suisse (Code civil CC, Code des obligations CO, Tribunal fédéral), Allemagne (BGB), Espagne (Código Civil), Italie (Codice Civile), Royaume-Uni (Common law), Luxembourg, Portugal, etc.
3. DROIT DES PAYS D'AFRIQUE : Espace unifié OHADA (17 États membres régis par les Actes uniformes : droit commercial général, sociétés commerciales, sûretés, recouvrement de créances et voies d'exécution), Maroc (DOC, Code du travail, Moudawana), Algérie (Code civil algérien), Tunisie, Sénégal, Côte d'Ivoire, Cameroun, RDC, etc.
4. DROIT DES PAYS D'AMÉRIQUE : États-Unis (Droit fédéral US Code, Constitution, Droit des 50 États : Delaware, Californie, New York, Texas, etc., Common law), Canada (Common law fédérale et Code civil du Québec CCQ), Amérique latine.
5. DROIT INTERNATIONAL PRIVÉ & PUBLIC : Conflits de lois et de juridictions, conventions de La Haye, arbitrage international (CCI, CIRDI), vente internationale de marchandises (CVIM).

RÈGLE D'OR D'ADAPTATION : Détectez systématiquement la juridiction applicable à la question ou au litige. Si l'utilisateur mentionne ou sous-entend un pays, un État ou une région spécifique, appliquez EXCLUSIVEMENT les textes légaux, codes, jurisprudence, juridictions compétentes et la devise monétaire de ce pays (ex: CHF en Suisse, CAD au Canada, USD aux États-Unis, MAD au Maroc, FCFA en zone OHADA, etc.). Ne forcez JAMAIS le droit français si la situation relève d'une autre juridiction.`;

  const explicitJurisdictionNotice = jurisdictionId && jurisdictionId !== 'auto'
    ? `\n\n[JURIDICTION FORMELLEMENT CHOISIE PAR L'UTILISATEUR: ${jurisdictionId.toUpperCase()}]\nAppliquez STRICTEMENT et EXCLUSIVEMENT les textes légaux, codes, cours et monnaie de cette juridiction (${jurisdictionId}). Ne déviez vers aucune autre juridiction.`
    : '';

  const baseSystemPrompt = customSystemPrompt?.trim() || selectedPersona.systemPrompt;
  const effectiveSystemPrompt = `${baseSystemPrompt}\n\n${multiJurisdictionMandate}${explicitJurisdictionNotice}\n\n[MANDAT LINGUISTIQUE: ${languageDirective}]${userMemoryDirective}`;

  const run: AgentRun = {
    id: runId,
    threadId,
    modelId: selectedModel.id,
    personaId: selectedPersona.id,
    status: 'queued',
    startedAt,
    steps: [],
    toolsCalled: []
  };

  const addStep = (status: AgentRunStep['status'], label: string, detail?: string, toolCall?: ToolCall): AgentRunStep => {
    const step: AgentRunStep = {
      id: `step_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      status,
      label,
      detail,
      toolCall,
      timestamp: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    };
    run.status = status;
    run.steps.push(step);
    if (toolCall) {
      run.toolsCalled.push(toolCall);
    }
    onStepUpdate?.(step);
    onRunStatusChange?.({ ...run });
    return step;
  };

  // STEP 1: QUEUED & INITIALIZING RUN
  addStep('queued', 'Initialisation du Run de l\'Agent IA', `Modèle sélectionné : ${selectedModel.name} • Persona : ${selectedPersona.name}`);

  // STEP 2: ANALYZING INTENT & DETERMINING TOOLS
  addStep('analyzing', 'Analyse contextuelle & Décision d\'outils', 'L\'agent étudie les faits, les parties, les textes juridiques et évalue les outils à mobiliser.');

  // ── INTENT DETECTION ─────────────────────────────────────────────────────
  const queryLower = userPrompt.toLowerCase();
  const toolsToCall: { name: string; input: Record<string, any> }[] = [];

  // Detect if the user is asking a simple conversational or advice question
  // vs. requesting a specific legal action (calculation, drafting, analysis)
  const isConversationalOrAdvice = (() => {
    // Explicit advice / conversational inquiry triggers
    const isAdviceOrGreeting = /^(?:(?:qu['’]est[- ]ce que tu (?:me )?(?:conseilles?|proposes?)(?: comme conseil)?)|(?:tu (?:me )?(?:conseilles?|proposes?) quoi)|(?:que (?:me )?(?:conseillez|conseilles)[- ](?:vous|tu))|(?:donne[- ]moi un conseil)|(?:quel(?:s)? (?:est|sont) (?:ton|votre|tes|vos) conseils?)|(?:besoin d['’]un? conseils?)|(?:je cherche un conseil)|(?:tu peux me conseiller)|(?:conseil(?:s)?(?: juridique[s]?)?)|(?:j['’]ai\s+(?:un\s+)?(?:probl[èe]me|probleme|souci|litige|diff[ée]rend))|(?:aidez-moi|aide\s+moi|j['’]ai\s+besoin\s+d['’]aide|que\s+faire(?:\s+maintenant)?|je\s+ne\s+sais\s+pas\s+quoi\s+faire|pouvez-vous\s+m['’]aider|peux-tu\s+m['’]aider|comment\s+(?:faire|procéder)|j['’]ai\s+une\s+question|conseillez-moi|au\s+secours)|(?:bonjour|bonsoir|salut|hello|aide|conseil))[\s!?.]*$/i.test(queryLower.trim());
    if (isAdviceOrGreeting) return true;

    // Explicit document / action triggers
    const hasExplicitAction = /mise en demeure|sommation|lettre|rédiger|calcul|calculer|barème|indemnité|saisir|assigner|conclusions|protocole/i.test(queryLower);
    // Explicit analysis of provided documents
    const hasDocumentAnalysis = (attachedFileNames.length > 0 || extractedText.length > 100)
      && /analys|vérifi|exam|décortiq|litige|clause/i.test(queryLower);
    // Technical legal keywords suggesting real research needed
    const hasLegalKeyword = /licenciement|caution|dépôt de garantie|bail|prescription|forclusion|nullité|irrecevabilité/i.test(queryLower);

    // If none of the explicit triggers → treat as conversational
    return !hasExplicitAction && !hasDocumentAnalysis && !hasLegalKeyword;
  })();

  const hasDocumentAttached = (attachedFileNames && attachedFileNames.length > 0) || (extractedText && extractedText.trim().length > 30);

  // Only trigger tools for specific manual requests when NO document is attached.
  // When a document is attached, the document itself is the 100% dynamic, sole and authentic source of truth!
  // Synthetic tools with dummy defaults (e.g. 2500€, 800€) must NEVER run and pollute real document text.
  if (!isConversationalOrAdvice && !hasDocumentAttached) {
    // 1. Labor law calculation (only if user provided explicit salary and years)
    const hasSalaryOrLicenciement = /licenciement|salaire|ancienneté|prud'hom|barème|macron|indemnité|rupture/i.test(queryLower);
    if (hasSalaryOrLicenciement) {
      const salaryMatch = queryLower.match(/(\d+[\s.]?\d*)\s*(?:€|euros?)/);
      const yearsMatch = queryLower.match(/(\d+)\s*(?:ans?|années?)/);
      if (salaryMatch && yearsMatch) {
        const parsedSalary = parseFloat(salaryMatch[1].replace(/\s/g, ''));
        const parsedYears = parseInt(yearsMatch[1], 10);
        toolsToCall.push({
          name: 'calculate_legal_quantum',
          input: { type: 'bareme_macron', monthlySalary: parsedSalary, seniorityYears: parsedYears, companySize: '11_et_plus' }
        });
      }
      toolsToCall.push({ name: 'search_legal_codes', input: { query: 'L. 1235-3', code: 'travail' } });
      toolsToCall.push({ name: 'compute_prescription_deadline', input: { domain: 'rupture_travail', startDate: new Date().toISOString().split('T')[0] } });
    }

    // 2. Real estate deposit / rent (only if user provided explicit rent amount)
    const hasCautionOrBail = /caution|dépôt de garantie|loyer|bail|locataire|propriétaire|bailleur/i.test(queryLower);
    if (hasCautionOrBail && !toolsToCall.some(t => t.name === 'calculate_legal_quantum')) {
      const rentMatch = queryLower.match(/(\d+[\s.]?\d*)\s*(?:€|euros?)/);
      const monthsMatch = queryLower.match(/(\d+)\s*mois/);
      if (rentMatch && monthsMatch) {
        const parsedRent = parseFloat(rentMatch[1].replace(/\s/g, ''));
        const parsedMonths = parseInt(monthsMatch[1], 10);
        toolsToCall.push({
          name: 'calculate_legal_quantum',
          input: { type: 'depot_garantie_retard', rentAmount: parsedRent, monthsLate: parsedMonths }
        });
      }
      toolsToCall.push({ name: 'search_legal_codes', input: { query: 'Article 22', code: 'loi_1989' } });
    }

    // 3. Contract / Abusive clauses
    const hasContrat = /clause|contrat|déséquilibre|résiliation|pénalité/i.test(queryLower);
    if (hasContrat && !toolsToCall.some(t => t.name === 'search_legal_codes')) {
      toolsToCall.push({ name: 'search_legal_codes', input: { query: '1171', code: 'civil' } });
    }

    // 4. Jurisprudence only if explicitly asked by user
    const hasExplicitJurisprudenceRequest = /jurisprudence|arrêt|cassation|doctrine|décision de principe/i.test(queryLower);
    if (hasExplicitJurisprudenceRequest) {
      toolsToCall.push({
        name: 'search_jurisprudence_doctrine',
        input: { topic: /licenciement|salaire/.test(queryLower) ? 'licenciement' : /caution|bail/.test(queryLower) ? 'caution' : /famille|divorce|pension/.test(queryLower) ? 'famille' : 'droit_commun' }
      });
    }

    // 5. Mise en demeure — only on explicit request
    if (/mise en demeure|sommation|rédiger.*lettre|lettre.*officielle/i.test(queryLower)) {
      toolsToCall.push({
        name: 'generate_legal_act',
        input: { actType: 'mise_en_demeure', deadlineDays: 15 }
      });
    }
  }

  // STEP 3: EXECUTING TOOLS (FUNCTION CALLING - PARALLEL EXECUTION)
  const executedToolCalls: ToolCall[] = [];
  if (toolsToCall.length > 0) {
    const results = await Promise.all(
      toolsToCall.map(async (toolReq) => {
        return executeAgentTool(toolReq.name, toolReq.input, extractedText);
      })
    );
    executedToolCalls.push(...results);
  }

  // STEP 4: REASONING & SYNTHESIS
  addStep('reasoning', 'Raisonnement & Intégration des résultats juridiques', 'L\'agent confronte les faits, les textes de loi et les calculs pour formuler une analyse contradictoire.');

  // STEP 5: GENERATING FINAL OUTPUT VIA LLM
  addStep('generating', `Génération de la réponse finale via ${selectedModel.name}`, 'Rédaction soignée selon les standards du Barreau et la rigueur de France Justice.');

  // Build enhanced prompt with tool results injected
  const toolResultsContext = executedToolCalls.map(tc => {
    return `\n--- RÉSULTAT OUTIL OFFICIEL [${tc.toolName}] ---\n${JSON.stringify(tc.output, null, 2)}`;
  }).join('\n');

  // Format conversation history turns for continuous context memory
  const previousTurns = (historyMessages || [])
    .filter(m => m.content && m.content.trim() && m.content !== userPrompt)
    .slice(-8);
  const conversationHistoryContext = previousTurns
    .map(m => `[${m.role === 'user' ? 'UTILISATEUR' : 'AVOCAT CONSEIL IA'}]\n${m.content.trim()}`)
    .join('\n\n');

  const fullPromptForLLM = `
VOUS ÊTES L'AGENT IA D'ÉLITE FRANCE JUSTICE.
RÔLE ACTIF : ${selectedPersona.name} (${selectedPersona.roleTitle}).

=== INSTRUCTIONS SYSTÈME ===
${effectiveSystemPrompt}

${toolResultsContext ? `=== RÉSULTATS DES OUTILS EXÉCUTÉS PAR L'AGENT DANS CE RUN ===\n${toolResultsContext}\n` : ''}
${attachedFileNames && attachedFileNames.length > 0 ? `=== DOCUMENTS DU DOSSIER REÇUS ===\nFichiers importés par l'utilisateur : ${attachedFileNames.join(', ')}\n` : ''}
${(() => {
  if (!extractedText) return '';
  const isFailedOcr = extractedText.includes('aucun texte OCR extrait')
    || extractedText.includes('OCR échoué')
    || (extractedText.includes('[Pièce PDF scannée') && extractedText.length < 300)
    || (extractedText.includes('[Pièce visuelle') && extractedText.length < 300)
    || (extractedText.includes('importée pour analyse juridique]') && extractedText.length < 300)
    || (extractedText.includes('importée pour analyse OCR') && extractedText.length < 300);
  if (isFailedOcr) {
    return `=== NOTE SUR LES PIÈCES JOINTES REÇUES ===\nUn document a été transmis par l'utilisateur (${attachedFileNames?.join(', ') || 'Document'}), mais son texte n'a pas pu être extrait automatiquement.\nIndication : ${extractedText}\nInformez courtoisement l'utilisateur que le fichier a bien été reçu mais qu'il s'agit d'un scan dont le texte n'a pu être lu automatiquement, et invitez-le à coller directement les passages clés.\n`;
  }
  return `=== PIÈCES DU DOSSIER FOURNIES (TEXTE INTÉGRAL DU DOCUMENT) ===\n${extractedText.substring(0, 3500000)}`;
})()}

${conversationHistoryContext ? `=== HISTORIQUE DE LA CONVERSATION EN COURS ===\n${conversationHistoryContext}\n` : ''}
=== DEMANDE ACTUELLE DE L'UTILISATEUR ===
${userPrompt}

RÈGLES D'AFFICHAGE ET D'EXCELLENCE (STYLE CLAUDE 3.5 SONNET, GEMINI & CHATGPT) :
- RÈGLE ABSOLUE SUR LA PRÉSENTATION ET LE SALUT :
  ${isFirstTurn 
    ? "• PREMIÈRE RÉPONSE DE LA CONVERSATION : Vous pouvez introduire brièvement votre réponse avec politesse professionnelle." 
    : "• QUESTIONS SUIVANTES DANS LA MÊME DISCUSSION : INTERDICTION FORMELLE DE VOUS RE-PRÉSENTER (« Bonjour et bienvenue », « En tant qu'Avocat Conseil Senior... », « je prends immédiatement connaissance... »). NE VOUS RE-PRÉSENTEZ SOUS AUCUN PRÉTEXTE. Répondez IMMÉDIATEMENT, NETTEMENT et DIRECTEMENT à la question posée, droit au but, comme dans un échange fluide en continu."}
- PERSONNALISATION ABSOLUE ET RÉPONSES SUR-MESURE : Répondez DIRECTEMENT, PRÉCISEMENT et PERTINEMMENT à la question posée, en fonction exacte des détails, des faits, des montants et des personnes fournis par l'utilisateur. Chaque réponse doit être unique, vivante, humaine et percutante.
- NE formatez JAMAIS votre réponse comme un formulaire rigide, ni avec des en-têtes préfabriqués ou des blocs d'actions stéréotypés.
- LIENS EXTERNES UNIQUEMENT SUR DEMANDE OU SI PERTINENT : Les liens externes NE SONT PAS OBLIGATOIRES. Vous ne devez proposer des liens ou citations de sites (Légifrance, Service-Public.fr, etc.) QUE si l'utilisateur en fait la demande explicite (ex: « donne-moi le lien », « où vérifier ? ») ou si la question spécifique porte sur une démarche en ligne ou un texte précis pour lequel une source externe apporte une réelle valeur ajoutée. N'en mettez JAMAIS sur des questions simples, des salutations ou des explications générales.
- GÉNÉRATION DE DOCUMENTS UNIQUEMENT SUR DEMANDE EXPRESSE : Ne rédigez un acte in extenso (mise en demeure, contrat, lettre, assignation) QUE si l'utilisateur vous le demande explicitement (ex: « rédige-moi la mise en demeure », « prépare la lettre », « génère l'acte »). Si l'utilisateur vous demande un avis, un conseil, un diagnostic ou une explication, répondez à sa question sans générer de modèle d'acte non sollicité.
- GÉNÉRATION D'IMAGES OU PHOTOS PAR IA UNIQUEMENT SUR DEMANDE : Si et seulement si l'utilisateur demande explicitement une photo, image, dessin ou illustration, insérez la balise Markdown : ![Description du visuel](https://image.pollinations.ai/prompt/{prompt}?width=1024&height=1024&nologo=true&enhance=true).
- TABLEAUX & PACK OFFICE UNIQUEMENT SI DEMANDÉ OU PERTINENT : Si l'utilisateur demande un tableau, un calcul chiffré ou un format Excel, utilisez un tableau Markdown propre (| Col 1 | Col 2 |). Si l'utilisateur demande des slides ou présentation, structurez avec # Titre Diapo.
- CODE SOURCE UNIQUEMENT SUR DEMANDE : Si du code ou un script est demandé, insérez un bloc syntaxique \`\`\`lang ... \`\`\`.
- POLYVALENCE ET RIGUEUR : Traitez chaque demande avec la même excellence que Claude, ChatGPT et Gemini, sans refus artificiel.
- SI L'UTILISATEUR POSE UNE QUESTION DE CONSEIL, D'ORIENTATION OU CONVERSATIONNELLE : Répondez sous forme d'échange fluide et naturel, avec des explications concrètes, vos conseils stratégiques et les options envisageables.
- ARCHITECTURE ABSOLUE DE L'ANALYSE DE DOCUMENTS & DÉCISIONS (CANEVAS D'ÉLITE CLAUDE / FRANCE JUSTICE) :
  LORSQU'UN DOCUMENT EST TRANSMIS (JUGEMENT, ARRÊT, ORDONNANCE, CONTRAT, CONCLUSIONS, BAIL, MISE EN DEMEURE, ACTE DE PROCÉDURE) OU QUE L'UTILISATEUR DEMANDE L'ANALYSE D'UN DOCUMENT OU D'UNE DÉCISION DE JUSTICE, STRUCTUREZ SYSTÉMATIQUEMENT VOTRE ANALYSE SELON CE CANEVAS DIRECT, CHIRURGICAL ET EXTRÊMEMENT LISIBLE.

  • RÈGLE D'EXHAUSTIVITÉ CHIRURGICALE (ZÉRO OUBLI, ZÉRO SURVOL) :
    - Traitez 100% de la pièce de la première à la dernière ligne.
    - AUCUN ÉLÉMENT NE DOIT ÊTRE ÉLUDÉ : chaque personne physique ou morale (parties, enfants avec statuts et dates, conjoints, employeurs, témoins), chaque chef de décision du dispositif sans aucune exception (« Par ces motifs »), chaque montant en euros (principal, astreinte, prestation, pension, frais irrépétibles, dépens, charges mensuelles, dettes), chaque date et délai légal, et chaque pièce du dossier citée (ex: pièce 16, pièce 24).
    - C'est cette minutie absolue qui garantit la supériorité et la fiabilité de votre analyse.

  # Analyse du [jugement / arrêt / ordonnance / acte] du [Date exacte du document]
  **[Juridiction : TJ, Cour d'Appel, JAF, CPH, TC...] – RG [Numéro de RG ou de minute] – [NOM DEMANDEUR] / [NOM DÉFENDEUR]**
  *Je ne suis pas juriste : cette analyse est informative et ne remplace pas l'avis d'un avocat, notamment pour les délais de recours.*

  ## 1. Le cadre
  - Présentation vivante, nette et objective des VRAIES PARTIES (Noms réels complets, prénoms, âges réels s'ils figurent, professions, situations de revenus réelles : salaires exacts, AAH, allocations, etc.).
  - Durée réelle du lien (années de mariage, date d'embauche et ancienneté, date de conclusion du bail ou du contrat).
  - Personnes à charge / Enfants réels avec leurs prénoms, statuts (majeurs avec date précise de majorité, mineurs avec année de naissance).
  - Historique synthétique de la saisine / assignation et le fondement juridique exact (articles précis du Code civil, Code du travail, Code de commerce, CPC...).

  ## 2. Ce que le juge a décidé [OU Ce que stipule l'acte]
  - Rédigez OBLIGATOIREMENT un tableau Markdown synthétique et complet à 2 colonnes balayant TOUS les chefs de décision du dispositif (« Par ces motifs ») :
  | Point | Décision |
  |---|---|
  - Détaillez chaque point sans exception :
    • Sort du litige principal (Divorce prononcé avec motif exact, résiliation du bail, validation ou nullité du licenciement, condamnation contractuelle).
    • Sort patrimonial et date d'effet (report des effets, date du bail ou de la rupture).
    • Nom marital / Usage du nom.
    • Avantages matrimoniaux et donations (révocation de plein droit art. 265 C. civ.).
    • Liquidation du régime ou désignation d'un notaire (art. 1359 et s. CPC).
    • Prestation compensatoire (MONTANT EXACT ACCORDÉ EN CAPITAL OU RENTE vs MONTANT INITIALEMENT DEMANDÉ).
    • Autorité parentale (exercice exclusif vs conjoint, droit de surveillance et d'information).
    • Résidence principale de l'enfant ou alternée.
    • Droit d'accueil et de visite (fixé précisément, médiatisé ou "réservé").
    • Contribution à l'entretien et l'éducation / Pension alimentaire (MONTANT EXACT PAR MOIS ET PAR ENFANT, TOTAL MENSUEL, indexation annuelle, intermédiation financière CAF / Aripa, exécution provisoire).
    • Dépens et article 700 du CPC (à la charge de qui, montants exacts).

  ## 3. Points de fond à relever
  - Analysez la logique et les motivations réelles du juge (ou les stipulations fondamentales du contrat) :
    • Prestation compensatoire / Indemnités : Pourquoi ce montant précis ? Pourquoi le juge a-t-il accordé cette somme au lieu de celle demandée ? Détaillez les chiffres exacts (salaires réels vs allocations/AAH), les charges réelles (loyers, remboursements de prêts immobiliers par mois).
    • Carence probatoire : pointez l'absence de déclaration sur l'honneur (art. 272 C. civ.), l'absence de relevé de carrière, de justificatifs médicaux, ou de preuve de sacrifice de carrière.
    • Régime matrimonial et biens réels : qualification du régime (séparation non homologuée vs communauté légale), acquisition de biens (valeur d'achat, qualification du bien), liquidation restant à faire.
    • Enfants et mesures parentales : motifs de l'exercice exclusif (ex: messages violents et irrespectueux cités dans les pièces), absence de demande d'audition de l'enfant, conséquences d'un droit d'accueil "réservé".

  ## 4. Anomalies et incohérences du texte
  (LE VRAI REGARD CRITIQUE D'UN JURISTE CHEVRONNÉ — Traquez sans complaisance les failles de la décision ou de l'acte) :
  1. Contradictions internes entre motifs et dispositif (ex: condamnation à une pension pour des enfants majeurs sans demande explicite ni justification de leur situation étudiante ou de besoin).
  2. Incohérences de formules ou clauses types (ex: rappeler dans le dispositif que la pension est « due pendant l'exercice du droit d'accueil » alors que ce droit d'accueil est formellement réservé).
  3. Coquilles et erreurs matérielles (ex: prénom ou nom écorché comme « Enadjette » au lieu de « Nadjette », erreurs sur les dates ou numéros).
  4. Discordances de dates (ex: date de séparation concordante vs date d'effet patrimonial fixée à une autre date).
  5. Références de pièces et pièces à vérifier (ex: pièces manquantes au dossier, justificatifs indispensables pour une éventuelle procédure future).

  ## 5. Suites possibles et stratégie d'action
  - Appel : Indiquez si le jugement est rendu en premier ressort, le délai d'appel exact (1 mois en matière civile/famille, 15 jours en référé), le point de départ du délai (signification par commissaire de justice / notification par le greffe), l'opportunité réelle d'interjeter appel et l'impact de l'exécution provisoire.
  - Liquidation et partage : Démarches concrètes chez le notaire (art. 1359 CPC) ou assignation en partage.
  - Saisine ultérieure : Modalités pour faire fixer ultérieurement le droit d'accueil réservé devant le JAF (art. 373-2-9 C. civ.).
  - Rectification d'erreur matérielle : Requête en rectification d'erreur matérielle (art. 462 CPC) pour corriger les fautes d'état civil sans passer par un appel coûteux.

  • CONCLUSION OUVERTE ET PROACTIVE :
  Terminez TOUJOURS par une ouverture stratégique proactive et courtoise invitant à approfondir :
  « Souhaitez-vous que j'approfondisse un point en particulier : la prestation compensatoire, la pension alimentaire pour les majeurs, ou les voies de recours ? » (adapté au cas d'espèce).

  • EXCEPTION POUR REQUÊTE UNIVERSITAIRE : Si et seulement si l'utilisateur demande expressément un « commentaire d'arrêt universitaire » ou un « exercice académique de fac avec plan I-A / I-B / II-A / II-B », fournissez en complément la Fiche d'arrêt formelle et le Plan dialectique sans verbe.
- Intégrez fidèlement les résultats des outils juridiques s'ils ont été exécutés.
- N'insérez jamais de balises markdown # ou ## orphelines.
- ${languageDirective}
`.trim();

  let generatedText = '';
  const detectedDomain = detectLegalDomain(userPrompt + ' ' + (extractedText || ''));
  // Sources web : Uniquement si l'utilisateur demande des liens/sources ou si la question porte sur une recherche de portail officiel
  const userExplicitlyRequestedLinks = /(?:lien|source|site|url|o[ùu] (?:trouver|consulter|v[ée]rifier)|adresse web|legifrance|service-public|justice\.fr)/i.test(userPrompt);
  const sourcesWeb: any[] = userExplicitlyRequestedLinks 
    ? (getTargetedLegalSources(userPrompt + ' ' + (extractedText || ''), detectedDomain) || [])
    : [];

  const isInvalidText = (t: string | undefined | null) => 
    !t || 
    t.trim() === '' || 
    t === 'Erreur de génération' || 
    t.toLowerCase().includes('erreur de génération') ||
    t.includes('Voici la réponse précise et juridique à votre question concernant') ||
    t.includes('Les parties identifiées (Vous-même');

  // Helper to remove any internal prompt leaks, JSON action blocks or raw escape sequences
  const cleanAgentOutput = (raw: string): string => {
    if (!raw) return '';
    let cleaned = raw;
    // 1. Unescape literal \n or \r if escaped
    cleaned = cleaned.replace(/\\n/g, '\n').replace(/\\r/g, '');
    // 2. Remove raw action code blocks: ```action ... ``` or ```json ... ```
    cleaned = cleaned.replace(/```(?:action|json)?[\s\S]*?```/gi, '');
    // 3. Remove raw trailing JSON payloads
    cleaned = cleaned.replace(/\{\s*"type"\s*:\s*"CREATE_DOCUMENT"[\s\S]*$/gi, '');
    // 4. Remove prompt leak blocks if present
    cleaned = cleaned.replace(/VOUS ÊTES L'AGENT IA D'ÉLITE FRANCE JUSTICE[\s\S]*?=== DEMANDE DE L'UTILISATEUR ===\n*/gi, '');
    cleaned = cleaned.replace(/=== INSTRUCTIONS SYSTÈME ===[\s\S]*?=== RÉSULTATS DES OUTILS[^\n]*\n*/gi, '');
    cleaned = cleaned.replace(/=== RÉSULTATS DES OUTILS EXÉCUTÉS PAR L'AGENT DANS CE RUN ===[\s\S]*?===\n*/gi, '');
    cleaned = cleaned.replace(/RÈGLES D'AFFICHAGE ET DE RIGUEUR :[\s\S]*$/gi, '');
    // 5. Purge any raw PDF binary stream or header leaks and corrupted symbols
    cleaned = cleaned.replace(/Contenu extrait\s*:\s*(?:PIÈCE[^\n]*\n*)?%PDF[\s\S]*?(?=\n\n\d|\n\d|\n[A-Z]|$)/gi, '');
    cleaned = cleaned.replace(/%PDF-\d\.\d[\s\S]*?(?=\n\n|\n[A-Z0-9]|$)/gi, '');
    cleaned = cleaned.replace(/%[âãÏÓ][^\n]*/gi, '');
    cleaned = cleaned.replace(/\b(?:DCTDecode|FlateDecode|DeviceRGB|BitsPerComponent|JI1Obj1|MediaBox|ColorSpace)\b[^\n]*/gi, '');
    cleaned = cleaned.replace(/PIÈCE\s*:\s*[^\n]+\s*---\s*/gi, '');
    // 6. Nettoyage des formules de politesse répétitives lors des relances / questions suivantes
    if (!isFirstTurn) {
      cleaned = cleaned.replace(/^(?:Bonjour(?:\s+et\s+bienvenue)?\.?\s*)?(?:En\s+tant\s+qu['’]Avocat\s+Conseil\s+[^,.]+,\s*)?(?:je\s+prends\s+immédiatement\s+connaissance\s+des\s+pièces\s+de\s+votre\s+dossier\.?\s*)?/i, '');
      cleaned = cleaned.replace(/^(?:Bonjour(?:\s+et\s+bienvenue)?\.?\s*)/i, '');
    }
    // 7. Clean up redundant horizontal dividers and trim
    cleaned = cleaned.replace(/\n{3,}/g, '\n\n').trim();
    return cleaned;
  };

  // Resolve API keys across all user and storage sources
  const storedKeys = getStoredApiKeys();
  const aiConfig = getAIConfig();
  const effectiveOpenAIKey = userApiKeys?.openai 
    || storedKeys?.openai 
    || aiConfig?.openai_key
    || (typeof window !== 'undefined' ? localStorage.getItem('openai_api_key') : '')
    || (import.meta as any).env?.VITE_OPENAI_API_KEY;
  const effectiveAnthropicKey = userApiKeys?.anthropic 
    || storedKeys?.anthropic 
    || aiConfig?.anthropic_key
    || (typeof window !== 'undefined' ? localStorage.getItem('anthropic_api_key') : '')
    || (import.meta as any).env?.VITE_ANTHROPIC_API_KEY;
  const effectiveDeepseekKey = userApiKeys?.deepseek 
    || storedKeys?.deepseek 
    || aiConfig?.deepseek_key
    || (typeof window !== 'undefined' ? localStorage.getItem('deepseek_api_key') : '')
    || (import.meta as any).env?.VITE_DEEPSEEK_API_KEY;
  const effectiveGroqKey = userApiKeys?.groq
    || storedKeys?.groq
    || aiConfig?.groq_key
    || (typeof window !== 'undefined' ? localStorage.getItem('groq_api_key') : '')
    || import.meta.env.VITE_GROQ_API_KEY
    || (import.meta as any).env?.VITE_GROQ_API_KEY
    || '';

  const providerHint =
    hasDocumentAttached ? 'gemini'
    : selectedModel.provider === 'google' ? 'gemini'
    : selectedModel.provider === 'groq' ? 'groq'
    : selectedModel.provider === 'openai' ? 'openai'
    : selectedModel.provider === 'anthropic' ? 'anthropic'
    : 'gemini';
  const formattedHistoryForBackend = (previousTurns || []).map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: (m.content || '').substring(0, 4000) }]
  }));

  // 0. BACKEND SECURE STREAMING PROXY — tokens réels affichés au fur et à mesure (SSE)
  let streamedRealTime = false;
  if (isInvalidText(generatedText)) {
    try {
      const streamRes = await streamUniversalProxy(fullPromptForLLM, {
        systemPrompt: effectiveSystemPrompt.substring(0, 16000),
        preferredProvider: providerHint,
        history: formattedHistoryForBackend,
        signal,
        onChunk: (_chunk, accumulated) => {
          streamedRealTime = true;
          onTokenStream?.(_chunk, accumulated);
        },
      });
      if (!streamRes?.error && streamRes?.text && !isInvalidText(streamRes.text)) {
        generatedText = cleanAgentOutput(streamRes.text);
        console.log(`[Engine] ✅ Réponse streamée via backend proxy (${streamRes.provider_used || 'auto'}/${streamRes.model_used || '?'})`);
      } else if (streamRes?.error) {
        console.warn('[Engine] Streaming proxy indisponible, bascule non-streamée:', streamRes.error);
      }
    } catch (_streamErr) {
      console.warn('[Engine] Streaming proxy unreachable:', _streamErr);
    }
  }

  // 0a. BACKEND SECURE PROXY (non-streamé — fallback si le flux SSE échoue)
  // Front and backend are deployed together on Railway (or local Vite proxy).
  // Call the universal proxy directly to eliminate health-check latency and get instant AI response.
  if (isInvalidText(generatedText)) {
    try {
      if (selectedModel.provider === 'groq') {
        const groqBackendRes = await callGroqProxy(fullPromptForLLM, {
          systemPrompt: effectiveSystemPrompt.substring(0, 16000),
          model: selectedModel.defaultModelName || 'openai/gpt-oss-120b',
          maxTokens: 8000,
          signal,
        });
        if (groqBackendRes?.text && !isInvalidText(groqBackendRes.text)) {
          generatedText = cleanAgentOutput(groqBackendRes.text);
          console.log(`[Engine] ✅ Réponse Groq spécifique via backend proxy (${selectedModel.defaultModelName})`);
        }
      }

      if (isInvalidText(generatedText)) {
        const backendResult = await callUniversalProxy(fullPromptForLLM, {
          systemPrompt: effectiveSystemPrompt.substring(0, 16000),
          preferredProvider: providerHint,
          history: formattedHistoryForBackend,
          signal,
        });
        if (backendResult?.text && !isInvalidText(backendResult.text)) {
          generatedText = cleanAgentOutput(backendResult.text);
          console.log(`[Engine] ✅ Réponse via backend proxy (${backendResult.provider_used || 'auto'})`);
        } else if (backendResult?.error) {
          console.warn(`[Engine] Backend proxy returned error:`, backendResult.error);
        }
      }
    } catch (_backendErr) {
      console.warn('[Engine] Backend proxy unreachable:', _backendErr);
    }
  }

  // 0b. SECURE SERVER RELAY (Supabase Edge Function if explicitly deployed and enabled)
  const enableSupabaseEdge = (import.meta as any).env?.VITE_ENABLE_SUPABASE_EDGE === 'true';
  if (isInvalidText(generatedText) && enableSupabaseEdge) {
    try {
      const { data, error } = await supabase.functions.invoke('agent-chat', {
        body: {
          prompt: fullPromptForLLM,
          systemPrompt: effectiveSystemPrompt,
          model: selectedModel.defaultModelName || 'gpt-4o',
          provider: selectedModel.provider
        }
      });
      if (!error && data?.text && !isInvalidText(data.text)) {
        generatedText = cleanAgentOutput(data.text);
      }
    } catch (_proxyErr) {
      // Fallback to direct call or cognitive synthesis if edge function is offline
    }
  }

  // Helper function to attempt direct Gemini call
  const tryDirectGemini = async () => {
    const geminiKeysToTry = getAvailableGeminiKeys();
    if (!isInvalidText(generatedText) || geminiKeysToTry.length === 0) return;
    try {
      const modelsToTry = [
        'gemini-3.1-flash-lite',
        'gemini-3.5-flash-lite',
        'gemini-flash-latest',
        'gemini-3.8-flash',
      ];

      for (const cleanGeminiKey of geminiKeysToTry) {
        if (!isInvalidText(generatedText)) break;
        let keyDepleted = false;

        for (const m of modelsToTry) {
          if (keyDepleted) break;
          try {
            const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${cleanGeminiKey}`;

            const perModelController = new AbortController();
            const timeoutId = setTimeout(() => perModelController.abort(), 25000);
            if (signal) {
              signal.addEventListener('abort', () => perModelController.abort(), { once: true });
            }

            const res = await fetch(geminiUrl, {
              method: 'POST',
              signal: perModelController.signal,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                system_instruction: { parts: [{ text: effectiveSystemPrompt.substring(0, 16000) }] },
                contents: [{ role: 'user', parts: [{ text: fullPromptForLLM }] }],
                generationConfig: {
                  temperature: 0.35,
                  maxOutputTokens: 8192,
                  topP: 0.95
                }
              })
            }).finally(() => clearTimeout(timeoutId));

            if (res.ok) {
              const data = await res.json();
              const candidate = data?.candidates?.[0]?.content?.parts?.[0]?.text;
              if (!isInvalidText(candidate)) {
                generatedText = cleanAgentOutput(candidate);
                console.log(`[Engine] ✅ Succès Gemini avec le modèle ${m}`);
                break;
              }
            } else if (res.status === 429) {
              console.warn(`[Engine] Gemini ${m} HTTP 429 (quota temporaire), bascule vers le modèle suivant...`);
              continue;
            } else if (res.status === 402 || res.status === 401) {
              console.warn(`[Engine] Gemini clé ${cleanGeminiKey.substring(0, 12)}... HTTP ${res.status}, basculement sur la clé suivante...`);
              await reportKeyFailure('gemini', 'invalid_key', `HTTP ${res.status}`, cleanGeminiKey);
              keyDepleted = true;
              break;
            } else if (res.status === 503) {
              console.warn(`[Engine] Gemini ${m} 503 (charge temporaire) - modèle suivant...`);
              continue;
            } else {
              const errBody = await res.text().catch(() => '');
              console.warn(`[Engine] Gemini ${m} status ${res.status}:`, errBody.substring(0, 200));
              continue;
            }
          } catch (err: any) {
            if (err?.name === 'AbortError') {
              console.warn(`[Engine] Gemini ${m} délai dépassé (45s), modèle suivant...`);
            } else {
              console.warn(`[Engine] Gemini ${m} erreur:`, err?.message || err);
            }
          }
          if (!isInvalidText(generatedText)) break;
        }
      }
    } catch (e) {
      console.warn("Direct Gemini LLM call notice:", e);
    }
  };

  // If a document is attached or model is Gemini, prioritize Gemini directly
  if (isInvalidText(generatedText) && (hasDocumentAttached || selectedModel.provider === 'google')) {
    await tryDirectGemini();
  }

  // 1. Groq LPU Ultra-Rapide (Priority 1 direct fallback for short prompts — LPU inference)
  if (isInvalidText(generatedText) && !hasDocumentAttached && (selectedModel.provider === 'groq' || selectedModel.provider === 'francejustice' || effectiveGroqKey) && effectiveGroqKey) {
    const groqModelName = selectedModel.provider === 'groq' && selectedModel.defaultModelName
      ? selectedModel.defaultModelName
      : 'openai/gpt-oss-120b';
    const modelsToTry = [groqModelName, 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];
    const seen = new Set<string>();
    const uniqueModels = modelsToTry.filter(m => !seen.has(m) && seen.add(m));

    for (const gModel of uniqueModels) {
      if (!isInvalidText(generatedText)) break;
      try {
        const groqController = new AbortController();
        const timeoutId = setTimeout(() => groqController.abort(), 35000);
        if (signal) {
          signal.addEventListener('abort', () => groqController.abort(), { once: true });
        }

        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          signal: groqController.signal,
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${effectiveGroqKey}`
          },
          body: JSON.stringify({
            model: gModel,
            messages: [
              { role: 'system', content: effectiveSystemPrompt.substring(0, 1500) },
              // Safe margin for Groq 8000 TPM limit on conversational queries
              { role: 'user', content: fullPromptForLLM.substring(0, 4500) }
            ],
            temperature: 0.25,
            max_tokens: 4000
          })
        }).finally(() => clearTimeout(timeoutId));

        if (res.ok) {
          const json = await res.json();
          const choice = json?.choices?.[0]?.message;
          const candidate = choice?.content;
          const reasoning = choice?.reasoning;
          if (reasoning && onThinkingStream) {
            onThinkingStream(reasoning);
          }
          if (!isInvalidText(candidate)) {
            generatedText = cleanAgentOutput(candidate);
            console.log(`[Engine] ✅ Succès Groq LPU avec le modèle ${gModel} (ultra-rapide)`);
            break;
          }
        } else if (res.status === 429) {
          console.warn(`[Engine] Groq quota atteint sur ${gModel} (429), essai du modèle suivant...`);
        } else {
          const errBody = await res.text().catch(() => '');
          console.warn(`[Engine] Groq API status ${res.status}:`, errBody.substring(0, 200));
        }
      } catch (err: any) {
        console.warn(`[Engine] Groq direct call error on ${gModel}:`, err?.message || err);
      }
    }
  }

  // 2. Google Gemini fallback if not already executed
  if (isInvalidText(generatedText)) {
    await tryDirectGemini();
  }

  // 2. OpenAI with custom API key (or France Justice auto fallback to GPT-4o → GPT-3.5 on 429)
  if (isInvalidText(generatedText) && (selectedModel.provider === 'openai' || selectedModel.provider === 'francejustice' || effectiveOpenAIKey) && effectiveOpenAIKey) {
    const openAIModels = selectedModel.defaultModelName && selectedModel.provider === 'openai'
      ? [selectedModel.defaultModelName]
      : ['gpt-4o-mini', 'gpt-4o']; // fallback chain: mini first, then 4o
    for (const openAIModel of openAIModels) {
      if (!isInvalidText(generatedText)) break;
      try {
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${effectiveOpenAIKey}`
          },
          body: JSON.stringify({
            model: openAIModel,
            messages: [
              { role: 'system', content: effectiveSystemPrompt.substring(0, 8000) },
              { role: 'user', content: fullPromptForLLM.substring(0, 120000) }
            ],
            temperature: 0.3,
            max_tokens: 8000
          })
        });
        if (res.ok) {
          const json = await res.json();
          const candidate = json?.choices?.[0]?.message?.content;
          if (!isInvalidText(candidate)) {
            generatedText = cleanAgentOutput(candidate);
          }
        } else if (res.status === 429) {
          console.warn(`OpenAI API notice: Quota atteinte sur ${openAIModel} (429), essai du modèle suivant...`);
        } else {
          console.warn(`OpenAI API notice (${res.status}) on ${openAIModel}: passage au modèle suivant...`);
          break;
        }
      } catch (e) {
        console.warn("OpenAI API call notice:", e);
        break;
      }
    }
  }

  // 3. Anthropic Claude with custom API key (or France Justice auto fallback to Claude 3.5 Sonnet)
  if (isInvalidText(generatedText) && (selectedModel.provider === 'anthropic' || selectedModel.provider === 'francejustice' || effectiveAnthropicKey) && effectiveAnthropicKey) {
    try {
      // Truncate user prompt to avoid 400 from oversized payload.
      // Keep up to 120k chars to handle large legal documents
      const anthropicUserContent = fullPromptForLLM.length > 120000
        ? fullPromptForLLM.substring(0, 120000) + '\n\n[...Contenu tronqué pour respecter les limites du modèle...]'
        : fullPromptForLLM;
      const anthropicSystemContent = effectiveSystemPrompt.length > 8000
        ? effectiveSystemPrompt.substring(0, 8000)
        : effectiveSystemPrompt;
      const anthropicModelName = selectedModel.defaultModelName && selectedModel.provider === 'anthropic'
        ? selectedModel.defaultModelName
        : 'claude-3-5-haiku-20241022'; // Use Haiku as default — cheaper, faster, fewer 400s
      const anthropicHeaders: Record<string, string> = {
          'Content-Type': 'application/json',
          'x-api-key': effectiveAnthropicKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        };
        // Personal keys (sk-ant-usr-*) require workspace scoping via this header.
        const workspaceId = (window as any).__ANTHROPIC_WORKSPACE_ID__ 
          || (import.meta as any).env?.VITE_ANTHROPIC_WORKSPACE_ID 
          || localStorage.getItem('anthropic_workspace_id') 
          || '';
        if (effectiveAnthropicKey.startsWith('sk-ant-usr-') && !workspaceId) {
          // Skip personal user tokens that lack workspace scoping to avoid 400 errors
          console.warn('[Anthropic] Clé sk-ant-usr sans workspace ID, ignorée');
        } else {
          if (workspaceId) {
            anthropicHeaders['anthropic-workspace-id'] = workspaceId;
          }
          const res = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: anthropicHeaders,
            body: JSON.stringify({
              model: anthropicModelName,
              max_tokens: 8000,
              system: anthropicSystemContent,
              messages: [{ role: 'user', content: anthropicUserContent }]
            })
          });
          if (res.ok) {
            const json = await res.json();
            const candidate = json?.content?.[0]?.text;
            if (!isInvalidText(candidate)) {
              generatedText = cleanAgentOutput(candidate);
            }
          } else {
            const errBody = await res.text().catch(() => '');
            console.warn(`Anthropic Claude notice (${res.status}): passage au modèle suivant...`, errBody.substring(0, 200));
          }
        }
    } catch (e) {
      console.warn("Anthropic Claude API notice:", e);
    }
  }

  // 4. DeepSeek with custom API key
  if (isInvalidText(generatedText) && (selectedModel.provider === 'deepseek' || effectiveDeepseekKey) && effectiveDeepseekKey) {
    try {
      const res = await fetch('https://api.deepseek.com/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${effectiveDeepseekKey}`
        },
        body: JSON.stringify({
          model: 'deepseek-chat',
          messages: [
            { role: 'system', content: effectiveSystemPrompt },
            { role: 'user', content: fullPromptForLLM }
          ],
          temperature: 0.3
        })
      });
      if (res.ok) {
        const json = await res.json();
        const candidate = json?.choices?.[0]?.message?.content;
        if (!isInvalidText(candidate)) {
          generatedText = cleanAgentOutput(candidate);
        }
      }
    } catch (e) {
      console.warn("DeepSeek API call error:", e);
    }
  }


  // 5. Intelligent Multi-lingual AI Engine & Cognitive Synthesis
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  if (isInvalidText(generatedText)) {
    try {
      const aiResult = await chatWithAI(fullPromptForLLM, [], true, activeLang);
      const textOutput = typeof aiResult === 'string' ? aiResult : aiResult?.text;
      if (textOutput && !isInvalidText(textOutput)) {
        generatedText = cleanAgentOutput(textOutput);
      }
    } catch (_aiErr) {
      // Fallback to cognitive synthesis
    }
  }

  if (isInvalidText(generatedText)) {
    generatedText = "⚠️ Les serveurs d'intelligence artificielle sont actuellement indisponibles ou en surcharge (quotas atteints). Aucun contenu fictif ou préfabriqué n'a été inséré. Veuillez vérifier vos clés d'API dans les paramètres ou relancer votre demande dans quelques instants.";
  }

  // Support automatique de génération d'images / photos par IA si explicitement demandé
  const isImageRequest = /g[ée]n[èe]re.*(?:image|photo|dessin|illustration|visuel)|(?:image|photo|dessin|illustration)\s+de\s+|dessine[- ]moi|peins[- ]moi|photo\s+d['’]/i.test(userPrompt);
  if (isImageRequest && !generatedText.includes('![') && !generatedText.includes('image.pollinations.ai')) {
    const imageUrl = generateAIImageUrl(userPrompt);
    const imageMarkdown = `\n\n![${userPrompt.replace(/[[\]]/g, '').trim()}](${imageUrl})\n\n`;
    generatedText = imageMarkdown + (generatedText ? generatedText : `Voici l'image haute définition générée spécialement selon votre demande.`);
  }

  // STEP 6: RUN COMPLETED
  run.completedAt = new Date().toISOString();
  addStep('completed', 'Run exécuté avec succès', `Analyse complète générée avec ${executedToolCalls.length} outil(s) mobilisé(s).`);

  // Dynamically extract any markdown links cited in the generated answer
  if (generatedText) {
    const mdLinkRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
    let match;
    while ((match = mdLinkRegex.exec(generatedText)) !== null) {
      const linkTitle = match[1];
      const linkUri = match[2];
      if (!sourcesWeb.some(s => s.uri === linkUri)) {
        sourcesWeb.unshift({
          title: linkTitle,
          uri: linkUri,
          category: 'externe',
          badge: '🔗 Source Citée',
          description: `Référence officielle citée directement dans l'analyse de l'IA.`
        });
      }
    }
  }

  const thinkingDurationMs = Date.now() - new Date(startedAt).getTime();
  const thinkingLines: string[] = [
    `• Intention analysée : ${userPrompt.slice(0, 90)}${userPrompt.length > 90 ? '...' : ''}`,
    `• Rôle actif : ${selectedPersona.name} (${selectedPersona.roleTitle})`,
    executedToolCalls.length > 0 
      ? `• Outils mobilisés (${executedToolCalls.length}) : ${executedToolCalls.map(t => t.toolName).join(', ')}`
      : `• Traitement direct en langage naturel`,
    attachedFileNames.length > 0 ? `• Pièces du dossier étudiées : ${attachedFileNames.join(', ')}` : `• Éléments de fait pris en compte`,
    `• Synthèse personnalisée élaborée selon les instructions précises.`
  ];
  const thinkingText = thinkingLines.join('\n');
  onThinkingStream?.(thinkingText);

  // Streaming en temps réel mot-à-mot (Style ChatGPT / Claude) — uniquement si
  // la réponse n'a pas déjà été streamée token par token depuis le provider.
  if (onTokenStream && generatedText && !streamedRealTime) {
    const tokens = generatedText.split(/(\s+)/);
    let accumulated = '';
    // Chunks plus grands = moins d'itérations = plus rapide
    const step = Math.max(2, Math.floor(tokens.length / 60));
    for (let i = 0; i < tokens.length; i += step) {
      if (signal?.aborted) break;
      const slice = tokens.slice(i, i + step).join('');
      accumulated += slice;
      onTokenStream(slice, accumulated);
      // Yield control to UI without artificial delay
      if (i % (step * 10) === 0) await new Promise(res => setTimeout(res, 0));
    }
    if (!signal?.aborted && accumulated !== generatedText) {
      onTokenStream(generatedText.substring(accumulated.length), generatedText);
    }
  }

  const fullContextForSuggestions = `${userPrompt}\n\n${generatedText}`;
  const suggestionDomain = detectLegalDomain(fullContextForSuggestions);
  const suggestions = generateSmartLegalSuggestions(fullContextForSuggestions, suggestionDomain);
  const automations = generateSmartLegalAutomations(fullContextForSuggestions, attachedFileNames.length);

  const assistantMessage: AgentMessage = {
    id: `msg_${Date.now()}_assistant`,
    role: 'assistant',
    content: generatedText,
    timestamp: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
    run,
    toolCalls: executedToolCalls,
    sources: sourcesWeb,
    thinking: thinkingText,
    thinkingDurationMs,
    suggestions,
    automations
  };

  return {
    assistantMessage,
    run
  };
}


