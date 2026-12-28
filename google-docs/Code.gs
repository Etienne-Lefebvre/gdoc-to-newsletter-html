/**
 * Adds the Newsletter menu to this Google Doc.
 *
 * The next line limits the script to this one Doc. It can't see any other file.
 * @OnlyCurrentDoc
 */

// What each Insert menu item adds. Text in [brackets] is for the writer to replace.
// Lines starting with "- " become bullets.
const STARTERS = {
  'META': [
    'Title: [Month Year] Newsletter',
    'Preheader: [One sentence people see in their inbox, about 90 characters]',
  ],
  'SECTION': ['Name: [BANNER TEXT]'],
  'LEAD': ['[A short introduction. It appears in italics.]'],
  'HIGHLIGHT': [
    'Title: [Story title]',
    'Image: [Web address of the picture]',
    'Image Link: (optional)',
    'Caption: (optional)',
    'Button: (optional)',
    '',
    '[Write the story here.]',
  ],
  'EVENT': [
    'Title: [Event name]',
    'Date: [June 11, 6:15 PM - 7:45 PM]',
    'Location: [Place, street address]',
    'Image: [Web address of the picture]',
    'Button: RSVP | [Web address of the event page]',
    '',
    '[One to three sentences about the event.]',
  ],
  'RECAP': [
    'Title: [Event name]',
    'Image: [Web address of the picture]',
    '',
    '[One to three sentences about how it went.]',
  ],
  'SPOTLIGHT': [
    'Title: [Headline, such as a question]',
    'Image: [Web address of the picture]',
    'Image Link: (optional)',
    'Button: Visit their website | [Web address]',
    '',
    '[Who the group is, what they do, and how to get involved.]',
  ],
  'NEWS': [
    '- [Headline, linked to the article] (Publication)',
    '- [Headline, linked to the article] (Publication)',
    '- [Headline, linked to the article] (Publication)',
  ],
  'CITY-HALL': [
    '- [Date]: [Committee name and what is on the agenda]',
    '- [Date]: [Committee name and what is on the agenda]',
  ],
  'IMAGE-ONLY': ['Image: [Web address of the picture]'],
};

function onOpen() {
  const ui = DocumentApp.getUi();
  ui.createMenu('Newsletter')
    .addItem('Create HTML', 'createHtml')
    .addItem('Check for problems', 'checkForProblems')
    .addSeparator()
    .addSubMenu(ui.createMenu('Insert')
      .addItem('Story', 'insertStory')
      .addItem('Event', 'insertEvent')
      .addItem('Event recap', 'insertRecap')
      .addItem('Community spotlight', 'insertSpotlight')
      .addItem('News list', 'insertNews')
      .addItem('City Hall meetings', 'insertCityHall')
      .addItem('Picture on its own', 'insertImage')
      .addSeparator()
      .addItem('Section banner', 'insertSection')
      .addItem('Introduction', 'insertLead')
      .addItem('Newsletter title', 'insertMeta'))
    .addToUi();
}

// ---------------------------------------------------------------------------
// Menu items
// ---------------------------------------------------------------------------

function createHtml() {
  const page = panel_('preview').setWidth(1060).setHeight(640);
  DocumentApp.getUi().showModalDialog(page, 'Your newsletter');
}

function checkForProblems() {
  DocumentApp.getUi().showSidebar(panel_('checks').setTitle('Newsletter check'));
}

function insertStory() { insertBlock_('HIGHLIGHT'); }
function insertEvent() { insertBlock_('EVENT'); }
function insertRecap() { insertBlock_('RECAP'); }
function insertSpotlight() { insertBlock_('SPOTLIGHT'); }
function insertNews() { insertBlock_('NEWS'); }
function insertCityHall() { insertBlock_('CITY-HALL'); }
function insertImage() { insertBlock_('IMAGE-ONLY'); }
function insertSection() { insertBlock_('SECTION'); }
function insertLead() { insertBlock_('LEAD'); }
function insertMeta() { insertBlock_('META'); }

