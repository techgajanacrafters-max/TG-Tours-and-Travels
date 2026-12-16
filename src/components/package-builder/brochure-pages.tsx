"use client";

import React from 'react';
import { useBrochurePageAutoFit } from './use-page-autofit';
import {
  defaultAboutContactData,
  defaultAirplaneDetails,
  defaultBusDetails,
  defaultTrainDetails,
  getOnwardTickets,
  getReturnTickets,
  isPageVisible,
  type AirplaneDetails,
  type BrochureData,
  type BusDetails,
  type DayItinerary,
  type TrainDetails,
  type TrainLegDetails,
  type TransportType,
} from '@/lib/package-builder/brochure-defaults';

const PageWatermark = ({ logo }: { logo?: string | null }) => (
  <img
    src={logo || '/tg logo.jpeg'}
    alt=""
    aria-hidden="true"
    crossOrigin="anonymous"
    className="page-watermark"
  />
);

const PageHeader = ({
  logo,
  tag,
  light = false,
  rightContent,
  style,
}: {
  logo: string | null;
  tag: string;
  light?: boolean;
  rightContent?: React.ReactNode;
  style?: React.CSSProperties;
}) => (
  <header className="page-header" style={style}>
    <div className="brand-pill">
      <img
        src={logo || '/tg logo.jpeg'}
        alt="TG Tours and Travels"
        crossOrigin="anonymous"
      />
    </div>
    {rightContent ?? (
      <span className={`page-tag ${light ? 'page-tag--light' : 'page-tag--dark'}`}>
        {tag}
      </span>
    )}
  </header>
);

const PageFooter = ({
  d,
  pageNum,
  light = false,
}: {
  d: BrochureData;
  pageNum?: number | string;
  light?: boolean;
}) => {
  const c = d.cover;
  return (
    <footer className={`page-footer ${light ? 'page-footer--light' : 'page-footer--dark'}`}>
      <span>
        TG TOURS AND TRAVELS • {c.destination || 'Kashmir'} • {c.nights} Nights / {c.days} Days
      </span>
      <span>www.tgtoursandtravels.com{pageNum ? ` • ${pageNum}` : ''}</span>
    </footer>
  );
};

const ImgOrPlaceholder = ({
  src,
  alt = '',
  className,
  style,
}: {
  src: string | null | undefined;
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
}) =>
  src ? (
    <img src={src} alt={alt} crossOrigin="anonymous" className={className} style={style} />
  ) : (
    <div
      className={className}
      style={{
        background: 'linear-gradient(135deg, #E2E8F0, #CBD5E1)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#64748B',
        fontSize: 13,
        fontWeight: 600,
        width: '100%',
        height: '100%',
        ...style,
      }}
    >
      No Image Selected
    </div>
  );

/* ============ PAGE 1: COVER ============ */
const COVER_FIT_STEPS = [
  { fontScale: 1.0, headerMb: 20, heroMt: 34, subtitleMt: 14, durationMt: 18, pillsMt: 24, pillsGap: 14, featureH: 235, panelPad: 18 },
  { fontScale: 0.94, headerMb: 14, heroMt: 20, subtitleMt: 10, durationMt: 12, pillsMt: 16, pillsGap: 10, featureH: 222, panelPad: 14 },
  { fontScale: 0.86, headerMb: 10, heroMt: 12, subtitleMt: 8, durationMt: 10, pillsMt: 12, pillsGap: 8, featureH: 204, panelPad: 12 },
  { fontScale: 0.78, headerMb: 8, heroMt: 8, subtitleMt: 6, durationMt: 7, pillsMt: 10, pillsGap: 6, featureH: 185, panelPad: 10 },
  { fontScale: 0.70, headerMb: 6, heroMt: 6, subtitleMt: 4, durationMt: 5, pillsMt: 8, pillsGap: 5, featureH: 165, panelPad: 10 },
  { fontScale: 0.62, headerMb: 4, heroMt: 4, subtitleMt: 3, durationMt: 4, pillsMt: 6, pillsGap: 4, featureH: 145, panelPad: 8 },
  { fontScale: 0.56, headerMb: 4, heroMt: 2, subtitleMt: 2, durationMt: 2, pillsMt: 4, pillsGap: 4, featureH: 130, panelPad: 8 },
] as const;

function maxWordLength(text: string): number {
  let max = 0;
  for (const w of text.trim().split(/\s+/)) {
    if (w.length > max) max = w.length;
  }
  return max;
}

function getCoverWordWrapStyle(text: string, threshold = 12): React.CSSProperties {
  return maxWordLength(text) > threshold
    ? { overflowWrap: 'anywhere', wordBreak: 'break-all' }
    : { overflowWrap: 'anywhere', wordBreak: 'break-word' };
}

