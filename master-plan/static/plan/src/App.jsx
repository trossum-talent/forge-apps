import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sample } from './sample.js';
import { dependencyBroken, gapDays, moveSet, outsideParent, shiftDate, shiftSeries } from '../../../src/model.mjs';

// The manifest declares three pages on one global page. Jira changes the URL rather than reloading,
// so the frontend has to read the route itself through view.createHistory(), or every nav item
// renders the same screen.
const PAGES = ['plan', 'capacity', 'conflicts'];

const isMock = () => new URLSearchParams(window.location.search).has('mock') || window.location.hostname === 'localhost';

const parse = (pathname) => {
  const parts = (pathname || '').split('/').filter(Boolean);
  const found = parts.find((p) => PAGES.includes(p));
  return found || 'plan';
};

const load = async (programme, year) => {
  if (isMock()) return sample;
  const { invoke } = await import('@forge/bridge');
  return invoke('getPlan', { programme, year });
};

// A Custom UI screen runs in a sandboxed iframe, where a plain target="_blank" link is blocked.
// Forge opens an external page through router.open instead.
const openUrl = async (url) => {
  if (!url) return;
  if (isMock()) {
    window.open(url, '_blank', 'noopener');
    return;
  }
  const { router } = await import('@forge/bridge');
  router.open(url);
};

/** A name that opens its source. Falls back to plain text when there is no link. */
const Link = ({ url, title, children, className = '' }) =>
  url ? (
    <button type="button" className={`link ${className}`} title={title} onClick={() => openUrl(url)}>
      {children}
    </button>
  ) : (
    <span className={className}>{children}</span>
  );

// ---- geometry: everything on the timeline is computed, nothing is measured -------------------

// Rows and bars follow the Jira timeline: 40 px rows, one bar per row, colour by level.
const MONTH_W = 44;
const ITEM_H = 40;
const TEAM_H = 40;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// the level decides the colour of the bar and the work type icon; the colours live in style.css
const LEVEL_TONE = {
  Programme: 'programme',
  Theme: 'theme',
  Phase: 'phase',
  Iteration: 'iteration',
  'Work Package': 'package',
};

const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Position of a day on the timeline, in months from the first shown year. `end` puts it after the day. */
const monthPos = (date, firstYear, end) => {
  const [y, m, d] = date.split('-').map(Number);
  return (y - firstYear) * 12 + (m - 1) + (end ? d : d - 1) / daysIn(y, m);
};

const mmYYYY = (v) => (v ? `${MONTHS[Number(v.slice(5, 7)) - 1]} ${v.slice(0, 4)}` : '');
const num = (n) => Number(n || 0).toLocaleString('en-GB');
const initials = (name) => String(name).split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

/** First and last month of a series, as days, so one function draws item and team bars. */
const seriesSpan = (months) => {
  const keys = Object.keys(months || {}).filter((m) => months[m]).sort();
  if (!keys.length) return null;
  const last = keys[keys.length - 1];
  const [y, m] = last.split('-').map(Number);
  return { start: `${keys[0]}-01`, end: `${last}-${String(daysIn(y, m)).padStart(2, '0')}` };
};

const teamKey = (itemId, teamId) => `${itemId}|${teamId}`;

// ---- the bar: click opens the source, drag moves it by whole months ------------------------------

const Bar = ({ span, firstYear, total, tone, label, title, warn, onClick, onDrag, onDrop, dragging }) => {
  const origin = useRef(null);
  if (!span) return null;
  const from = Math.max(0, monthPos(span.start, firstYear, false));
  const to = Math.min(total, monthPos(span.end, firstYear, true));
  if (to <= 0 || from >= total || to <= from) return null;
  const left = from * MONTH_W + 2;
  const width = Math.max(10, (to - from) * MONTH_W - 4);
  const short = String(label).split(' · ')[0];
  const clippedLeft = monthPos(span.start, firstYear, false) < 0;

  const down = (e) => {
    if (e.button !== 0) return;
    origin.current = { x: e.clientX, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    if (!origin.current) return;
    const dx = e.clientX - origin.current.x;
    if (Math.abs(dx) > 4) origin.current.moved = true;
    if (origin.current.moved && onDrag) onDrag(Math.round(dx / MONTH_W));
  };
  const up = (e) => {
    if (!origin.current) return;
    const { moved } = origin.current;
    origin.current = null;
    e.currentTarget.releasePointerCapture(e.pointerId);
    if (moved) onDrop?.();
    else onClick?.();
  };

  return (
    <div
      className={`bar-fill ${tone}${onDrag ? ' movable' : ''}${dragging ? ' dragging' : ''}${warn ? ' warn' : ''}${clippedLeft ? ' clipped' : ''}`}
      style={{ left, width }}
      title={title}
      role="button"
      tabIndex={0}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => {
        origin.current = null;
        onDrop?.(true);
      }}
      onKeyDown={(e) => e.key === 'Enter' && onClick?.()}
    >
      {width > 170 ? label : width > 60 ? short : ''}
    </div>
  );
};

