"use client";

import React, { useState } from "react";
import Link from "next/link";
import { sourcesOf, type Answer, type AnswerSource, type ListRow, type RankRow } from "@/lib/answer-types";

export function sentenceRecords(answer: Answer) {
  if (answer.visual === "list" || answer.visual === "rank" || answer.visual === "line") return [];
  if (answer.list.length > 0 || answer.rank.length > 0) return [];
  return answer.evidence;
}

export function conversationOrder(answer: Answer) {
  const order: string[] = [];
  if (answer.lead) order.push("lead");
  if (answer.rest) order.push("rest");
  if (answer.callout) order.push("callout");
  if (answer.gaps.length > 0) order.push("gaps");
  if (sentenceRecords(answer).length > 0) order.push("expand");
  if (answer.rank.length > 0) order.push("rank");
  if (answer.list.length > 0) order.push("list");
  if (answer.visual === "line") order.push("chart");
  if (sourcesOf(answer).length > 0) order.push("source");
  return order;
}

export function AnswerCard({ answer, base, bare = false, conversation = false, image = "" }: { answer: Answer; base: string; bare?: boolean; conversation?: boolean; image?: string }) {
  const date = answer.asOf ? (answer.asOf.startsWith("Each") || answer.asOf.includes(" · ") ? answer.asOf : `As of ${answer.asOf}`) : "";
  const records = conversation ? sentenceRecords(answer) : [];
  const sources = sourcesOf(answer);
  return (
    <div className={conversation ? "thread convo" : "thread"}>
      {bare ? null : answer.question ? <p className="bubble">{answer.question}</p> : null}
      {image ? <img className="chat-image" src={image} alt="Attached image" /> : null}
      <div className="answer-body">
        {answer.lead ? <p className="lead">{conversation ? <Finding text={answer.lead} names={boldNames(answer)} /> : answer.lead}</p> : null}
        {answer.rest ? <p className="answer-more">{conversation ? <Finding text={answer.rest} names={boldNames(answer)} /> : answer.rest}</p> : null}
        {conversation && answer.callout ? <p className="answer-more">{answer.callout}</p> : null}
        {conversation
          ? answer.gaps.map((gap) => (
              <p className="answer-more" key={gap}>
                <Finding text={gap} names={boldNames(answer)} />
              </p>
            ))
          : null}
        {records.length > 0 ? <RecordToggle rows={records} /> : null}
        {conversation ? null : (
          answer.scopes.map((scope) => (
            <p className="hint" key={scope}>
              {scope}
            </p>
          ))
        )}
        {answer.rank.length > 0 ? (
          <WaveTable kind="rank" question={answer.question} title={answer.cardTitle || "Ranking"} date={!conversation ? date : ""} conversation={conversation} rows={answer.rank} base={base} />
        ) : null}
        {answer.list.length > 0 ? (
          <WaveTable kind="list" question={answer.question} title={answer.rank.length > 0 ? "Records" : answer.cardTitle || "Records"} date="" conversation={conversation} rows={answer.list} base={base} />
        ) : null}
        {answer.visual === "line" ? (
          <section className={conversation ? "answer-visual" : "card answer-card"}>
            <div className="answer-head">
              <h2>{answer.cardTitle}</h2>
              {!conversation && answer.asOf ? <span>{date}</span> : null}
            </div>
            <LineChart points={answer.line} />
          </section>
        ) : answer.rank.length === 0 && answer.list.length === 0 && !conversation && answer.asOf ? (
          <p className="hint">{date}</p>
        ) : null}
        {!conversation && answer.callout ? <p className="callout">{answer.callout}</p> : null}
        {conversation
          ? null
          : answer.gaps.map((gap) => (
              <p key={gap}>{gap}</p>
            ))}
        {!conversation && answer.evidence.length > 0 ? (
          <details className="card evidence">
            <summary>Records behind this</summary>
            <RecordTable rows={answer.evidence} />
          </details>
        ) : null}
        {sources.length > 0 ? <SourcesToggle sources={sources} /> : null}
      </div>
    </div>
  );
}

