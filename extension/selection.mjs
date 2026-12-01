// Serialized into Chrome's isolated world. Lets the reader end a capture at the
// text they selected on the page.
//   find:    remember the selection, work out where to cut, and clear the
//            highlight so it is not part of the capture.
//   hide:    for the text PDF, remove everything laid out below the cut and
//            shrink the containers left holding empty space. Repeatable: run
//            it again whenever the layout width changes.
//   restore: undo all of it.
export function selectionEnd(key, action, mode) {
  const state = globalThis[key];
  // Puts back the inline styles this function changed, newest first.
  const revert = changes => {
    for (const {element, properties, originalStyle, appliedStyle} of changes.reverse()) {
      if (element.getAttribute('style') === appliedStyle) {
        if (originalStyle === null) element.removeAttribute('style');
        else element.setAttribute('style', originalStyle);
        continue;
      }
      // Preserve unrelated inline changes the website made during capture.
      for (const [name, value, priority] of properties) {
        if (value) element.style.setProperty(name, value, priority);
        else element.style.removeProperty(name);
      }
      if (originalStyle === null && !element.getAttribute('style')) element.removeAttribute('style');
    }
    changes.length = 0;
  };
  // Document offset of the cut. Snaps to the edge of the paragraph or heading
  // holding the selection when it is close, so the cut does not slice through
  // that block's own spacing.
  const locate = (range, where) => {
    const rect = range.getBoundingClientRect();
    if (!rect.width && !rect.height) return null;
    const blockOf = node => {
      let element = node.nodeType === 1 ? node : node.parentElement;
      while (element && element !== document.body && /^(inline|contents)$/.test(getComputedStyle(element).display)) element = element.parentElement;
      return element && element !== document.body && element !== document.documentElement ? element.getBoundingClientRect() : null;
    };
    if (where === 'before') {
      const block = blockOf(range.startContainer);
      return (block && rect.top - block.top >= 0 && rect.top - block.top <= 48 ? block.top : rect.top) + scrollY;
    }
    const block = blockOf(range.commonAncestorContainer);
    return (block && block.bottom - rect.bottom >= 0 && block.bottom - rect.bottom <= 48 ? block.bottom : rect.bottom) + scrollY;
  };
  if (action === 'restore') {
    if (!state) return;
    revert(state.changes);
    const selection = getSelection();
    if (selection && !selection.rangeCount) for (const range of state.ranges) selection.addRange(range);
    delete globalThis[key];
    return;
  }
  if (action === 'hide') {
    if (!state || !document.body) return 0;
    // Start from the untouched page so the cut is found in the current layout.
    revert(state.changes);
    const edge = locate(state.ranges[0], state.mode);
    if (edge === null) return 0;
    const change = (element, entries) => {
      const record = {
        element,
        properties: entries.map(([name]) => [name, element.style.getPropertyValue(name), element.style.getPropertyPriority(name)]),
        originalStyle: element.getAttribute('style'),
      };
      for (const [name, value] of entries) element.style.setProperty(name, value, 'important');
      record.appliedStyle = element.getAttribute('style');
      state.changes.push(record);
    };
    const below = [];
    const crossing = [];
    const textRange = document.createRange();
    // Returns how far down the content kept inside `parent` reaches.
    const visit = parent => {
      let kept = -Infinity;
      for (const element of parent.children) {
        const rect = element.getBoundingClientRect();
        const top = rect.top + scrollY;
        const bottom = rect.bottom + scrollY;
        // Boxes without height (display: contents, collapsed wrappers) can still
        // hold visible children; boxes crossing the cut are checked child by child.
        if (!rect.height) kept = Math.max(kept, visit(element));
        else if (top >= edge - 1) below.push(element);
        else if (bottom <= edge || !element.children.length) kept = Math.max(kept, bottom);
        else {
          const inner = visit(element);
          crossing.push({element, kept: inner});
          kept = Math.max(kept, inner);
        }
      }
      for (const node of parent.childNodes) {
        if (node.nodeType !== 3 || !node.nodeValue.trim()) continue;
        textRange.selectNode(node);
        const rect = textRange.getBoundingClientRect();
        if (rect.height) kept = Math.max(kept, rect.bottom + scrollY);
      }
      return kept;
    };
    const kept = visit(document.body);
    crossing.push({element: document.body, kept}, {element: document.documentElement, kept});
    for (const element of below) change(element, [['display', 'none']]);
    // Containers that crossed the cut can keep their old height through a minimum
    // height, a height set by script, or a stretched column, which would print as
    // blank pages. Let each end at the cut or at the content it still shows.
    const tall = [];
    for (const {element, kept: inner} of crossing) {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const trailing = (parseFloat(style.paddingBottom) || 0) + (parseFloat(style.borderBottomWidth) || 0);
      const allowed = Math.max(inner, edge) + trailing;
      if (rect.bottom + scrollY <= allowed + 8) continue;
      const leading = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.borderTopWidth) || 0);
      const needed = allowed - (rect.top + scrollY);
      tall.push({element, needed, content: style.boxSizing === 'border-box' ? needed : needed - trailing - leading});
    }
    for (const {element} of tall) change(element, [['min-height', '0'], ['height', 'auto']]);
    // A container whose children are positioned out of flow collapses under
    // `auto`; give those the exact height instead.
    for (const {element, needed, content} of tall) {
      if (element.getBoundingClientRect().height < needed - 2) change(element, [['height', `${Math.max(0, content)}px`]]);
    }
    return below.length;
  }
  if (state) return {y: state.y, text: state.text};
  const selection = getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  const edge = locate(selection.getRangeAt(0), mode);
  if (edge === null) return null;
  const y = mode === 'before' ? edge - 4 : edge + 8;
  // A cut at the very top would leave nothing to capture.
  if (!(y >= 80)) return null;
  const ranges = [];
  for (let index = 0; index < selection.rangeCount; index++) ranges.push(selection.getRangeAt(index).cloneRange());
  const text = selection.toString().trim().replace(/\s+/g, ' ').slice(0, 80);
  globalThis[key] = {y, mode, text, ranges, changes: []};
  selection.removeAllRanges();
  return {y, text};
}

export function selectionExpression(key, action, mode) {
  return `(${selectionEnd.toString()})(${JSON.stringify(key)}, ${JSON.stringify(action)}, ${JSON.stringify(mode)})`;
}
