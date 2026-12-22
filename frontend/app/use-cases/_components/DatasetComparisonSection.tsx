'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { BivariateBarChart } from '@/components/charts/BivariateBarChart';
import { HorizontalBarChart } from '@/components/charts/HorizontalBarChart';
import { Headline } from '@/components/editorial';
import {
  editorialCategorical,
  editorialPlotConfig,
  editorialPlotLayout,
  editorialSeries,
} from '@/lib/charts/editorial-plot';
import stats from '@/lib/stats/dataset-comparison-stats.json';

/** Anchor the legacy `/dataset-comparison` URL redirects to (B7). */
export const DATASET_COMPARISON_ANCHOR = 'dataset-comparison';

const Plot = dynamic(
  async () => {
    const plotly = await import('plotly.js-dist');
    const createPlotlyComponent = (await import('react-plotly.js/factory')).default;
    return createPlotlyComponent(plotly);
  },
  { ssr: false }
);

const UK = editorialSeries.uk;
const PL = editorialSeries.pl;
const UK_SOFT = editorialSeries.ukSoft;
const PL_SOFT = editorialSeries.plSoft;

/**
 * Ranked editorial list, replaces a horizontal-bar Plot for top-N rankings.
 * Renders each entry as: rank · display-face name with hairline progress rule
 * · tabular numeral. Designed for the "Most Active Judges" figures.
 */
