"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { noticeText } from "@/lib/notices";
import type { Fail, Ok } from "@/lib/types";

type Result = Ok | Fail;

export function ActionButton({
  label,
  confirmLabel,
  doneLabel,
  action,
  fields,
  className = "ghost",
  onKept,
}: {
  label: string;
  confirmLabel?: string;
  doneLabel?: string;
  action: (formData: FormData) => Promise<Result>;
  fields: Record<string, string>;
  className?: string;
  onKept?: (line: string) => void;
}) {
  const router = useRouter();
  const busy = useRef(false);
  const [pendingConfirm, setPendingConfirm] = useState(false);
  const [done, setDone] = useState(false);
  const [fail, setFail] = useState("");

  async function run(formData: FormData) {
    if (busy.current) return;
    if (confirmLabel && !pendingConfirm) {
      setPendingConfirm(true);
      setFail("");
      return;
    }
    busy.current = true;
    setFail("");
    try {
      const result = await action(formData);
      if (!result.ok) {
        setFail(noticeText({ n: result.code, name: result.name }) || "That change did not save.");
        setPendingConfirm(false);
        return;
      }
      setDone(true);
      setPendingConfirm(false);
      onKept?.(`✓ ${doneLabel || label}`);
      router.refresh();
    } catch {
      setFail("That change did not save.");
      setPendingConfirm(false);
    } finally {
      busy.current = false;
    }
  }

  if (done) {
    return (
      <p className="action-done" role="status">
        ✓ {doneLabel || label}
      </p>
    );
  }

  return (
    <form action={run} className="action-form">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {pendingConfirm ? <p className="hint">{confirmLabel}</p> : null}
      <div className="form-actions">
        {pendingConfirm ? (
          <button className="ghost" type="button" onClick={() => setPendingConfirm(false)}>
            Keep
          </button>
        ) : null}
        <button className={className} type="submit">
          {pendingConfirm ? "Confirm" : label}
        </button>
      </div>
      {fail ? (
        <p className="action-fail" role="alert">
          {fail}
        </p>
      ) : null}
    </form>
  );
}

export function ActionForm({
  label,
  doneLabel,
  action,
  children,
  className = "ghost",
}: {
  label: string;
  doneLabel?: string;
  action: (formData: FormData) => Promise<Result>;
  children: React.ReactNode;
  className?: string;
}) {
  const router = useRouter();
  const busy = useRef(false);
  const [done, setDone] = useState(false);
  const [fail, setFail] = useState("");

  async function run(formData: FormData) {
    if (busy.current) return;
    busy.current = true;
    setFail("");
    try {
      const result = await action(formData);
      if (!result.ok) {
        setFail(noticeText({ n: result.code, name: result.name }) || "That change did not save.");
        return;
      }
      setDone(true);
      router.refresh();
    } catch {
      setFail("That change did not save.");
    } finally {
      busy.current = false;
    }
  }

  return (
    <form action={run}>
      {children}
      <div className="form-actions">
        <button className={className} type="submit">
          {label}
        </button>
        {done ? (
          <span className="action-done" role="status">
            ✓ {doneLabel || label}
          </span>
        ) : null}
      </div>
      {fail ? (
        <p className="action-fail" role="alert">
          {fail}
        </p>
      ) : null}
    </form>
  );
}
