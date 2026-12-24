"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { uploadFile } from "@/app/import-actions";
import { SaveChart } from "@/components/SaveChart";
import type { Dashboard } from "@/lib/types";

type AttachProject = { id: string; name: string };

export function Composer({
  projectId,
  placeholder,
  canSave,
  canAttach,
  attachProjects = [],
  question,
  dashboards,
  fit = false,
  sending = false,
  onSend,
}: {
  projectId: string;
  placeholder: string;
  canSave: boolean;
  canAttach: boolean;
  attachProjects?: AttachProject[];
  question: string;
  dashboards: Dashboard[];
  fit?: boolean;
  sending?: boolean;
  onSend: (question: string, image: string) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [image, setImage] = useState("");
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [attachId, setAttachId] = useState(projectId);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const scroll = document.querySelector(".talk-scroll");
    if (scroll instanceof HTMLElement) scroll.scrollTop = scroll.scrollHeight;
  }, [open]);

  function grow(area: HTMLTextAreaElement) {
    area.style.height = "auto";
    const line = 16 * 1.5;
    area.style.height = `${Math.min(area.scrollHeight, line * 6)}px`;
  }

  function submit() {
    const value = text.replace(/\r\n/g, "\n").trim();
    if ((!value && !image) || sending) return;
    const attached = image;
    setText("");
    setImage("");
    if (areaRef.current) areaRef.current.style.height = "auto";
    void onSend(value, attached);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    submit();
  }

  function openMenu() {
    setAttachId(projectId);
    setMenu(true);
  }

  function closeMenu() {
    setMenu(false);
    setAttachId(projectId);
  }

  async function onProjectFile(file: File | undefined) {
    if (!file || !attachId) return;
    const data = new FormData();
    data.set("projectId", attachId);
    data.set("file", file);
    data.set("dateOrder", "mdy");
    data.set("preset", "");
    data.set("datasetName", file.name.replace(/\.[^.]+$/, "").slice(0, 80) || "Imported file");
    closeMenu();
    await uploadFile(data);
  }

  async function onImage(file: File | undefined) {
    if (!file) return;
    const next = await imageData(file);
    closeMenu();
    if (next) setImage(next);
  }

  const choosingProject = menu && !projectId && !attachId;

  return (
    <div className={fit ? "composer-fit" : "talk-dock"}>
      <div className={fit ? undefined : "talk-column"}>
        {open && canSave ? <SaveChart projectId={projectId} question={question} dashboards={dashboards} /> : null}
        <form className="composer" onSubmit={onSubmit}>
          {image ? (
            <div className="composer-preview">
              <img src={image} alt="Attached image" />
              <button className="preview-clear" type="button" aria-label="Remove image" onClick={() => setImage("")}>
                ×
              </button>
            </div>
          ) : null}
          {menu ? (
            <div className="attach-menu" role="dialog" aria-label="Attach">
              {choosingProject ? (
                <>
                  <p className="attach-title">Which project?</p>
                  {attachProjects.map((project) => (
                    <button key={project.id} type="button" onClick={() => setAttachId(project.id)}>
                      {project.name}
                    </button>
                  ))}
                </>
              ) : (
                <>
                  <button type="button" onClick={() => fileRef.current?.click()}>
                    Project file
                  </button>
                  <button type="button" onClick={() => imageRef.current?.click()}>
                    Image
                  </button>
                </>
              )}
              <button type="button" onClick={closeMenu}>
                Cancel
              </button>
            </div>
          ) : null}
          <div className="composer-row">
            {canAttach ? (
              <button className="icon-hit" type="button" aria-label="Attach" aria-expanded={menu} onClick={() => (menu ? closeMenu() : openMenu())}>
                <PlusIcon />
              </button>
            ) : null}
            <textarea
              ref={areaRef}
              name="question"
              rows={1}
              maxLength={240}
              placeholder={placeholder}
              aria-label="Question"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                grow(event.target);
              }}
              onKeyDown={onKeyDown}
            />
            {canSave ? (
              <button className="dash-slot" type="button" aria-label="Save on a dashboard" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
                <ChartIcon />
                <span className="composer-word">Dashboard</span>
              </button>
            ) : null}
            <button className="ask-send" type="submit" aria-label="Ask" disabled={sending || (text.trim().length === 0 && !image)}>
              <ArrowIcon />
            </button>
          </div>
          <input
            ref={fileRef}
            className="attach-input"
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void onProjectFile(file);
            }}
          />
          <input
            ref={imageRef}
            className="attach-input"
            type="file"
            accept="image/*"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void onImage(file);
            }}
          />
        </form>
      </div>
    </div>
  );
}

async function imageData(file: File) {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return "";
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) return "";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}

function PlusIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 4.5v11M4.5 10h11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function ChartIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path d="M3 14.5V9M8 14.5V4.5M13 14.5V7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 12.5V3.5M4.5 7 8 3.5 11.5 7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
