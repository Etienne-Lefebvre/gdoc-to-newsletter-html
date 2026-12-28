/**
 * A small stand-in for the parts of Google's DocumentApp that the script uses,
 * so it can be tested without opening Google Docs.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const names = (list) => Object.fromEntries(list.map((n) => [n, n]));
const ElementType = names(['BODY_SECTION', 'PARAGRAPH', 'LIST_ITEM', 'TABLE', 'TEXT', 'DATE', 'PERSON', 'RICH_LINK',
  'INLINE_IMAGE', 'INLINE_DRAWING', 'EQUATION', 'UNSUPPORTED', 'HORIZONTAL_RULE']);
const GlyphType = names(['BULLET', 'NUMBER', 'LATIN_UPPER', 'LATIN_LOWER', 'ROMAN_UPPER', 'ROMAN_LOWER']);
const ParagraphHeading = names(['NORMAL', 'HEADING1', 'HEADING2']);

class Text {
  constructor(runs) { this.runs = runs.filter((r) => r.text); }
  getType() { return ElementType.TEXT; }
  getParent() { return this.parent; }
  asText() { return this; }
  getText() { return this.runs.map((r) => r.text).join(''); }
  getTextAttributeIndices() { let at = 0; return this.runs.map((r) => { at += r.text.length; return at - r.text.length; }); }
  at(offset) { let end = 0; return this.runs.find((r) => (end += r.text.length) > offset); }
  isBold(offset) { return this.at(offset).bold || null; }
  isItalic(offset) { return this.at(offset).italic || null; }
  getLinkUrl(offset) { return this.at(offset).link || null; }
  setBold() { return this; }
  setItalic() { return this; }
}

const chip = (type, methods) => ({ getType: () => type, asDate() { return this; }, asPerson() { return this; }, asRichLink() { return this; }, ...methods });

class Paragraph {
  constructor(children, list) {
    this.children = children;
    this.list = list || null;
    children.forEach((c) => { c.parent = this; });
  }
  getType() { return this.list ? ElementType.LIST_ITEM : ElementType.PARAGRAPH; }
  getParent() { return this.parent; }
  getNumChildren() { return this.children.length; }
  getChild(i) { return this.children[i]; }
  getPositionedImages() { return []; }
  asListItem() { return this; }
  getListId() { return this.list.id; }
  getNestingLevel() { return this.list.level; }
  getGlyphType() { return this.list.glyph; }
  setListId(other) { this.list.id = other.list.id; return this; }
  setGlyphType(glyph) { this.list.glyph = glyph; return this; }
  setHeading(heading) { this.heading = heading; return this; }
  editAsText() { return this.children[0]; }
  text() { return this.children.map((c) => (c.getText ? c.getText() : '')).join(''); }
}

class Body {
  constructor(children) { this.children = []; children.forEach((c) => this.add(this.children.length, c)); }
  getType() { return ElementType.BODY_SECTION; }
  add(i, child) {
    if (i < 0 || i > this.children.length) throw new Error(`Child index (${i}) out of range`);
    child.parent = this; this.children.splice(i, 0, child); return child;
  }
  getNumChildren() { return this.children.length; }
  getChild(i) { if (!this.children[i]) throw new Error('Child index out of range'); return this.children[i]; }
  getChildIndex(child) { return this.children.indexOf(child); }
  insertParagraph(i, text) { return this.add(i, paragraph(text)); }
  appendParagraph(text) { return this.insertParagraph(this.children.length, text); }
  insertListItem(i, text) { return this.add(i, listItem(text, `new-${Math.random()}`)); }
  appendListItem(text) { return this.insertListItem(this.children.length, text); }
}

// --- Helpers for building a Doc in a test ----------------------------------

/** Writes [text](url) and **bold** as real formatting, the way a Doc would hold them. */
function formatted(text, bold) {
  const runs = [];
  let last = 0;
  for (const m of text.matchAll(/\[([^\]]+)\]\(([^)]+)\)|\*\*(.+?)\*\*/g)) {
    runs.push({ text: text.slice(last, m.index), bold });
    if (m[1]) runs.push({ text: m[1], link: m[2], bold });
    else runs.push(...formatted(m[3], true));
    last = m.index + m[0].length;
  }
  runs.push({ text: text.slice(last), bold });
  return runs;
}

const paragraph = (text) => new Paragraph(text ? [new Text([{ text }])] : []);
const listItem = (text, id = 'list', level = 0, glyph = 'BULLET') => new Paragraph([new Text(formatted(text))], { id, level, glyph });

/** Turns plain text into a Doc. "- " lines become bullets and "1. " lines become numbered items. */
function docFrom(source) {
  let list = 0;
  let previous = null;
  return new Body(source.split(/\r?\n/).map((line) => {
    const m = /^(-|\d+\.) (.*)$/.exec(line);
    const kind = m ? (m[1] === '-' ? 'BULLET' : 'NUMBER') : null;
    if (kind && kind !== previous) list++;
    previous = kind;
    if (m) return listItem(m[2], `list-${list}`, 0, kind);
    return line ? new Paragraph([new Text(formatted(line))]) : paragraph('');
  }));
}

/** Loads the real .gs files and points them at a fake Doc. */
function loadScript(body, { cursorAt } = {}) {
  const doc = {
    getBody: () => body,
    getCursor: () => (cursorAt === undefined ? null : { getElement: () => body.getChild(cursorAt).children[0] || body.getChild(cursorAt) }),
    getSelection: () => null,
    newRange: () => { const parts = []; return { addElement(...a) { parts.push(a); return this; }, build: () => parts }; },
    setSelection: (range) => { doc.selected = range; },
  };
  const context = vm.createContext({
    DocumentApp: { ElementType, GlyphType, ParagraphHeading, getActiveDocument: () => doc },
    HtmlService: {},
  });
  for (const file of ['Parser.gs', 'Email.gs', 'Code.gs']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context, { filename: file });
  }
  context.doc = doc;
  return context;
}

module.exports = { Body, Paragraph, Text, ElementType, chip, docFrom, formatted, listItem, loadScript, paragraph };
