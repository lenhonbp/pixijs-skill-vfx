// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT

// Phone layout: the effect description, product info and integration snippet would sit after the library, away from the
// preview they describe. On phones they live in a bottom sheet (a modal <dialog>) opened from a "Details" button
// in the slim bar under the stage, so they are one tap from the effect without lengthening the page. Like studio.ts the node is moved, never cloned, so ids and listeners keep working, and it goes
// back to its place above the breakpoint. A native dialog gives the focus trap, Escape and inert background for free.

export const SHEET_QUERY = '(max-width: 720px)';

export interface Sheet { destroy(): void }

export function mountSheet(library: HTMLElement, host: HTMLElement): Sheet | undefined {
  const details = library.querySelector<HTMLElement>('.details');
  if (!details) return undefined;
  const query = matchMedia(SHEET_QUERY);
  const slot = document.createComment('sheet:.details');
  const dialog = document.createElement('dialog');
  dialog.className = 'sheet';
  dialog.setAttribute('aria-label', 'Effect details and integration');
  const close = document.createElement('button');
  close.type = 'button'; close.className = 'sheet-close'; close.textContent = 'Close';
  const grip = document.createElement('span'); grip.className = 'sheet-grip'; grip.setAttribute('aria-hidden', 'true');
  const body = document.createElement('div'); body.className = 'sheet-body';
  // The two copy buttons leave the download row (which keeps only the kit button, compact and near the top) for a row at the head of the sheet.
  const copyRow = document.createElement('div'); copyRow.className = 'sheet-copy';
  const copies = ['copy-url', 'copy'].map(id => ({ node: document.getElementById(id)!, slot: document.createComment(`sheet:#${id}`) })).filter(entry => entry.node);
  body.append(copyRow);
  dialog.append(grip, close, body);
  const open = document.createElement('button');
  open.type = 'button'; open.id = 'open-details'; open.className = 'sheet-open'; open.textContent = 'Details';
  open.setAttribute('aria-haspopup', 'dialog');
  open.onclick = () => { if (!dialog.open) dialog.showModal(); };
  close.onclick = () => dialog.close();
  // A tap on the dimmed area (the dialog element itself, outside its content box) closes the sheet.
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  let active = false;

  const sync = () => {
    if (query.matches === active) return;
    active = query.matches;
    if (active) {
      details.replaceWith(slot); body.append(details); document.body.append(dialog); host.append(open);
      for (const { node, slot: place } of copies) { node.replaceWith(place); copyRow.append(node); }
    } else {
      if (dialog.open) dialog.close();
      slot.replaceWith(details); dialog.remove(); open.remove();
      for (const { node, slot: place } of copies) place.replaceWith(node);
    }
  };
  query.addEventListener('change', sync);
  sync();
  return {
    destroy() {
      query.removeEventListener('change', sync);
      if (!active) return;
      if (dialog.open) dialog.close();
      slot.replaceWith(details); dialog.remove(); open.remove(); active = false;
      for (const { node, slot: place } of copies) place.replaceWith(node);
    },
  };
}
