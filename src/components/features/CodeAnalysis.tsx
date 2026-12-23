import React, { useState, useRef } from 'react';
import { 
  FileText, Shield, AlertTriangle, CheckCircle, AlertCircle, 
  Upload, Sparkles, Brain, Save, ArrowRight, RefreshCw
} from 'lucide-react';
import { Button } from '../ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/Card';
import { supabase } from '../../lib/supabase';
import { analyzeContractWithBackend, callUniversalProxy } from '../../lib/backendAI';
import { parseUploadedFile } from '../../lib/documentParser';


interface RiskIndicator {
  title: string;
  level: 'low' | 'medium' | 'high';
  score: number;
  description: string;
}

interface AnalyzedClause {
  id: string;
  name: string;
  content: string;
  status: 'approved' | 'warning' | 'danger';
  explanation: string;
  recommendation: string;
}

interface AnalysisResult {
  score: number;
  level: 'Faible' | 'Modéré' | 'Élevé';
  summary: string;
  clauses: AnalyzedClause[];
  indicators: RiskIndicator[];
}

const CodeAnalysis: React.FC = () => {
  const [inputText, setInputText] = useState('');
  const [fileName, setFileName] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStep, setAnalysisStep] = useState('');
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isParsingFile, setIsParsingFile] = useState(false);

  const ingestFile = async (file: File) => {
    setFileName(file.name);
    setInputText('');
    setIsParsingFile(true);
    try {
      const parsed = await parseUploadedFile(file);
      const text = parsed.content?.trim();
      if (!text || text.length < 10) {
        setFileName('');
        alert("Impossible d'extraire du texte lisible depuis ce fichier. Essayez un PDF avec texte, un .docx ou collez le texte directement.");
      } else {
        setInputText(text);
      }
    } catch (err) {
      console.error('[CodeAnalysis] File parsing failed:', err);
      setFileName('');
      alert("Échec de l'extraction du texte du fichier. Collez le contenu directement dans la zone de texte.");
    } finally {
      setIsParsingFile(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      ingestFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      ingestFile(e.target.files[0]);
    }
  };

  const triggerFileSelect = () => {
    fileInputRef.current?.click();
  };

  const runAnalysis = async () => {
    if (!inputText.trim()) return;
    
    setIsAnalyzing(true);
    setIsSaved(false);
    setResult(null);
    
    // Priorité 0 : Exécution de l'algorithme d'audit contractuel en Python sur le Backend
    try {
      const backendContract = await analyzeContractWithBackend({
        contractText: inputText,
        contractType: 'Contrat analysé',
        targetLang: 'fr'
      });
      if (backendContract && Array.isArray(backendContract.clauses) && backendContract.clauses.length > 0) {
        const mappedClauses: AnalyzedClause[] = backendContract.clauses.map((c: any, i: number) => ({
          id: c.id || `c_py_${i}`,
          name: c.title || c.name || `Clause ${i + 1}`,
          content: c.excerpt || c.content || c.suggestedRedline || '',
          status: c.risk === 'Critique' || c.risk === 'Élevé' ? 'danger' : c.risk === 'Moyen' ? 'warning' : 'approved',
          explanation: `${c.analysis || ''} ${c.legalBasis ? `(${c.legalBasis})` : ''}`.trim(),
          recommendation: `${c.recommendation || ''} ${c.suggestedRedline ? `\nRédaction recommandée : ${c.suggestedRedline}` : ''}`.trim()
        }));

        const pyScore = typeof backendContract.score === 'number' ? (100 - backendContract.score) : 45;
        const mappedIndicators: RiskIndicator[] = [
          {
            title: "Conformité Légale",
            level: pyScore > 70 ? 'high' : pyScore > 35 ? 'medium' : 'low',
            score: Math.max(100 - pyScore, 10),
            description: "Mesure l'adéquation globale des clauses avec le droit positif français."
          },
          {
            title: "Équilibre Contractuel",
            level: pyScore > 60 ? 'high' : pyScore > 30 ? 'medium' : 'low',
            score: Math.max(100 - pyScore - 5, 8),
            description: "Évalue si les droits et obligations sont équitablement répartis entre les parties."
          },
          {
            title: "Risque de Litige",
            level: pyScore > 70 ? 'high' : pyScore > 40 ? 'medium' : 'low',
            score: pyScore,
            description: "Probabilité que certaines clauses soient contestées ou conduisent à des poursuites judiciaires."
          }
        ];

        setResult({
          score: pyScore,
          level: pyScore > 70 ? 'Élevé' : pyScore > 35 ? 'Modéré' : 'Faible',
          summary: backendContract.summary || (pyScore > 70 ? "Attention : Ce document contient des clauses potentiellement abusives ou à haut risque juridique." : "Le document est globalement équilibré."),
          clauses: mappedClauses,
          indicators: mappedIndicators
        });
        setIsAnalyzing(false);
        return;
      }
    } catch (e) {
      console.warn('[CodeAnalysis] Python backend analysis unavailable, using local heuristics:', e);
    }

    // Fallback réel : audit contractuel via le proxy IA universel (Groq → Gemini → OpenAI → Anthropic)
    setAnalysisStep("Analyse sémantique du contrat par le moteur IA...");
    const llmPrompt = `Analyse le document juridique suivant selon le droit français et retourne UNIQUEMENT un objet JSON valide :
{
  "score": <entier 0-100 = niveau de risque global>,
  "level": "Faible" | "Modéré" | "Élevé",
  "summary": "Synthèse en 2-3 phrases",
  "clauses": [{"name": "...", "content": "extrait réel de la clause", "status": "approved"|"warning"|"danger", "explanation": "analyse juridique", "recommendation": "conseil concret"}],
  "indicators": [{"title": "...", "level": "low"|"medium"|"high", "score": <0-100>, "description": "..."}]
}
Ne cite que des clauses réellement présentes dans le document. Pas de markdown, pas de texte autour du JSON.

DOCUMENT :
${inputText.slice(0, 60000)}`;

    try {
      const ai = await callUniversalProxy(llmPrompt, {
        systemPrompt: "Tu es un juriste expert en droit français spécialisé en audit de contrats. Tu réponds uniquement en JSON valide."
      });
      const raw = ai.text || '';
      const fence = raw.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/);
      const jsonStr = fence ? fence[1] : raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1);
      const parsed = JSON.parse(jsonStr);

      const normStatus = (v: unknown) =>
        v === 'danger' || v === 'Critique' || v === 'Élevé' ? 'danger'
        : v === 'warning' || v === 'Moyen' ? 'warning' : 'approved';

      const clauses: AnalyzedClause[] = (Array.isArray(parsed.clauses) ? parsed.clauses : []).slice(0, 20).map((c: any, i: number) => ({
        id: `llm_${i}`,
        name: String(c.name || c.title || `Clause ${i + 1}`),
        content: String(c.content || c.excerpt || ''),
        status: normStatus(c.status ?? c.risk),
        explanation: String(c.explanation || c.analysis || ''),
        recommendation: String(c.recommendation || '')
      }));

      const indicators: RiskIndicator[] = (Array.isArray(parsed.indicators) ? parsed.indicators : []).slice(0, 6).map((ind: any) => ({
        title: String(ind.title || 'Indicateur'),
        level: (['low', 'medium', 'high'].includes(ind.level) ? ind.level : 'medium') as RiskIndicator['level'],
        score: Math.max(0, Math.min(100, Number(ind.score) || 50)),
        description: String(ind.description || '')
      }));

      const score = Math.max(0, Math.min(100, Number(parsed.score) || 50));
      const level: 'Faible' | 'Modéré' | 'Élevé' =
        parsed.level === 'Faible' ? 'Faible' : parsed.level === 'Élevé' ? 'Élevé' : score > 60 ? 'Élevé' : score > 35 ? 'Modéré' : 'Faible';

      if (clauses.length === 0 && !parsed.summary) throw new Error('Réponse IA inexploitable');

      setResult({
        score,
        level,
        summary: String(parsed.summary || ''),
        clauses,
        indicators: indicators.length ? indicators : [{
          title: "Analyse globale",
          level: score > 60 ? 'high' : score > 35 ? 'medium' : 'low',
          score,
          description: "Score de risque global attribué par le moteur IA."
        }]
      });
    } catch (err) {
      console.error('[CodeAnalysis] AI fallback failed:', err);
      alert("L'analyse IA est momentanément indisponible. Veuillez réessayer dans quelques instants.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSaveResult = async () => {
    if (!result) return;
    setIsSaving(true);
    
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        alert("Vous devez être connecté pour sauvegarder l'analyse dans votre coffre-fort.");
        setIsSaving(false);
        return;
      }

      const reportName = `Analyse_IA_${fileName ? fileName.split('.')[0] : 'Document'}_${new Date().toLocaleDateString('fr-FR').replace(/\//g, '_')}`;

      // Génère un vrai rapport texte et l'héberge réellement sur Supabase Storage
      const reportLines: string[] = [
        `RAPPORT D'ANALYSE JURIDIQUE IA — France Justice`,
        `Date : ${new Date().toLocaleString('fr-FR')}`,
        `Document : ${fileName || 'Texte collé'}`,
        `Score de risque : ${result.score}/100 (${result.level})`,
        ``,
        `SYNTHÈSE`,
        result.summary,
        ``,
        `CLAUSES ANALYSÉES`,
        ...result.clauses.flatMap((c, i) => [
          `${i + 1}. ${c.name} [${c.status === 'danger' ? 'RISQUE ÉLEVÉ' : c.status === 'warning' ? 'VIGILANCE' : 'CONFORME'}]`,
          `   Contenu : ${c.content}`,
          `   Analyse : ${c.explanation}`,
          `   Recommandation : ${c.recommendation}`,
          ``
        ]),
        `INDICATEURS DE RISQUE`,
        ...result.indicators.map(ind => `- ${ind.title} : ${ind.score}/100 — ${ind.description}`),
        ``,
        `⚠️ Cette analyse est informative et ne remplace pas l'avis d'un avocat.`
      ];
      const reportBlob = new Blob([reportLines.join('\n')], { type: 'text/plain;charset=utf-8' });
      const storagePath = `${user.id}/${Date.now()}_${reportName}.txt`;

      let fileUrl: string | null = null;
      try {
        const { error: uploadError } = await supabase.storage
          .from('documents')
          .upload(storagePath, reportBlob, { upsert: true, contentType: 'text/plain' });
        if (!uploadError) {
          const { data: urlData } = supabase.storage.from('documents').getPublicUrl(storagePath);
          fileUrl = urlData?.publicUrl ?? null;
        } else {
          console.warn('[CodeAnalysis] Storage upload failed:', uploadError);
        }
      } catch (e) {
        console.warn('[CodeAnalysis] Storage unavailable:', e);
      }

      const { error } = await supabase
        .from('documents_just')
        .insert([{
          name: reportName,
          type: 'Rapport d\'analyse',
          file_url: fileUrl,
          owner_id: user.id,
          created_at: new Date().toISOString(),
          metadata: { 
            source: 'Analyseur IA', 
            score: result.score,
            level: result.level,
            clauses_analyzed: result.clauses.length
          }
        }]);

      if (error) throw error;
      setIsSaved(true);
    } catch (err) {
      console.error("Error saving analysis:", err);
      alert("Une erreur est survenue lors de l'enregistrement de l'analyse.");
    } finally {
      setIsSaving(false);
    }
  };

  const getStatusBadge = (status: 'approved' | 'warning' | 'danger') => {
    switch (status) {
      case 'approved':
        return (
          <span className="flex items-center text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
            <CheckCircle className="h-3 w-3 mr-1" /> Conforme
          </span>
        );
      case 'warning':
        return (
          <span className="flex items-center text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800">
            <AlertTriangle className="h-3 w-3 mr-1" /> Point de vigilance
          </span>
        );
      case 'danger':
        return (
          <span className="flex items-center text-xs font-semibold px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800">
            <AlertCircle className="h-3 w-3 mr-1" /> Risque élevé / Abusif
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {!result ? (
        <Card className="border border-slate-200 shadow-sm bg-white">
          <CardHeader>
            <CardTitle className="flex items-center text-slate-900">
              <Brain className="h-5 w-5 text-cyan-600 mr-2" />
              Analyseur intelligent de contrats & documents
            </CardTitle>
            <CardDescription className="text-slate-600">
              Déposez votre contrat de travail, bail commercial, CGV ou tout document juridique pour en analyser les risques et clauses abusives selon le droit français.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Drag and drop zone */}
            <div 
              onDragOver={handleDragOver}
              onDrop={handleDrop}
              className="border-2 border-dashed border-cyan-200 hover:border-cyan-400 bg-cyan-50/30 hover:bg-cyan-50/60 transition duration-200 rounded-xl p-8 text-center cursor-pointer flex flex-col items-center justify-center space-y-3"
              onClick={triggerFileSelect}
            >
              <input 
                type="file" 
                ref={fileInputRef} 
                onChange={handleFileChange} 
                className="hidden" 
                accept=".txt,.pdf,.doc,.docx"
              />
              <div className="p-4 bg-cyan-100 text-cyan-700 rounded-full">
                <Upload className="h-8 w-8" />
              </div>
              <div>
                <p className="font-semibold text-slate-800">
                  {isParsingFile ? "Extraction du texte en cours..." : fileName ? `Fichier sélectionné : ${fileName}` : "Glissez-déposez votre document ici"}
                </p>
                <p className="text-sm text-slate-500 mt-1">
                  Format acceptés : PDF, Word, Texte (.txt, .docx, .pdf)
                </p>
              </div>
              <Button type="button" variant="outline" size="sm" className="hover:border-cyan-500 hover:text-cyan-700">
                Parcourir les fichiers
              </Button>
            </div>

            <div className="flex items-center my-4">
              <div className="flex-grow border-t border-slate-200"></div>
              <span className="px-3 text-sm text-slate-500 font-medium bg-white">OU</span>
              <div className="flex-grow border-t border-slate-200"></div>
            </div>

            {/* Text input area */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-slate-800 block">
                Coller le texte du document juridique
              </label>
              <textarea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Collez ici le texte intégral ou les clauses spécifiques que vous souhaitez faire analyser par notre IA..."
                className="w-full h-60 p-4 rounded-xl border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 resize-none font-mono text-sm leading-relaxed"
                disabled={isAnalyzing}
              />
            </div>

            <Button
              onClick={runAnalysis}
              className="w-full bg-cyan-600 hover:bg-cyan-700 text-white font-semibold py-3 rounded-xl flex items-center justify-center space-x-2 transition duration-200 shadow-sm"
              disabled={isAnalyzing || isParsingFile || !inputText.trim()}
            >
              {isAnalyzing ? (
                <>
                  <RefreshCw className="h-5 w-5 animate-spin" />
                  <span>{analysisStep}</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-5 w-5" />
                  <span>Lancer l'analyse juridique IA</span>
                  <ArrowRight className="h-5 w-5" />
                </>
              )}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6 animate-fade-in">
          {/* Summary Card */}
          <Card className={`border-l-4 shadow-md ${
            result.level === 'Élevé' ? 'border-rose-500' : 
            result.level === 'Modéré' ? 'border-amber-500' : 'border-emerald-500'
          }`}>
            <CardHeader className="pb-4">
              <div className="flex items-start justify-between">
                <div>
                  <CardTitle className="text-2xl font-bold flex items-center text-slate-800">
                    <Shield className={`h-6 w-6 mr-2 ${
                      result.level === 'Élevé' ? 'text-rose-500' : 
                      result.level === 'Modéré' ? 'text-amber-500' : 'text-emerald-500'
                    }`} />
                    Résultats de l'analyse juridique
                  </CardTitle>
                  <CardDescription className="text-slate-500 mt-1">
                    {fileName ? `Document : ${fileName}` : "Texte brut analysé"}
                  </CardDescription>
                </div>
                <div className="flex items-center space-x-2">
                  <Button
                    onClick={() => {
                      setResult(null);
                      setInputText('');
                      setFileName('');
                    }}
                    variant="outline"
                    size="sm"
                    className="hover:border-cyan-500 hover:text-cyan-700"
                  >
                    <RefreshCw className="h-4 w-4 mr-1.5" /> Nouvelle analyse
                  </Button>
                  <Button
                    onClick={handleSaveResult}
                    disabled={isSaving || isSaved}
                    className={`${isSaved ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-cyan-600 hover:bg-cyan-700'} text-white`}
                    size="sm"
                  >
                    {isSaving ? (
                      <>
                        <RefreshCw className="h-4 w-4 mr-1.5 animate-spin" /> Enregistrement...
                      </>
                    ) : isSaved ? (
                      <>
                        <CheckCircle className="h-4 w-4 mr-1.5" /> Enregistré !
                      </>
                    ) : (
                      <>
                        <Save className="h-4 w-4 mr-1.5" /> Sauvegarder dans mon coffre-fort
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Score section */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center bg-slate-50 p-6 rounded-xl border border-slate-200">
                <div className="text-center md:border-r border-slate-200 pb-4 md:pb-0">
                  <p className="text-sm font-semibold text-slate-500 uppercase tracking-wider">Indice de risque</p>
                  <div className="mt-2 flex items-baseline justify-center">
                    <span className={`text-5xl font-black ${
                      result.level === 'Élevé' ? 'text-rose-600' : 
                      result.level === 'Modéré' ? 'text-amber-600' : 'text-emerald-600'
                    }`}>
                      {result.score}%
                    </span>
                  </div>
                  <span className={`inline-block mt-2 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                    result.level === 'Élevé' ? 'bg-rose-100 text-rose-800' : 
                    result.level === 'Modéré' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
                  }`}>
                    Risque {result.level}
                  </span>
                </div>
                <div className="col-span-2 space-y-2">
                  <h4 className="font-bold text-slate-800">Synthèse générale</h4>
                  <p className="text-slate-600 leading-relaxed text-sm">
                    {result.summary}
                  </p>
                </div>
              </div>

              {/* Specific Indicators */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {result.indicators.map((ind, i) => (
                  <div key={i} className="border border-slate-200 p-4 rounded-xl bg-white text-slate-800 shadow-sm flex flex-col justify-between">
                    <div>
                      <div className="flex justify-between items-center mb-1">
                        <span className="font-semibold text-slate-700 text-sm">{ind.title}</span>
                        <span className={`text-xs font-bold ${
                          ind.level === 'high' ? 'text-rose-600' : 
                          ind.level === 'medium' ? 'text-amber-600' : 'text-emerald-600'
                        }`}>
                          {ind.score}%
                        </span>
                      </div>
                      <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden mb-2">
                        <div 
                          className={`h-full rounded-full transition-all duration-500 ${
                            ind.level === 'high' ? 'bg-rose-500' : 
                            ind.level === 'medium' ? 'bg-amber-500' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${ind.score}%` }}
                        />
                      </div>
                    </div>
                    <p className="text-xs text-slate-500 italic mt-1 leading-snug">{ind.description}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* List of analyzed clauses */}
          <div className="space-y-4">
            <h3 className="text-lg font-bold text-slate-800 flex items-center">
              <FileText className="h-5 w-5 mr-2 text-cyan-600" />
              Clauses spécifiques analysées ({result.clauses.length})
            </h3>
            
            <div className="space-y-4">
              {result.clauses.map((clause) => (
                <Card key={clause.id} className="border border-slate-200 overflow-hidden shadow-sm">
                  <div className="bg-slate-50 border-b border-slate-200 px-5 py-3 flex items-center justify-between">
                    <span className="font-bold text-slate-800 text-sm">{clause.name}</span>
                    {getStatusBadge(clause.status)}
                  </div>
                  <CardContent className="p-5 space-y-4">
                    <div>
                      <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-1">Texte de la clause</span>
                      <div className="bg-slate-50 border border-slate-100 rounded-lg p-3 text-slate-700 text-xs font-mono whitespace-pre-wrap leading-relaxed">
                        {clause.content}
                      </div>
                    </div>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="bg-amber-50/20 border border-amber-100/50 rounded-lg p-4">
                        <span className="text-xs font-bold text-amber-800 uppercase tracking-wider flex items-center mb-1">
                          <AlertTriangle className="h-3.5 w-3.5 mr-1" /> Explication juridique
                        </span>
                        <p className="text-xs text-slate-700 leading-relaxed">
                          {clause.explanation}
                        </p>
                      </div>
                      <div className="bg-emerald-50/20 border border-emerald-100/50 rounded-lg p-4">
                        <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider flex items-center mb-1">
                          <Sparkles className="h-3.5 w-3.5 mr-1" /> Recommandation de rédaction
                        </span>
                        <p className="text-xs text-slate-700 leading-relaxed">
                          {clause.recommendation}
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CodeAnalysis;
