/**
 * Turns the lines of the Doc into newsletter blocks, and collects a list of
 * plain-language problems along the way.
 *
 * Nothing in this file talks to Google, so it can be tested with Node
 * (see google-docs/tests).
 *
 * A "line" is one line of text in the Doc:
 *   { at, cont, runs, list, objects }
 *   at      - position of its paragraph in the Doc, used by "Show me"
 *   cont    - true if it follows a Shift+Enter inside the same paragraph
 *   runs    - [{ text, bold, italic, link }]
 *   list    - null, or { id, level, ordered }
 *   objects - things that are not text: 'image', 'table' or 'unsupported'
 *
 * The rule throughout: never drop something the writer typed without saying so.
 */

// What each block is called in messages, and the lines it understands.
const BLOCK_TYPES = {
  'META': { label: 'newsletter title block', fields: ['Title', 'Preheader'], noBody: true },
  'SECTION': { label: 'section banner', fields: ['Name'], noBody: true },
  'LEAD': { label: 'intro', fields: ['Layout'] },
  'HIGHLIGHT': { label: 'story', fields: ['Title', 'Image', 'Image Link', 'Caption', 'Button', 'Layout'] },
  'SPOTLIGHT': { label: 'spotlight', fields: ['Title', 'Image', 'Image Link', 'Caption', 'Button', 'Layout'] },
  'EVENT': { label: 'event', fields: ['Title', 'Date', 'Location', 'Image', 'Button', 'Layout'], half: true },
  'RECAP': { label: 'recap', fields: ['Title', 'Image', 'Layout'], half: true },
  'NEWS': { label: 'news list', fields: ['Layout'] },
  'CITY-HALL': { label: 'City Hall list', fields: ['Layout'] },
  'IMAGE-ONLY': { label: 'image block', fields: ['Image', 'Image Link', 'Layout'], noBody: true },
};

const FIELD_NAMES = [
  'Title', 'Name', 'Preheader', 'Image', 'Image Link', 'Caption', 'Date', 'Location', 'Button', 'Layout',
];

const MAX_BUTTONS = 3;
const PREHEADER_LIMIT = 100;

/** Returns { blocks, issues }. Issues are { level: 'fix' | 'check', message, at, text }. */
function parseNewsletter(lines) {
  const blocks = [];
  const issues = [];
  let block = null;

  const report = (level, line, message, about) =>
    issues.push({ level, at: line.at, text: lineText_(line), message, about: about || null });

  const finish = () => {
    blocks.push(block);
    block = null;
  };

  for (const line of lines) {
    const text = lineText_(line).trim();
    let tag = readTag_(text);

    // An unknown tag in the middle of a block is just text, e.g. "[TBD]".
    if (tag && tag.unknown) {
      if (!block) {
        if (!tag.closing) {
          report('fix', line, `${text} isn't a newsletter tag, so everything under it was left out.`);
        }
        continue;
      }
      tag = null;
    }

    if (tag) {
      if (tag.guessed && !tag.closing) {
        report('check', line, `I read ${text} as [${tag.type}]. Correct the spelling if that's right.`);
      }
      if (!tag.closing) {
        if (block) {
          reportUnclosed_(report, block);
          finish();
        }
        block = newBlock_(tag.type, line);
      } else if (!block) {
        report('fix', line, `There is a ${text} here without a matching [${tag.type}] above it. ` +
          'The text above it may have been left out.');
      } else {
        if (block.type !== tag.type) {
          const opened = block.type;
          report('fix', line, (name) => `${cap_(name)} starts with [${opened}] but ends with ${text}. ` +
            'The two tags need to match.', block);
        }
        finish();
      }
      continue;
    }

    if (!block) continue; // Notes between blocks are ignored on purpose.

    for (const kind of line.objects || []) reportObject_(report, block, line, kind);
    if (text) block.lastLine = line;
    readContentLine_(report, block, line, text);
  }

  if (block) {
    reportUnclosed_(report, block);
    finish();
  }

  blocks.forEach((b) => tidyBlock_(report, b));
  checkNewsletter_(report, blocks);

  // Messages are written last, once every block's title is known.
  return {
    blocks,
    issues: issues
      .map((i) => ({
        level: i.level,
        at: i.at,
        text: i.text,
        message: typeof i.message === 'function' ? i.message(describe_(i.about)) : i.message,
      }))
      .map((i, order) => ({ i, order }))
      .sort((a, b) => a.i.at - b.i.at || a.order - b.order)
      .map(({ i }) => i),
  };
}