function SourcesToggle({ sources }: { sources: AnswerSource[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="record-block">
      <button type="button" className="record-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span>Sources</span>
        <Chevron open={open} />
      </button>
      {open ? (
        <ul className="source-list">
          {sources.map((source, index) => (
            <li key={`${source.name}-${source.asOf}-${index}`}>
              <span className="source-dot" style={{ background: source.color }} />
              <span>{source.asOf ? `${source.name} ${source.asOf}` : source.name}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function RecordToggle({ rows }: { rows: ListRow[] }) {
  const [open, setOpen] = useState(false);
  const noun = rows.length === 1 ? "record" : "records";
  return (
    <div className="record-block">
      <button type="button" className="record-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span>{open ? `Hide ${rows.length} ${noun}` : `Show ${rows.length} ${noun}`}</span>
        <Chevron open={open} />
      </button>
      {open ? (
        <div className="sheet-scroll">
          <RecordTable rows={rows} />
        </div>
      ) : null}
    </div>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg className={open ? "chevron open" : "chevron"} width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path d="M3 5.25 7 9.25 11 5.25" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function boldNames(answer: Answer) {
  const names = answer.rank.map((row) => row.label.split(" · ")[0] ?? row.label).filter(Boolean);
  const progress = answer.lead.match(/^(.+?) progress\b/);
  if (progress?.[1]) names.push(progress[1]);
  return [...new Set(names)].sort((a, b) => b.length - a.length);
}

export function findingParts(text: string, names: string[]) {
  const escaped = names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).filter(Boolean);
  const pattern = new RegExp(`(${[...escaped, "\\d+(?:\\.\\d+)?%", "\\d+(?:,\\d{3})*"].join("|")})`, "g");
  return text.split(pattern).filter((part) => part !== "").map((part) => ({
    text: part,
    bold: names.includes(part) || /^\d+(?:\.\d+)?%$/.test(part) || /^\d+(?:,\d{3})*$/.test(part),
  }));
}

function Finding({ text, names }: { text: string; names: string[] }) {
  return (
    <>
      {findingParts(text, names).map((part, index) => (part.bold ? <strong key={`${part.text}-${index}`}>{part.text}</strong> : <span key={`${part.text}-${index}`}>{part.text}</span>))}
    </>
  );
}

function waveSize(question: string, kind: "rank" | "list") {
  const top = question.match(/\btop\s+(\d+)\b/i);
  if (top) return Number(top[1]);
  return kind === "rank" ? 5 : 10;
}

function WaveTable({
  kind,
  question,
  title,
  date,
  conversation,
  rows,
  base,
}: {
  kind: "rank" | "list";
  question: string;
  title: string;
  date: string;
  conversation: boolean;
  rows: RankRow[] | ListRow[];
  base: string;
}) {
  const [open, setOpen] = useState(false);
  const wave = waveSize(question, kind);
  const hidden = Math.max(0, rows.length - wave);
  const shown = open || hidden === 0 ? rows : rows.slice(0, wave);
  return (
    <section className={conversation ? "answer-visual" : "card answer-card"}>
      <div className="answer-head">
        <h2>{title}</h2>
        {date ? <span>{date}</span> : null}
      </div>
      <div className="sheet-scroll">
        {kind === "list" ? <RecordTable rows={shown as ListRow[]} /> : <RankTable rows={shown as RankRow[]} base={base} />}
      </div>
      {hidden > 0 ? (
        <button type="button" className="show-more" onClick={() => setOpen((value) => !value)}>
          {open ? "Show less" : `Show all ${rows.length}`}
        </button>
      ) : null}
    </section>
  );
}

function RecordTable({ rows }: { rows: ListRow[] }) {
  return (
    <table className="sheet">
      <thead>
        <tr>
          <th>Number</th>
          <th>Title</th>
          <th>Location</th>
          <th>Due</th>
          <th>Status</th>
          <th>Next</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={`${row.datasetId}-${row.key}`}>
            <td data-label="Number">
              <Link href={`/projects/${row.projectId}/evidence?dataset=${row.datasetId}&key=${encodeURIComponent(row.key)}`}>{row.key}</Link>
              <span className="source-dot" style={{ background: row.color }} title={row.source} />
            </td>
            <td data-label="Title">{row.title || "—"}</td>
            <td data-label="Location">{row.place || "—"}</td>
            <td data-label="Due">{row.due || "—"}</td>
            <td data-label="Status">
              {row.overdue ? <span className="pill late">{row.overdue}</span> : row.status || "—"}
            </td>
            <td data-label="Next">{row.ball || "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RankTable({ rows, base }: { rows: RankRow[]; base: string }) {
  const finishes = rows.some((row) => row.finish);
  if (finishes) {
    return (
      <table className="sheet">
        <thead>
          <tr>
            <th> </th>
            <th>Finish</th>
            <th>As of</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <td data-label="">
                <span className="source-dot" style={{ background: row.color }} title={row.source} /> {row.label}
              </td>
              <td data-label="Finish">{row.finish || "—"}</td>
              <td data-label="As of">{row.asOf}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  const progress = rows.some((row) => row.days !== undefined || row.percent !== undefined);
  if (progress) {
    return (
      <table className="sheet">
        <thead>
          <tr>
            <th> </th>
            <th>Days</th>
            <th>Installed</th>
            <th>As of</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <td data-label="">
                <span className="source-dot" style={{ background: row.color }} title={row.source} /> {row.label}
              </td>
              <td data-label="Days">{daysLabel(row.days)}</td>
              <td data-label="Installed">{row.percent === null || row.percent === undefined ? "—" : `${row.percent}%`}</td>
              <td data-label="As of">{row.asOf}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  return (
    <table className="sheet">
      <thead>
        <tr>
          <th> </th>
          <th>Count</th>
          <th>Overdue</th>
          <th>As of</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label}>
            <td data-label="">
              <span className="source-dot" style={{ background: row.color }} title={row.source} /> {row.label}
            </td>
            <td data-label="Count">
              <Link href={`${base}?q=${encodeURIComponent(`What's open in ${row.label}?`)}`}>
                {row.total > row.count ? `${row.count} of ${row.total}` : row.count}
              </Link>
            </td>
            <td data-label="Overdue">{row.overdue > 0 ? <span className="late-text">{row.overdue}</span> : "—"}</td>
            <td data-label="As of">{row.asOf}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function daysLabel(days: number | null | undefined) {
  if (days === null || days === undefined) return "—";
  if (days < 0) return `${Math.abs(days)} behind`;
  if (days > 0) return `${days} ahead`;
  return "Even";
}

function LineChart({ points }: { points: { date: string; count: number }[] }) {
  const width = 420;
  const height = 140;
  const max = Math.max(...points.map((point) => point.count), 1);
  const coords = points.map((point, index) => {
    const x = points.length === 1 ? width / 2 : (index / (points.length - 1)) * (width - 24) + 12;
    const y = height - 22 - (point.count / max) * (height - 36);
    return { ...point, x, y };
  });
  const path = coords.map((point, index) => `${index === 0 ? "M" : "L"}${point.x} ${point.y}`).join(" ");
  return (
    <svg className="line-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Count at each export">
      <path d={path} fill="none" stroke="#F2A36B" strokeWidth="2" />
      {coords.map((point) => (
        <g key={point.date}>
          <circle cx={point.x} cy={point.y} r="3.5" fill="#F2A36B" />
          <text x={point.x} y={point.y - 8} textAnchor="middle" fill="#E8E8E6" fontSize="11">
            {point.count}
          </text>
          <text x={point.x} y={height - 4} textAnchor="middle" fill="#9A9A96" fontSize="10">
            {point.date.slice(5)}
          </text>
        </g>
      ))}
    </svg>
  );
}
