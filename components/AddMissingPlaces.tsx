"use client";

import { useState } from "react";
import { addMissingValues } from "@/app/import-actions";
import { ImportSaveButton, ImportSaveForm } from "@/components/ImportSave";
import type { MissingValue } from "@/lib/missing-values";
import type { LocationNode, Rank } from "@/lib/types";

export function AddMissingPlaces({
  projectId,
  values,
  ranks,
  places,
  admin,
  datasetId = "",
  fileName = "",
  error = "",
}: {
  projectId: string;
  values: MissingValue[];
  ranks: Rank[];
  places: LocationNode[];
  admin: boolean;
  datasetId?: string;
  fileName?: string;
  error?: string;
}) {
  const [open, setOpen] = useState(Boolean(error));
  const [ranksChosen, setRanksChosen] = useState<Record<string, string>>({});
  if (values.length === 0) return null;
  return (
    <section className="card value-block">
      <h2>Add missing values</h2>
      {!admin ? <p>An admin has to add a missing value.</p> : null}
      {open || !admin ? (
        <ImportSaveForm kind="values" action={addMissingValues} fileName={fileName} error={error}>
          <input type="hidden" name="projectId" value={projectId} />
          {datasetId ? <input type="hidden" name="datasetId" value={datasetId} /> : null}
          <ul className="missing-places">
            {values.map((value) => (
              <li key={value.kind === "place" ? value.key : `${value.kind}-${value.name}`}>
                {value.kind === "trade" ? <TradeLine name={value.name} admin={admin} /> : null}
                {value.kind === "company" ? <CompanyLine name={value.name} admin={admin} /> : null}
                {value.kind === "place" ? (
                  <PlaceLine
                    offer={value}
                    ranks={ranks}
                    places={places}
                    admin={admin}
                    rank={ranksChosen[value.key] ?? value.rank}
                    onRank={(rank) => setRanksChosen((current) => ({ ...current, [value.key]: rank }))}
                  />
                ) : null}
              </li>
            ))}
          </ul>
          {admin ? (
            <div className="form-actions">
              <button className="ghost" type="button" onClick={() => setOpen(false)}>
                Back
              </button>
              <ImportSaveButton>Add these values</ImportSaveButton>
            </div>
          ) : null}
        </ImportSaveForm>
      ) : (
        <div className="form-actions">
          <button className="primary" type="button" onClick={() => setOpen(true)}>
            Add missing values
          </button>
        </div>
      )}
    </section>
  );
}

function TradeLine({ name, admin }: { name: string; admin: boolean }) {
  return (
    <>
      Trade {name}
      {admin ? <input type="hidden" name="tradeAdd" value={name} /> : null}
    </>
  );
}

function CompanyLine({ name, admin }: { name: string; admin: boolean }) {
  return (
    <>
      Company {name}
      {admin ? <input type="hidden" name="companyAdd" value={name} /> : null}
    </>
  );
}

function PlaceLine({
  offer,
  ranks,
  places,
  admin,
  rank,
  onRank,
}: {
  offer: Extract<MissingValue, { kind: "place" }>;
  ranks: Rank[];
  places: LocationNode[];
  admin: boolean;
  rank: string;
  onRank: (rank: string) => void;
}) {
  const parentRank = rank ? ranks[ranks.indexOf(rank as Rank) - 1] : offer.parentRank;
  const parents = parentRank ? places.filter((place) => place.rank === parentRank) : [];
  const where = offer.parentName ? ` under ${offer.parentName}` : "";
  const hall = offer.underName && offer.underName !== offer.parentName ? ` in ${offer.underName}` : "";
  return (
    <>
      {offer.name}
      {offer.rank && !offer.needsRank ? ` as ${offer.rank}${where}${hall}` : ""}
      {admin ? <input type="hidden" name="placeName" value={offer.name} /> : null}
      {admin && offer.needsRank ? (
        <select name="placeRank" value={rank} aria-label={`Kind for ${offer.name}`} onChange={(event) => onRank(event.target.value)} required>
          <option value="">Choose</option>
          {ranks.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      ) : admin ? (
        <input type="hidden" name="placeRank" value={offer.rank} />
      ) : null}
      {admin && (offer.needsParent || offer.needsRank) ? (
        <select name="placeParentId" defaultValue={offer.parentId} aria-label={`Sits under for ${offer.name}`} required={Boolean(parentRank)}>
          <option value="">Choose</option>
          {parents.map((place) => (
            <option key={place.id} value={place.id}>
              {place.name}
            </option>
          ))}
        </select>
      ) : admin ? (
        <input type="hidden" name="placeParentId" value={offer.parentId} />
      ) : null}
      {admin ? <input type="hidden" name="placeParentName" value={offer.parentName} /> : null}
      {admin ? <input type="hidden" name="placeParentRank" value={offer.parentRank} /> : null}
      {admin ? <input type="hidden" name="placeUnder" value={offer.underName} /> : null}
    </>
  );
}