function newBlock_(type, line) {
  return {
    type,
    fields: {},
    buttons: [],
    body: [],
    layout: BLOCK_TYPES[type].half ? 'half' : 'full',
    line,
    lastLine: line,
    fieldLines: {},
    leftovers: [], // template text the writer hasn't replaced yet
    state: 'fields', // 'fields' -> 'gap' (blank line after the fields) -> 'body'
  };
}

// ---------------------------------------------------------------------------
// Reading tags
// ---------------------------------------------------------------------------

/**
 * Reads "[EVENT]" or "[/EVENT]". Small slips are accepted: lowercase, extra
 * spaces, "[CITY HALL]", and near-misses in capitals such as "[EVNT]".
 */
function readTag_(text) {
  const m = /^\[\s*(\/?)\s*([A-Za-z][A-Za-z \-_]*?)\s*\]$/.exec(text);
  if (!m) return null;
  const closing = m[1] === '/';
  const word = m[2].toUpperCase().replace(/[\s_-]+/g, '-');
  if (BLOCK_TYPES[word]) return { type: word, closing };
  if (m[2] !== m[2].toUpperCase()) return null; // "[Story title]" is not a tag.
  const guess = closest_(word, Object.keys(BLOCK_TYPES));
  return guess ? { type: guess, closing, guessed: true } : { unknown: true, closing };
}

// ---------------------------------------------------------------------------
// Reading the lines inside a block
// ---------------------------------------------------------------------------

function readContentLine_(report, block, line, text) {
  if (!text) {
    if (block.state === 'fields' && hasFields_(block)) block.state = 'gap';
    else if (block.state === 'body' && line.cont) addToBody_(block, line);
    return;
  }

  if (block.state !== 'body' && !line.list) {
    const f = readField_(line, block);
    if (f && f.name) {
      // After a blank line, only accept a field that is clearly still missing.
      const stillField = block.state === 'fields' ||
        (f.exact && isSupported_(block, f.name) && !(f.name in block.fieldLines));
      if (stillField) {
        if (!f.exact) {
          report('check', line, `I read "${f.typed}:" as "${f.name}:". Correct the spelling if that's right.`);
        }
        setField_(report, block, line, f);
        return;
      }
    } else if (f && block.state === 'fields') {
      // "Reminder: bring a helmet" is ordinary text; real fields may still follow.
      addToBody_(block, line);
      return;
    }
  }

  block.state = 'body';
  addToBody_(block, line);
}

/** Reads "Title: Something". Returns null if the line doesn't have that shape. */
function readField_(line, block) {
  const full = lineText_(line);
  const m = /^\s*([A-Za-z][A-Za-z _-]{0,24}?)\s*:[ \t]*/.exec(full);
  if (!m || full.slice(m[0].length).startsWith('//')) return null; // "https://..."
  const typed = m[1];
  const key = typed.toLowerCase().replace(/[\s_-]+/g, '');
  const runs = sliceRuns_(line.runs, m[0].length);

  let name = FIELD_NAMES.find((n) => n.toLowerCase().replace(' ', '') === key);
  if (name) {
    // A banner's name and a block's title are easy to mix up.
    if (name === 'Title' && block.type === 'SECTION') name = 'Name';
    if (name === 'Name' && isSupported_(block, 'Title')) name = 'Title';
    return { name, typed, exact: true, runs };
  }
  // Only guess at a field that is still missing, so a guess never overwrites a real one.
  name = closest_(typed, BLOCK_TYPES[block.type].fields.filter((n) => !(n in block.fieldLines)));
  return { name, typed, exact: false, runs };
}

