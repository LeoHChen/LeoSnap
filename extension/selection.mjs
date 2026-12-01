// Serialized into Chrome's isolated world. Lets the reader end a capture at the
// text they selected on the page.
//   find:    remember the selection, work out where to cut, and clear the
//            highlight so it is not part of the capture.
//   hide:    remove everything laid out below the cut, for the text PDF.
//   restore: undo both.
export function selectionEnd(key, action, mode) {
  const state = globalThis[key];
  if (action === 'restore') {
    if (!state) return;
    for (const {element, value, priority, originalStyle, appliedStyle} of state.changes.reverse()) {
      if (element.getAttribute('style') === appliedStyle) {
        if (originalStyle === null) element.removeAttribute('style');
        else element.setAttribute('style', originalStyle);
        continue;
      }
      // Preserve unrelated inline changes the website made during capture.
      if (value) element.style.setProperty('display', value, priority);
      else element.style.removeProperty('display');
      if (originalStyle === null && !element.getAttribute('style')) element.removeAttribute('style');
    }
    const selection = getSelection();
    if (selection && !selection.rangeCount) for (const range of state.ranges) selection.addRange(range);
    delete globalThis[key];
    return;
  }
  if (action === 'hide') {
    if (!state || state.hidden || !document.body) return 0;
    state.hidden = true;
    const below = [];
    const visit = parent => {
      for (const element of parent.children) {
        const rect = element.getBoundingClientRect();
        // Boxes without height (display: contents, collapsed wrappers) can still
        // hold visible children; boxes crossing the cut are checked child by child.
        if (!rect.height) visit(element);
        else if (rect.top + scrollY >= state.edge - 1) below.push(element);
        else if (rect.bottom + scrollY > state.edge) visit(element);
      }
    };
    visit(document.body);
    for (const element of below) {
      const change = {
        element,
        value: element.style.getPropertyValue('display'),
        priority: element.style.getPropertyPriority('display'),
        originalStyle: element.getAttribute('style'),
      };
      element.style.setProperty('display', 'none', 'important');
      change.appliedStyle = element.getAttribute('style');
      state.changes.push(change);
    }
    return below.length;
  }
  if (state) return {y: state.y, text: state.text};
  const selection = getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  if (!rect.width && !rect.height) return null;
  // Snap to the edge of the paragraph or heading holding the selection when it is
  // close, so the cut does not slice through that block's own spacing.
  const blockOf = node => {
    let element = node.nodeType === 1 ? node : node.parentElement;
    while (element && element !== document.body && /^(inline|contents)$/.test(getComputedStyle(element).display)) element = element.parentElement;
    return element && element !== document.body && element !== document.documentElement ? element.getBoundingClientRect() : null;
  };
  let edge;
  if (mode === 'before') {
    const block = blockOf(range.startContainer);
    edge = block && rect.top - block.top >= 0 && rect.top - block.top <= 48 ? block.top : rect.top;
  } else {
    const block = blockOf(range.commonAncestorContainer);
    edge = block && block.bottom - rect.bottom >= 0 && block.bottom - rect.bottom <= 48 ? block.bottom : rect.bottom;
  }
  edge += scrollY;
  const y = mode === 'before' ? edge - 4 : edge + 8;
  // A cut at the very top would leave nothing to capture.
  if (!(y >= 80)) return null;
  const ranges = [];
  for (let index = 0; index < selection.rangeCount; index++) ranges.push(selection.getRangeAt(index).cloneRange());
  const text = selection.toString().trim().replace(/\s+/g, ' ').slice(0, 80);
  globalThis[key] = {y, edge, text, ranges, changes: []};
  selection.removeAllRanges();
  return {y, text};
}

export function selectionExpression(key, action, mode) {
  return `(${selectionEnd.toString()})(${JSON.stringify(key)}, ${JSON.stringify(action)}, ${JSON.stringify(mode)})`;
}