export function CoverPage({ d, pageNum = 1 }: { d: BrochureData; pageNum?: number }) {
  const c = d.cover;
  const destText = (c.destination || 'KASHMIR').toUpperCase();
  const subtitleText = c.subtitle ?? '';
  const hasSubtitle = subtitleText.trim().length > 0;
  const durationLabel = `${c.nights} NIGHTS / ${c.days} DAYS`;
  const taglineText = c.tagline || 'Explore With TG Tours and Travels';
  const seatsText = c.seatsLabel || 'Limited Seats Available!';

  const coverKey = `${destText}\0${subtitleText}\0${durationLabel}\0${taglineText}\0${seatsText}\0${c.headerTag ?? ''}`;

  const [fitState, setFitState] = React.useState<{
    key: string;
    step: number;
    overflow: boolean;
  }>({ key: coverKey, step: 0, overflow: false });

  const activeStep = fitState.key === coverKey ? fitState.step : 0;
  const isOverflowing = fitState.key === coverKey ? fitState.overflow : false;

  const pageInnerRef = React.useRef<HTMLDivElement | null>(null);
  const heroRef = React.useRef<HTMLDivElement | null>(null);

  const evaluateCoverFit = React.useCallback(() => {
    const inner = pageInnerRef.current;
    const hero = heroRef.current;
    if (!inner || !hero) return;

    const verticalOverflow = inner.scrollHeight > inner.clientHeight + 1;
    const horizontalOverflow =
      inner.scrollWidth > inner.clientWidth + 1 || hero.scrollWidth > hero.clientWidth + 1;

    setFitState((prev) => {
      const currentStep = prev.key === coverKey ? prev.step : 0;
      if (verticalOverflow || horizontalOverflow) {
        if (currentStep < COVER_FIT_STEPS.length - 1) {
          return { key: coverKey, step: currentStep + 1, overflow: false };
        }
        if (prev.key === coverKey && prev.overflow && prev.step === currentStep) {
          return prev;
        }
        return { key: coverKey, step: currentStep, overflow: true };
      }
      if (prev.key === coverKey && !prev.overflow && prev.step === currentStep) {
        return prev;
      }
      return { key: coverKey, step: currentStep, overflow: false };
    });
  }, [coverKey]);

  React.useLayoutEffect(() => {
    evaluateCoverFit();
  }, [evaluateCoverFit, fitState.step, fitState.key]);

  React.useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts?.ready) return;
    let cancelled = false;
    document.fonts.ready.then(() => {
      if (!cancelled) evaluateCoverFit();
    });
    return () => {
      cancelled = true;
    };
  }, [evaluateCoverFit]);

  const stepCfg = COVER_FIT_STEPS[activeStep] ?? COVER_FIT_STEPS[0];
  const scale = stepCfg.fontScale;

  const destLen = destText.length;
  const destMaxWord = maxWordLength(destText);
  const baseTitleSize =
    destLen <= 10 && destMaxWord <= 10
      ? 86
      : destLen <= 16 && destMaxWord <= 14
        ? 64
        : destLen <= 24
          ? 48
          : destLen <= 42
            ? 38
            : destLen <= 70
              ? 30
              : 24;
  const titleFontSize = Math.max(22, Math.round(baseTitleSize * scale));

  const subLen = subtitleText.length;
  const subMaxWord = maxWordLength(subtitleText);
  const baseSubtitleSize =
    subLen <= 20 && subMaxWord <= 12
      ? 36
      : subLen <= 38 && subMaxWord <= 16
        ? 28
        : subLen <= 65
          ? 22
          : subLen <= 105
            ? 18
            : subLen <= 160
              ? 15.5
              : 14;
  const subtitleFontSize = Math.max(13, Math.round(baseSubtitleSize * scale * 10) / 10);
  const subtitleLetterSpacing =
    subLen <= 24 && activeStep === 0 ? '0.06em' : subLen <= 60 ? '0.03em' : '0.01em';

  const durationFontSize = Math.max(11, Math.round(15 * scale * 10) / 10);
  const baseTaglineSize = taglineText.length <= 45 ? 13 : taglineText.length <= 80 ? 11.5 : 10.5;
  const taglineFontSize = Math.max(10, Math.round(baseTaglineSize * scale * 10) / 10);
  const baseSeatsSize = seatsText.length <= 40 ? 12 : seatsText.length <= 75 ? 11 : 10;
  const seatsFontSize = Math.max(10, Math.round(baseSeatsSize * scale * 10) / 10);

  return (
    <section
      className="brochure-page page page-1"
      data-page-overflow={isOverflowing ? 'true' : undefined}
      data-page-label="Cover Page"
    >
      {c.bgImage && (
        <img
          className="cover-photo"
          src={c.bgImage}
          alt={c.destination}
          crossOrigin="anonymous"
        />
      )}
      <div className="cover-gradient" />
      <div className="grain-overlay" />

      <PageWatermark logo={d.cover.logo} />
      <div className="page-inner" ref={pageInnerRef}>
        <PageHeader
          logo={c.logo}
          tag={c.headerTag?.trim() || 'Special Batch'}
          light
          style={activeStep > 0 ? { marginBottom: stepCfg.headerMb } : undefined}
          rightContent={
            <div className="brand-pill" style={{ padding: '6px 14px' }}>
              <img
                src="/msme.jpg"
                alt="Ministry of MSME, Govt. of India"
                crossOrigin="anonymous"
                style={{ height: 42, width: 'auto', objectFit: 'contain' }}
              />
            </div>
          }
        />

        <div
          className="cover-hero"
          ref={heroRef}
          style={activeStep > 0 ? { marginTop: stepCfg.heroMt } : undefined}
        >
          <h1
            className="cover-title"
            style={{
              fontSize: titleFontSize,
              lineHeight: destLen > 24 ? 1.18 : 1.14,
              letterSpacing: destLen > 24 ? '-0.015em' : '-0.03em',
              ...getCoverWordWrapStyle(destText, 10),
            }}
          >
            {destText}
          </h1>
          {hasSubtitle && (
            <div
              className="cover-subtitle"
              style={{
                fontSize: subtitleFontSize,
                letterSpacing: subtitleLetterSpacing,
                marginTop: stepCfg.subtitleMt,
                ...getCoverWordWrapStyle(subtitleText, 12),
              }}
            >
              {subtitleText}
            </div>
          )}
          <div
            className="cover-duration"
            style={{
              fontSize: durationFontSize,
              marginTop: hasSubtitle ? stepCfg.durationMt : stepCfg.subtitleMt,
              ...getCoverWordWrapStyle(durationLabel, 14),
            }}
          >
            {durationLabel}
          </div>
          <div
            className="cover-pills"
            style={{ marginTop: stepCfg.pillsMt, gap: stepCfg.pillsGap }}
          >
            <span
              className="pill-date"
              style={{
                fontSize: taglineFontSize,
                letterSpacing: taglineText.length > 45 ? '0.04em' : '0.1em',
                ...getCoverWordWrapStyle(taglineText, 14),
              }}
            >
              {taglineText}
            </span>
            <span
              className="pill-seats"
              style={{
                fontSize: seatsFontSize,
                letterSpacing: seatsText.length > 40 ? '0.04em' : '0.08em',
                ...getCoverWordWrapStyle(seatsText, 14),
              }}
            >
              {seatsText}
            </span>
          </div>
        </div>

        <div
          className="cover-bottom-panel"
          style={activeStep > 0 ? { padding: stepCfg.panelPad } : undefined}
        >
          <div className="cover-grid">
            <div
              className="cover-feature"
              style={activeStep > 0 ? { height: stepCfg.featureH } : undefined}
            >
              <div className="cover-feature-img">
                {c.img1 ? (
                  <img src={c.img1} alt={`${c.destination} 1`} crossOrigin="anonymous" />
                ) : (
                  <span className="cover-feature-empty">No Image</span>
                )}
              </div>
            </div>

            <div
              className="cover-feature"
              style={activeStep > 0 ? { height: stepCfg.featureH } : undefined}
            >
              <div className="cover-feature-img">
                {c.img2 ? (
                  <img src={c.img2} alt={`${c.destination} 2`} crossOrigin="anonymous" />
                ) : (
                  <span className="cover-feature-empty">No Image</span>
                )}
              </div>
            </div>

            <div
              className="cover-feature"
              style={activeStep > 0 ? { height: stepCfg.featureH } : undefined}
            >
              <div className="cover-feature-img">
                {c.img3 ? (
                  <img src={c.img3} alt={`${c.destination} 3`} crossOrigin="anonymous" />
                ) : (
                  <span className="cover-feature-empty">No Image</span>
                )}
              </div>
            </div>
          </div>
        </div>

        <PageFooter d={d} pageNum={pageNum} />
      </div>
    </section>
  );
}

/* ============ PAGE 2: WHY TRAVEL WITH US ============ */
const BENTO_ICONS = [
  <svg key="0" className="icon" style={{ color: '#BE185D' }} viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>,
  <svg key="1" className="icon" style={{ color: '#0D9488' }} viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>,
  <svg key="2" className="icon" style={{ color: '#D97706' }} viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>,
  <svg key="3" className="icon" style={{ color: '#1B1464' }} viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" /></svg>,
  <svg key="4" className="icon" style={{ color: '#059669' }} viewBox="0 0 24 24"><path d="M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z" /></svg>,
  <svg key="5" className="icon" style={{ color: '#9333EA' }} viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>,
];