// ---------------------------------------------------------------------------
// The preview window and the check sidebar (both use Panel.html)
// ---------------------------------------------------------------------------

function panel_(mode) {
  const template = HtmlService.createTemplateFromFile('Panel');
  template.mode = mode;
  // Escaping "<" keeps the newsletter's own HTML from ending the page's script.
  template.data = JSON.stringify(buildNewsletter()).replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return template.evaluate();
}

/** Reads the Doc and returns the email, the problems found, and the pictures to test. */
function buildNewsletter() {
  const { blocks, issues } = parseNewsletter(readLines_(DocumentApp.getActiveDocument().getBody()));
  const pictures = blocks.filter((b) => b.fields.Image).map((b) => ({
    url: b.fields.Image,
    name: describe_(b),
    at: b.fieldLines.Image.at,
    text: lineText_(b.fieldLines.Image),
  }));
  return { html: renderNewsletter(blocks), issues, pictures };
}

/** Selects a paragraph in the Doc. `text` finds it again if lines have moved since the check. */
function showInDoc(at, text) {
  const doc = DocumentApp.getActiveDocument();
  const body = doc.getBody();
  const count = body.getNumChildren();
  const matches = (i) => {
    if (i < 0 || i >= count) return false;
    const child = body.getChild(i);
    return isParagraph_(child) && toLines_(child, i).some((line) => lineText_(line) === text);
  };
  let target = Math.min(at, count - 1);
  for (let away = 0; text && away < count; away++) {
    if (matches(at - away)) { target = at - away; break; }
    if (matches(at + away)) { target = at + away; break; }
  }
  doc.setSelection(doc.newRange().addElement(body.getChild(target)).build());
}

// ---------------------------------------------------------------------------
// Reading the Doc
// ---------------------------------------------------------------------------

function readLines_(body) {
  const lines = [];
  for (let i = 0; i < body.getNumChildren(); i++) {
    const child = body.getChild(i);
    if (isParagraph_(child)) {
      lines.push(...toLines_(child, i));
    } else if (child.getType() === DocumentApp.ElementType.TABLE) {
      lines.push({ at: i, cont: false, runs: [], list: null, objects: ['table'] });
    }
  }
  return lines;
}

function isParagraph_(element) {
  const type = element.getType();
  return type === DocumentApp.ElementType.PARAGRAPH || type === DocumentApp.ElementType.LIST_ITEM;
}

/** One paragraph is usually one line, but Shift+Enter can put several lines in it. */
function toLines_(paragraph, at) {
  const list = readList_(paragraph);
  const newLine = (cont) => ({ at, cont, runs: [], list, objects: [] });
  const lines = [newLine(false)];

  const add = (text, style) => {
    text.split(/\r\n|[\r\n\u000b]/).forEach((part, i) => {
      if (i > 0) lines.push(newLine(true));
      if (!part) return;
      const runs = lines[lines.length - 1].runs;
      const last = runs[runs.length - 1];
      if (last && last.bold === style.bold && last.italic === style.italic && last.link === style.link) {
        last.text += part;
      } else {
        runs.push({ text: part, bold: style.bold, italic: style.italic, link: style.link });
      }
    });
  };
  const plain = { bold: false, italic: false, link: null };
  const T = DocumentApp.ElementType;

  for (let i = 0; i < paragraph.getNumChildren(); i++) {
    const child = paragraph.getChild(i);
    switch (child.getType()) {
      case T.TEXT: {
        const text = child.asText().getText();
        const starts = child.asText().getTextAttributeIndices();
        starts.forEach((start, n) => add(text.slice(start, starts[n + 1]), {
          bold: child.asText().isBold(start) === true,
          italic: child.asText().isItalic(start) === true,
          link: child.asText().getLinkUrl(start) || null,
        }));
        break;
      }
      // Smart chips: people often type "@" to add a date, a file or a person.
      case T.DATE:
        add(child.asDate().getDisplayText(), plain);
        break;
      case T.PERSON:
        add(child.asPerson().getName() || child.asPerson().getEmail(), plain);
        break;
      case T.RICH_LINK:
        add(child.asRichLink().getTitle() || child.asRichLink().getUrl(),
          { bold: false, italic: false, link: child.asRichLink().getUrl() });
        break;
      case T.INLINE_IMAGE:
      case T.INLINE_DRAWING:
        lines[lines.length - 1].objects.push('image');
        break;
      case T.EQUATION:
      case T.UNSUPPORTED:
        lines[lines.length - 1].objects.push('unsupported');
        break;
    }
  }
  if (paragraph.getPositionedImages().length) lines[0].objects.push('image');
  return lines;
}

