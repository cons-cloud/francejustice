import json
import re

from rest_framework.decorators import api_view
from rest_framework.response import Response

from app.ai.views import _provider_chain, sanitize_sensitive_data_dlp

LEGAL_SEARCH_SYSTEM = """Tu es un moteur de recherche juridique expert (France Justice).
Pour la question de l'utilisateur, produis UNIQUEMENT un objet JSON valide (aucun texte autour, aucune balise markdown) avec cette structure exacte :
{
  "explanation": "Analyse juridique détaillée en français (2-4 paragraphes) : cadre légal, articles et jurisprudence pertinents, recommandations pratiques.",
  "results": [
    {
      "title": "Titre précis de la référence (ex: 'Article 1382 du Code civil')",
      "type": "article" | "jurisprudence" | "doctrine",
      "content": "Texte ou résumé fidèle de la référence (2-4 phrases)",
      "relevance": <entier 50-100>,
      "source": "Source exacte (ex: 'Code civil', 'Cass. soc. 3 nov. 2010')",
      "date": "AAAA-MM-JJ ou 'N/A'"
    }
  ]
}
Retourne 3 à 6 résultats les plus pertinents. N'invente jamais de fausses références : si tu n'es pas certain d'une jurisprudence, indique-le dans content."""


def _extract_json(text: str):
    """Extrait le premier objet JSON d'une réponse LLM (tolère les balises ```json)."""
    if not text:
        return None
    cleaned = text.strip()
    fence = re.search(r'```(?:json)?\s*(\{.*?\})\s*```', cleaned, re.DOTALL)
    if fence:
        cleaned = fence.group(1)
    else:
        start = cleaned.find('{')
        end = cleaned.rfind('}')
        if start == -1 or end == -1 or end <= start:
            return None
        cleaned = cleaned[start:end + 1]
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        return None


@api_view(['POST'])
def legal_search(request):
    query = (request.data.get('query') or '').strip()
    if not query:
        return Response({'error': 'Requête vide'}, status=400)
    if len(query) > 4000:
        query = query[:4000]

    prompt = sanitize_sensitive_data_dlp(query)
    result = _provider_chain(
        prompt=prompt,
        system_prompt=LEGAL_SEARCH_SYSTEM,
        preferred='groq',
        formatted_history=[],
        raw_history=[],
    )

    if 'error' in result or not result.get('text'):
        return Response(result if 'error' in result else {'error': 'Réponse IA vide'}, status=200)

    raw_text = result['text']
    parsed = _extract_json(raw_text)

    if parsed and isinstance(parsed, dict):
        explanation = str(parsed.get('explanation') or raw_text)
        items = parsed.get('results')
        results = []
        if isinstance(items, list):
            for i, item in enumerate(items[:8]):
                if not isinstance(item, dict):
                    continue
                rtype = item.get('type')
                if rtype not in ('article', 'jurisprudence', 'doctrine'):
                    rtype = 'article'
                try:
                    relevance = int(item.get('relevance') or 70)
                except (TypeError, ValueError):
                    relevance = 70
                relevance = max(0, min(100, relevance))
                results.append({
                    'id': i + 1,
                    'title': str(item.get('title') or f'Référence {i + 1}')[:300],
                    'type': rtype,
                    'content': str(item.get('content') or '')[:2000],
                    'relevance': relevance,
                    'source': str(item.get('source') or 'Droit français')[:200],
                    'date': str(item.get('date') or 'N/A')[:20],
                    'aiExplanation': '',
                })
        return Response({
            'status': 'ok',
            'explanation': explanation,
            'results': results,
            'provider_used': result.get('provider_used'),
            'model_used': result.get('model_used'),
        })

    # Réponse non-JSON : on retourne le texte brut comme explication
    return Response({
        'status': 'ok',
        'explanation': raw_text,
        'results': [],
        'provider_used': result.get('provider_used'),
        'model_used': result.get('model_used'),
    })


@api_view(['GET'])
def get_articles(request):
    code = (request.query_params.get('code') or 'civil').strip().lower()
    allowed = {'civil', 'penal', 'travail', 'commerce', 'administratif', 'consommation'}
    if code not in allowed:
        code = 'civil'
    prompt = f"Liste les 8 articles les plus importants du {code} et du droit français lié, au format JSON : {{\"articles\": [{{\"reference\": \"...\", \"title\": \"...\", \"summary\": \"...\"}}]}}"
    result = _provider_chain(prompt, LEGAL_SEARCH_SYSTEM, 'groq', [], [])
    if 'error' in result or not result.get('text'):
        return Response(result if 'error' in result else {'error': 'Réponse IA vide'}, status=200)
    parsed = _extract_json(result['text'])
    articles = parsed.get('articles') if isinstance(parsed, dict) else None
    return Response({
        'status': 'ok',
        'code': code,
        'articles': articles if isinstance(articles, list) else [],
        'provider_used': result.get('provider_used'),
        'raw': result['text'] if not articles else None,
    })