// ---- small pieces of the Atlassian Design look ---------------------------------------------------

const Icon = ({ d, size = 12 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const Warn = () => <Icon d="M8 2.5l6 10.5H2zM8 7v3M8 12v.1" />;
const Check = () => <Icon d="M3.5 8.5l3 3 6-7" />;
const Chain = () => <Icon d="M7 9a2.5 2.5 0 003.5 0l2-2A2.5 2.5 0 009 3.5l-1 1M9 7a2.5 2.5 0 00-3.5 0l-2 2A2.5 2.5 0 007 12.5l1-1" />;
const TYPE_ICON = {
  programme: 'M4 5h8M4 8h8M4 11h8',
  theme: 'M5 3v10M5 4h6l-1.5 2L11 8H5',
  phase: 'M4 8h8M9 5l3 3-3 3',
  iteration: 'M12 8a4 4 0 11-1.200-2.800M12 4v2.500H9.500',
  package: 'M3 6l5-3 5 3v5l-5 3-5-3zM3 6l5 3 5-3M8 9v5',
};
/** The work type of a plan item: a coloured square with a glyph, and the level as its tooltip. */
const TypeIcon = ({ level }) => {
  const tone = LEVEL_TONE[level] || 'phase';
  return (
    <span className={`type ${tone}`} title={level || 'Plan item'}>
      <Icon d={TYPE_ICON[tone]} />
    </span>
  );
};

/** What lies below an item against the item itself. A lozenge only when it says something. */
const Below = ({ state, below, own }) => {
  if (state === 'over') return <span className="lozenge over"><Warn />Over by {Math.round((below - own) * 10) / 10}</span>;
  if (state === 'equal') return <span className="lozenge ok"><Check />Equal</span>;
  if (state === 'untyped') {
    return <span title="No person days typed at this level yet, so there is no envelope for the items below to break">{num(below)} below</span>;
  }
  return below ? <span>{below} of {own}</span> : null;
};

const Chevron = ({ open, onClick, label }) => (
  <button type="button" className="chevron" onClick={onClick} aria-label={label} aria-expanded={open} title={label}>
    <svg width="12" height="12" viewBox="0 0 12 12" style={{ transform: open ? 'rotate(90deg)' : 'none' }}>
      <path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </button>
);

// ---- the plan ----------------------------------------------------------------------------------

const PlanView = ({ data, years, capacityByTeam, moves, setMoves }) => {
  const firstYear = Number(years[0]);
  const total = years.length * 12;
  const [drag, setDrag] = useState(null); // { items: Set, teams: Set, months }

  // Collapsed by default below the theme, so the screen opens as an overview.
  const [collapsed, setCollapsed] = useState(() => {
    const out = new Set();
    const walk = (nodes) => nodes.forEach((n) => {
      if (n.level !== 'Programme' && n.level !== 'Theme') out.add(n.id);
      walk(n.children);
    });
    walk(data.tree);
    return out;
  });
  const toggle = (id) => setCollapsed((old) => {
    const next = new Set(old);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  const index = useMemo(() => {
    const byId = new Map();
    const parentOf = new Map();
    const walk = (nodes, parent) => nodes.forEach((n) => {
      byId.set(n.id, n);
      if (parent) parentOf.set(n.id, parent.id);
      walk(n.children, n);
    });
    walk(data.tree, null);
    return { byId, parentOf };
  }, [data.tree]);

  const deps = data.dependencies || [];
  const depKey = (d) => `${d.fromKey}-${d.toKey}`;

  /**
   * What a dragged plan item takes along: everything below it, every item one of those blocks,
   * and so on down the chain, each with its team rows. An item outside this view cannot follow.
   */
  const moving = (n) => {
    const items = moveSet(n.id, (id) => index.byId.get(id).children.map((c) => c.id), deps, (id) => index.byId.has(id));
    const teams = new Set();
    for (const id of items) for (const r of index.byId.get(id).teamRows) teams.add(teamKey(id, r.team.id));
    return { items, teams };
  };

  // the dependencies whose details are open, and where the panel sits
  const [picked, setPicked] = useState(null); // { keys, x, y }
  const panelRef = useRef(null);
  const pick = (e, keys) => {
    e.stopPropagation();
    const height = 60 + keys.length * 190;
    const below = e.clientY + 14;
    setPicked({
      keys,
      x: Math.max(8, Math.min(e.clientX + 8, window.innerWidth - 400)),
      y: below + height > window.innerHeight ? Math.max(8, e.clientY - height - 8) : below,
    });
  };
  useEffect(() => {
    if (!picked) return undefined;
    const key = (e) => e.key === 'Escape' && setPicked(null);
    const outside = (e) => !panelRef.current?.contains(e.target) && setPicked(null);
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', outside);
    };
  }, [picked]);

  const allCollapsed = [...index.byId.keys()].every((id) => collapsed.has(id));
  const toggleAll = () => setCollapsed(allCollapsed ? new Set() : new Set(index.byId.keys()));

  // dates and months as they stand with the moves not yet synced, and with the bar being dragged
  const itemDelta = (id) => (moves.items[id] || 0) + (drag?.items.has(id) ? drag.months : 0);
  const teamDelta = (key) => (moves.teams[key] || 0) + (drag?.teams.has(key) ? drag.months : 0);
  const itemSpan = (n) => {
    if (n.start && n.end) return { start: shiftDate(n.start, itemDelta(n.id)), end: shiftDate(n.end, itemDelta(n.id)), dated: true };
    const s = seriesSpan(n.months);
    return s ? { ...s, dated: false } : null;
  };
  const teamSpan = (n, r) => seriesSpan(shiftSeries(r.months, teamDelta(teamKey(n.id, r.team.id))));

  // The bar being dragged is kept in a ref as well, so the drop reads the last position even when
  // the pointer is released before React has drawn it.
  const dragRef = useRef(null);
  const dragTo = (d) => {
    dragRef.current = d;
    setDrag(d);
  };
  const commit = (cancelled) => {
    const d = dragRef.current;
    dragTo(null);
    if (!d || !d.months || cancelled === true) return;
    setMoves((old) => {
      const items = { ...old.items };
      const teams = { ...old.teams };
      for (const id of d.items) {
        items[id] = (items[id] || 0) + d.months;
        if (!items[id]) delete items[id];
      }
      for (const key of d.teams) {
        teams[key] = (teams[key] || 0) + d.months;
        if (!teams[key]) delete teams[key];
      }
      return { items, teams };
    });
  };

  // the rows that are visible, each with its vertical position, so the connectors can be computed
  const rows = [];
  let y = 0;
  const walk = (nodes) => {
    for (const n of nodes) {
      rows.push({ kind: 'item', node: n, y });
      y += ITEM_H;
      if (!collapsed.has(n.id)) {
        for (const r of n.teamRows) {
          rows.push({ kind: 'team', node: n, row: r, y });
          y += TEAM_H;
        }
        walk(n.children);
      }
    }
  };
  walk(data.tree);
  const bodyHeight = y;
  const rowOf = new Map(rows.filter((r) => r.kind === 'item').map((r) => [r.node.id, r]));

  /** The visible row a plan item is drawn on: its own, or the nearest ancestor when collapsed away. */
  const anchor = (id) => {
    let at = id;
    while (at && !rowOf.has(at)) at = index.parentOf.get(at);
    return at ? rowOf.get(at) : null;
  };

  const lines = deps
    .map((d) => {
      const from = index.byId.get(d.from);
      const to = index.byId.get(d.to);
      const a = anchor(d.from);
      const b = anchor(d.to);
      if (!from || !to || !a || !b || a === b) return null;
      const sa = itemSpan(a.node);
      const sb = itemSpan(b.node);
      if (!sa || !sb) return null;
      const clamp = (v) => Math.max(0, Math.min(total, v)) * MONTH_W;
      const broken = dependencyBroken(itemSpan(from)?.end, itemSpan(to)?.start);
      return {
        key: depKey(d),
        x1: clamp(monthPos(sa.end, firstYear, true)) - 2,
        y1: a.y + ITEM_H / 2,
        x2: clamp(monthPos(sb.start, firstYear, false)) + 2,
        y2: b.y + ITEM_H / 2,
        broken,
        title: `${d.fromKey} ${d.fromName} blocks ${d.toKey} ${d.toName}${broken ? ': the blocker ends after the blocked item starts' : ''}. Click for details.`,
      };
    })
    .filter(Boolean);

  const dependenciesOf = (id) => deps.filter((d) => d.from === id || d.to === id).map(depKey);
  const blockedBroken = (id) =>
    deps.some(
      (d) => d.to === id && dependencyBroken(itemSpan(index.byId.get(d.from) || {})?.end, itemSpan(index.byId.get(d.to) || {})?.start),
    );

  const trackStyle = { width: total * MONTH_W, minWidth: total * MONTH_W };
  const todayAt = monthPos(new Date().toISOString().slice(0, 10), firstYear, false);
  const byYear = data.capacity.byYear || [{ year: years[0], load: data.capacity.totalLoad, available: data.capacity.totalAvailable }];
  const sum = (k) => Math.round(byYear.reduce((a, b) => a + b[k], 0) * 100) / 100;

  return (
    <div className="grid">
      <div className="row head">
        <div className="left">
          <div className="cell-name">
            <Chevron open={!allCollapsed} onClick={toggleAll} label={allCollapsed ? 'Expand all levels' : 'Collapse all levels'} />
            <span>Plan item</span>
          </div>
          <div className="cell-date">Start</div>
          <div className="cell-date">End</div>
          <div className="cell-num">PD</div>
          <div className="cell-below">Sum below</div>
        </div>
        <div className="months" style={trackStyle}>
          {years.map((yr, yi) => <div key={yr} className="year" style={{ left: yi * 12 * MONTH_W }}>{yr}</div>)}
          {years.flatMap((yr, yi) =>
            MONTHS.map((m, mi) => (
              <div key={`${yr}-${mi}`} className={`mon${Math.floor(todayAt) === yi * 12 + mi ? ' now' : ''}`} style={{ left: (yi * 12 + mi) * MONTH_W }}>{m}</div>
            )),
          )}
        </div>
      </div>

      <div className="row summary">
        <div className="left">
          <div className="cell-name"><span className="chevron-gap" /><span className="name">Capacity, all teams</span></div>
          <div className="cell-date" />
          <div className="cell-date" />
          <div className="cell-num" />
          <div className="cell-below" />
        </div>
        <div className="months" style={trackStyle}>
          {byYear.map((c, i) => (
            <div key={c.year} className={`meter${c.load > c.available ? ' over' : ''}`} style={{ left: i * 12 * MONTH_W, width: 12 * MONTH_W }}>
              <div className="meter-label">
                <span>{c.year}</span>
                <span>{num(c.load)} of {num(c.available)} PD{c.load > c.available ? ', over capacity' : ''}</span>
              </div>
              <div className="rail"><div className="fill" style={{ width: `${Math.min(100, Math.max(1, (c.load / (c.available || 1)) * 100))}%` }} /></div>
            </div>
          ))}
        </div>
      </div>

      <div className="body" style={{ position: 'relative' }}>
        {rows.map((row) => {
          const n = row.node;
          const indent = 8 + n.depth * 20;
          if (row.kind === 'item') {
            const span = itemSpan(n);
            const parent = index.byId.get(index.parentOf.get(n.id));
            const breach = span?.dated && parent && outsideParent(span, itemSpan(parent));
            const blocked = blockedBroken(n.id);
            const own = dependenciesOf(n.id);
            const open = !collapsed.has(n.id);
            const canOpen = n.teamRows.length > 0 || n.children.length > 0;
            const moved = Boolean(moves.items[n.id]);
            return (
              <div className="row item" key={n.id} style={{ height: ITEM_H }}>
                <div className="left">
                  <div className="cell-name" style={{ paddingLeft: indent }}>
                    {canOpen ? <Chevron open={open} onClick={() => toggle(n.id)} label={open ? `Collapse ${n.name}` : `Expand ${n.name}`} /> : <span className="chevron-gap" />}
                    <TypeIcon level={n.level} />
                    {n.jira && <Link url={n.jira.url} title="Open the twin work item in Jira" className="key">{n.jira.key}</Link>}
                    <Link url={n.url} title={`${n.name}. Open this plan item in Focus`} className="name">{n.name}</Link>
                    {own.length > 0 && (
                      <button type="button" className="dep-count" title="Show the dependencies of this item" onClick={(e) => pick(e, own)}>
                        <Chain />{own.length}
                      </button>
                    )}
                    {blocked && <span className="lozenge over" title="A blocker ends after this item starts"><Warn />Blocked</span>}
                    {breach && <span className="lozenge warning" title="The dates of this item leave the dates of the item above it"><Warn />Outside parent</span>}
                    {moved && <span className="lozenge moved">Moved</span>}
                  </div>
                  <div className="cell-date">{span?.dated ? mmYYYY(span.start) : ''}</div>
                  <div className="cell-date">{span?.dated ? mmYYYY(span.end) : ''}</div>
                  <div className="cell-num">{n.own || ''}</div>
                  <div className="cell-below"><Below state={n.state} below={n.below} own={n.own} /></div>
                </div>
                <div className="months" style={trackStyle}>
                  <Bar
                    span={span}
                    firstYear={firstYear}
                    total={total}
                    tone={LEVEL_TONE[n.level] || 'phase'}
                    label={`${n.name}${n.own ? ` · ${n.own} PD` : ''}`}
                    title={
                      span?.dated
                        ? `${n.name}: ${span.start} to ${span.end}. Drag to move it with everything below it and everything it blocks. Click to open ${n.jira ? n.jira.key : 'it in Focus'}.`
                        : `${n.name} has no dates in Focus, so it cannot be moved. The bar shows its allocated months.`
                    }
                    warn={breach || blocked}
                    dragging={drag?.items.has(n.id)}
                    onClick={() => openUrl(n.jira?.url || n.url)}
                    onDrag={span?.dated ? (months) => dragTo({ ...moving(n), months }) : undefined}
                    onDrop={(cancelled) => commit(cancelled)}
                  />
                </div>
              </div>
            );
          }
          const r = row.row;
          const key = teamKey(n.id, r.team.id);
          const span = teamSpan(n, r);
          const cap = capacityByTeam[r.team.name]?.state;
          return (
            <div className="row team-row" key={key} style={{ height: TEAM_H }}>
              <div className="left">
                <div className="cell-name team" style={{ paddingLeft: indent + 30 }}>
                  <span className="avatar">{initials(r.team.name)}</span>
                  <Link url={r.team.url} title={`${r.team.name}. Open this team's capacity and allocations in Focus`} className="team-name">{r.team.name}</Link>
                  {cap === 'over' && <span className="lozenge over" title="This team is planned above its capacity for the year"><Warn />Over capacity</span>}
                  {cap === 'warning' && <span className="lozenge warning" title="This team is close to its capacity for the year"><Warn />Tight</span>}
                  {moves.teams[key] ? <span className="lozenge moved">Moved</span> : null}
                </div>
                <div className="cell-date">{mmYYYY(span?.start)}</div>
                <div className="cell-date">{mmYYYY(span?.end)}</div>
                <div className="cell-num">{r.personDays || ''}</div>
                <div className="cell-below"><Below state={r.state} below={r.below} own={r.personDays} /></div>
              </div>
              <div className="months" style={trackStyle}>
                <Bar
                  span={span}
                  firstYear={firstYear}
                  total={total}
                  tone="team"
                  label={`${r.personDays} PD · ${r.team.name}`}
                  title={`${r.team.name} on ${n.name}: ${r.personDays} person days. Drag to move this team's months. Click to open the team in Focus.`}
                  dragging={drag?.teams.has(key)}
                  onClick={() => openUrl(r.team.url)}
                  onDrag={(months) => dragTo({ items: new Set(), teams: new Set([key]), months })}
                  onDrop={(cancelled) => commit(cancelled)}
                />
              </div>
            </div>
          );
        })}

        {todayAt >= 0 && todayAt <= total && (
          <div className="today" style={{ left: `calc(var(--fixed-width) + ${todayAt * MONTH_W}px)`, height: bodyHeight }} />
        )}

        {/* Connectors as on the Jira timeline: grey when in order, red with a warning badge when broken. */}
        <svg className="lines" width={total * MONTH_W} height={bodyHeight} style={{ left: 'var(--fixed-width)' }}>
          <defs>
            <marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M0 0L8 4L0 8z" className="arrow-ok" />
            </marker>
            <marker id="arrow-broken" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M0 0L8 4L0 8z" className="arrow-broken" />
            </marker>
          </defs>
          {lines.map((l) => {
            const out = l.x1 + 14;
            const into = l.x2 - 14;
            // straight down when the blocked item starts later, around the bars when it does not
            const mid = l.y2 > l.y1 ? l.y2 - ITEM_H / 2 : l.y2 + ITEM_H / 2;
            const forward = into >= out;
            const d = forward
              ? `M${l.x1} ${l.y1}H${out}V${l.y2}H${l.x2}`
              : `M${l.x1} ${l.y1}H${out}V${mid}H${into}V${l.y2}H${l.x2}`;
            const kx = forward ? out : (out + into) / 2;
            const ky = forward ? (l.y1 + l.y2) / 2 : mid;
            return (
              <g key={l.key} className={`dep${l.broken ? ' broken' : ''}${picked?.keys.includes(l.key) ? ' picked' : ''}`}>
                <path d={d} className="dep-line" markerEnd={`url(#${l.broken ? 'arrow-broken' : 'arrow'})`} />
                {/* a wide invisible stroke on top, so the thin line is easy to hit */}
                <path d={d} className="dep-hit" onClick={(e) => pick(e, [l.key])}>
                  <title>{l.title}</title>
                </path>
                <g className="knob" transform={`translate(${kx} ${ky})`} onClick={(e) => pick(e, [l.key])}>
                  <circle r="9" />
                  <path d={l.broken ? 'M0 -4.5V1M0 4v.1' : 'M-3 0h6M-4 -2.5v5M4 -2.5v5'} />
                  <title>{l.title}</title>
                </g>
              </g>
            );
          })}
        </svg>
      </div>

      {picked && (
        <div className="dep-panel" ref={panelRef} style={{ left: picked.x, top: picked.y }} role="dialog" aria-label="Dependency details">
          <button type="button" className="chevron dep-close" onClick={() => setPicked(null)} aria-label="Close"><Icon d="M4 4l8 8M12 4l-8 8" size={16} /></button>
          {deps.filter((d) => picked.keys.includes(depKey(d))).map((d) => {
            const a = index.byId.get(d.from);
            const b = index.byId.get(d.to);
            // dates as they stand on the screen, moves not yet synced included
            const sa = a ? itemSpan(a) : { start: d.fromStart, end: d.fromEnd };
            const sb = b ? itemSpan(b) : { start: d.toStart, end: d.toEnd };
            const gap = gapDays(sa?.end, sb?.start);
            const unsynced = moves.items[d.from] || moves.items[d.to];
            const days = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;
            const end = (item, span, key, jiraUrl, focusUrl, name, label) => (
              <>
                <dt>{label}</dt>
                <dd>
                  <Link url={item?.jira?.url || jiraUrl} title="Open the work item in Jira" className="key">{key}</Link>
                  <Link url={item?.url || focusUrl} title="Open the plan item in Focus" className="name">{name}</Link>
                  <div className="dep-dates">{span?.start || 'no start'} to {span?.end || 'no end'}{!item && ' · not in this view'}</div>
                </dd>
              </>
            );
            return (
              <div className="dep-card" key={depKey(d)}>
                <div className="dep-title">
                  {d.fromKey} blocks {d.toKey}
                  <span className={`lozenge ${gap === null ? 'small' : gap < 0 ? 'over' : 'ok'}`}>{gap === null ? 'No dates' : gap < 0 ? <><Warn />Broken</> : <><Check />In order</>}</span>
                  {unsynced ? <span className="lozenge moved">Moved, not synced</span> : null}
                </div>
                <dl>
                  {end(a, sa, d.fromKey, d.fromUrl, d.fromFocusUrl, d.fromName, 'Blocker')}
                  {end(b, sb, d.toKey, d.toUrl, d.toFocusUrl, d.toName, 'Blocked')}
                </dl>
                <p>
                  {gap === null
                    ? 'One of the two has no dates in Focus, so the order cannot be checked.'
                    : gap < 0
                      ? `${d.toKey} starts ${days(-gap)} before ${d.fromKey} ends.`
                      : gap === 0
                        ? `${d.toKey} starts on the day ${d.fromKey} ends.`
                        : `${d.toKey} starts ${days(gap)} after ${d.fromKey} ends.`}
                </p>
                <p className="dep-foot">
                  Held as a Blocks link in Jira.{' '}
                  {a && b
                    ? `When you move ${d.fromKey}, ${d.toKey} follows by the same number of months.`
                    : `${a ? d.toName : d.fromName} is in another programme, so ${d.toKey} does not follow a move made here. Choose All programmes to move both.`}
                </p>
                <div className="dep-actions">
                  <button type="button" className="btn" onClick={() => openUrl(a?.jira?.url || d.fromUrl)}>Open {d.fromKey}</button>
                  <button type="button" className="btn" onClick={() => openUrl(b?.jira?.url || d.toUrl)}>Open {d.toKey}</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

const CapacityView = ({ data }) => (
  <>
    <p className="sub">
      Capacity is what a team can do after run and maintain. A team of eight people is {8 * data.personDaysPerPersonMonth} person
      days a month in total; run and maintain comes off that before any programme work is counted.
    </p>
    <table className="conflicts">
      <thead>
        <tr>
          <th>Team</th><th>People</th><th>Capacity a month</th><th>Available a year</th><th>Load {data.year}</th><th>State</th>
        </tr>
      </thead>
      <tbody>
        {data.capacity.counts.map((c) => (
          <tr key={c.team}>
            <td>
              <span className="team-cell">
                <span className="avatar">{initials(c.team)}</span>
                <Link url={c.url} title="Open this team's capacity and allocations in Focus">
                  {c.team}
                </Link>
                {!c.plannable && <span className="lozenge small">Not plannable</span>}
              </span>
            </td>
            <td>{c.people}</td>
            <td>{c.capacityPdMonth} PD</td>
            <td>{c.availablePdYear} PD</td>
            <td>
              <div className={`meter inline${c.state === 'over' ? ' over' : ''}`}>
                <div className="meter-label"><span>{num(c.load)} PD</span><span>{c.availablePdYear ? `${Math.round((c.load / c.availablePdYear) * 100)}%` : ''}</span></div>
                <div className="rail"><div className="fill" style={{ width: `${Math.min(100, c.availablePdYear ? (c.load / c.availablePdYear) * 100 : 0)}%` }} /></div>
              </div>
            </td>
            <td>
              {c.state === 'over' ? <span className="lozenge over"><Warn />Over capacity</span>
                : c.state === 'warning' ? <span className="lozenge warning"><Warn />Tight</span>
                  : <span className="lozenge ok"><Check />Within capacity</span>}
            </td>
          </tr>
        ))}
        <tr>
          <td><strong>Total</strong></td><td /><td /><td><strong>{data.capacity.totalAvailable} PD</strong></td>
          <td><strong>{data.capacity.totalLoad} PD</strong></td><td />
        </tr>
      </tbody>
    </table>
  </>
);

const ConflictsView = ({ data }) => (
  <>
    <p className="sub">
      Raised by rule, not by hand. Envelope compares an item with the items below it, and stays quiet where no person
      days are typed at that level yet, because there is no envelope to break. Team load compares a team's load with
      its available capacity, Dependency finds a blocker that ends after the item it blocks starts, Small team catches
      a team of five people or fewer planned on its own, and Date drift finds a plan item whose dates differ between
      Focus and Jira.
    </p>
    {data.conflicts.length === 0 ? (
      <div className="note">No conflicts in this view.</div>
    ) : (
      <table className="conflicts">
        <thead><tr><th>Rule</th><th>Where</th><th>Detail</th><th>Size</th></tr></thead>
        <tbody>
          {data.conflicts.map((c, i) => (
            <tr key={i}>
              <td><span className="lozenge small">{c.rule}</span></td><td>{c.item}</td><td>{c.detail}</td><td>{c.size ? `${c.size} PD` : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </>
);

const chunks = (xs, n) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

export default function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [programme, setProgramme] = useState(isMock() ? sample.shown : '');
  const [page, setPage] = useState(() => (isMock() ? new URLSearchParams(window.location.search).get('page') || 'plan' : 'plan'));
  const [moves, setMoves] = useState({ items: {}, teams: {} });
  const [sync, setSync] = useState(null); // { running, done, total, failures: [], written }
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);

  // Follow the Jira URL, so the three nav items of the module render three different screens,
  // and follow Jira's light or dark theme.
  useEffect(() => {
    if (isMock()) return undefined;
    let unlisten = () => {};
    (async () => {
      const { view } = await import('@forge/bridge');
      view.theme?.enable?.().catch(() => {});
      const history = await view.createHistory();
      setPage(parse(history.location.pathname));
      unlisten = history.listen((l) => setPage(parse(l.pathname)));
    })().catch(() => {});
    return () => unlisten();
  }, []);

  useEffect(() => {
    let live = true;
    setError(null);
    setLoading(true);
    load(programme, '2027')
      .then((d) => live && setData(d))
      .catch((e) => live && setError(String(e.message || e)))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [programme, version]);

  const year = data?.year || '2027';
  const years = useMemo(() => [year, String(Number(year) + 1)], [year]);
  const pending = Object.keys(moves.items).length + Object.keys(moves.teams).length;

  const runSync = useCallback(async () => {
    const items = Object.entries(moves.items).map(([id, delta]) => ({ id, delta }));
    const teams = Object.entries(moves.teams).map(([key, delta]) => {
      const [focusAreaId, teamId] = key.split('|');
      return { focusAreaId, teamId, delta };
    });
    // small batches, so one call to the backend stays inside its time limit
    const batches = [...chunks(items, 6).map((b) => ({ items: b })), ...chunks(teams, 2).map((b) => ({ teams: b }))];
    const total = items.length + teams.length;
    const failures = [];
    let done = 0;
    setSync({ running: true, done, total, failures });
    if (isMock()) {
      setSync({ running: false, done: total, total, failures, written: 0, mock: true });
      return;
    }
    const { invoke } = await import('@forge/bridge');
    const left = { items: { ...moves.items }, teams: { ...moves.teams } };
    for (const batch of batches) {
      try {
        const { results } = await invoke('syncChanges', batch);
        for (const r of results) {
          if (r.ok) delete left[r.kind === 'item' ? 'items' : 'teams'][r.id];
          else failures.push(r.detail);
        }
      } catch (e) {
        failures.push(String(e.message || e));
      }
      done += (batch.items || batch.teams).length;
      setSync({ running: true, done, total, failures: [...failures] });
    }
    // what failed stays on the screen as a move not yet synced
    setMoves(left);
    setSync({ running: false, done, total, failures, written: total - Object.keys(left.items).length - Object.keys(left.teams).length });
    setVersion((v) => v + 1);
  }, [moves]);

  if (error) {
    return (
      <div className="wrap">
        <h1>Master Plan</h1>
        <div className="note error">
          Could not read Focus: {error}
          <br />
          Check the Forge variables FOCUS_SITE_URL, FOCUS_EMAIL, FOCUS_API_TOKEN and FOCUS_CLOUD_ID.
        </div>
      </div>
    );
  }
  if (!data) return <div className="wrap">Reading Focus and Jira…</div>;

  const capacityByTeam = Object.fromEntries(data.capacity.counts.map((c) => [c.team, c]));
  const over = data.capacity.totalLoad > data.capacity.totalAvailable;
  const title = page === 'capacity' ? 'Capacity' : page === 'conflicts' ? 'Conflicts' : 'Integrated Master Plan';
  const onPlan = page !== 'capacity' && page !== 'conflicts';

  return (
    <div className="wrap">
      <h1>{title}</h1>
      <p className="sub">
        Person days, at {data.personDaysPerPersonMonth} per person and month. Capacity is shown after run and maintain.
        {onPlan && ' Drag a bar to move it by whole months; what it blocks follows. Click a bar to open it, a connector for the dependency. Nothing is written until you sync.'}
      </p>

      <div className="bar">
        <select
          value={programme}
          disabled={pending > 0}
          title={pending > 0 ? 'Sync or discard the moves first' : 'Programme'}
          onChange={(e) => setProgramme(e.target.value)}
        >
          <option value="">All programmes</option>
          {data.programmes.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
        {loading && <span className="loading">Reading {programme || 'all programmes'}…</span>}
        <span className={`lozenge ${over ? "over" : "ok"}`} title="Load and capacity of every team that carries work, across all programmes, because a team's capacity is shared">
          {data.capacity.totalLoad} / {data.capacity.totalAvailable} PD in {year}, all programmes
        </span>
        <span className="sub" style={{ margin: 0 }}>
          {data.teams.length} teams carrying work · {data.conflicts.length} conflicts · {(data.dependencies || []).length} dependencies
        </span>
        {onPlan && (
          <span className="actions">
            {pending > 0 && !sync?.running && (
              <span className="sub" style={{ margin: 0 }}>{pending} {pending === 1 ? 'move' : 'moves'} not synced</span>
            )}
            {sync?.running && <span className="sub" style={{ margin: 0 }}>Writing {sync.done} of {sync.total}…</span>}
            <button type="button" className="btn" disabled={!pending || sync?.running} onClick={() => setMoves({ items: {}, teams: {} })}>
              Discard
            </button>
            <button type="button" className="btn primary" disabled={!pending || sync?.running} onClick={runSync}>
              Sync to Focus and Jira
            </button>
          </span>
        )}
      </div>

      {onPlan && (
        <div className="legend">
          <span><i className="swatch programme" />Programme</span>
          <span><i className="swatch theme" />Theme</span>
          <span><i className="swatch phase" />Phase</span>
          <span><i className="swatch team" />Team allocation</span>
          <span><i className="swatch line" />Dependency in order</span>
          <span><i className="swatch line broken" />Dependency broken</span>
        </div>
      )}

      {sync && !sync.running && (
        <div className={`note${sync.failures.length ? ' error' : ''}`} style={{ marginTop: 0, marginBottom: 12 }}>
          {sync.mock
            ? 'Sample data: nothing was written.'
            : `${sync.written} of ${sync.total} moves written: plan item dates to Focus and to the twin work item in Jira, team months to the team's draft plan in Focus.`}
          {sync.failures.map((f, i) => <div key={i}>Not written: {f}</div>)}
        </div>
      )}
      {data.jiraError && <div className="note error" style={{ marginTop: 0, marginBottom: 12 }}>Jira could not be read, so twins and dependencies are missing: {data.jiraError}</div>}

      {page === 'capacity' && <CapacityView data={data} />}
      {page === 'conflicts' && <ConflictsView data={data} />}
      {onPlan && loading && <div className="note" style={{ marginTop: 0, marginBottom: 12 }}>Reading {programme || 'all programmes'} from Focus and Jira…</div>}
      {onPlan && <div className={loading ? 'stale' : ''}><PlanView key={`${data.shown || programme}-${version}`} data={data} years={years} capacityByTeam={capacityByTeam} moves={moves} setMoves={setMoves} /></div>}

      <div className="note">{data.note}</div>
    </div>
  );
}
