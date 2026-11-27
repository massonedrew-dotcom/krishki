"use client";

import { useEffect } from "react";
import { decodeMarker, MARKER_PATTERN } from "@/lib/content/overlay";

const ATTRIBUTES = ["alt", "aria-label", "title", "placeholder", "content", "href"];
const STYLE = `
[data-edit-key]{cursor:pointer}
[data-edit-key]:hover{outline:2px dashed #0090da;outline-offset:2px}
[data-edit-active]{outline:2px solid #0067a6!important;outline-offset:3px}
img[data-edit-key]{outline-offset:-3px!important}
.m [data-reveal],[data-reveal]{opacity:1!important;transform:none!important}
`;

// Links built from the contact settings. Clicking one opens those settings, not the text of its label.
const CONTACT_LINK =
  'a[href^="tel:"],a[href^="mailto:"],a[href^="https://t.me/"],a[href^="https://wa.me/"],a[href^="https://www.instagram.com/"],a[href^="https://www.facebook.com/"]';

type Incoming =
  | { type: "set"; key: string; value: string }
  | { type: "focus"; key: string };

function post(message: object): void {
  window.parent.postMessage(message, window.location.origin);
}

/** Admin preview only: turns invisible markers into editable blocks and talks to the editor next to it. */
export function PreviewBridge({ keys }: { keys: string[] }) {
  useEffect(() => {
    const keyAt = (index: number): string | undefined => keys[index];
    let reportedPhotos = "";

    /** Tells the editor which replaceable photos this page shows. */
    const reportPhotos = (): void => {
      const items = new Map<string, { key: string; thumb: string; alt: string }>();
      document.querySelectorAll<HTMLImageElement>('img[data-edit-key^="photo."]').forEach((image) => {
        const key = image.getAttribute("data-edit-key") ?? "";
        const known = items.get(key);
        if (!known || !known.alt) items.set(key, { key, thumb: image.src, alt: image.alt });
      });
      const report = JSON.stringify([...items.values()]);
      if (report === reportedPhotos) return;
      reportedPhotos = report;
      post({ type: "photos", items: [...items.values()] });
    };

    const scan = (): void => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const nodes: Text[] = [];
      while (walker.nextNode()) nodes.push(walker.currentNode as Text);
      for (const node of nodes) {
        const text = node.nodeValue ?? "";
        const match = [...text.matchAll(MARKER_PATTERN)][0];
        if (!match) continue;
        node.nodeValue = text.replace(MARKER_PATTERN, "");
        const key = keyAt(decodeMarker(match[1] ?? ""));
        const parent = node.parentElement;
        if (!key || !parent || parent.closest("script,style")) continue;
        const target = parent.closest("[data-split]") ?? parent;
        target.setAttribute("data-edit-key", key);
      }
      for (const name of ATTRIBUTES) {
        document.querySelectorAll(`[${name}]`).forEach((element) => {
          const value = element.getAttribute(name);
          if (value?.includes("⁠")) element.setAttribute(name, value.replace(MARKER_PATTERN, ""));
        });
      }
      if (document.title.includes("⁠")) document.title = document.title.replace(MARKER_PATTERN, "");
      reportPhotos();
    };

    const style = document.createElement("style");
    style.textContent = STYLE;
    document.head.append(style);

    scan();
    let pending = 0;
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(scan);
    });
    // The whole document: Next.js streams metadata, including the title, into head after hydration.
    observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true });

    const onClick = (event: MouseEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      if ((event.target as Element).closest(CONTACT_LINK)) {
        post({ type: "contacts" });
        return;
      }
      const target = (event.target as Element).closest("[data-edit-key]");
      const key = target?.getAttribute("data-edit-key");
      if (key) post({ type: "select", key });
    };
    document.addEventListener("click", onClick, true);

    const onMessage = (event: MessageEvent<Incoming>): void => {
      if (event.origin !== window.location.origin || event.source !== window.parent) return;
      const message = event.data;
      const selector = `[data-edit-key="${CSS.escape(message.key)}"]`;
      if (message.type === "set") {
        document.querySelectorAll(selector).forEach((element) => {
          element.textContent = message.value;
        });
      } else if (message.type === "focus") {
        document.querySelectorAll("[data-edit-active]").forEach((element) => element.removeAttribute("data-edit-active"));
        const elements = document.querySelectorAll(selector);
        elements.forEach((element) => element.setAttribute("data-edit-active", ""));
        elements[0]?.scrollIntoView({ block: "center" });
        post({ type: "located", key: message.key, found: elements.length > 0 });
      }
    };
    window.addEventListener("message", onMessage);
    post({ type: "ready" });

    return () => {
      observer.disconnect();
      cancelAnimationFrame(pending);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("message", onMessage);
      style.remove();
    };
  }, [keys]);

  return null;
}
