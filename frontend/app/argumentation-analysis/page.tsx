'use client';

import React, { useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
 GitBranch,
 Search,
 Loader2,
 ChevronDown,
 ChevronUp,
 ExternalLink,
 Shield,
 AlertTriangle,
 CheckCircle,
 BookOpen,
 Target,
 X,
} from 'lucide-react';
import {
 PageContainer,
 BaseCard,
 Badge,
 AIDisclaimerBadge,
 LoadingIndicator,
 ErrorCard,
 Button,
} from '@/lib/styles/components';
import { PageHeader } from '@/components/charts/layout';
import {
 analyzeArguments,
 type AnalyzeArgumentsResponse,
 type ArgumentResult,
} from '@/lib/api';
import { cleanDocumentIdForUrl } from '@/lib/document-utils';

const REASONING_PATTERN_LABELS: Record<string, { label: string; description: string }> = {
 deductive: { label: 'Deductive', description: 'Applying general rule to specific case' },
 analogical: { label: 'Analogical', description: 'Comparing to similar cases' },
 policy: { label: 'Policy-based', description: 'Based on policy objectives or legislative intent' },
 textual: { label: 'Textual', description: 'Strict interpretation of statutory text' },
 teleological: { label: 'Teleological', description: 'Purpose-based interpretation' },
};

const STRENGTH_CONFIG: Record<string, { icon: React.ElementType; color: string; bgColor: string }> = {
  strong: { icon: CheckCircle, color: 'text-foreground', bgColor: 'bg-foreground' },
  moderate: { icon: Shield, color: 'text-ink-soft', bgColor: 'bg-ink-muted' },
  weak: { icon: AlertTriangle, color: 'text-ink-muted', bgColor: 'bg-rule-strong' },
};

