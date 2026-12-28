"use client";

import { useState } from "react";
import { saveMatch } from "@/app/import-actions";
import { PlaceMenus } from "@/components/PlaceMenus";
import type { ValueRow } from "@/lib/import";
import type { LocationNode, Rank } from "@/lib/types";

type Kind = "places" | "statuses" | "trades" | "companies";

export function ValueMatch({
  projectId,
  ranks,
  places,
  locations,
  statuses,
  trades,
  companies,
  statusChoices,
  tradeChoices,
  companyChoices,
}: {
  projectId: string;
  ranks: Rank[];
  places: LocationNode[];
  locations: ValueRow[];
  statuses: ValueRow[];
  trades: ValueRow[];
  companies: ValueRow[];
  statusChoices: { value: string; label: string }[];
  tradeChoices: { value: string; label: string }[];
  companyChoices: { value: string; label: string }[];
}) {
  const [rows, setRows] = useState({ locations, statuses, trades, companies });

  function keep(kind: Kind, list: "locations" | "statuses" | "trades" | "companies", raw: string, to: string) {
    setRows((current) => ({
      ...current,
      [list]: current[list].map((row) => (row.raw === raw ? { ...row, resolved: to, needs: to === "" } : row)),
    }));
    void saveMatch(projectId, kind, raw, to);
  }

  return (
    <>
      <nav className="tab-row">
        <a href="#locations">{countLabel("Locations", rows.locations)}</a>
        <a href="#statuses">{countLabel("Statuses", rows.statuses)}</a>
        <a href="#trades">{countLabel("Trades", rows.trades)}</a>
        <a href="#companies">{countLabel("Companies", rows.companies)}</a>
      </nav>
      <section className="card value-block" id="locations">
        <h2>Locations</h2>
        {rows.locations.length === 0 ? <p className="hint">No location values in this file.</p> : null}
        {rows.locations.length > 0 && places.length === 0 ? <p>Add places in settings, then match them here.</p> : null}
        {rows.locations.length > 0 ? (
          <table className="sheet">
            <thead>
              <tr>
                <th>{rows.locations.some((row) => row.label) ? "Floor and room" : "Value in your file"}</th>
                <th>Records</th>
                <th>Project location</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.locations.map((row) => (
                <tr key={row.raw}>
                  <td data-label={row.label ? "Floor and room" : "Value in your file"}>
                    <strong>{row.label ?? row.raw}</strong>
                    <input type="hidden" name="placeRaw" value={row.raw} />
                  </td>
                  <td data-label="Records">{row.count}</td>
                  <td data-label="Project location">
                    <PlaceMenus
                      raw={row.raw}
                      ranks={ranks}
                      places={places}
                      resolved={row.resolved}
                      onSave={(placeId) => {
                        if (placeId === "") keep("places", "locations", row.raw, "");
                      }}
                    />
                    {row.needs && row.gap ? <p className="hint">{row.gap}</p> : null}
                  </td>
                  <td data-label="">
                    <Pill needs={row.needs} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </section>
      <MatchTable
        title="Statuses"
        id="statuses"
        emptyFile="No status values in this file."
        rows={rows.statuses}
        prefix="status"
        label="Counts as"
        empty="Choose"
        choices={statusChoices}
        onChoose={(raw, to) => keep("statuses", "statuses", raw, to)}
      />
      <MatchTable
        title="Trades"
        id="trades"
        emptyFile="No trade values in this file."
        missing={rows.trades.length > 0 && tradeChoices.length === 0 ? "This project has no trades yet." : ""}
        rows={rows.trades}
        prefix="trade"
        label="Project trade"
        empty="Leave unmatched"
        choices={tradeChoices}
        onChoose={(raw, to) => keep("trades", "trades", raw, to)}
      />
      <MatchTable
        title="Companies"
        id="companies"
        emptyFile="No company values in this file."
        missing={rows.companies.length > 0 && companyChoices.length === 0 ? "This project has no companies yet." : ""}
        rows={rows.companies}
        prefix="company"
        label="Project company"
        empty="Leave unmatched"
        choices={companyChoices}
        onChoose={(raw, to) => keep("companies", "companies", raw, to)}
      />
    </>
  );
}

function countLabel(name: string, rows: { needs: boolean }[]) {
  const waiting = rows.filter((row) => row.needs).length;
  return waiting ? `${name} · ${waiting} to match` : `${name} · all matched`;
}

function Pill({ needs }: { needs: boolean }) {
  return <span className={needs ? "pill warn" : "pill ok"}>{needs ? "Needs a match" : "Matched"}</span>;
}

function MatchTable({
  title,
  id,
  emptyFile,
  missing = "",
  rows,
  prefix,
  label,
  empty,
  choices,
  onChoose,
}: {
  title: string;
  id: string;
  emptyFile: string;
  missing?: string;
  rows: ValueRow[];
  prefix: string;
  label: string;
  empty: string;
  choices: { value: string; label: string }[];
  onChoose: (raw: string, to: string) => void;
}) {
  return (
    <section className="card value-block" id={id}>
      <h2>{title}</h2>
      {rows.length === 0 ? <p className="hint">{emptyFile}</p> : null}
      {missing ? <p>{missing}</p> : null}
      {rows.length > 0 ? (
        <table className="sheet">
          <thead>
            <tr>
              <th>Value in your file</th>
              <th>Records</th>
              <th>{label}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.raw}>
                <td data-label="Value in your file">
                  <strong>{row.raw}</strong>
                  <input type="hidden" name={`${prefix}Raw`} value={row.raw} />
                </td>
                <td data-label="Records">{row.count}</td>
                <td data-label={label}>
                  <select
                    name={`${prefix}To`}
                    defaultValue={row.resolved}
                    aria-label={`${label} for ${row.raw}`}
                    onChange={(event) => onChoose(row.raw, event.target.value)}
                  >
                    <option value="">{empty}</option>
                    {choices.map((choice) => (
                      <option key={choice.value} value={choice.value}>
                        {choice.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td data-label="">
                  <Pill needs={row.needs} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}