function setField_(report, block, line, f) {
  const value = runsText_(f.runs).trim();
  const already = block.fieldLines[f.name];
  block.fieldLines[f.name] = line;

  if (!value || /^[\[(]\s*optional\b/i.test(value)) return; // Left blank on purpose.

  if (!isSupported_(block, f.name)) {
    report('fix', line, (name) => `"${f.name}:" can't be used in ${name}, so that line was left out. ` +
      'Move it into the text if readers need it.', block);
    return;
  }

  const leftover = /\[[^\]]*\]/.exec(value);
  if (leftover) {
    block.leftovers.push({ what: f.name, line });
    if (f.name === 'Button' || leftover[0] === value) return;
  }

  if (f.name === 'Button') {
    readButton_(report, block, line, f.runs, value);
    return;
  }

  if (already && block.fields[f.name]) {
    report('check', line, (name) => `There are two ${f.name} lines in ${name}. Only the last one is used.`, block);
  }

  if (f.name === 'Layout') {
    const layout = value.toLowerCase();
    if (layout === 'half' || layout === 'full') block.layout = layout;
    else report('check', line, `Layout can only be "half" or "full", so "${value}" was ignored.`);
    return;
  }

  if (f.name === 'Image' || f.name === 'Image Link') {
    const url = readUrl_(value, f.runs);
    if (!url) {
      report('fix', line, (name) => `The ${f.name} line of ${name} isn't a web address, so it was left out. ` +
        'It should start with https://', block);
      return;
    }
    if (f.name === 'Image' && isSharingPage_(url)) {
      report('fix', line, (name) => `The picture in ${name} is a sharing link, which won't show up in an email. ` +
        'Upload the picture to the EmailOctopus gallery and paste its address here.', block);
    }
    block.fields[f.name] = url;
    return;
  }

  block.fields[f.name] = value;
}

/** Accepts "Label | https://..." and also a label that is itself a link. */
function readButton_(report, block, line, runs, value) {
  const bar = runsText_(runs).indexOf('|');
  const label = bar < 0 ? value : runsText_(runs).slice(0, bar).trim();
  const rest = bar < 0 ? [] : sliceRuns_(runs, bar + 1);
  const url = readUrl_(runsText_(rest).trim(), rest) || (bar < 0 ? firstLink_(runs) : null);

  if (!label || !url) {
    report('fix', line, (name) => `A button in ${name} was left out because it needs both a label and a link. ` +
      'Write it like this: Button: RSVP | https://example.com', block);
    return;
  }
  block.buttons.push({ label, url, line });
}

function addToBody_(block, line) {
  let list = line.list;
  let runs = line.runs.map((r) => Object.assign({}, r));
  const last = block.body[block.body.length - 1];

  if (line.cont && last && last.at === line.at) {
    last.runs.push({ br: true }, ...runs);
    return;
  }

  // A typed "- " or a pasted bullet becomes a real list item.
  const bullet = /^\s*[-•*]\s+(?=\S)/.exec(runsText_(runs));
  if (!list && bullet) {
    runs = sliceRuns_(runs, bullet[0].length);
    list = { id: 'typed', level: 0, ordered: false };
  }
  block.body.push({ list, runs, at: line.at, line });
}

// ---------------------------------------------------------------------------
// Tidying up and checking finished blocks
// ---------------------------------------------------------------------------

function tidyBlock_(report, block) {
  for (const item of block.body) item.runs = cleanLinks_(report, block, item, expandMarkdown_(item.runs));

  // A banner's name typed on its own, without "Name:", is clear enough.
  if (block.type === 'SECTION' && !block.fields.Name && block.body.length) {
    block.fields.Name = runsText_(block.body.shift().runs).trim();
  }

  if (BLOCK_TYPES[block.type].noBody && block.body.length) {
    report('fix', block.body[0].line, (name) => `There is extra text in ${name} that won't appear in the newsletter. ` +
      'Move it into another block.', block);
    block.body = [];
  }

  const leftover = block.body.find((item) => /^\s*\[/.test(runsText_(item.runs)));
  const inline = block.body.find((item) => /\[[^\]]+\]/.test(runsText_(item.runs)));
  if (leftover) {
    block.leftovers.push({ what: 'the text', line: leftover.line });
  } else if (inline) {
    const found = /\[[^\]]+\]/.exec(runsText_(inline.runs))[0];
    report('check', inline.line, (name) => `Is ${found} in ${name} leftover template text?`, block);
  }

  if (block.leftovers.length) {
    const parts = [...new Set(block.leftovers.map((l) => l.what))];
    const last = parts.pop();
    report('fix', block.leftovers[0].line, (name) => `${cap_(name)} still has template text in [brackets]. ` +
      `Replace or delete it in: ${parts.length ? `${parts.join(', ')} and ${last}` : last}.`, block);
  }

  const missing = (field, level, message) => {
    // A line that is present but was rejected has already been reported.
    const line = block.fieldLines[field];
    const rejected = line && !/:\s*$/.test(lineText_(line));
    if (!block.fields[field] && !rejected) report(level, line || block.line, message, block);
  };

  switch (block.type) {
    case 'META':
      missing('Title', 'fix', 'The newsletter needs a Title in the [META] block at the top.');
      missing('Preheader', 'check', 'There is no Preheader. It is the short preview people see in their inbox.');
      if ((block.fields.Preheader || '').length > PREHEADER_LIMIT) {
        report('check', block.fieldLines.Preheader, `The Preheader is ${block.fields.Preheader.length} characters ` +
          'long. Most inboxes cut it off after about 90.');
      }
      break;
    case 'SECTION':
      missing('Name', 'fix', 'A section banner has no Name, so it will be blank.');
      break;
    case 'EVENT':
      missing('Title', 'fix', 'An event has no Title.');
      missing('Date', 'check', (name) => `${cap_(name)} has no Date.`);
      missing('Location', 'check', (name) => `${cap_(name)} has no Location.`);
      if (block.buttons.length > 1) {
        report('fix', block.buttons[1].line, (name) => `${cap_(name)} has ${block.buttons.length} buttons, but events ` +
          'can only show the first one.', block);
      }
      break;
    case 'HIGHLIGHT':
    case 'SPOTLIGHT':
    case 'RECAP':
      missing('Title', 'check', `A ${BLOCK_TYPES[block.type].label} has no Title.`);
      if (block.buttons.length > MAX_BUTTONS) {
        report('check', block.buttons[MAX_BUTTONS].line, (name) => `${cap_(name)} has ${block.buttons.length} buttons. ` +
          `More than ${MAX_BUTTONS} will look cramped.`, block);
      }
      break;
    case 'IMAGE-ONLY':
      missing('Image', 'fix', 'An image block has no Image address, so nothing will show.');
      break;
    default:
      if (!block.body.length) report('check', block.line, (name) => `${cap_(name)} is empty.`, block);
  }
}

