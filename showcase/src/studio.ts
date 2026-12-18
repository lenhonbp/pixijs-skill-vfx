// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT

// Studio layout: on wide screens the library becomes three panes — effect list | stage | inspector.
// The inspector takes the aim/backdrop tools, playback controls, download actions and the integration details out of the
// page flow, so the stage keeps the whole centre column and nothing scrolls away from it. The nodes are moved, never cloned,
// so every id, listener and test hook keeps working; below the breakpoint they go back to their original place.

/** Selectors of the nodes the inspector adopts, in the order they are shown. */
const INSPECTOR_PARTS = ['.stage-tools', '.controls', '.actions', '#vfx-lab-slot', '.details'] as const;

import './studio.css';

export interface Studio {
  readonly active: boolean;
  destroy(): void;
}

/** `queryText` is the media query that turns the studio on: wide enough for the list (282px), a stage still ≥640px wide and the inspector (340px). */
export function mountStudio(library: HTMLElement, queryText: string, onChange?: (active: boolean) => void): Studio {
  const query = matchMedia(queryText);
  const inspector = document.createElement('section');
  inspector.className = 'inspector';
  inspector.setAttribute('aria-label', 'Effect inspector');
  // A comment node keeps each part's exact slot in the page, so leaving the studio restores the original order.
  const slots = INSPECTOR_PARTS.map(selector => {
    const node = library.querySelector<HTMLElement>(selector);
    return node && { node, slot: document.createComment(`studio:${selector}`) };
  }).filter((entry): entry is { node: HTMLElement; slot: Comment } => !!entry);
  let active = false;

  const enter = () => {
    if (active) return;
    for (const { node, slot } of slots) { node.replaceWith(slot); inspector.append(node); }
    library.append(inspector);
    library.classList.add('studio');
    active = true;
  };
  const leave = () => {
    if (!active) return;
    for (const { node, slot } of slots) slot.replaceWith(node);
    inspector.remove();
    library.classList.remove('studio');
    active = false;
  };
  const sync = () => { const was = active; (query.matches ? enter : leave)(); if (was !== active) onChange?.(active); };
  query.addEventListener('change', sync);
  sync();
  return {
    get active() { return active; },
    destroy() { query.removeEventListener('change', sync); leave(); },
  };
}