const ArgumentCard = React.memo(function ArgumentCard({
 argument,
 index,
 isStrongest,
 onViewDocument,
}: {
 argument: ArgumentResult;
 index: number;
 isStrongest: boolean;
 onViewDocument: (documentId: string) => void;
}) {
 const [isExpanded, setIsExpanded] = useState(false);
 const strengthConfig = STRENGTH_CONFIG[argument.strength] || STRENGTH_CONFIG.moderate;
 const StrengthIcon = strengthConfig.icon;
 const patternInfo = REASONING_PATTERN_LABELS[argument.reasoning_pattern] || {
 label: argument.reasoning_pattern,
 description: '',
 };

 return (
 <BaseCard clickable={false} variant="light" className="rounded-lg border border-border">
 <div className="space-y-3">
 {/* Header row */}
 <div className="flex items-start justify-between gap-3">
 <div className="flex items-start gap-3 min-w-0 flex-1">
 <span className="w-6 shrink-0 pt-0.5 text-sm tabular-nums text-ink-muted">{index + 1}</span>
 <div className="min-w-0 flex-1">
 <div className="flex items-center gap-2">
 <h3 className="font-medium text-base leading-tight text-foreground">
 {argument.title}
 </h3>
 {isStrongest && (
 <Badge variant="default"className="text-xs">
 Strongest
 </Badge>
 )}
 </div>
 <div className="flex flex-wrap items-center gap-2 mt-1">
 <Badge variant="secondary"className="text-xs">
 {argument.party}
 </Badge>
 <Badge variant="outline"className="text-xs">
 {patternInfo.label}
 </Badge>
 </div>
 </div>
 </div>

 {/* Strength badge */}
 <div className="flex shrink-0 items-center gap-1.5">
 <StrengthIcon className="size-4 text-ink-muted" aria-hidden />
 <span className={`text-xs font-medium capitalize ${strengthConfig.color}`}>
 {argument.strength}
 </span>
 </div>
 </div>

 {/* Conclusion */}
 <div className="pl-9">
 <div className="flex items-start gap-2">
 <Target className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
 <div>
 <span className="text-[13px] font-medium text-ink-soft">
 Conclusion
 </span>
 <p className="text-sm text-foreground mt-0.5 leading-relaxed">
 {argument.conclusion}
 </p>
 </div>
 </div>
 </div>

 {/* Strength explanation */}
 <p className="pl-9 text-xs text-muted-foreground leading-relaxed">
 {argument.strength_explanation}
 </p>

 {/* Expandable details */}
 <div className="pl-9">
 <button
 onClick={() => setIsExpanded(!isExpanded)}
 className="-ml-2 flex h-8 items-center gap-1 rounded-md px-2 text-sm font-medium text-primary transition-colors hover:bg-muted active:bg-muted"
 >
 {isExpanded ? <ChevronUp className="size-3.5"/> : <ChevronDown className="size-3.5"/>}
 {isExpanded ? 'Hide details' : 'Show premises, counter-arguments & references'}
 </button>

 {isExpanded && (
 <div className="mt-3 space-y-4 pt-3 border-t border-border/50">
 {/* Factual premises */}
 {argument.factual_premises.length > 0 && (
 <div>
 <span className="text-[13px] font-medium text-ink-soft">
 Factual premises
 </span>
 <ul className="mt-1.5 space-y-1">
 {argument.factual_premises.map((premise, idx) => (
 <li key={idx} className="text-sm text-foreground flex items-start gap-2">
 <span className="text-muted-foreground mt-1">-</span>
 <span>{premise}</span>
 </li>
 ))}
 </ul>
 </div>
 )}

 {/* Legal premises */}
 {argument.legal_premises.length > 0 && (
 <div>
 <span className="text-[13px] font-medium text-ink-soft">
 Legal premises
 </span>
 <ul className="mt-1.5 space-y-1">
 {argument.legal_premises.map((premise, idx) => (
 <li key={idx} className="text-sm text-foreground flex items-start gap-2">
 <BookOpen className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
 <span>{premise}</span>
 </li>
 ))}
 </ul>
 </div>
 )}

 {/* Counter-arguments */}
 {argument.counter_arguments.length > 0 && (
 <div>
 <span className="text-[13px] font-medium text-ink-soft">
 Counter-arguments
 </span>
 <ul className="mt-1.5 space-y-1">
 {argument.counter_arguments.map((counter, idx) => (
 <li key={idx} className="text-sm text-foreground flex items-start gap-2">
 <AlertTriangle className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
 <span>{counter}</span>
 </li>
 ))}
 </ul>
 </div>
 )}

 {/* Legal references */}
 {argument.legal_references.length > 0 && (
 <div>
 <span className="text-[13px] font-medium text-ink-soft">
 Legal references
 </span>
 <div className="flex flex-wrap gap-1.5 mt-1.5">
 {argument.legal_references.map((ref, idx) => (
 <Badge key={idx} variant="outline"className="text-xs">
 {ref}
 </Badge>
 ))}
 </div>
 </div>
 )}

 {/* Source section */}
 {argument.source_section && (
 <div className="text-xs text-muted-foreground">
 Source: {argument.source_section}
 </div>
 )}
 </div>
 )}
 </div>
 </div>
 </BaseCard>
 );
});
ArgumentCard.displayName = 'ArgumentCard';

function OverallAnalysisCard({
 analysis,
 argumentCount,
}: {
 analysis: AnalyzeArgumentsResponse['overall_analysis'];
 argumentCount: number;
}) {
 return (
 <BaseCard clickable={false} variant="light" className="rounded-lg border border-border">
 <div className="space-y-4">
 <h3 className="font-medium text-base text-foreground">Overall analysis</h3>

 <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
 <div className="flex flex-col gap-0.5 rounded-md border border-border p-3">
 <div className="text-[13px] text-ink-soft">Arguments found</div>
 <div className="text-xl font-medium tabular-nums text-foreground">{argumentCount}</div>
 </div>
 <div className="flex flex-col-reverse justify-end gap-0.5 rounded-md border border-border p-3">
 <div className="text-base font-medium capitalize text-foreground">
 {REASONING_PATTERN_LABELS[analysis.dominant_reasoning_pattern]?.label || analysis.dominant_reasoning_pattern}
 </div>
 <div className="text-[13px] text-ink-soft">Dominant pattern</div>
 </div>
 <div className="col-span-2 flex flex-col-reverse justify-end gap-0.5 rounded-md border border-border p-3">
 <div className="text-xl font-medium tabular-nums text-foreground">
 {analysis.key_disputes.length}
 </div>
 <div className="text-[13px] text-ink-soft">Key disputes</div>
 </div>
 </div>

 {/* Argument flow */}
 <div>
 <span className="text-[13px] font-medium text-ink-soft">
 Argument flow
 </span>
 <p className="text-sm text-foreground mt-1 leading-relaxed">
 {analysis.argument_flow}
 </p>
 </div>

 {/* Key disputes */}
 {analysis.key_disputes.length > 0 && (
 <div>
 <span className="text-[13px] font-medium text-ink-soft">
 Key disputes
 </span>
 <ul className="mt-1.5 space-y-1">
 {analysis.key_disputes.map((dispute, idx) => (
 <li key={idx} className="text-sm text-foreground flex items-start gap-2">
 <span className="text-muted-foreground mt-1">-</span>
 <span>{dispute}</span>
 </li>
 ))}
 </ul>
 </div>
 )}
 </div>
 </BaseCard>
 );
}