function RankedList({ items, color }: {
  items: { name: string; count: number }[];
  color: string;
}) {
  const max = items[0]?.count ?? 1;
  return (
    <ol className="flex flex-col gap-3">
      {items.map((item, i) => {
        const pct = Math.max(2, (item.count / max) * 100);
        return (
          <li
            key={`${i}-${item.name}`}
            className="grid grid-cols-[1.5rem_1fr_3.5rem] items-baseline gap-3"
          >
            <span className="text-sm tabular-nums text-ink-muted">
              {i + 1}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm leading-5 text-foreground">
                {item.name}
              </span>
              <span aria-hidden className="mt-1.5 block h-1 overflow-hidden rounded-full bg-muted">
                <span
                  className="block h-full rounded-full"
                  style={{ width: `${pct}%`, backgroundColor: color }}
                />
              </span>
            </span>
            <span className="text-right text-sm tabular-nums text-foreground">
              {item.count}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** One block of the report: a sentence-case heading with a short description. */
function Block({ title, description, children }: {
  numeral?: string;
  eyebrow?: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex max-w-3xl flex-col gap-1">
        <h2 className="text-lg font-medium leading-7 text-foreground">{title}</h2>
        {description && <p className="text-sm leading-5 text-ink-soft">{description}</p>}
      </div>
      {children}
    </section>
  );
}

/** A chart card: title, the chart, then the reading of it and its source. */
function Figure({ title, caption, source, children }: {
  figure?: string;
  eyebrow?: string;
  featured?: boolean;
  title: string;
  caption?: string;
  source?: string;
  children: React.ReactNode;
}) {
  return (
    <figure className="flex min-w-0 flex-col rounded-lg border border-border bg-card p-5 sm:p-6">
      <h3 className="text-base font-medium leading-6 text-foreground">{title}</h3>
      <div className="mt-4 min-w-0 flex-1">{children}</div>
      {(caption || source) && (
        <figcaption className="mt-4 flex flex-col gap-2 border-t border-border pt-4">
          {caption && <p className="text-sm leading-6 text-ink-soft">{caption}</p>}
          {source && <p className="text-xs text-ink-muted">Source: {source}</p>}
        </figcaption>
      )}
    </figure>
  );
}

/** One measure for both corpora, UK on the left and Poland on the right. */
function DualStat({ label, ukValue, plValue, format = '' }: {
  label: string;
  ukValue: number;
  plValue: number;
  format?: string;
}) {
  const fmt = (v: number) => (
    <>
      {v.toLocaleString('en-GB')}
      {format && <span className="text-sm font-normal text-ink-muted">{format}</span>}
    </>
  );
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-5">
      <p className="text-[13px] font-medium leading-5 text-ink-soft">{label}</p>
      <dl className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-ink-muted">UK</dt>
          <dd className="text-xl font-medium tabular-nums text-foreground">{fmt(ukValue)}</dd>
        </div>
        <div className="flex flex-col gap-0.5 border-l border-border pl-3">
          <dt className="text-xs text-ink-muted">Poland</dt>
          <dd className="text-xl font-medium tabular-nums text-foreground">{fmt(plValue)}</dd>
        </div>
      </dl>
    </div>
  );
}

/**
 * Static UK vs PL corpus comparison, rendered as a section of `/use-cases`.
 *
 * It used to be its own auth-gated route, `/dataset-comparison`; the prune
 * plan (Batch B, item B7) folded it in here. Every figure comes from the
 * bundled `dataset-comparison-stats.json`, so the section makes no request.
 * `next.config.ts` redirects the old URL to `/use-cases#dataset-comparison`.
 */
export function DatasetComparisonSection(): React.JSX.Element {
  // Year distribution (aligned across both corpora)
  const allYears = Array.from(new Set([
    ...Object.keys(stats.uk.year_distribution),
    ...Object.keys(stats.pl.year_distribution),
  ])).sort();
  const ukYearCounts = allYears.map(y => (stats.uk.year_distribution as Record<string, number>)[y] || 0);
  const plYearCounts = allYears.map(y => (stats.pl.year_distribution as Record<string, number>)[y] || 0);

  // Length distribution
  const lengthBuckets = ['<5K', '5-10K', '10-20K', '20-30K', '30-50K', '50-100K', '>100K'];
  const ukLengths = lengthBuckets.map(b => (stats.uk.length_distribution as Record<string, number>)[b] || 0);
  const plLengths = lengthBuckets.map(b => (stats.pl.length_distribution as Record<string, number>)[b] || 0);

  // Word distribution
  const wordBuckets = ['<1K', '1-2K', '2-3K', '3-5K', '5-10K', '>10K'];
  const ukWords = wordBuckets.map(b => (stats.uk.word_distribution as Record<string, number>)[b] || 0);
  const plWords = wordBuckets.map(b => (stats.pl.word_distribution as Record<string, number>)[b] || 0);

  // Panel size distribution
  const allPanelSizes = Array.from(new Set([
    ...Object.keys(stats.uk.panel_size_distribution),
    ...Object.keys(stats.pl.panel_size_distribution),
  ])).sort((a, b) => parseInt(a) - parseInt(b));
  const ukPanels = allPanelSizes.map(s => (stats.uk.panel_size_distribution as Record<string, number>)[s] || 0);
  const plPanels = allPanelSizes.map(s => (stats.pl.panel_size_distribution as Record<string, number>)[s] || 0);
  const panelLabels = allPanelSizes.map(s => `${s} judge${parseInt(s) !== 1 ? 's' : ''}`);

  // Court distribution, sorted by count.
  const ukCourts = Object.entries(stats.uk.court_distribution)
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({
      name: name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
      count,
    }));

  // Polish court names in the source data appear with two spellings of the
  // city stem ("Apelacyjnyw Warszawie" vs "Apelacyjny w Warszawie"). Normalize
  // and merge before ranking so the bar chart shows true volume per division.
  const plCourtsMap = new Map<string, number>();
  for (const [rawName, count] of Object.entries(stats.pl.court_distribution)) {
    const name = rawName
      .replace(/Apelacyjnywe\s/g, 'Apelacyjny we ')
      .replace(/Apelacyjnyw\s/g, 'Apelacyjny w ')
      .replace(/\s+/g, ' ')
      .trim();
    plCourtsMap.set(name, (plCourtsMap.get(name) ?? 0) + count);
  }
  const plCourts = Array.from(plCourtsMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 11)
    .map(([name, count]) => ({ name, count }));

  // Top judges
  const ukJudges = stats.uk.judges.top_10;
  const plJudges = stats.pl.judges.top_10;

  // Vocabulary domain words (filter stop words)
  const stopWords = new Set(['the','of','to','that','in','and','a','was','he','on','is','it','had','not','for','as','be','by','his','which','s','at','this','with','have','or','an','we','were','mr','there','she','from','her','no','would','but','any','said','they','if','are',
    'w','k','z','i','na','1','nie','do','o','się','2','a','p','r','to','co','od','tym','jest','3','4','po','jak','s','m','za','zw','przez','jego','tego']);
  const ukDomainWords = stats.uk.vocabulary.top_50_words
    .filter(w => !stopWords.has(w.word))
    .slice(0, 15)
    .map(w => ({ name: w.word, count: w.count }));
  const plDomainWords = stats.pl.vocabulary.top_50_words
    .filter(w => !stopWords.has(w.word))
    .slice(0, 15)
    .map(w => ({ name: w.word, count: w.count }));

  // Polish keywords (crime types)
  const plKeywords = stats.pl.keyword_distribution
    .slice(0, 15)
    .map(k => ({ name: k.keyword, count: k.count }));

  // Judgment type distribution (PL), top 5 + "Other" rollup so 13/6/4/2-case
  // slivers don't fragment the donut.
  const judgmentTypesAll = Object.entries(stats.pl.judgment_type_distribution)
    .sort((a, b) => b[1] - a[1]);
  const judgmentTypes: Array<[string, number]> = judgmentTypesAll.length <= 6
    ? (judgmentTypesAll as Array<[string, number]>)
    : [
        ...(judgmentTypesAll.slice(0, 5) as Array<[string, number]>),
        ['Other', judgmentTypesAll.slice(5).reduce((s, [, c]) => s + c, 0)] as [string, number],
      ];

  // Decade distribution
  const decadeKeys = Object.keys(stats.uk.decade_distribution);
  const ukDecades = Object.values(stats.uk.decade_distribution);
  const plDecades = Object.values(stats.pl.decade_distribution);

  return (
    <section
      id={DATASET_COMPARISON_ANCHOR}
      aria-labelledby="dataset-comparison-heading"
      className="flex scroll-mt-24 flex-col gap-10 text-foreground"
    >
      <header className="flex flex-col gap-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex max-w-2xl flex-col gap-2">
            <Headline as="h2" id="dataset-comparison-heading">UK and Polish datasets compared</Headline>
            <p className="text-[15px] leading-6 text-ink-soft">
              Criminal appeal judgments from both jurisdictions, 2003 to 2024: <span className="tabular-nums">6,050</span> from the Court of Appeal, Criminal Division and <span className="tabular-nums">6,050</span> from Polish courts of appeal, criminal divisions.
            </p>
          </div>
          <Link
            href="/compare"
            className="inline-flex h-9 shrink-0 items-center rounded-md border border-input bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted active:scale-[0.98]"
          >
            Compare on your own filter
          </Link>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-soft">
          <span className="flex items-center gap-2">
            <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: UK }} />
            UK, Court of Appeal, Criminal Division
          </span>
          <span className="flex items-center gap-2">
            <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: PL }} />
            Poland, Sąd Apelacyjny, Wydział Karny
          </span>
        </div>
      </header>

      {/* ── Overview Stats ── */}
      <Block title="Overview" description="Size and text length of each corpus">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-4">
          <DualStat label="Total judgments" ukValue={stats.uk.total} plValue={stats.pl.total} />
          <DualStat label="Average characters" ukValue={Math.round(stats.uk.text_length_chars.mean)} plValue={Math.round(stats.pl.text_length_chars.mean)} />
          <DualStat label="Average words" ukValue={Math.round(stats.uk.text_length_words.mean)} plValue={Math.round(stats.pl.text_length_words.mean)} />
          <DualStat label="Average sentences" ukValue={Math.round(stats.uk.text_length_sentences.mean)} plValue={Math.round(stats.pl.text_length_sentences.mean)} />
          <DualStat label="Unique judges" ukValue={stats.uk.judges.total_unique} plValue={stats.pl.judges.total_unique} />
          <DualStat label="Average panel size" ukValue={stats.uk.judges.avg_per_case} plValue={stats.pl.judges.avg_per_case} />
          <DualStat label="Unique vocabulary" ukValue={stats.uk.vocabulary.unique_tokens_sample} plValue={stats.pl.vocabulary.unique_tokens_sample} />
          <DualStat label="Average sentence length" ukValue={stats.uk.avg_sentence_length} plValue={stats.pl.avg_sentence_length} format=" words" />
        </div>
      </Block>

      {/* ── Temporal Distribution ── */}
      <Block title="Temporal coverage" description="Judgments per year, 2003 to 2024">
        <Figure
          title="Judgments per year"
          caption="Each bar pair shows judgments published in that year. UK coverage spans the full 2003–2024 window with a 2009 peak (442 cases); the Polish corpus only begins in 2012 and concentrates in 2013 (812 cases), reflecting when Sąd Apelacyjny criminal rulings began being published online."
          source="6,050 UK + 6,050 PL · 2003–2024"
        >
          <BivariateBarChart
            categories={allYears}
            ukData={ukYearCounts}
            plData={plYearCounts}
            xAxisTitle="Year"
            yAxisTitle="Number of judgments"
            tickAngle={-45}
            dtick={2}
            height={420}
          />
        </Figure>
      </Block>

      {/* ── Document Length ── */}
      <Block title="Document length" description="How long judgments are, in characters: the distribution and a five-number summary">
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <Figure
            title="Character-count distribution"
            caption="A right-skewed distribution typical of court rulings: most judgments fall in the 10–30 K-character range, with a long tail beyond 100 K. Polish judgments sit slightly more polarized, heavier short-document mass and a longer tail (max 737 K vs UK 436 K)."
            source="6,050 UK + 6,050 PL"
          >
            <BivariateBarChart
              categories={lengthBuckets}
              ukData={ukLengths}
              plData={plLengths}
              xAxisTitle="Characters"
            />
          </Figure>
          <Figure
            title="Character-count summary"
            caption="Boxes mark the interquartile range; whiskers extend to 1.5× IQR. UK and PL medians are nearly identical (~20 K characters), but the Polish box has a higher Q3 and a longer upper whisker, confirming a heavier tail of very long rulings."
            source="6,050 UK + 6,050 PL"
          >
            <Plot
              data={[
                {
                  type: 'box',
                  name: 'UK',
                  q1: [stats.uk.text_length_chars.p25],
                  median: [stats.uk.text_length_chars.median],
                  q3: [stats.uk.text_length_chars.p75],
                  lowerfence: [stats.uk.text_length_chars.min],
                  upperfence: [Math.min(stats.uk.text_length_chars.p75 + 1.5 * (stats.uk.text_length_chars.p75 - stats.uk.text_length_chars.p25), stats.uk.text_length_chars.max)],
                  marker: { color: UK },
                  line: { color: UK },
                  fillcolor: 'rgba(26,26,46,0.08)',
                  boxpoints: false,
                },
                {
                  type: 'box',
                  name: 'Poland',
                  q1: [stats.pl.text_length_chars.p25],
                  median: [stats.pl.text_length_chars.median],
                  q3: [stats.pl.text_length_chars.p75],
                  lowerfence: [stats.pl.text_length_chars.min],
                  upperfence: [Math.min(stats.pl.text_length_chars.p75 + 1.5 * (stats.pl.text_length_chars.p75 - stats.pl.text_length_chars.p25), stats.pl.text_length_chars.max)],
                  marker: { color: PL },
                  line: { color: PL },
                  fillcolor: 'rgba(139,30,63,0.10)',
                  boxpoints: false,
                },
              ]}
              layout={{
                ...editorialPlotLayout,
                yaxis: { ...editorialPlotLayout.yaxis, title: { text: 'Characters' } },
                height: 360,
                showlegend: false,
              }}
              config={editorialPlotConfig}
              className="w-full"
              useResizeHandler
              style={{ width: '100%' }}
            />
          </Figure>
        </div>
      </Block>

      {/* ── Word Count ── */}
      <Block title="Word count distribution" description="Approximate words per judgment, in six size buckets">
        <Figure
          title="Word-count buckets"
          caption="Both corpora cluster in the 2–5 K word band, but a meaningful slice on each side exceeds 10 K words, useful for sizing context-window requirements when feeding rulings to an LLM."
          source="6,050 UK + 6,050 PL"
        >
          <BivariateBarChart
            categories={wordBuckets}
            ukData={ukWords}
            plData={plWords}
            xAxisTitle="Words"
          />
        </Figure>
      </Block>

      {/* ── Panel Size ── */}
      <Block title="Judicial panel size" description="Number of judges who sat on each appeal">
        <Figure
          title="Panel-size distribution"
          caption="UK panels are usually 2–3 judges (≈86 % of cases), with single-judge listings still common. Polish appeals are dominated by 3-judge panels (4,694 / 6,050 or about 78 %), matching the Kodeks postępowania karnego default for Sąd Apelacyjny. The PL zero-judge bucket flags 461 cases where no judge was extracted, a metadata-quality signal worth noting."
          source="6,050 UK + 6,050 PL"
        >
          <BivariateBarChart
            categories={panelLabels}
            ukData={ukPanels}
            plData={plPanels}
          />
        </Figure>
      </Block>

      {/* ── Court Distribution ── */}
      <Block title="Court distribution" description="Where the appeals come from: mostly the Crown Court in the UK, ten regional courts of appeal in Poland">
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <Figure
            title="UK courts of origin"
            caption="Crown Court provides 5,369 of 6,050 UK cases (89 %), as expected for the Court of Appeal (Criminal Division), with Supreme Court referrals contributing most of the remainder."
            source="6,050 UK · Court of Appeal, Criminal Division"
          >
            <HorizontalBarChart items={ukCourts} color={UK} />
          </Figure>
          <Figure
            title="Polish appellate courts"
            caption="Warsaw, Katowice and Wrocław together produce nearly half the Polish sample. The two Wrocław spellings in the source data have been normalized and merged here."
            source="6,050 PL · Sąd Apelacyjny"
          >
            <HorizontalBarChart
              items={plCourts}
              color={PL}
              leftMargin={250}
              height={Math.max(320, plCourts.length * 28)}
            />
          </Figure>
        </div>
      </Block>

      {/* ── Top Judges ── */}
      <Block title="Most active judges" description="Top 10 judges in each jurisdiction by number of judgments">
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <Figure
            title="UK, top 10 judges"
            caption="Most-cited UK criminal-appellate judges in the sample. The long tail behind these names is large. 1,766 unique UK judges across the corpus."
            source="Top 10 of 1,766 UK judges"
          >
            <RankedList items={ukJudges} color={UK} />
          </Figure>
          <Figure
            title="Poland, top 10 judges"
            caption="Top contributors in Polish criminal appellate jurisprudence. With 876 unique PL judges overall, this top 10 represents a small but disproportionately influential cohort."
            source="Top 10 of 876 PL judges"
          >
            <RankedList items={plJudges} color={PL} />
          </Figure>
        </div>
      </Block>

      {/* ── Vocabulary & Language ── */}
      <Block title="Vocabulary analysis" description="Lexical diversity and the most frequent legal terms, with stop words removed">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-4">
          <DualStat label="Total tokens (sample)" ukValue={stats.uk.vocabulary.total_tokens_sample} plValue={stats.pl.vocabulary.total_tokens_sample} />
          <DualStat label="Unique tokens" ukValue={stats.uk.vocabulary.unique_tokens_sample} plValue={stats.pl.vocabulary.unique_tokens_sample} />
          <DualStat label="Type-token ratio" ukValue={stats.uk.vocabulary.type_token_ratio} plValue={stats.pl.vocabulary.type_token_ratio} />
          <DualStat label="Average sentence length" ukValue={stats.uk.avg_sentence_length} plValue={stats.pl.avg_sentence_length} format=" words" />
        </div>
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <Figure
            title="UK domain keywords"
            caption="Most frequent English domain terms after stop-word filtering, the everyday legal lexicon (court, appeal, evidence, sentence) that dominates criminal-appeal prose."
            source="Top 50 sample tokens · UK"
          >
            <HorizontalBarChart
              items={ukDomainWords}
              color={UK_SOFT}
              countColor={UK}
              leftMargin={120}
              height={460}
              xAxisTitle="Frequency"
              showCounts
            />
          </Figure>
          <Figure
            title="Polish domain keywords"
            caption="Polish counterparts of the same vocabulary stratum, useful for tuning embeddings, building synonym lists, or verifying corpus coverage of everyday legal prose."
            source="Top 50 sample tokens · PL"
          >
            <HorizontalBarChart
              items={plDomainWords}
              color={PL_SOFT}
              countColor={PL}
              leftMargin={140}
              height={460}
              xAxisTitle="Frequency"
              showCounts
            />
          </Figure>
        </div>
      </Block>

      {/* ── Polish Crime Topics ── */}
      <Block title="Polish crime categories" description="Subject tags on Polish appeals; 4,639 of 6,050 judgments are tagged">
        <Figure
          title="Top 15 Polish legal keywords"
          caption="Offence mix of Polish criminal appeals, fraud (Oszustwo), drug crimes (Narkomania), homicide (Zabójstwo) and robbery (Rozbój) lead. The UK side has no comparable structured tagging, which is why this chart is jurisdiction-specific."
          source="4,639 / 6,050 PL cases tagged"
        >
          <HorizontalBarChart
            items={plKeywords}
            color={PL}
            leftMargin={350}
            height={520}
            showCounts
          />
        </Figure>
      </Block>

      {/* ── Judgment Types (PL) ── */}
      <Block title="Polish judgment types" description="Document types in the Polish corpus">
        <Figure
          title="Judgment-type breakdown"
          caption="Most Polish entries are combined Sentence + Reason documents (3,724 of 6,050 or about 62 %), followed by sentence-only and reason-only filings, a structural fact that affects how text should be chunked for retrieval."
          source="6,050 PL · top 5 of 10 type combinations + rollup"
        >
          <Plot
            data={[{
              labels: judgmentTypes.map(([type]) => type),
              values: judgmentTypes.map(([, count]) => count),
              type: 'pie',
              hole: 0.45,
              marker: {
                colors: editorialCategorical,
                line: { color: '#FFFFFF', width: 2 },
              },
              textinfo: 'label+percent',
              textposition: 'outside',
              textfont: { family: 'Geist, system-ui, sans-serif', size: 11, color: '#18181B' },
              hoverlabel: { font: { family: 'Geist, system-ui, sans-serif', size: 12, color: '#FFFFFF' } },
            }]}
            layout={{
              ...editorialPlotLayout,
              height: 460,
              showlegend: false,
            }}
            config={editorialPlotConfig}
            className="w-full"
            useResizeHandler
            style={{ width: '100%' }}
          />
        </Figure>
      </Block>

      {/* ── Decade Distribution ── */}
      <Block title="Decade distribution" description="Each corpus by decade">
        <Figure
          title="Judgments by decade"
          caption="Aggregates the year chart into decade bands. The UK corpus has meaningful 2000s coverage (2,192 cases); the Polish corpus is concentrated post-2010, a constraint for any longitudinal cross-jurisdictional comparison earlier than 2012."
          source="6,050 UK + 6,050 PL · decade aggregation"
        >
          <BivariateBarChart
            categories={decadeKeys}
            ukData={ukDecades}
            plData={plDecades}
            xAxisTitle="Decade"
            showCounts
          />
        </Figure>
      </Block>

      {/* ── Methodology ── */}
      <Block title="Methodology">
        <div className="rounded-lg border border-border bg-card p-5 sm:p-6">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
            <div className="flex flex-col gap-1">
              <p className="text-[13px] text-ink-soft">UK dataset</p>
              <h3 className="text-base font-medium text-foreground">Court of Appeal, Criminal Division</h3>
              <ul className="mt-3 flex flex-col gap-2 text-sm leading-5 text-ink-soft">
                <li>Source: <code className="font-mono text-foreground">JuDDGES/en-court-raw</code></li>
                <li><span className="tabular-nums text-foreground">6,050</span> criminal appeal judgments</li>
                <li>Period <span className="tabular-nums text-foreground">2003</span> to <span className="tabular-nums text-foreground">2024</span></li>
              </ul>
            </div>
            <div className="flex flex-col gap-1">
              <p className="text-[13px] text-ink-soft">Polish dataset</p>
              <h3 className="text-base font-medium text-foreground">Sąd Apelacyjny, Wydział Karny</h3>
              <ul className="mt-3 flex flex-col gap-2 text-sm leading-5 text-ink-soft">
                <li>Source: <code className="font-mono text-foreground">JuDDGES/pl-court-raw</code> (<span className="tabular-nums">437,450</span> in total)</li>
                <li>Stratified sample of <span className="tabular-nums text-foreground">6,050</span> from <span className="tabular-nums text-foreground">14,930</span> matches</li>
                <li>Published as <code className="font-mono text-foreground">JuDDGES/pl-appealcourt-criminal</code></li>
                <li>Period <span className="tabular-nums text-foreground">2003</span> to <span className="tabular-nums text-foreground">2024</span>, the same as the UK set</li>
              </ul>
            </div>
          </div>
          <p className="mt-6 border-t border-border pt-4 text-sm leading-6 text-ink-soft">
            Vocabulary figures come from a representative sample. The type-token ratio (TTR) measures lexical diversity. Polish has a <span className="tabular-nums text-foreground">2.8×</span> higher TTR because of its rich inflection: noun cases and verb conjugations.
          </p>
        </div>
      </Block>
    </section>
  );
}
