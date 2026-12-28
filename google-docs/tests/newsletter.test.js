// Run with: node --test google-docs/tests/newsletter.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Body, Paragraph, Text, ElementType, chip, docFrom, listItem, loadScript, paragraph } = require('./fake-docs.js');

const examples = path.join(__dirname, '..', '..', 'examples');
const read = (name) => fs.readFileSync(path.join(examples, name), 'utf8');

// The result is copied through JSON because that is how the preview window receives it.
const build = (doc) => JSON.parse(JSON.stringify(
  loadScript(typeof doc === 'string' ? docFrom(doc) : doc).buildNewsletter()));
const META = '[META]\nTitle: June\nPreheader: Hello\n[/META]\n';
const messages = (result, level) => result.issues.filter((i) => !level || i.level === level).map((i) => i.message);
const event = (extra = '') => `[EVENT]\nTitle: Bike ride\nDate: May 1\nLocation: City Hall\n${extra}\nBring a helmet.\n[/EVENT]`;

/**
 * One tag or piece of text per entry, ignoring how the HTML is indented.
 * Spaces next to links, bold and italics are kept, because readers can see those.
 */
const pieces = (html) => html.replace(/\s+/g, ' ')
  .replace(/ ?(<\/?(?!(?:a|strong|em)\b)[^>]+>) ?/g, '\n$1\n')
  .replace(/(<[^>]+>)/g, '\n$1\n').split('\n').filter((l) => l);

test('the May 2026 newsletter matches the one that was sent', () => {
  // The example text had one picture swapped after that newsletter was rendered.
  const sent = read('may-2026-rendered.html').replace(
    'https://res.cloudinary.com/dtthe22ug/image/upload/v1777242695/Etienne_1_tuxzp4.jpg',
    'https://gallery.eomail5.com/8b591ef0-3332-11f0-90c2-e97e10baf656%2Fmedia-manager%2F1777315810868-square%20designs%20%2836%29.png');
  const result = build(read('may-2026-example.txt'));
  assert.deepEqual(pieces(result.html), pieces(sent));
  assert.deepEqual(messages(result), []);
});

test('an unfilled template is reported, not sent out quietly', () => {
  const result = build(read('master-template.txt'));
  assert.ok(messages(result, 'fix').includes('The event without a title still has template text in [brackets]. ' +
    'Replace or delete it in: Title, Date, Location, Image, Button and the text.'));
  assert.ok(messages(result).every((m) => !m.includes('undefined')));
});

test('a missing closing tag keeps both events', () => {
  const result = build(`${META}[EVENT]\nTitle: Bike ride\nDate: May 1\nLocation: Park\n\nBring a helmet.\n\n${event().replace('Bike ride', 'Meeting')}`);
  assert.match(result.html, /Bike ride/);
  assert.match(result.html, /Meeting/);
  assert.deepEqual(messages(result, 'fix'),
    ['The event “Bike ride” is missing its closing tag. Add [/EVENT] on its own line at the end of it.']);
  assert.equal(result.issues[0].text, 'Bring a helmet.');
});

test('a missing closing tag on the last block keeps it', () => {
  const result = build(META + event().replace('\n[/EVENT]', ''));
  assert.match(result.html, /Bring a helmet/);
  assert.equal(messages(result, 'fix').length, 1);
});

test('harmless slips are fixed without fuss', () => {
  for (const slip of [
    event().replace('[EVENT]', '[event]').replace('[/EVENT]', '[/Event]'),
    event().replace('Title:', 'title:').replace('Date:', 'DATE :'),
    event().replace('[EVENT]\n', '[EVENT]\n\n'),
    event().replace('Date:', '\nDate:'),
  ]) {
    const result = build(META + slip);
    assert.match(result.html, /<h2[^>]*>Bike ride<\/h2>/, slip);
    assert.match(result.html, /<strong>Date:<\/strong> May 1</, slip);
    assert.deepEqual(messages(result), [], slip);
  }
});

test('spelling mistakes are fixed and mentioned', () => {
  const field = build(META + event().replace('Location:', 'Locaton:'));
  assert.match(field.html, /<strong>Location:<\/strong> City Hall/);
  assert.deepEqual(messages(field), ['I read "Locaton:" as "Location:". Correct the spelling if that\'s right.']);
  const tag = build(META + event().replace('[EVENT]', '[EVETN]').replace('[/EVENT]', '[/EVETN]'));
  assert.match(tag.html, /Bike ride/);
  assert.deepEqual(messages(tag), ['I read [EVETN] as [EVENT]. Correct the spelling if that\'s right.']);
});

test('ordinary text that looks like a field is kept', () => {
  const result = build(`${META}[HIGHLIGHT]\nTitle: News\nReminder: bring a helmet\n[/HIGHLIGHT]\n[NEWS]\n- Report: 60% speeding\n[/NEWS]`);
  assert.match(result.html, /Reminder: bring a helmet/);
  assert.match(result.html, /<li>Report: 60% speeding<\/li>/);
});

test('a guess never replaces a line that is already there', () => {
  const result = build(META + event('Rate: $5\n'));
  assert.match(result.html, /<strong>Date:<\/strong> May 1</);
  assert.match(result.html, /Rate: \$5/);
});