function readList_(paragraph) {
  if (paragraph.getType() !== DocumentApp.ElementType.LIST_ITEM) return null;
  const item = paragraph.asListItem();
  const G = DocumentApp.GlyphType;
  const numbered = [G.NUMBER, G.LATIN_UPPER, G.LATIN_LOWER, G.ROMAN_UPPER, G.ROMAN_LOWER];
  return { id: item.getListId(), level: item.getNestingLevel(), ordered: numbered.includes(item.getGlyphType()) };
}

// ---------------------------------------------------------------------------
// Insert menu
// ---------------------------------------------------------------------------

function insertBlock_(type) {
  const doc = DocumentApp.getActiveDocument();
  const body = doc.getBody();
  let index = insertionIndex_(readLines_(body), cursorIndex_(doc, body), body.getNumChildren());

  const lines = ['', `[${type}]`, ...STARTERS[type], `[/${type}]`, ''];
  let firstBullet = null;
  let firstBlank = null;
  for (const line of lines) {
    const atEnd = index >= body.getNumChildren();
    let added;
    if (line.startsWith('- ')) {
      const text = line.slice(2);
      added = atEnd ? body.appendListItem(text) : body.insertListItem(index, text);
      if (firstBullet) added.setListId(firstBullet);
      added.setGlyphType(DocumentApp.GlyphType.BULLET);
      firstBullet = firstBullet || added;
    } else {
      added = atEnd ? body.appendParagraph(line) : body.insertParagraph(index, line);
      // Headings make each story show up in the Doc's outline.
      const heading = /^Title:/.test(line) ? 'HEADING2' : /^Name:/.test(line) ? 'HEADING1' : 'NORMAL';
      added.setHeading(DocumentApp.ParagraphHeading[heading]);
    }
    if (line && !/^(Title|Name):/.test(line)) added.editAsText().setBold(false).setItalic(false);
    if (!firstBlank && !/^\[\/?[A-Z-]+\]$/.test(line) && /\[[^\]]+\]/.test(line)) firstBlank = added;
    index++;
  }

  // Select the first thing to fill in, so the writer can start typing.
  const text = firstBlank.editAsText();
  const start = text.getText().indexOf('[');
  doc.setSelection(doc.newRange()
    .addElement(firstBlank.getChild(0).asText(), start, text.getText().indexOf(']', start)).build());
}

/** Position in the Doc of the paragraph holding the cursor, or the last one if there is no cursor. */
function cursorIndex_(doc, body) {
  const cursor = doc.getCursor();
  const selection = doc.getSelection();
  let element = cursor ? cursor.getElement() : selection ? selection.getRangeElements().pop().getElement() : null;
  while (element && element.getParent() && element.getParent().getType() !== DocumentApp.ElementType.BODY_SECTION) {
    element = element.getParent();
  }
  const inBody = element && element.getParent() && element.getType() !== DocumentApp.ElementType.BODY_SECTION;
  return inBody ? body.getChildIndex(element) : body.getNumChildren() - 1;
}