export default function ArgumentationAnalysisPage() {
 const router = useRouter();
 const [documentIds, setDocumentIds] = useState<string[]>([]);
 const [currentDocId, setCurrentDocId] = useState('');
 const [focusAreas, setFocusAreas] = useState<string[]>([]);
 const [currentFocusArea, setCurrentFocusArea] = useState('');
 const [detailLevel, setDetailLevel] = useState<'basic' | 'detailed'>('detailed');
 const [isLoading, setIsLoading] = useState(false);
 const [error, setError] = useState<string | null>(null);
 const [results, setResults] = useState<AnalyzeArgumentsResponse | null>(null);

 const handleAddDocumentId = useCallback(() => {
 const trimmed = currentDocId.trim();
 if (trimmed && !documentIds.includes(trimmed)) {
 setDocumentIds((prev) => [...prev, trimmed]);
 setCurrentDocId('');
 }
 }, [currentDocId, documentIds]);

 const handleRemoveDocumentId = useCallback((id: string) => {
 setDocumentIds((prev) => prev.filter((d) => d !== id));
 }, []);

 const handleAddFocusArea = useCallback(() => {
 const trimmed = currentFocusArea.trim();
 if (trimmed && !focusAreas.includes(trimmed)) {
 setFocusAreas((prev) => [...prev, trimmed]);
 setCurrentFocusArea('');
 }
 }, [currentFocusArea, focusAreas]);

 const handleRemoveFocusArea = useCallback((area: string) => {
 setFocusAreas((prev) => prev.filter((a) => a !== area));
 }, []);

 const handleAnalyze = useCallback(async () => {
 if (documentIds.length === 0) {
 setError('Please add at least one document ID to analyze.');
 return;
 }

 setIsLoading(true);
 setError(null);

 try {
 const response = await analyzeArguments({
 document_ids: documentIds,
 focus_areas: focusAreas.length > 0 ? focusAreas : undefined,
 detail_level: detailLevel,
 });

 setResults(response);
 } catch (err) {
 setError(err instanceof Error ? err.message : 'An unexpected error occurred.');
 } finally {
 setIsLoading(false);
 }
 }, [documentIds, focusAreas, detailLevel]);

 const handleKeyDownDocId = useCallback(
 (e: React.KeyboardEvent) => {
 if (e.key === 'Enter') {
 e.preventDefault();
 handleAddDocumentId();
 }
 },
 [handleAddDocumentId]
 );

 const handleKeyDownFocusArea = useCallback(
 (e: React.KeyboardEvent) => {
 if (e.key === 'Enter') {
 e.preventDefault();
 handleAddFocusArea();
 }
 },
 [handleAddFocusArea]
 );

 const handleViewDocument = useCallback(
 (documentId: string) => {
 const cleanId = cleanDocumentIdForUrl(documentId);
 router.push(`/documents/${cleanId}?from=argumentation`);
 },
 [router]
 );

 const strengthDistribution = useMemo(() => {
 if (!results) return null;
 const counts = { strong: 0, moderate: 0, weak: 0 };
 for (const arg of results.arguments) {
 counts[arg.strength]++;
 }
 return counts;
 }, [results]);

 return (
 <PageContainer width="standard" fillViewport>
 {/* Header */}
 <div className="flex flex-col gap-4">
 <PageHeader
 title="Argumentation analysis"
 description="Breaks the arguments in chosen judgments into premises, conclusions, reasoning patterns and counter-arguments."
 />
 <AIDisclaimerBadge />
 </div>

 {/* Configuration */}
 <div className="space-y-4">
 {/* Document IDs input */}
 <BaseCard clickable={false} variant="light" className="rounded-lg border border-border">
 <div className="space-y-3">
 <label className="text-[13px] font-medium text-ink-soft">
 Judgments to analyze, by document ID
 </label>
 <div className="flex gap-2">
 <input
 type="text"
 value={currentDocId}
 onChange={(e) => setCurrentDocId(e.target.value)}
 onKeyDown={handleKeyDownDocId}
 placeholder="Document ID, then Enter"
 className="h-9 min-w-0 flex-1 rounded-md border border-input bg-card px-3 text-sm text-foreground placeholder:text-ink-muted transition-colors focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
 />
 <Button
 onClick={handleAddDocumentId}
 disabled={!currentDocId.trim()}
 >
 Add
 </Button>
 </div>
 {documentIds.length > 0 && (
 <div className="flex flex-wrap gap-2">
 {documentIds.map((id) => (
 <Badge
 key={id}
 variant="outline"
 className="text-xs flex items-center gap-1 pr-1 rounded-md border-border"
 >
 {id}
 <button
 onClick={() => handleRemoveDocumentId(id)}
 aria-label={`Remove ${id}`}
 className="p-0.5 rounded-md hover:bg-muted-foreground/20 transition-colors"
 >
 <X className="size-4" aria-hidden />
 </button>
 </Badge>
 ))}
 </div>
 )}
 <p className="text-xs leading-5 text-ink-muted">
 Add up to 5 document IDs. You can find IDs on the Search and Documents pages.
 </p>
 </div>
 </BaseCard>

 {/* Focus areas and detail level */}
 <BaseCard clickable={false} variant="light" className="rounded-lg border border-border">
 <div className="space-y-4">
 {/* Focus areas */}
 <div className="space-y-2">
 <label className="text-[13px] font-medium text-ink-soft">
 Focus areas <span className="font-normal text-ink-muted">optional</span>
 </label>
 <div className="flex gap-2">
 <input
 type="text"
 value={currentFocusArea}
 onChange={(e) => setCurrentFocusArea(e.target.value)}
 onKeyDown={handleKeyDownFocusArea}
 placeholder="For example VAT deductions or transfer pricing"
 className="h-9 min-w-0 flex-1 rounded-md border border-input bg-card px-3 text-sm text-foreground placeholder:text-ink-muted transition-colors focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
 />
 <Button
 onClick={handleAddFocusArea}
 disabled={!currentFocusArea.trim()}
 variant="outline"
 >
 Add
 </Button>
 </div>
 {focusAreas.length > 0 && (
 <div className="flex flex-wrap gap-2">
 {focusAreas.map((area) => (
 <Badge
 key={area}
 variant="outline"
 className="text-xs flex items-center gap-1 pr-1 rounded-md border-border"
 >
 {area}
 <button
 onClick={() => handleRemoveFocusArea(area)}
 aria-label={`Remove ${area}`}
 className="p-0.5 rounded-md hover:bg-muted-foreground/20 transition-colors"
 >
 <X className="size-4" aria-hidden />
 </button>
 </Badge>
 ))}
 </div>
 )}
 </div>

 {/* Detail level */}
 <div className="space-y-2">
 <label className="text-[13px] font-medium text-ink-soft">
 Detail level
 </label>
 <div className="flex flex-wrap gap-2">
 {(['basic', 'detailed'] as const).map((level) => (
 <button
 key={level}
 onClick={() => setDetailLevel(level)}
 aria-pressed={detailLevel === level}
 className={`h-9 whitespace-nowrap rounded-md border px-3 text-sm transition-colors active:scale-[0.98] ${
 detailLevel === level
 ? 'border-primary bg-selection font-medium text-foreground'
 : 'border-input bg-card text-ink-soft hover:bg-muted hover:text-foreground'
 }`}
 >
 {level === 'basic' ? 'Main arguments' : 'Full analysis'}
 </button>
 ))}
 </div>
 </div>

 {/* Analyze button */}
 <Button
 onClick={handleAnalyze}
 disabled={isLoading || documentIds.length === 0}
 className="w-full sm:w-auto sm:min-w-44 sm:self-start"
 >
 {isLoading ? (
 <Loader2 className="animate-spin" aria-hidden />
 ) : (
 <Search aria-hidden />
 )}
 Analyze arguments
 </Button>
 </div>
 </BaseCard>
 </div>

 {/* Loading state */}
 {isLoading && (
 <LoadingIndicator
 variant="centered"
 size="lg"
 message="Analyzing legal arguments..."
 subtitle="Identifying premises, conclusions, and reasoning patterns"
 />
 )}

 {/* Error state */}
 {error && !isLoading && (
 <ErrorCard title="Analysis Error"message={error} />
 )}

 {/* Results */}
 {results && !isLoading && (
 <div className="space-y-4">
 {/* Overall analysis */}
 <OverallAnalysisCard
 analysis={results.overall_analysis}
 argumentCount={results.argument_count}
 />

 {/* Strength distribution */}
 {strengthDistribution && (
 <div className="flex items-center gap-4 px-1">
 <span className="text-xs text-muted-foreground">Strength:</span>
 {(['strong', 'moderate', 'weak'] as const).map((level) => {
 const config = STRENGTH_CONFIG[level];
 const count = strengthDistribution[level];
 if (count === 0) return null;
 return (
 <div key={level} className="flex items-center gap-1">
 <div className={`w-2 h-2 rounded-full ${config.bgColor}`} />
 <span className="text-xs text-muted-foreground capitalize">
 {level}: {count}
 </span>
 </div>
 );
 })}
 </div>
 )}

 {/* Arguments list */}
 <div className="space-y-3">
 <h2 className="text-lg font-medium text-foreground">
 Arguments ({results.argument_count})
 </h2>
 {results.arguments.map((argument, idx) => (
 <ArgumentCard
 key={idx}
 argument={argument}
 index={idx}
 isStrongest={idx === results.overall_analysis.strongest_argument_index}
 onViewDocument={handleViewDocument}
 />
 ))}
 </div>

 {/* Document links */}
 {results.document_ids.length > 0 && (
 <div className="flex flex-wrap items-center gap-2 pt-2">
 <span className="text-xs text-muted-foreground">Analyzed documents:</span>
 {results.document_ids.map((docId) => (
 <button
 key={docId}
 onClick={() => handleViewDocument(docId)}
 className="-ml-2 flex h-8 items-center gap-1 rounded-md px-2 text-sm font-medium text-primary transition-colors hover:bg-muted active:bg-muted"
 >
 <ExternalLink className="size-4" aria-hidden />
 <span className="max-w-[150px] truncate">{docId}</span>
 </button>
 ))}
 </div>
 )}
 </div>
 )}

 {/* Empty state before analysis */}
 {!results && !isLoading && !error && (
 <section aria-labelledby="argument-empty-title" className="rounded-lg border border-border bg-card px-6 py-12 sm:px-12">
 <div className="mx-auto flex max-w-xl flex-col items-center text-center">
 <GitBranch className="size-5 text-ink-muted" aria-hidden />
 <h2 id="argument-empty-title" className="mt-4 text-lg font-medium text-foreground">No judgments added</h2>
 <p className="mt-2 text-[15px] leading-6 text-ink-soft">
 Add document IDs above to break their arguments into premises, conclusions, reasoning patterns and counter-arguments.
 </p>
 </div>
 <div className="mx-auto mt-12 max-w-4xl border-t border-border pt-8">
 <h3 className="text-sm font-medium text-foreground">What the analysis finds</h3>
 <dl className="mt-4 grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
 {[
 ['Premises', 'The factual claims and legal rules each argument rests on.'],
 ['Conclusions', 'What each party concludes from its premises.'],
 ['Reasoning patterns', 'Whether the reasoning is deductive, analogical, policy-based, textual or teleological.'],
 ['Counter-arguments', 'Weak points and counter-arguments for each position.'],
 ].map(([term, text]) => (
 <div key={term} className="flex flex-col gap-1">
 <dt className="text-sm font-medium text-foreground">{term}</dt>
 <dd className="text-sm leading-5 text-ink-soft">{text}</dd>
 </div>
 ))}
 </dl>
 </div>
 </section>
 )}
 </PageContainer>
 );
}
