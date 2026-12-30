"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { noticeText } from "@/lib/notices";

type Result = { ok: true } | { ok: false; code: string };

export function ActionButton({
  label,
  confirmLabel,
  doneLabel,
  action,
  fields,
  onKept,
}: {
  label: string;
  confirmLabel?: string;
  doneLabel?: string;
  action: (formData: FormData) => Promise<Result>;
  fields: Record<string, string>;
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
        setFail(noticeText(result.code));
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

  if (done) return <p role="status">✓ {doneLabel || label}</p>;

  return (
    <form action={run}>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {pendingConfirm ? <p className="hint">{confirmLabel}</p> : null}
      {pendingConfirm ? (
        <button type="button" onClick={() => setPendingConfirm(false)}>
          Keep
        </button>
      ) : null}
      <button type="submit">{pendingConfirm ? "Confirm" : label}</button>
      {fail ? <p role="alert">{fail}</p> : null}
    </form>
  );
}

export function ActionForm({
  label,
  action,
  children,
}: {
  label: string;
  action: (formData: FormData) => Promise<Result>;
  children: React.ReactNode;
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
        setFail(noticeText(result.code));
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
      <button type="submit">{label}</button>
      {done ? <span role="status">✓ {label}</span> : null}
      {fail ? <p role="alert">{fail}</p> : null}
    </form>
  );
}