test('lines a block cannot show are reported', () => {
  const result = build(`${META}[RECAP]\nTitle: Ride\nButton: Photos | https://example.com\n\nFun.\n[/RECAP]`);
  assert.match(messages(result, 'fix')[0], /"Button:" can't be used in the recap “Ride”/);
  assert.match(messages(build(META + event('Button: A | a.com\nButton: B | b.com\n')), 'fix')[0], /only show the first one/);
});

test('buttons accept a linked label, a bare address or an email', () => {
  const linked = new Body([...docFrom(`${META}[EVENT]\nTitle: Ride\nDate: x\nLocation: y`).children,
    new Paragraph([new Text([{ text: 'Button: ' }, { text: 'RSVP', link: 'https://luma.com/a' }])]), paragraph('[/EVENT]')]);
  assert.match(build(linked).html, /href="https:\/\/luma.com\/a"[^>]*>RSVP<\/a>/);
  assert.match(build(META + event('Button: Go | luma.com/a\n')).html, /href="https:\/\/luma.com\/a"[^>]*>Go</);
  assert.match(build(META + event('Button: Write | hi@example.com\n')).html, /href="mailto:hi@example.com"/);
  assert.match(messages(build(META + event('Button: RSVP\n')), 'fix')[0], /needs both a label and a link/);
});

test('pictures that cannot work in an email are reported', () => {
  assert.match(messages(build(META + event('Image: https://drive.google.com/file/d/1/view\n')), 'fix')[0], /sharing link/);
  assert.match(messages(build(META + event('Image: see email\n')), 'fix')[0], /isn't a web address/);
  const pasted = docFrom(META + event());
  pasted.add(9, new Paragraph([chip(ElementType.INLINE_IMAGE)]));
  assert.match(messages(build(pasted), 'fix')[0], /picture pasted into the event “Bike ride”/);
});

test('smart chips are read as text and links', () => {
  const doc = new Body([...docFrom(`${META}[EVENT]\nTitle: Ride`).children,
    new Paragraph([new Text([{ text: 'Date: ' }]), chip(ElementType.DATE, { getDisplayText: () => 'Jun 11, 2026' })]),
    new Paragraph([new Text([{ text: 'Location: Park' }])]), paragraph(''),
    new Paragraph([chip(ElementType.RICH_LINK, { getTitle: () => 'Slides', getUrl: () => 'https://docs.google.com/x' })]),
    paragraph('[/EVENT]')]);
  const result = build(doc);
  assert.match(result.html, /<strong>Date:<\/strong> Jun 11, 2026/);
  assert.match(result.html, /href="https:\/\/docs.google.com\/x"[^>]*>Slides</);
  assert.deepEqual(messages(result), []);
});

test('Shift+Enter works in fields and in text', () => {
  const doc = docFrom(META);
  doc.appendParagraph('[EVENT]\rTitle: Ride\rDate: May 1\rLocation: Park');
  doc.appendParagraph('');
  doc.appendParagraph('Line one\rLine two');
  doc.appendParagraph('[/EVENT]');
  const result = build(doc);
  assert.match(result.html, /<strong>Location:<\/strong> Park/);
  assert.match(result.html, /Line one<br>Line two/);
});

test('indented bullets become a list inside a list', () => {
  const doc = docFrom(`${META}[NEWS]`);
  [['One', 0], ['Detail', 1], ['Two', 0]].forEach(([text, level]) => doc.add(doc.children.length, listItem(text, 'a', level)));
  doc.appendParagraph('[/NEWS]');
  assert.match(build(doc).html, /<li>One<ul [^>]*><li>Detail<\/li><\/ul><\/li><li>Two<\/li><\/ul>/);
});

test('an event beside a recap keeps its date and place', () => {
  const result = build(`${META}${event()}\n[RECAP]\nTitle: Party\n\nFun.\n[/RECAP]`);
  assert.match(result.html, /City Hall/);
  assert.match(result.html, /Party/);
});

test('text from the Doc cannot break the HTML', () => {
  const result = build(META + event().replace('Bike ride', '<script>alert(1)</script> & "friends"'));
  assert.ok(!result.html.includes('<script>'));
  assert.match(result.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; "friends"/);
});

test('an empty tab explains itself', () => {
  assert.match(messages(build('Just some notes'))[0], /couldn't find any newsletter blocks/);
});

test('Insert puts a new block after the one the cursor is in', () => {
  const doc = docFrom(META + event());
  const count = doc.getNumChildren();
  const script = loadScript(doc, { cursorAt: 6 }); // the Date line of the event
  script.insertRecap();
  const texts = doc.children.map((c) => c.text());
  assert.equal(texts.indexOf('[/EVENT]'), count - 1);
  assert.equal(texts.indexOf('[RECAP]'), count + 1);
  const [element, start, end] = script.doc.selected[0];
  assert.equal(element.getText().slice(start, end + 1), '[Event name]');
});

test('Insert between two blocks leaves both alone, and every inserted block is readable', () => {
  const types = ['Story', 'Event', 'Recap', 'Spotlight', 'News', 'CityHall', 'Image', 'Section', 'Lead', 'Meta'];
  for (const type of types) {
    const doc = docFrom(`${META}\n${event()}`);
    const script = loadScript(doc, { cursorAt: 4 }); // the blank line between them
    script[`insert${type}`]();
    const result = script.buildNewsletter();
    assert.match(result.html, /Bike ride/);
    assert.ok(messages(result, 'fix').some((m) => /template text/.test(m)), `${type}: ${messages(result)}`);
    assert.ok(messages(result).every((m) => !/closing tag|matching|tag/.test(m)), `${type}: ${messages(result)}`);
  }
});

test('Show me finds the line again after the Doc has changed', () => {
  const doc = docFrom(META + event());
  const script = loadScript(doc);
  const at = doc.children.findIndex((c) => c.text() === 'Location: City Hall');
  doc.insertParagraph(0, 'A new line at the top');
  script.showInDoc(at, 'Location: City Hall');
  assert.equal(script.doc.selected[0][0].text(), 'Location: City Hall');
});