export function WhyPage({ d, pageNum = 2 }: { d: BrochureData; pageNum?: number }) {
  const c = d.cover;
  const whyItems = d.why.slice(0, 6);
  const contentKey = `${d.whyHeading ?? ''}\0${whyItems.map((w) => `${w.title}:${w.desc}`).join('|')}`;
  const { pageInnerRef, fitLevel, isOverflowing } = useBrochurePageAutoFit(contentKey);
  return (
    <section
      className="brochure-page page page-2"
      data-fit-level={fitLevel || undefined}
      data-page-overflow={isOverflowing ? 'true' : undefined}
      data-page-label="Why Travel With Us?"
    >
      <div
        className="blob"
        style={{ width: 320, height: 320, background: 'rgba(249,115,22,0.16)', top: -60, right: -60 }}
      />
      <div
        className="blob"
        style={{ width: 340, height: 340, background: 'rgba(13,148,136,0.15)', bottom: 60, left: -90 }}
      />
      <div className="grain-overlay" />

      <svg className="mountains-bg" viewBox="0 0 794 140" fill="none">
        <path
          d="M0 140L140 55L260 110L410 30L560 95L690 45L794 105V140H0Z"
          fill="rgba(27,20,100,0.04)"
        />
      </svg>

      <PageWatermark logo={d.cover.logo} />
      <div className="page-inner" ref={pageInnerRef}>
        <PageHeader logo={c.logo} tag="Why TG Tours and Travels" />

        <div className="section-head">
          <h2 className="section-title">{d.whyHeading?.trim() || 'Why Travel With Us?'}</h2>
        </div>

        <div className="bento-grid">
          {whyItems.map((w, i) => {
            const titleText = w.title || '';
            const descText = w.desc || '';
            const cardTitleSize =
              titleText.length > 60
                ? 14
                : titleText.length > 38
                  ? 16
                  : titleText.length > 24
                    ? 18.5
                    : undefined;
            const cardDescSize =
              descText.length > 220
                ? 10.5
                : descText.length > 150
                  ? 11.5
                  : descText.length > 105
                    ? 12.5
                    : undefined;
            return (
              <div
                key={w.id}
                className={`bento-card bento-${(i % 6) + 1}`}
                data-autofit-card
              >
                <div className="bento-top">
                  <div className="bento-icon-wrap">{BENTO_ICONS[i % BENTO_ICONS.length]}</div>
                  <span className="bento-num">0{i + 1}</span>
                </div>
                <div style={{ minWidth: 0 }}>
                  <h4
                    style={{
                      ...(cardTitleSize && fitLevel === 0 ? { fontSize: cardTitleSize } : {}),
                      ...getCoverWordWrapStyle(titleText, 14),
                    }}
                  >
                    {w.title}
                  </h4>
                  <p
                    style={{
                      ...(cardDescSize && fitLevel === 0 ? { fontSize: cardDescSize, lineHeight: 1.4 } : {}),
                      ...getCoverWordWrapStyle(descText, 16),
                    }}
                  >
                    {w.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        <PageFooter d={d} pageNum={pageNum} />
      </div>
    </section>
  );
}

const ITIN_COMPACT_FONTS = [undefined, 12.5, 11.5, 10.5] as const;

function BalancedItinList({
  items,
  isTeal,
}: {
  items: { id: string; text: string }[];
  isTeal: boolean;
}) {
  const ulRef = React.useRef<HTMLUListElement | null>(null);
  const key = items.map((i) => i.text).join('\0');
  const [dist, setDist] = React.useState<{
    key: string;
    gap: number | undefined;
    compactStep: number;
  }>({ key, gap: undefined, compactStep: 0 });

  const activeStep = dist.key === key ? dist.compactStep : 0;
  const activeGap = dist.key === key ? dist.gap : undefined;

  const measure = React.useCallback(() => {
    const ul = ulRef.current;
    if (!ul || items.length === 0) return;
    const availH = ul.clientHeight;
    if (availH <= 0) return;
    const children = Array.from(ul.children) as HTMLElement[];
    let totalItemsH = 0;
    for (const child of children) {
      totalItemsH += child.offsetHeight;
    }
    const count = items.length;
    const minTotalWithGap = totalItemsH + Math.max(0, count - 1) * 5;
    if (minTotalWithGap > availH + 1) {
      setDist((prev) => {
        const currStep = prev.key === key ? prev.compactStep : 0;
        if (currStep < ITIN_COMPACT_FONTS.length - 1) {
          return { key, gap: 4, compactStep: currStep + 1 };
        }
        return { key, gap: 3, compactStep: currStep };
      });
      return;
    }
    const remaining = Math.max(0, availH - totalItemsH);
    const computedGap =
      count <= 1
        ? 0
        : Math.max(6, Math.min(28, Math.floor(remaining / count)));
    setDist((prev) => {
      if (prev.key === key && prev.gap === computedGap && prev.compactStep === (prev.key === key ? prev.compactStep : 0)) {
        return prev;
      }
      return {
        key,
        gap: computedGap,
        compactStep: prev.key === key ? prev.compactStep : 0,
      };
    });
  }, [key, items.length]);

  React.useLayoutEffect(() => {
    measure();
  }, [measure, activeStep]);

  React.useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts?.ready) return;
    let cancelled = false;
    document.fonts.ready.then(() => {
      if (!cancelled) measure();
    });
    return () => {
      cancelled = true;
    };
  }, [measure]);

  const fontOverride = ITIN_COMPACT_FONTS[activeStep];

  return (
    <ul
      ref={ulRef}
      className={`itin-list ${isTeal ? 'itin-list--teal' : ''}`}
      style={{
        ...(activeGap !== undefined ? { gap: activeGap } : {}),
        ...(fontOverride ? { fontSize: fontOverride, lineHeight: 1.32 } : {}),
      }}
    >
      {items.map((item) => (
        <li key={item.id} style={getCoverWordWrapStyle(item.text, 16)}>
          {item.text}
        </li>
      ))}
    </ul>
  );
}

/* ============ DAY ITINERARY PAGE ============ */
export function DayPage({
  day,
  title,
  d,
  pageNum,
}: {
  day: DayItinerary;
  title: string;
  d: BrochureData;
  pageNum?: number;
}) {
  const isTeal = (day.dayNumber % 2) === 0;
  const pageClass = isTeal ? 'page-itin-a' : 'page-itin-b';
  const numStr = day.dayNumber < 10 ? `0${day.dayNumber}` : `${day.dayNumber}`;
  const hasImgTop = Boolean(day.imgTop);
  const hasImgBottom = Boolean(day.imgBottom);
  const hasNoImages = !hasImgTop && !hasImgBottom;
  const activitiesList = (day.activities || []).filter((a) => a.text.trim().length > 0);
  const highlightsList = (day.highlights || []).filter((h) => h.text.trim().length > 0);
  const showHighlights = day.showHighlights !== false;
  const activitiesHeading = day.activitiesHeading?.trim() || 'Activities / Places';
  const highlightsHeading = day.highlightsHeading ?? '';
  const hasHighlightsHeading = highlightsHeading.trim().length > 0;
  const dayKey = `${title}\0${day.dayNumber}\0${day.title}\0${showHighlights}\0${activitiesHeading}\0${highlightsHeading}\0${hasImgTop}\0${hasImgBottom}\0${activitiesList.map((a) => a.text).join('|')}\0${highlightsList.map((h) => h.text).join('|')}`;
  const { pageInnerRef, fitLevel, isOverflowing } = useBrochurePageAutoFit(dayKey);

  return (
    <section
      className={`brochure-page page ${pageClass}`}
      data-fit-level={fitLevel || undefined}
      data-page-overflow={isOverflowing ? 'true' : undefined}
      data-page-label={`Day ${day.dayNumber} Itinerary`}
    >
      <div
        className="blob"
        style={{
          width: 300,
          height: 300,
          background: isTeal ? 'rgba(13,148,136,0.16)' : 'rgba(249,115,22,0.16)',
          top: -50,
          right: -50,
        }}
      />
      <div
        className="blob"
        style={{
          width: 320,
          height: 320,
          background: isTeal ? 'rgba(37,99,235,0.12)' : 'rgba(190,24,93,0.12)',
          bottom: 50,
          left: -80,
        }}
      />
      <div className="grain-overlay" />

      <PageWatermark logo={d.cover.logo} />
      <div className="page-inner" ref={pageInnerRef}>
        <PageHeader logo={d.cover.logo} tag={`Day ${day.dayNumber} Itinerary`} />

        <div className="section-head">
          <h2 className="section-title" style={{ fontSize: 32 }}>
            {title || 'Day-wise Itinerary'}
          </h2>
        </div>

        <div
          className={`timeline-wrap ${hasNoImages ? 'timeline-wrap--no-images' : ''} ${
            !showHighlights ? 'timeline-wrap--no-highlights' : ''
          }`}
        >
          <div className="itin-card itin-card--activities" data-autofit-card>
            <div className="day-badge-row">
              <span className={`big-day-num ${isTeal ? 'big-day-num--teal' : ''}`}>{numStr}</span>
            </div>
            <h3 className="itin-title" style={getCoverWordWrapStyle(day.title || '', 16)}>
              {day.title}
            </h3>
            <div
              className="itin-card-subheading"
              style={{
                color: isTeal ? '#0D9488' : '#BE185D',
                ...getCoverWordWrapStyle(activitiesHeading, 16),
              }}
            >
              {activitiesHeading}
            </div>
            {activitiesList.length > 0 && (
              <BalancedItinList items={activitiesList} isTeal={isTeal} />
            )}
          </div>

          {hasImgTop && (
            <div className="itin-photo-card itin-photo-card--top">
              <img src={day.imgTop!} alt={day.title} crossOrigin="anonymous" />
            </div>
          )}

          {showHighlights && (
            <div className="itin-card itin-card--highlights" data-autofit-card>
              {hasHighlightsHeading && (
                <div className="day-badge-row">
                  <span
                    className="day-label"
                    style={{
                      color: isTeal ? '#0D9488' : '#BE185D',
                      ...getCoverWordWrapStyle(highlightsHeading, 16),
                    }}
                  >
                    {highlightsHeading}
                  </span>
                </div>
              )}
              {highlightsList.length > 0 && (
                <BalancedItinList items={highlightsList} isTeal={isTeal} />
              )}
            </div>
          )}

          {hasImgBottom && (
            <div className="itin-photo-card itin-photo-card--bottom">
              <img src={day.imgBottom!} alt={`${day.title} view`} crossOrigin="anonymous" />
            </div>
          )}
        </div>

        <PageFooter d={d} pageNum={pageNum} />
      </div>
    </section>
  );
}

/* ============ INCLUSIONS & EXCLUSIONS (.page-8) ============ */
export function InclPage({ d, pageNum }: { d: BrochureData; pageNum?: number }) {
  const inclKey = `${d.inclusionsHeading ?? ''}\0${d.inclusions.map((x) => x.text).join('|')}\0${d.exclusions.map((x) => x.text).join('|')}`;
  const { pageInnerRef, fitLevel, isOverflowing } = useBrochurePageAutoFit(inclKey);
  return (
    <section
      className="brochure-page page page-8"
      data-fit-level={fitLevel || undefined}
      data-page-overflow={isOverflowing ? 'true' : undefined}
      data-page-label="Inclusions & Exclusions"
    >
      <div
        className="blob"
        style={{ width: 300, height: 300, background: 'rgba(16,185,129,0.14)', top: -40, left: -60 }}
      />
      <div
        className="blob"
        style={{ width: 320, height: 320, background: 'rgba(244,63,94,0.12)', bottom: 40, right: -60 }}
      />
      <div className="grain-overlay" />

      <PageWatermark logo={d.cover.logo} />
      <div className="page-inner" ref={pageInnerRef}>
        <PageHeader logo={d.cover.logo} tag="Inclusions & Exclusions" />

        <div className="section-head">
          <h2 className="section-title">{d.inclusionsHeading?.trim() || 'Inclusions & Exclusions'}</h2>
        </div>

        <div className="inc-exc-cols">
          <div className="inc-box">
            <h3 style={{ fontSize: 22, fontWeight: 800, color: '#0D9488', margin: 0 }}>Inclusions</h3>
            <ul className="inc-list">
              {d.inclusions.map((x) => (
                <li key={x.id}>
                  <svg className="icon" style={{ color: '#10B981', marginTop: 1 }} viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="10" />
                    <path d="m9 12 2 2 4-4" />
                  </svg>
                  <span>{x.text}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="exc-box">
            <h3 style={{ fontSize: 22, fontWeight: 800, color: '#DC2626', margin: 0 }}>Exclusions</h3>
            <ul className="exc-list">
              {d.exclusions.map((x) => (
                <li key={x.id}>
                  <svg className="icon" style={{ color: '#EF4444', marginTop: 1 }} viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="10" />
                    <path d="m15 9-6 6M9 9l6 6" />
                  </svg>
                  <span>{x.text}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <PageFooter d={d} pageNum={pageNum} />
      </div>
    </section>
  );
}

/* ============ PACKAGE PRICE (.page-7) ============ */
export function PricePage({ d, pageNum }: { d: BrochureData; pageNum?: number }) {
  const c = d.cover;
  const rowCount = d.priceRows.length;
  const stackDensityClass =
    rowCount >= 13
      ? 'price-page-stack--xl'
      : rowCount >= 8
        ? 'price-page-stack--lg'
        : rowCount >= 5
          ? 'price-page-stack--md'
          : '';
  const priceKey = `${d.priceHeading ?? ''}\0${c.destination}\0${d.priceNotes.map((n) => n.text).join('|')}\0${d.priceRows.map((r) => `${r.persons}:${r.rate}:${r.rooms}:${r.vehicle}`).join('|')}`;
  const { pageInnerRef, fitLevel, isOverflowing } = useBrochurePageAutoFit(priceKey);

  // Dynamically allocate available A4 vertical space to the pricing table rows
  const effectiveRows = Math.max(1, rowCount);
  const cardPadY = fitLevel >= 4 || rowCount >= 13 ? 10 : rowCount >= 8 ? 14 : 18;
  const headerHeight = fitLevel >= 4 || rowCount >= 13 ? 32 : rowCount >= 8 ? 36 : 42;
  const targetTableArea = Math.max(360, 535 - fitLevel * 22);
  const availableBodyH = Math.max(120, targetTableArea - cardPadY * 2 - headerHeight);
  const dynamicRowH = Math.max(24, Math.min(160, Math.floor(availableBodyH / effectiveRows)));

  const thFontSize = dynamicRowH >= 75 ? 13 : dynamicRowH >= 48 ? 12 : dynamicRowH >= 34 ? 11 : 10;
  const tdFontSize = dynamicRowH >= 75 ? 15.5 : dynamicRowH >= 52 ? 14 : dynamicRowH >= 38 ? 12.5 : dynamicRowH >= 29 ? 11.5 : 10.5;
  const cellPadY = Math.max(3, Math.min(18, Math.floor((dynamicRowH - tdFontSize * 1.25) / 2)));

  return (
    <section
      className="brochure-page page page-7"
      data-fit-level={fitLevel || undefined}
      data-page-overflow={isOverflowing ? 'true' : undefined}
      data-page-label="Price Chart"
    >
      <div
        className="blob"
        style={{ width: 320, height: 320, background: 'rgba(249,115,22,0.18)', top: -50, right: -50 }}
      />
      <div
        className="blob"
        style={{ width: 320, height: 320, background: 'rgba(220,38,38,0.12)', bottom: 40, left: -70 }}
      />
      <div className="grain-overlay" />

      <PageWatermark logo={d.cover.logo} />
      <div className="page-inner" ref={pageInnerRef}>
        <PageHeader logo={c.logo} tag="Package Price" />

        <div className="section-head" style={{ textAlign: 'center' }}>
          <div
            style={{
              fontSize: 13,
              fontWeight: 800,
              letterSpacing: '0.2em',
              textTransform: 'uppercase',
              color: '#DC2626',
              marginBottom: 8,
            }}
          >
            Transparent All-In Group Pricing
          </div>
          <h2 className="section-title" style={{ color: '#0F172A', fontSize: 42 }}>
            {d.priceHeading?.trim() || `${c.destination} Group Trip`}
          </h2>
        </div>

        <div className={`price-page-stack ${stackDensityClass}`}>
          {d.priceRows.length > 0 && (
            <div
              className="terms-card price-table-card"
              style={{ padding: `${cardPadY}px 20px` }}
            >
              <table className="charges-table" style={{ margin: 0 }}>
                <thead>
                  <tr>
                    <th style={{ fontSize: thFontSize, padding: `${Math.max(5, Math.min(14, cellPadY))}px 14px` }}>Persons</th>
                    <th style={{ fontSize: thFontSize, padding: `${Math.max(5, Math.min(14, cellPadY))}px 14px` }}>Rate</th>
                    <th style={{ fontSize: thFontSize, padding: `${Math.max(5, Math.min(14, cellPadY))}px 14px` }}>Rooms</th>
                    <th style={{ fontSize: thFontSize, padding: `${Math.max(5, Math.min(14, cellPadY))}px 14px` }}>Vehicle</th>
                  </tr>
                </thead>
                <tbody>
                  {d.priceRows.map((r) => (
                    <tr key={r.id} style={{ height: dynamicRowH }}>
                      <td style={{ fontSize: tdFontSize, padding: `${cellPadY}px 14px`, lineHeight: 1.25 }}>
                        <strong>{r.persons}</strong>
                      </td>
                      <td style={{ fontSize: tdFontSize, padding: `${cellPadY}px 14px`, lineHeight: 1.25 }}>
                        <strong style={{ color: '#BE185D' }}>{r.rate}</strong>
                      </td>
                      <td style={{ fontSize: tdFontSize, padding: `${cellPadY}px 14px`, lineHeight: 1.25 }}>
                        {r.rooms}
                      </td>
                      <td style={{ fontSize: tdFontSize, padding: `${cellPadY}px 14px`, lineHeight: 1.25 }}>
                        {r.vehicle}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {d.priceNotes.length > 0 && (
            <div className="price-notes-card">
              <h3
                style={{
                  fontSize: 12.5,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: '#1B1464',
                  margin: '0 0 8px',
                }}
              >
                Important Price Notes
              </h3>
              <ul className="terms-bullets">
                {d.priceNotes.map((n) => (
                  <li key={n.id}>{n.text}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="price-highlights-grid">
            <div className="price-hl">
              <svg className="icon" style={{ color: '#F97316' }} viewBox="0 0 24 24">
                <rect x="4" y="3" width="16" height="14" rx="3" />
                <path d="M4 11h16" />
              </svg>
              <span>Curated Transfers</span>
            </div>
            <div className="price-hl">
              <svg className="icon" style={{ color: '#DC2626' }} viewBox="0 0 24 24">
                <path d="M3 21h18M5 21V7l7-4 7 4v14" />
              </svg>
              <span>Quality Stays</span>
            </div>
            <div className="price-hl">
              <svg className="icon" style={{ color: '#0D9488' }} viewBox="0 0 24 24">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
              <span>24/7 Trip Support</span>
            </div>
          </div>
        </div>

        <PageFooter d={d} pageNum={pageNum} />
      </div>
    </section>
  );
}

/* ============ GALLERY / OUR HAPPY TRAVELLERS ============ */
const ROT_CLASSES = ['rot-l', 'rot-r', 'rot-l2', 'rot-r2'];

export function GalleryPage({ d, pageNum }: { d: BrochureData; pageNum?: number }) {
  const galleryKey = `${d.galleryHeading ?? ''}\0${d.gallery.map((g) => `${g.id}:${g.name}:${Boolean(g.img)}`).join('|')}`;
  const { pageInnerRef, fitLevel, isOverflowing } = useBrochurePageAutoFit(galleryKey);

  const count = d.gallery.length;
  const cols =
    count <= 6
      ? 3
      : count <= 9
        ? fitLevel >= 2
          ? 4
          : 3
        : count <= 16
          ? fitLevel >= 3
            ? 5
            : 4
          : count <= 25
            ? fitLevel >= 2
              ? 5
              : 4
            : fitLevel >= 2
              ? 6
              : 5;
  const rows = Math.max(1, Math.ceil(count / cols));
  const gapPx = fitLevel >= 4 ? 7 : fitLevel >= 2 ? 10 : 16;
  const availableGridHeight = fitLevel >= 5 ? 880 : fitLevel >= 2 ? 840 : 800;
  const maxItemHeightForRows = Math.floor(
    (availableGridHeight - gapPx * (rows - 1) - 12) / rows,
  );
  const preferredHeight = count > 12 ? 140 : count > 9 ? 160 : 185;
  const itemHeight = Math.max(64, Math.min(preferredHeight, maxItemHeightForRows));

  return (
    <section
      className="brochure-page page page-9"
      data-fit-level={fitLevel || undefined}
      data-page-overflow={isOverflowing ? 'true' : undefined}
      data-page-label="Customer Gallery"
    >
      <div
        className="blob"
        style={{ width: 300, height: 300, background: 'rgba(249,115,22,0.14)', top: -50, left: -50 }}
      />
      <div
        className="blob"
        style={{ width: 300, height: 300, background: 'rgba(13,148,136,0.14)', bottom: 40, right: -50 }}
      />
      <div className="grain-overlay" />

      <PageWatermark logo={d.cover.logo} />
      <div className="page-inner" ref={pageInnerRef}>
        <PageHeader logo={d.cover.logo} tag="Our Happy Travellers" />

        <div className="section-head">
          <h2 className="section-title">{d.galleryHeading?.trim() || 'Our Happy Travellers'}</h2>
        </div>

        <div
          className="masonry-collage"
          style={{
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            gap: gapPx,
          }}
        >
          {d.gallery.map((g, idx) => (
            <div
              key={g.id}
              className={`collage-item ${ROT_CLASSES[idx % ROT_CLASSES.length]}`}
              style={{ height: itemHeight }}
            >
              <ImgOrPlaceholder src={g.img} alt={g.name || `Traveller ${idx + 1}`} />
            </div>
          ))}
        </div>

        <PageFooter d={d} pageNum={pageNum} />
      </div>
    </section>
  );
}

/* ============ TERMS & CONDITIONS ============ */
export function TermsPage({ d, pageNum }: { d: BrochureData; pageNum?: number }) {
  const c = d.cover;
  const termsKey = `${d.termsHeading ?? ''}\0${d.advancePct}\0${c.nights}\0${c.days}\0${c.tagline}\0${d.paymentCharges.map((pc) => `${pc.window}:${pc.charge}`).join('|')}\0${d.terms.map((t) => t.text).join('|')}\0${d.cancellation.map((c) => c.text).join('|')}`;
  const { pageInnerRef, fitLevel, isOverflowing } = useBrochurePageAutoFit(termsKey);
  return (
    <section
      className="brochure-page page page-9"
      data-fit-level={fitLevel || undefined}
      data-page-overflow={isOverflowing ? 'true' : undefined}
      data-page-label="Terms & Policies"
    >
      <div
        className="blob"
        style={{ width: 300, height: 300, background: 'rgba(27,20,100,0.1)', top: -40, right: -50 }}
      />
      <div
        className="blob"
        style={{ width: 320, height: 320, background: 'rgba(249,115,22,0.12)', bottom: 50, left: -60 }}
      />
      <div className="grain-overlay" />

      <PageWatermark logo={d.cover.logo} />
      <div className="page-inner" ref={pageInnerRef}>
        <PageHeader logo={d.cover.logo} tag="Terms & Policies" />

        <div className="section-head">
          <h2 className="section-title">{d.termsHeading?.trim() || 'Terms & Policies'}</h2>
        </div>

        <div className="terms-card">
          <div>
            <div
              style={{
                fontSize: 12,
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                color: '#1B1464',
                marginBottom: 6,
              }}
            >
              General Terms &amp; Conditions
            </div>
            <div
              style={{
                background: 'linear-gradient(135deg, #FEF3C7, #FFEDD5)',
                border: '1px solid rgba(212, 175, 55, 0.5)',
                borderRadius: 14,
                padding: '8px 12px',
                fontSize: 12,
                fontWeight: 700,
                color: '#1B1464',
                marginBottom: 8,
              }}
            >
              Booking Confirmation: An advance payment of <strong>{d.advancePct}%</strong> is required to confirm your seat.
            </div>

            {d.paymentCharges.length > 0 && (
              <table className="charges-table" style={{ margin: '6px 0 10px' }}>
                <thead>
                  <tr>
                    <th>Payment Window</th>
                    <th>Charge / Percentage</th>
                  </tr>
                </thead>
                <tbody>
                  {d.paymentCharges.map((pc) => (
                    <tr key={pc.id}>
                      <td>{pc.window}</td>
                      <td>
                        <strong>{pc.charge}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <ul className="terms-bullets" style={{ marginTop: 10 }}>
              {d.terms.map((t) => (
                <li key={t.id}>{t.text}</li>
              ))}
            </ul>
          </div>

          {d.cancellation.length > 0 && (
            <div
              style={{
                borderTop: '1px dashed rgba(203, 213, 225, 0.9)',
                paddingTop: 12,
              }}
            >
              <h3
                style={{
                  fontSize: 13.5,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: '#DC2626',
                  margin: 0,
                }}
              >
                Cancellation Policies
              </h3>
              <div className="cancel-grid">
                {d.cancellation.map((x, idx) => (
                  <div key={x.id} className="cancel-item">
                    <span className="cancel-num">{idx + 1}</span>
                    <span>{x.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div
            className="price-chips-row"
            style={{
              marginTop: 4,
              borderTop: '1px dashed rgba(203, 213, 225, 0.9)',
              paddingTop: 12,
            }}
          >
            <div className="price-chip">
              <div className="chip-lbl">Advance Booking</div>
              <div className="chip-val">{d.advancePct}%</div>
              <div className="chip-sub">Confirm your seat for the trip</div>
            </div>
            <div className="price-chip">
              <div className="chip-lbl">Duration</div>
              <div className="chip-val">
                {c.nights}N / {c.days}D
              </div>
              <div className="chip-sub">{c.tagline || 'Complete Tour Package'}</div>
            </div>
          </div>
        </div>

        <PageFooter d={d} pageNum={pageNum} />
      </div>
    </section>
  );
}

/* ============ PAYMENT DETAILS ============ */
export function PaymentPage({ d, pageNum }: { d: BrochureData; pageNum?: number }) {
  const p = d.payment;
  const payKey = `${d.paymentHeading ?? ''}\0${JSON.stringify(p)}`;
  const { pageInnerRef, fitLevel, isOverflowing } = useBrochurePageAutoFit(payKey);
  return (
    <section
      className="brochure-page page page-10"
      data-fit-level={fitLevel || undefined}
      data-page-overflow={isOverflowing ? 'true' : undefined}
      data-page-label="Payment Details"
    >
      <div
        className="blob"
        style={{ width: 360, height: 360, background: 'rgba(236,72,153,0.22)', top: -80, right: -60 }}
      />
      <div
        className="blob"
        style={{ width: 320, height: 320, background: 'rgba(56,189,248,0.16)', bottom: 40, left: -80 }}
      />
      <div className="grain-overlay" />

      <PageWatermark logo={d.cover.logo} />
      <div className="page-inner" ref={pageInnerRef}>
        <PageHeader logo={d.cover.logo} tag="Payment & Booking" />

        <div className="bank-card-layout">
          <div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: '0.18em',
                textTransform: 'uppercase',
                color: '#B8860B',
              }}
            >
              Official Bank &amp; UPI
            </div>
            <h2 style={{ fontSize: 30, fontWeight: 800, marginTop: 2, color: '#0F172A' }}>
              {d.paymentHeading?.trim() || 'Payment Details'}
            </h2>

            <div className="bank-rows">
              <div className="bank-field">
                <label>Bank Name</label>
                <span>{p.bankName}</span>
              </div>
              <div className="bank-field">
                <label>Account Name</label>
                <span>{p.accountName}</span>
              </div>
              <div className="bank-field">
                <label>A/C No.</label>
                <span>{p.accountNo}</span>
              </div>
              <div className="bank-field">
                <label>IFSC Code</label>
                <span>{p.ifsc}</span>
              </div>
              <div className="bank-field">
                <label>Branch</label>
                <span>{p.branch}</span>
              </div>
              <div className="bank-field">
                <label>Phone No.</label>
                <span>{p.phone}</span>
              </div>
              <div className="bank-field" style={{ gridColumn: '1 / -1' }}>
                <label>UPI / GPay</label>
                <span style={{ color: '#1B1464' }}>{p.upi}</span>
              </div>
            </div>
          </div>

          <div className="qr-panel">
            <img
              src={p.qr || '/adn-qr.jpeg'}
              alt="Payment QR Code"
              crossOrigin="anonymous"
            />
            <div style={{ fontSize: 12, fontWeight: 700, color: '#0F172A' }}>
              Scan to Pay via UPI
            </div>
            <div style={{ fontSize: 11, color: '#475569' }}>{p.upi}</div>
          </div>
        </div>

        <div className="review-cta-row">
          <div className="review-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#1B1464' }}>
                Google Reviews
              </span>
              <span style={{ fontSize: 15, fontWeight: 900, color: '#D97706' }}>
                ★★★★★ {p.rating}/5
              </span>
            </div>
            <p style={{ fontSize: 13, color: '#334155', lineHeight: 1.5, margin: 0, fontStyle: 'italic' }}>
              &ldquo;{p.testimonial}&rdquo;
            </p>
          </div>

          <div className="cta-box">
            <div className="book-now-btn">Book Now</div>
            <div style={{ fontSize: 12, opacity: 0.92 }}>Call or WhatsApp us</div>
            <div style={{ fontSize: 15, fontWeight: 800, marginTop: 2 }}>{p.phone}</div>
          </div>
        </div>

        <PageFooter d={d} pageNum={pageNum} />
      </div>
    </section>
  );
}

/* ============ TRAIN TICKET INFORMATION (.page-6) ============ */
function TrainTicketCard({
  leg,
  journeyLabel,
  isReturn = false,
}: {
  leg: TrainLegDetails;
  journeyLabel: string;
  isReturn?: boolean;
}) {
  const trainDisplay = [leg.trainNumber, leg.trainName].filter(Boolean).join(' – ');
  const stationRoute = [leg.fromStation, leg.toStation].filter(Boolean).join(' → ');
  const coachSeat = [
    leg.coachNumber ? `Coach ${leg.coachNumber}` : '',
    leg.seatNumber ? `Seat/Berth ${leg.seatNumber}` : '',
  ].filter(Boolean).join(' · ');
  const metaItems = [
    leg.passengerName ? { label: 'Passenger Name', value: leg.passengerName } : null,
    leg.pnrNumber ? { label: 'PNR Number', value: leg.pnrNumber } : null,
    trainDisplay ? { label: 'Train', value: trainDisplay } : null,
    stationRoute ? { label: 'Route', value: stationRoute } : null,
    leg.journeyDate ? { label: 'Journey Date', value: leg.journeyDate } : null,
    leg.departureStation ? { label: 'Departure Station', value: leg.departureStation } : null,
    leg.departureTime ? { label: 'Departure Time', value: leg.departureTime } : null,
    leg.arrivalTime ? { label: 'Arrival Time', value: leg.arrivalTime } : null,
    leg.boardingStation ? { label: 'Boarding Station', value: leg.boardingStation } : null,
    leg.boardingTime ? { label: 'Boarding Time', value: leg.boardingTime } : null,
    leg.trainClass ? { label: 'Travel Class', value: leg.trainClass } : null,
    coachSeat ? { label: 'Coach & Seat', value: coachSeat } : null,
    leg.ticketStatus ? { label: 'Ticket Status', value: leg.ticketStatus } : null,
    leg.ticketInfo ? { label: 'Ticket Info', value: leg.ticketInfo } : null,
  ].filter((x): x is { label: string; value: string } => x !== null);

  return (
    <div className="ticket-card" data-autofit-card>
      <div className="ticket-main">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
            color: isReturn ? '#0D9488' : '#1B1464',
          }}
        >
          <svg className="icon" style={{ width: 16, height: 16 }} viewBox="0 0 24 24">
            <rect x="4" y="3" width="16" height="14" rx="3" />
            <path d="M4 11h16M8 17l-2 4M16 17l2 4M9 14h.01M15 14h.01" />
          </svg>
          <span>{journeyLabel}</span>
        </div>

        {leg.routeTitle && (
          <div className="ticket-route" style={getCoverWordWrapStyle(leg.routeTitle, 16)}>
            {leg.routeTitle}
          </div>
        )}
        {leg.description && (
          <div
            className="ticket-description"
            style={{
              fontSize: 12.5,
              color: '#475569',
              marginTop: 3,
              ...getCoverWordWrapStyle(leg.description, 16),
            }}
          >
            {leg.description}
          </div>
        )}

        {metaItems.length > 0 && (
          <div className="ticket-meta-grid">
            {metaItems.map((m) => (
              <div key={m.label} className="ticket-meta-item">
                <label>{m.label}</label>
                <span className="ticket-meta-value" style={getCoverWordWrapStyle(m.value, 16)}>{m.value}</span>
              </div>
            ))}
          </div>
        )}
        {leg.additionalInfo && (
          <div
            className="ticket-additional-info"
            style={{
              fontSize: 11.5,
              color: '#475569',
              marginTop: 10,
              paddingTop: 8,
              borderTop: '1px dashed #CBD5E1',
              ...getCoverWordWrapStyle(leg.additionalInfo, 16),
            }}
          >
            {leg.additionalInfo}
          </div>
        )}
      </div>

      <div className={`ticket-stub ${isReturn ? 'ticket-stub--teal' : ''}`}>
        <div className="ticket-notch-top" />
        <div className="ticket-notch-bottom" />

        <div>
          <div
            style={{
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              opacity: 0.78,
            }}
          >
            Boarding Pass
          </div>
          {leg.boardingRoute && (
            <div
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 22,
                fontWeight: 900,
                marginTop: 6,
                lineHeight: 1.15,
              }}
            >
              {leg.boardingRoute}
            </div>
          )}
        </div>

        <div style={{ marginTop: 14 }}>
          {(leg.trainNumber || leg.trainClass) && (
            <div style={{ fontSize: 11.5, fontWeight: 600, opacity: 0.9 }}>
              {leg.trainNumber ? `Train ${leg.trainNumber}` : leg.trainClass}
            </div>
          )}
          {leg.includedLabel && (
            <div
              style={{
                fontSize: 13,
                fontWeight: 800,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: '#FDE68A',
                marginTop: 2,
              }}
            >
              {leg.includedLabel}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function AirplaneTicketCard({ flight }: { flight: AirplaneDetails }) {
  const metaItems = [
    flight.passengerName ? { label: 'Passenger Name', value: flight.passengerName } : null,
    flight.pnr ? { label: 'PNR / Booking Ref', value: flight.pnr } : null,
    flight.departureDate ? { label: 'Departure Date', value: flight.departureDate } : null,
    flight.departureTime ? { label: 'Departure Time', value: flight.departureTime } : null,
    flight.arrivalDate ? { label: 'Arrival Date', value: flight.arrivalDate } : null,
    flight.arrivalTime ? { label: 'Arrival Time', value: flight.arrivalTime } : null,
    flight.terminal ? { label: 'Terminal', value: flight.terminal } : null,
    flight.gate ? { label: 'Gate', value: flight.gate } : null,
    flight.seatNumber ? { label: 'Seat Number', value: flight.seatNumber } : null,
    flight.cabinClass ? { label: 'Cabin Class', value: flight.cabinClass } : null,
    flight.baggageAllowance ? { label: 'Baggage Allowance', value: flight.baggageAllowance } : null,
    flight.status ? { label: 'Booking Status', value: flight.status } : null,
  ].filter((x): x is { label: string; value: string } => x !== null);

  return (
    <div className="ticket-card" data-autofit-card>
      <div className="ticket-main">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {flight.airlineLogo && (
              <img
                src={flight.airlineLogo}
                alt={flight.airlineName || 'Airline Logo'}
                crossOrigin="anonymous"
                style={{ height: 28, width: 'auto', maxWidth: 80, objectFit: 'contain', borderRadius: 6 }}
              />
            )}
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#1B1464' }}>
              {flight.airlineName || 'Flight Boarding Pass'}
            </div>
          </div>
          {flight.flightNumber && (
            <span style={{ fontSize: 11, fontWeight: 800, padding: '4px 10px', borderRadius: 999, background: '#EEF2FF', color: '#1B1464' }}>
              {flight.flightNumber}
            </span>
          )}
        </div>

        {(flight.fromAirport || flight.toAirport) && (
          <div className="ticket-route" style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span>{flight.fromAirport || 'Origin'}</span>
            <span style={{ color: '#D4AF37', fontSize: 18 }}>✈</span>
            <span>{flight.toAirport || 'Destination'}</span>
          </div>
        )}

        {metaItems.length > 0 && (
          <div className="ticket-meta-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
            {metaItems.map((m) => (
              <div key={m.label} className="ticket-meta-item">
                <label>{m.label}</label>
                <span className="ticket-meta-value">{m.value}</span>
              </div>
            ))}
          </div>
        )}

        {flight.additionalInfo && (
          <div className="ticket-additional-info" style={{ fontSize: 11.5, color: '#475569', marginTop: 12, paddingTop: 10, borderTop: '1px dashed #CBD5E1' }}>
            {flight.additionalInfo}
          </div>
        )}
      </div>

      <div className="ticket-stub">
        <div className="ticket-notch-top" />
        <div className="ticket-notch-bottom" />
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', opacity: 0.78 }}>
            Air Boarding Pass
          </div>
          {(flight.fromAirport || flight.toAirport) && (
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 19, fontWeight: 900, marginTop: 6, lineHeight: 1.2 }}>
              {[flight.fromAirport, flight.toAirport].filter(Boolean).join(' → ')}
            </div>
          )}
        </div>
        <div style={{ marginTop: 14 }}>
          {flight.flightNumber && (
            <div style={{ fontSize: 12, fontWeight: 700, opacity: 0.92 }}>Flight {flight.flightNumber}</div>
          )}
          {flight.seatNumber && (
            <div style={{ fontSize: 12, fontWeight: 600, opacity: 0.88 }}>Seat {flight.seatNumber}</div>
          )}
          {flight.status && (
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#FDE68A', marginTop: 4 }}>
              {flight.status}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function BusTicketCard({ bus }: { bus: BusDetails }) {
  const metaItems = [
    bus.passengerName ? { label: 'Passenger Name', value: bus.passengerName } : null,
    bus.ticketNumber ? { label: 'Ticket Number', value: bus.ticketNumber } : null,
    bus.pnr ? { label: 'Booking Ref / PNR', value: bus.pnr } : null,
    bus.journeyDate ? { label: 'Journey Date', value: bus.journeyDate } : null,
    bus.boardingTime ? { label: 'Boarding Time', value: bus.boardingTime } : null,
    bus.arrivalTime ? { label: 'Arrival Time', value: bus.arrivalTime } : null,
    bus.boardingPoint ? { label: 'Boarding Point', value: bus.boardingPoint } : null,
    bus.droppingPoint ? { label: 'Dropping Point', value: bus.droppingPoint } : null,
    bus.busType ? { label: 'Bus Type', value: bus.busType } : null,
    bus.seatNumber ? { label: 'Seat Number', value: bus.seatNumber } : null,
    bus.boardingAddress ? { label: 'Boarding Address', value: bus.boardingAddress } : null,
    bus.contactInfo ? { label: 'Contact Info', value: bus.contactInfo } : null,
  ].filter((x): x is { label: string; value: string } => x !== null);

  return (
    <div className="ticket-card" data-autofit-card>
      <div className="ticket-main">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {bus.operatorLogo && (
              <img
                src={bus.operatorLogo}
                alt={bus.operatorName || 'Bus Operator Logo'}
                crossOrigin="anonymous"
                style={{ height: 28, width: 'auto', maxWidth: 80, objectFit: 'contain', borderRadius: 6 }}
              />
            )}
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#0D9488' }}>
              {bus.operatorName || 'Bus Coach Ticket'}
            </div>
          </div>
          {bus.busType && (
            <span style={{ fontSize: 11, fontWeight: 800, padding: '4px 10px', borderRadius: 999, background: '#CCFBF1', color: '#0F766E' }}>
              {bus.busType}
            </span>
          )}
        </div>

        {(bus.fromLocation || bus.toLocation) && (
          <div className="ticket-route" style={{ marginTop: 10 }}>
            {[bus.fromLocation, bus.toLocation].filter(Boolean).join(' → ')}
          </div>
        )}

        {metaItems.length > 0 && (
          <div className="ticket-meta-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
            {metaItems.map((m) => (
              <div key={m.label} className="ticket-meta-item">
                <label>{m.label}</label>
                <span className="ticket-meta-value">{m.value}</span>
              </div>
            ))}
          </div>
        )}

        {bus.additionalInfo && (
          <div className="ticket-additional-info" style={{ fontSize: 11.5, color: '#475569', marginTop: 12, paddingTop: 10, borderTop: '1px dashed #CBD5E1' }}>
            {bus.additionalInfo}
          </div>
        )}
      </div>

      <div className="ticket-stub ticket-stub--teal">
        <div className="ticket-notch-top" />
        <div className="ticket-notch-bottom" />
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', opacity: 0.78 }}>
            Bus Ticket
          </div>
          {(bus.fromLocation || bus.toLocation) && (
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 19, fontWeight: 900, marginTop: 6, lineHeight: 1.2 }}>
              {[bus.fromLocation, bus.toLocation].filter(Boolean).join(' → ')}
            </div>
          )}
        </div>
        <div style={{ marginTop: 14 }}>
          {bus.ticketNumber && (
            <div style={{ fontSize: 12, fontWeight: 700, opacity: 0.92 }}>Ticket #{bus.ticketNumber}</div>
          )}
          {bus.seatNumber && (
            <div style={{ fontSize: 12, fontWeight: 600, opacity: 0.88 }}>Seat {bus.seatNumber}</div>
          )}
          {bus.journeyDate && (
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#FDE68A', marginTop: 4 }}>
              {bus.journeyDate}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export const MAX_TICKETS_PER_TRAIN_PAGE = 3;

export type TrainTicketEntry = {
  leg: TrainLegDetails;
  journeyLabel: string;
  isReturn: boolean;
};

export function getTrainTicketChunks(t: TrainDetails): TrainTicketEntry[][] {
  const mode: TransportType = t.transportType ?? 'train';
  if (mode !== 'train') return [[]];
  const onwardList = getOnwardTickets(t);
  const returnList = getReturnTickets(t);
  const combined: TrainTicketEntry[] = [
    ...onwardList.map((leg, idx) => ({
      leg,
      journeyLabel: onwardList.length > 1 ? `Onward Journey #${idx + 1}` : 'Onward Journey',
      isReturn: false,
    })),
    ...returnList.map((leg, idx) => ({
      leg,
      journeyLabel: returnList.length > 1 ? `Return Journey #${idx + 1}` : 'Return Journey',
      isReturn: true,
    })),
  ];
  if (combined.length === 0) return [[]];
  const chunks: TrainTicketEntry[][] = [];
  for (let i = 0; i < combined.length; i += MAX_TICKETS_PER_TRAIN_PAGE) {
    chunks.push(combined.slice(i, i + MAX_TICKETS_PER_TRAIN_PAGE));
  }
  return chunks;
}

export function getTrainPageCount(data: BrochureData): number {
  const t = data.train ?? defaultTrainDetails();
  return getTrainTicketChunks(t).length;
}

export function TrainPage({
  d,
  pageNum,
  trainPageIndex = 0,
}: {
  d: BrochureData;
  pageNum?: number;
  trainPageIndex?: number;
}) {
  const t = d.train ?? defaultTrainDetails();
  const mode: TransportType = t.transportType ?? 'train';
  const chunks = getTrainTicketChunks(t);
  const safePageIndex = Math.max(0, Math.min(trainPageIndex, chunks.length - 1));
  const pageTickets = chunks[safePageIndex] ?? [];
  const ticketCountOnPage = pageTickets.length;
  const trainKey = `${d.transportHeading ?? ''}\0${mode}\0${safePageIndex}\0${chunks.length}\0${JSON.stringify(pageTickets)}\0${JSON.stringify(t.airplane)}\0${JSON.stringify(t.bus)}`;
  const { pageInnerRef, fitLevel, isOverflowing } = useBrochurePageAutoFit(trainKey);

  return (
    <section
      className="brochure-page page page-6"
      data-fit-level={fitLevel || undefined}
      data-ticket-count={mode === 'train' ? ticketCountOnPage : undefined}
      data-page-overflow={isOverflowing ? 'true' : undefined}
      data-page-label={
        chunks.length > 1
          ? `Transport Information (Page ${safePageIndex + 1})`
          : 'Transport Information'
      }
    >
      <div
        className="blob"
        style={{ width: 300, height: 300, background: 'rgba(27,20,100,0.1)', top: -50, right: -50 }}
      />
      <div
        className="blob"
        style={{ width: 320, height: 320, background: 'rgba(13,148,136,0.12)', bottom: 40, left: -70 }}
      />
      <div className="grain-overlay" />

      <PageWatermark logo={d.cover.logo} />
      <div className="page-inner" ref={pageInnerRef} style={{ gap: ticketCountOnPage > 2 ? 10 : 14 }}>
        <PageHeader logo={d.cover.logo} tag="Transport Information" />

        <div className="section-head" style={{ marginBottom: 4 }}>
          {mode === 'bus' && <div className="section-kicker">Coach &amp; Bus Ticket</div>}
          <h2 className="section-title" style={{ fontSize: 34 }}>
            {d.transportHeading?.trim() || 'Transport Information'}
          </h2>
        </div>

        {mode === 'airplane' && (
          <AirplaneTicketCard flight={t.airplane ?? defaultAirplaneDetails()} />
        )}

        {mode === 'bus' && (
          <BusTicketCard bus={t.bus ?? defaultBusDetails()} />
        )}

        {mode === 'train' && (
          <div className="ticket-list-stack">
            {pageTickets.map((entry, idx) => (
              <TrainTicketCard
                key={entry.leg.id || `train-${safePageIndex}-${idx}`}
                leg={entry.leg}
                journeyLabel={entry.journeyLabel}
                isReturn={entry.isReturn}
              />
            ))}
          </div>
        )}

        <PageFooter d={d} pageNum={pageNum} />
      </div>
    </section>
  );
}

/* ============ ABOUT US & CONTACT (FINAL PAGE) ============ */
export function AboutPage({ d, pageNum }: { d: BrochureData; pageNum?: number }) {
  const a = d.about ?? defaultAboutContactData();
  const validHighlights = (a.highlights || []).filter(
    (h) => h.title.trim().length > 0 || h.desc.trim().length > 0,
  );
  const validPhotos = (a.photos || []).filter((p) => Boolean(p.img));

  const contactItems = [
    a.showPhone && a.phone.trim()
      ? { key: 'phone', label: 'Phone', value: a.phone.trim(), icon: 'phone' as const }
      : null,
    a.showWhatsapp && a.whatsapp.trim()
      ? { key: 'whatsapp', label: 'WhatsApp', value: a.whatsapp.trim(), icon: 'whatsapp' as const }
      : null,
    a.showInstagram && a.instagram.trim()
      ? { key: 'instagram', label: 'Instagram', value: a.instagram.trim(), icon: 'instagram' as const }
      : null,
    a.showWebsite && a.website.trim()
      ? { key: 'website', label: 'Website', value: a.website.trim(), icon: 'globe' as const }
      : null,
    a.showEmail && a.email.trim()
      ? { key: 'email', label: 'Email', value: a.email.trim(), icon: 'mail' as const }
      : null,
    a.showAddress && a.address.trim()
      ? { key: 'address', label: 'Address', value: a.address.trim(), icon: 'pin' as const }
      : null,
  ].filter(Boolean) as {
    key: string;
    label: string;
    value: string;
    icon: 'phone' | 'whatsapp' | 'instagram' | 'globe' | 'mail' | 'pin';
  }[];

  const renderContactIcon = (icon: 'phone' | 'whatsapp' | 'instagram' | 'globe' | 'mail' | 'pin') => {
    switch (icon) {
      case 'phone':
        return (
          <svg className="icon" viewBox="0 0 24 24">
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
          </svg>
        );
      case 'whatsapp':
        return (
          <svg className="icon" viewBox="0 0 24 24">
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
          </svg>
        );
      case 'instagram':
        return (
          <svg className="icon" viewBox="0 0 24 24">
            <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
            <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
            <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
          </svg>
        );
      case 'globe':
        return (
          <svg className="icon" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="10" />
            <line x1="2" y1="12" x2="22" y2="12" />
            <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
          </svg>
        );
      case 'mail':
        return (
          <svg className="icon" viewBox="0 0 24 24">
            <rect x="2" y="4" width="20" height="16" rx="2" />
            <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
          </svg>
        );
      case 'pin':
        return (
          <svg className="icon" viewBox="0 0 24 24">
            <path d="M12 21s-6-5.33-6-10a6 6 0 1 1 12 0c0 4.67-6 10-6 10Z" />
            <circle cx="12" cy="11" r="2.2" />
          </svg>
        );
    }
  };

  const aboutKey = `${a.pageTag ?? ''}\0${a.headline ?? ''}\0${a.brandName ?? ''}\0${a.closingHeadline ?? ''}\0${a.closingTagline ?? ''}\0${a.closingCta ?? ''}\0${validHighlights.map((h) => `${h.title}:${h.desc}`).join('|')}\0${contactItems.map((c) => `${c.key}:${c.value}`).join('|')}\0${validPhotos.length}`;
  const { pageInnerRef, fitLevel, isOverflowing } = useBrochurePageAutoFit(aboutKey);

  return (
    <section
      className="brochure-page page page-about"
      data-fit-level={fitLevel || undefined}
      data-page-overflow={isOverflowing ? 'true' : undefined}
      data-page-label="About Us & Contact"
    >
      <div
        className="blob"
        style={{ width: 320, height: 320, background: 'rgba(212,175,55,0.16)', top: -60, right: -60 }}
      />
      <div
        className="blob"
        style={{ width: 300, height: 300, background: 'rgba(249,115,22,0.14)', bottom: 60, left: -80 }}
      />
      <div className="grain-overlay" />

      <PageWatermark logo={d.cover.logo} />
      <div className="page-inner" ref={pageInnerRef}>
        <PageHeader logo={d.cover.logo} tag={a.pageTag?.trim() || 'About Us & Contact'} />

        {/* Top Section – About Our Company */}
        <div className="about-hero">
          {a.headline?.trim() && (
            <h2 className="about-headline">{a.headline.trim()}</h2>
          )}
        </div>

        {/* Middle Section: Highlights + Stats + Contact (Left) & Photo Collage (Right if photos exist) */}
        <div className={`about-main-grid ${validPhotos.length === 0 ? 'about-main-grid--no-photos' : ''}`}>
          <div className="about-left-col">
            {validHighlights.length > 0 && (
              <div className="about-highlights-grid">
                {validHighlights.slice(0, 4).map((h, idx) => (
                  <div key={h.id} className="about-hl-card">
                    <div className="about-hl-num">0{idx + 1}</div>
                    <div>
                      {h.title.trim() && <h4>{h.title.trim()}</h4>}
                      {h.desc.trim() && <p>{h.desc.trim()}</p>}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {contactItems.length > 0 && (
              <div className="about-contact-card">
                <div className="about-contact-title">Get In Touch</div>
                <div className="about-contact-list">
                  {contactItems.map((item) => {
                    const isFullWidth =
                      item.key === 'address' ||
                      item.key === 'instagram' ||
                      item.key === 'website' ||
                      item.key === 'email';
                    return (
                      <div
                        key={item.key}
                        className={`about-contact-item ${isFullWidth ? 'about-contact-item--full' : ''}`}
                      >
                        <span className="about-contact-icon">{renderContactIcon(item.icon)}</span>
                        <div className="about-contact-text">
                          <span className="about-contact-lbl">{item.label}</span>
                          <span className="about-contact-val">{item.value}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {validPhotos.length > 0 && (
            <div
              className={`about-photo-collage about-photo-collage--count-${Math.min(validPhotos.length, 6)}`}
            >
              {validPhotos.slice(0, 6).map((p, idx) => (
                <div
                  key={p.id}
                  className={`about-collage-frame about-collage-frame--${idx % 2 === 0 ? 'circle' : 'rounded'}`}
                >
                  <img
                    src={p.img!}
                    alt={p.name || `Travel highlight ${idx + 1}`}
                    crossOrigin="anonymous"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Closing Brand Section */}
        <div className="about-closing-banner">
          <div className="about-closing-brand">
            <img
              src={d.cover.logo || '/tg logo.jpeg'}
              alt={a.brandName || 'TG Tours and Travels'}
              crossOrigin="anonymous"
            />
            <div>
              {a.brandName?.trim() && (
                <div className="about-closing-name">{a.brandName.trim()}</div>
              )}
              {a.closingHeadline?.trim() && (
                <div className="about-closing-headline">{a.closingHeadline.trim()}</div>
              )}
              {a.closingTagline?.trim() && (
                <div className="about-closing-sub">{a.closingTagline.trim()}</div>
              )}
            </div>
          </div>
          {a.closingCta?.trim() && (
            <div className="about-closing-cta">{a.closingCta.trim()}</div>
          )}
        </div>

        <PageFooter d={d} pageNum={pageNum} />
      </div>
    </section>
  );
}

export type PageSpec = {
  page: string;
  dayIndex?: number;
  trainPageIndex?: number;
};

/* Router for both live preview and PDF export */
export function BrochurePage({
  page,
  data,
  dayIndex = 0,
  trainPageIndex = 0,
  pageNum,
}: {
  page: string;
  data: BrochureData;
  dayIndex?: number;
  trainPageIndex?: number;
  pageNum?: number;
}) {
  switch (page) {
    case 'cover':
      return <CoverPage d={data} pageNum={pageNum ?? 1} />;
    case 'why':
      return <WhyPage d={data} pageNum={pageNum ?? 2} />;
    case 'day':
      return (
        <DayPage
          day={data.days[dayIndex] || data.days[0]}
          title={data.itineraryHeading || 'Day-wise Itinerary'}
          d={data}
          pageNum={pageNum ?? 3 + dayIndex}
        />
      );
    case 'incl':
      return <InclPage d={data} pageNum={pageNum ?? 3 + data.days.length} />;
    case 'price':
      return <PricePage d={data} pageNum={pageNum ?? 4 + data.days.length} />;
    case 'train':
      return (
        <TrainPage
          d={data}
          trainPageIndex={trainPageIndex}
          pageNum={pageNum ?? 5 + data.days.length + trainPageIndex}
        />
      );
    case 'gallery':
      return <GalleryPage d={data} pageNum={pageNum ?? 6 + data.days.length} />;
    case 'terms':
      return <TermsPage d={data} pageNum={pageNum ?? 7 + data.days.length} />;
    case 'payment':
      return <PaymentPage d={data} pageNum={pageNum ?? 8 + data.days.length} />;
    case 'about':
      return <AboutPage d={data} pageNum={pageNum ?? 9 + data.days.length} />;
    default:
      return null;
  }
}

/* Flattened ordered list of enabled pages for preview numbering and PDF export */
export function buildPageList(data: BrochureData): PageSpec[] {
  const list: PageSpec[] = [];
  if (isPageVisible(data, 'cover')) list.push({ page: 'cover' });
  if (isPageVisible(data, 'why')) list.push({ page: 'why' });
  if (isPageVisible(data, 'days')) {
    data.days.forEach((_, i) => list.push({ page: 'day', dayIndex: i }));
  }
  if (isPageVisible(data, 'incl')) list.push({ page: 'incl' });
  if (isPageVisible(data, 'price')) list.push({ page: 'price' });
  if (isPageVisible(data, 'train')) {
    const trainPages = getTrainPageCount(data);
    for (let i = 0; i < trainPages; i++) {
      list.push({ page: 'train', trainPageIndex: i });
    }
  }
  if (isPageVisible(data, 'gallery')) list.push({ page: 'gallery' });
  if (isPageVisible(data, 'terms')) list.push({ page: 'terms' });
  if (isPageVisible(data, 'payment')) list.push({ page: 'payment' });
  if (isPageVisible(data, 'about')) list.push({ page: 'about' });
  return list;
}