function checkNewsletter_(report, blocks) {
  if (!blocks.length) {
    report('fix', { at: 0, runs: [] }, 'I couldn\'t find any newsletter blocks here. If your Doc has several tabs, ' +
      'click the one with the newsletter and try again.');
    return;
  }
  const metas = blocks.filter((b) => b.type === 'META');
  if (!metas.length) {
    report('fix', blocks[0].line, 'There is no [META] block, so the newsletter has no title. ' +
      'Add one with Newsletter > Insert > Newsletter title.');
  } else if (metas.length > 1) {
    report('check', metas[1].line, 'There is more than one [META] block. Only the first is used.');
  }
  const content = blocks.filter((b) => b.type !== 'META');
  content.forEach((b, i) => {
    if (b.type === 'SECTION' && (!content[i + 1] || content[i + 1].type === 'SECTION')) {
      report('check', b.line, (name) => `There is nothing under ${name}. Delete the banner if you don't need it.`, b);
    }
  });
}

function reportUnclosed_(report, block) {
  report('fix', block.lastLine, (name) => `${cap_(name)} is missing its closing tag. ` +
    `Add [/${block.type}] on its own line at the end of it.`, block);
}

function reportObject_(report, block, line, kind) {
  const messages = {
    image: (name) => `There is a picture pasted into ${name}. Pictures in the Doc can't be copied into an email. ` +
      'Upload it to the EmailOctopus gallery and put its address on an Image: line.',
    table: (name) => `There is a table in ${name}. Tables can't be used in the newsletter, so it was left out.`,
    unsupported: (name) => `Something in ${name} can't be read, such as a dropdown or a place chip. ` +
      'Replace it with plain text.',
  };
  report('fix', line, messages[kind], block);
}

/** How messages refer to a block, e.g. "the event “Bike ride”". */
function describe_(block) {
  if (!block) return '';
  const label = BLOCK_TYPES[block.type].label;
  const title = block.fields.Title || block.fields.Name;
  if (title && block.type !== 'META') return `the ${label} “${title}”`;
  return BLOCK_TYPES[block.type].fields.includes('Title') && block.type !== 'META'
    ? `the ${label} without a title`
    : `the ${label}`;
}

// ---------------------------------------------------------------------------
// Links
// ---------------------------------------------------------------------------

