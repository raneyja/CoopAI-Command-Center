"use client";

import { useState } from "react";
import Link from "next/link";
import type { Answer, ListRow, RankRow } from "@/lib/answer";

export function AnswerCard({ answer, base, bare = false, conversation = false, image = "" }: { answer: Answer; base: string; bare?: boolean; conversation?: boolean; image?: string }) {
  const date = answer.asOf ? (answer.asOf.startsWith("Each") ? answer.asOf : `As of ${answer.asOf}`) : "";
  return (
    <div className={conversation ? "thread convo" : "thread"}>
      {bare ? null : answer.question ? <p className="bubble">{answer.question}</p> : null}
      {image ? <img className="chat-image" src={image} alt="Attached image" /> : null}
      <div className="answer-body">
        {conversation && answer.sourceLine ? <SourceLine line={answer.sourceLine} rows={answer.evidence} /> : null}
        {answer.lead ? <p className="lead">{conversation ? <Finding text={answer.lead} names={boldNames(answer)} /> : answer.lead}</p> : null}
        {answer.rest ? <p className="answer-more">{conversation ? <Finding text={answer.rest} names={boldNames(answer)} /> : answer.rest}</p> : null}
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
        {answer.callout ? <p className={conversation ? "answer-more" : "callout"}>{answer.callout}</p> : null}
        {answer.gaps.map((gap) => (
          <p className={conversation ? "answer-more" : undefined} key={gap}>
            {conversation ? <Finding text={gap} names={boldNames(answer)} /> : gap}
          </p>
        ))}
        {!conversation && answer.evidence.length > 0 ? (
          <details className="card evidence">
            <summary>Records behind this</summary>
            <RecordTable rows={answer.evidence} />
          </details>
        ) : null}
      </div>
    </div>
  );
}

function SourceLine({ line, rows }: { line: string; rows: ListRow[] }) {
  const [open, setOpen] = useState(false);
  if (rows.length === 0) return <p className="quiet-line source-line">{line}</p>;
  return (
    <div className="source-block">
      <button type="button" className="source-line" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span>{line}</span>
        <Chevron open={open} />
      </button>
      {open ? <RecordTable rows={rows} /> : null}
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
