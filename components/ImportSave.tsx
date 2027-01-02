"use client";

import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";

const SAVES = {
  upload: {
    title: "Uploading this file",
    steps: ["Reading the file", "Checking the columns", "Opening the import"],
  },
  columns: {
    title: "Checking these columns",
    steps: ["Saving the column match", "Reading the values", "Opening the next step"],
  },
  places: {
    title: "Saving these places",
    steps: ["Checking the tree", "Writing the places", "Opening the next step"],
  },
  matches: {
    title: "Checking these matches",
    steps: ["Saving the matches", "Checking the values", "Opening the review"],
  },
  values: {
    title: "Adding these values",
    steps: ["Saving the values", "Matching the rows", "Opening Match values"],
  },
  accept: {
    title: "Saving this import",
    steps: ["Reading the file", "Matching places", "Writing the records"],
  },
} as const;

export type ImportSaveKind = keyof typeof SAVES;

const Saving = createContext(false);

export function ImportSaveForm({
  kind,
  action,
  fileName,
  error,
  children,
}: {
  kind: ImportSaveKind;
  action: (formData: FormData) => void | Promise<void>;
  fileName: string;
  error?: string;
  children: ReactNode;
}) {
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState(0);
  const [shownName, setShownName] = useState(fileName);
  const save = SAVES[kind];

  useEffect(() => {
    if (!saving) return;
    const timer = window.setInterval(() => {
      setStep((current) => Math.min(current + 1, save.steps.length - 1));
    }, 1400);
    return () => window.clearInterval(timer);
  }, [saving, save.steps.length]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    if (saving) {
      event.preventDefault();
      return;
    }
    const file = event.currentTarget.querySelector('input[type="file"]');
    const picked = file instanceof HTMLInputElement ? file.files?.[0]?.name ?? "" : "";
    setShownName(picked || fileName);
    setStep(0);
    setSaving(true);
  }

  return (
    <Saving.Provider value={saving}>
      <form action={action} onSubmit={onSubmit}>
        {children}
        {error ? (
          <p className="notice save-error" role="alert">
            {error}
          </p>
        ) : null}
      </form>
      {saving ? (
        <div className="import-wait" role="status" aria-live="polite">
          <div className="import-wait-column">
            <span className="import-wait-ring" aria-hidden="true" />
            <p className="import-wait-title">{save.title}</p>
            <ol className="import-wait-steps">
              {save.steps.map((line, index) => (
                <li key={line} className={index === step ? "now" : index < step ? "done" : ""}>
                  {line}
                </li>
              ))}
            </ol>
            {shownName ? <p className="import-wait-file">{shownName}</p> : null}
          </div>
        </div>
      ) : null}
    </Saving.Provider>
  );
}

export function ImportSaveButton({ children }: { children: ReactNode }) {
  const saving = useContext(Saving);
  return (
    <button className="primary" type="submit" disabled={saving}>
      {children}
    </button>
  );
}