/** Tidies a typed address. Returns null if it isn't one. */
function normaliseUrl_(text) {
  const t = String(text || '').trim();
  if (/^https?:\/\/[^\s/]+\.\S+$/i.test(t) || /^(mailto|tel):\S+$/i.test(t)) return t;
  if (/^[^\s@/:]+@[^\s@/:]+\.[a-z]{2,}$/i.test(t)) return 'mailto:' + t;
  if (/^([a-z0-9-]+\.)+[a-z]{2,}([/?#]\S*)?$/i.test(t)) return 'https://' + t;
  return null;
}

/** The address as typed, or the link behind it if the text is a name or a chip. */
function readUrl_(text, runs) {
  return normaliseUrl_(text) || firstLink_(runs);
}

function firstLink_(runs) {
  const run = runs.find((r) => normaliseUrl_(r.link));
  return run ? normaliseUrl_(run.link) : null;
}

function isSharingPage_(url) {
  return /^https?:\/\/((drive|docs|photos)\.google\.com|photos\.app\.goo\.gl|(www\.)?dropbox\.com\/(s|scl)\/)/i.test(url);
}

function cleanLinks_(report, block, item, runs) {
  let bad = null;
  const cleaned = runs.map((r) => {
    if (!r.link) return r;
    const link = normaliseUrl_(r.link);
    if (!link) bad = bad || r;
    return Object.assign({}, r, { link });
  });
  if (bad) {
    report('fix', item.line, (name) => `The link on “${bad.text.trim()}” in ${name} doesn't go to a web page, ` +
      'so it was removed.', block);
  }
  return cleaned;
}

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

/** Accepts [text](url) and **bold** typed out by hand or pasted in. */
function expandMarkdown_(runs) {
  const split = (list, pattern, make) => {
    const out = [];
    for (const r of list) {
      if (r.br) { out.push(r); continue; }
      let last = 0;
      for (const m of r.text.matchAll(pattern)) {
        const made = make(r, m);
        if (!made) continue;
        if (m.index > last) out.push(Object.assign({}, r, { text: r.text.slice(last, m.index) }));
        out.push(made);
        last = m.index + m[0].length;
      }
      if (last < r.text.length) out.push(Object.assign({}, r, { text: r.text.slice(last) }));
    }
    return out;
  };
  const linked = split(runs, /\[([^\]]+)\]\(([^)]+)\)/g, (r, m) =>
    r.link ? null : Object.assign({}, r, { text: m[1], link: m[2] }));
  return split(linked, /\*\*([^*]+)\*\*/g, (r, m) => Object.assign({}, r, { text: m[1], bold: true }));
}

function lineText_(line) {
  return runsText_(line.runs);
}

function runsText_(runs) {
  return runs.map((r) => (r.br ? '\n' : r.text)).join('');
}

/** Drops the first `count` characters, keeping the formatting of the rest. */
function sliceRuns_(runs, count) {
  const out = [];
  for (const r of runs) {
    if (count >= r.text.length) { count -= r.text.length; continue; }
    out.push(Object.assign({}, r, { text: r.text.slice(count) }));
    count = 0;
  }
  return out;
}

function hasFields_(block) {
  return Object.keys(block.fieldLines).length > 0;
}

function isSupported_(block, field) {
  return BLOCK_TYPES[block.type].fields.includes(field);
}

function cap_(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The option within one or two typos of `word`, or null. */
function closest_(word, options) {
  let best = null;
  let bestDistance = word.length < 5 ? 2 : 3;
  for (const option of options) {
    const d = editDistance_(word.toUpperCase(), option.toUpperCase());
    if (d < bestDistance) { best = option; bestDistance = d; }
  }
  return best;
}

function editDistance_(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

// ---------------------------------------------------------------------------
// Insert menu: where a new block goes
// ---------------------------------------------------------------------------

/**
 * A new block goes right after the cursor, unless the cursor is inside another
 * block. Then it goes after that block, so the two never get tangled.
 */
function insertionIndex_(lines, cursor, count) {
  let inside = false;
  for (const line of lines) {
    const tag = readTag_(lineText_(line).trim());
    if (!tag || tag.unknown) continue;
    if (line.at <= cursor) inside = !tag.closing;
    else if (inside) return tag.closing ? line.at + 1 : line.at;
    else break;
  }
  return inside ? count : cursor + 1;
}
