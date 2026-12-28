/**
 * Turns newsletter blocks into the finished email HTML.
 *
 * To rebrand the newsletter, change BRAND and COLORS. The {{...}} items in the
 * header and footer are EmailOctopus merge tags, filled in when the email is sent.
 */

const BRAND = {
  defaultTitle: 'Strong Towns Ottawa Newsletter',
  website: 'https://strongtownsottawa.ca/',
  logo: 'https://gallery.eomail5.com/8b591ef0-3332-11f0-90c2-e97e10baf656%2F1751560054307-StrongTowns-Ottawa_Icon_Yellow-Navy_Original.png',
  logoAlt: 'Strong Towns Ottawa logo',
  iconFolder: 'https://gallery.eomail5.com/tentacles/icons/v1/social-block/square/color/',
  social: [
    { name: 'Discord', icon: 'discord.png', url: 'https://discord.gg/kHaVNgrcsG' },
    { name: 'Bluesky', icon: 'bluesky.png', url: 'https://bsky.app/profile/strongtownsottawa.ca' },
    { name: 'Facebook', icon: 'facebook.png', url: 'https://www.facebook.com/groups/strongtownsott/' },
    { name: 'Instagram', icon: 'instagram.png', url: 'https://www.instagram.com/strongtownsottawa/' },
    { name: 'Website', icon: 'website.png', url: 'https://linktr.ee/strongtownsottawa' },
  ],
};

const COLORS = {
  background: '#ffe6c1',
  text: '#0c2340',
  accent: 'rgb(255,181,73)',
  link: '#623a00',
  line: '#ffd9a0',
};

function renderNewsletter(blocks) {
  const meta = blocks.find((b) => b.type === 'META');
  const title = escapeHtml_((meta && meta.fields.Title) || BRAND.defaultTitle);
  const preheader = escapeHtml_((meta && meta.fields.Preheader) || '');
  const rows = groupIntoRows_(blocks.filter((b) => b.type !== 'META'));
  const content = rows.map((r) => (r.length === 2 ? pairHtml_(r[0], r[1]) : singleHtml_(r[0]))).join('\n');
  return pageHtml_(title, preheader, content);
}

/** Puts neighbouring half-width blocks side by side. Everything else gets its own row. */
function groupIntoRows_(blocks) {
  const rows = [];
  for (let i = 0; i < blocks.length; i++) {
    const a = blocks[i];
    const b = blocks[i + 1];
    // Events have their own layout, so they only pair with other events.
    const fits = b && a.layout === 'half' && b.layout === 'half' && (a.type === 'EVENT') === (b.type === 'EVENT');
    rows.push(fits ? [a, b] : [a]);
    if (fits) i++;
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Body text
// ---------------------------------------------------------------------------

function escapeHtml_(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr_(text) {
  return escapeHtml_(text).replace(/"/g, '&quot;');
}

function runsHtml_(runs) {
  return runs.map((r) => {
    if (r.br) return '<br>';
    let html = escapeHtml_(r.text);
    if (r.link) {
      html = `<a href="${escapeAttr_(r.link)}" target="_blank" ` +
        `style="color:${COLORS.link}; text-decoration:underline;">${html}</a>`;
    }
    if (r.bold) html = `<strong>${html}</strong>`;
    if (r.italic) html = `<em>${html}</em>`;
    return html;
  }).join('');
}

function bodyHtml_(block) {
  const body = block.body;
  const out = [];
  for (let i = 0; i < body.length;) {
    if (!body[i].list) {
      out.push(`<p style="margin:0 0 16px 0;">${runsHtml_(body[i].runs)}</p>`);
      i++;
      continue;
    }
    const first = body[i].list;
    const items = [];
    while (i < body.length && body[i].list && (body[i].list.id === first.id || body[i].list.level > first.level ||
        (!first.ordered && !body[i].list.ordered))) {
      items.push(body[i++]);
    }
    out.push(listHtml_(items, '0 0 16px 24px'));
  }
  return out.join('\n');
}

/** Items indented further than the first one become a list inside the item above them. */
function listHtml_(items, margin) {
  const { level, ordered } = items[0].list;
  let html = '';
  for (let i = 0; i < items.length;) {
    let inner = runsHtml_(items[i++].runs);
    const nested = [];
    while (i < items.length && items[i].list.level > level) nested.push(items[i++]);
    if (nested.length) inner += listHtml_(nested, '0 0 0 24px');
    html += `<li>${inner}</li>`;
  }
  const tag = ordered ? 'ol' : 'ul';
  return `<${tag} style="list-style-type:${ordered ? 'decimal' : 'disc'}; list-style-position:outside; ` +
    `margin:${margin}; padding:0;">${html}</${tag}>`;
}

// ---------------------------------------------------------------------------
// Pieces shared by several blocks
// ---------------------------------------------------------------------------

function when_(value, html) {
  return value ? html(value) : '';
}

function buttonTable_(button, attributes, style) {
  return `<table ${attributes} style="border-radius:8px; background-color:${COLORS.accent};${style}">
    <tr><td align="center" valign="middle">
      <a href="${escapeAttr_(button.url)}" target="_blank" style="display:block; padding:18px; font-size:18px; font-weight:bold; line-height:100%; text-align:center; text-decoration:none; color:${COLORS.text};">${escapeHtml_(button.label)}</a>
    </td></tr>
  </table>`;
}

function buttonRow_(buttons) {
  const table = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"';
  if (buttons.length === 1) {
    const attributes = `cellpadding="0" cellspacing="0" align="center" class="eo-button" bgcolor="${COLORS.accent}"`;
    return `${table}>
      <tr><td align="center" valign="top" style="padding:10px 0 25px 0;">
        ${buttonTable_(buttons[0], attributes, ' width:70%; margin:0 auto;')}
      </td></tr>
    </table>`;
  }
  const attributes = `align="center" cellpadding="0" cellspacing="0" class="eo-button" width="100%" bgcolor="${COLORS.accent}"`;
  const width = Math.floor(100 / buttons.length);
  return `${table} style="margin-top:10px;">
    <tr>
      ${buttons.map((b) => `<td width="${width}%" class="stack" valign="top" style="padding:10px 5px 25px 5px;">
        ${buttonTable_(b, attributes, '')}
      </td>`).join('\n')}
    </tr>
  </table>`;
}

function linked_(html, link) {
  return link ? `<a href="${escapeAttr_(link)}" target="_blank">\n${html}\n</a>` : html;
}

function image_(src, maxWidth, link) {
  return linked_(`<img src="${escapeAttr_(src)}" alt="" width="${maxWidth}" style="display:block; width:100%; max-width:${maxWidth}px; height:auto; margin:0 auto;">`, link);
}

/**
 * Event pictures are limited in width and height, so posters and wide photos both
 * fit a 340px square. Outlook on Windows ignores the height limit.
 */
function eventImage_(b) {
  return when_(b.fields.Image, (src) => linked_(
    `<img src="${escapeAttr_(src)}" alt="" width="340" style="display:block; width:auto; height:auto; max-width:340px; max-height:340px; margin:0 auto;">`,
    b.buttons.length ? b.buttons[0].url : null));
}

/** Two columns that stack on phones. */
function columns_(left, right, leftStyle, rightAttributes) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    <tr>
      <td width="50%" class="stack" valign="top"${leftStyle}>
        ${left}
      </td>
      <td width="50%" class="stack" valign="top"${rightAttributes}>
        ${right}
      </td>
    </tr>
  </table>`;
}

function row_(padding, html) {
  return `<tr>
    <td style="padding:${padding};">
      ${html}
    </td>
  </tr>`;
}

function bodyRow_(padding, lineHeight, extra, b) {
  return row_(padding, `<div style="font-size:17px; line-height:${lineHeight}; color:${COLORS.text};${extra}">
    ${bodyHtml_(b)}
  </div>`);
}

// ---------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------

function singleHtml_(b) {
  switch (b.type) {
    case 'SECTION': return sectionHtml_(b);
    case 'HIGHLIGHT':
    case 'SPOTLIGHT': return storyHtml_(b);
    case 'EVENT': return row_('10px', eventHtml_(b, '', '5px 10px'));
    case 'RECAP': return recapHtml_(b);
    case 'LEAD': return bodyRow_('10px', '1.25', ' font-style:italic;', b);
    case 'NEWS': return bodyRow_('0 5px 10px 5px', '1.5', '', b);
    case 'CITY-HALL': return bodyRow_('10px 5px', '1.25', '', b);
    case 'IMAGE-ONLY': return `<tr>
    <td align="center" style="padding:5px;">
      ${when_(b.fields.Image, (src) => image_(src, 489, b.fields['Image Link']))}
    </td>
  </tr>`;
  }
  return '';
}

function pairHtml_(left, right) {
  if (left.type === 'EVENT') {
    return row_('10px', eventHtml_(left, ' style="padding-bottom:25px;"', '5px 10px 25px 10px') + '\n' +
      eventHtml_(right, '', '5px 10px'));
  }
  const half = left.type === 'RECAP' && right.type === 'RECAP' ? recapHalfHtml_ : storyHalfHtml_;
  return row_('10px', columns_(half(left), half(right), '', ''));
}

function sectionHtml_(b) {
  const bar = (edge) => `<table align="center" cellpadding="0" cellspacing="0" style="width:50%; border-${edge}:4px solid ${COLORS.accent};"><tr><td>&nbsp;</td></tr></table>`;
  return row_('25px 10px 10px 10px', `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${COLORS.text}" style="background-color:${COLORS.text};">
        <tr><td style="padding:7px 0 0 0;">
          ${bar('bottom')}
        </td></tr>
        <tr><td align="center" style="padding:10px 0;">
          <h1 style="margin:0; font-size:30px; line-height:1.1; color:#ffffff; font-weight:bold; text-align:center;">${escapeHtml_(b.fields.Name || '')}</h1>
        </td></tr>
        <tr><td style="padding:0 0 7px 0;">
          ${bar('top')}
        </td></tr>
      </table>`);
}

function captionHtml_(caption) {
  return `<p style="margin:0; text-align:right; font-size:12px; line-height:1; color:${COLORS.text};"><em>${escapeHtml_(caption)}</em></p>`;
}

function storyHtml_(b) {
  return row_('0 10px', `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${when_(b.fields.Title, (title) => `<tr><td style="padding:10px 5px 15px 5px;">
          <h2 style="margin:0; text-align:center; font-size:24px; line-height:1.25; font-weight:bold; color:${COLORS.text};">${escapeHtml_(title)}</h2>
        </td></tr>`)}
        ${when_(b.fields.Image, (src) => `<tr><td align="center" style="padding:5px;">
          ${image_(src, 680, b.fields['Image Link'])}
        </td></tr>`)}
        ${when_(b.fields.Caption, (caption) => `<tr><td style="padding:0 5px;">
          ${captionHtml_(caption)}
        </td></tr>`)}
        ${when_(b.body.length, () => `<tr><td style="padding:10px 5px;">
          <div style="font-size:17px; line-height:1.25; color:${COLORS.text};">
            ${bodyHtml_(b)}
          </div>
        </td></tr>`)}
        ${when_(b.buttons.length, () => `<tr><td style="padding:0 5px;">
          ${buttonRow_(b.buttons)}
        </td></tr>`)}
      </table>`);
}

function storyHalfHtml_(b) {
  return `${when_(b.fields.Title, (title) => `<h2 style="margin:0; padding:5px 10px; text-align:center; font-size:20px; line-height:1.1; font-weight:bold; color:${COLORS.text};">${escapeHtml_(title)}</h2>`)}
  ${when_(b.fields.Image, (src) => `<div style="padding:5px 10px; text-align:center;">
    ${image_(src, 340, b.fields['Image Link'])}
  </div>`)}
  ${when_(b.fields.Caption, (caption) => `<div style="padding:0 10px;">${captionHtml_(caption)}</div>`)}
  ${when_(b.body.length, () => `<div style="padding:5px 10px; font-size:17px; line-height:1.25; color:${COLORS.text};">
    ${bodyHtml_(b)}
  </div>`)}
  ${when_(b.buttons.length, () => `<div style="padding:5px 10px;">
    ${buttonRow_(b.buttons)}
  </div>`)}`;
}

function eventHtml_(b, leftStyle, imagePadding) {
  const detail = (name) => when_(b.fields[name], (value) =>
    `<div><strong>${name}:</strong> ${escapeHtml_(value)}</div>`);
  const attributes = `cellpadding="0" cellspacing="0" align="left" class="eo-button" bgcolor="${COLORS.accent}"`;
  const text = `${when_(b.fields.Title, (title) => `<h2 style="margin:0; padding:5px 10px; font-size:20px; line-height:1.1; font-weight:bold; color:${COLORS.text};">${escapeHtml_(title)}</h2>`)}
  <div style="padding:5px 10px; font-size:17px; line-height:1.25; color:${COLORS.text};">
    ${detail('Date')}${detail('Location')}${when_(b.body.length, () => '<br>' + bodyHtml_(b))}
  </div>
  ${when_(b.buttons.length, () => `<div style="padding:5px 10px 15px 10px;">
    ${buttonTable_(b.buttons[0], attributes, ' width:70%;')}
  </div>`)}`;
  return columns_(text, eventImage_(b), leftStyle, ` align="center" style="padding:${imagePadding};"`);
}

function recapHtml_(b) {
  return row_('10px', `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${when_(b.fields.Title, (title) => `<tr><td style="padding:10px 5px;">
          <h2 style="margin:0; font-size:24px; line-height:1.1; font-weight:bold; color:${COLORS.text}; text-align:center;">${escapeHtml_(title)}</h2>
        </td></tr>`)}
        ${when_(b.fields.Image, (src) => `<tr><td align="center" style="padding:5px;">
          ${image_(src, 680)}
        </td></tr>`)}
        ${when_(b.body.length, () => `<tr><td style="padding:10px 5px;">
          <div style="font-size:17px; line-height:1.25; color:${COLORS.text};">${bodyHtml_(b)}</div>
        </td></tr>`)}
      </table>`);
}

function recapHalfHtml_(b) {
  return `${when_(b.fields.Title, (title) => `<h2 style="margin:0; padding:10px 5px; font-size:24px; line-height:1.1; font-weight:bold; color:${COLORS.text};">${escapeHtml_(title)}</h2>`)}
  ${when_(b.fields.Image, (src) => `<div style="text-align:center; padding:5px;">
    ${image_(src, 340)}
  </div>`)}
  ${when_(b.body.length, () => `<div style="padding:10px 5px; font-size:17px; line-height:1.25; color:${COLORS.text};">
    ${bodyHtml_(b)}
  </div>`)}`;
}

// ---------------------------------------------------------------------------
// The page around the blocks
// ---------------------------------------------------------------------------

function pageHtml_(title, preheader, content) {
  const c = COLORS;
  const footerLink = `color:${c.link}; text-decoration:underline;`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <meta name="x-apple-disable-message-reformatting">
  <title>${title}</title>
  <style type="text/css">
    *, *:after, *:before { box-sizing: border-box; }
    * { -ms-text-size-adjust: 100%; -webkit-text-size-adjust: 100%; }
    html, body { width: 100% !important; margin: 0; padding: 0; }
    body { -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; text-rendering: optimizeLegibility; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; padding: 0; border-collapse: collapse; }
    img { -ms-interpolation-mode: bicubic; max-width: 100%; border: 0; outline: none; text-decoration: none; display: block; }
    body, html, td { font-family: "Helvetica Neue", Helvetica, Arial, Verdana, sans-serif; color: ${c.text}; }
    a, .container a { color: ${c.link}; text-decoration: underline; }
    span > a { color: inherit !important; }
    @media screen and (max-width: 600px) {
      .container { width: 100% !important; max-width: 100% !important; }
      .stack { display: block !important; width: 100% !important; max-width: 100% !important; }
      .eo-button { width: 100% !important; text-align: center; margin: auto !important; }
      .eo-button td, .eo-button tr { display: block !important; }
      .h1-mobile { font-size: 32px !important; line-height: 36px !important; }
    }
  </style>
</head>

<body style="margin:0; padding:0; background-color:${c.background}; color:${c.text}; font-family:'Helvetica Neue', Helvetica, Arial, Verdana, sans-serif; font-size:17px;">

  <div style="display:none; max-height:0; overflow:hidden; mso-hide:all;">
    ${preheader}
  </div>

  <table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" style="background-color:${c.background};">
    <tr>
      <td valign="top" align="center">
        <table role="presentation" class="container" align="center" cellpadding="0" cellspacing="0" width="700" style="width:700px; max-width:700px; background-color:${c.background};">
          <tr>
            <td style="padding:10px 10px 0 10px;">
              <p style="margin:0; padding:5px; text-align:center; font-size:12px; color:${c.text};">
                <a href="{{WebVersionURL}}" style="${footerLink}">View this email in your browser</a>
              </p>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:10px;">
              <a href="${BRAND.website}">
                <img src="${BRAND.logo}" alt="${BRAND.logoAlt}" width="197" style="width:197px; max-width:29%; display:block;">
              </a>
            </td>
          </tr>
          <tr>
            <td style="padding:0 10px 10px 10px;">
              <h1 class="h1-mobile" style="margin:0; padding:0; text-align:center; font-size:48px; line-height:1.1; font-weight:bold; color:${c.text};">
                ${title}
              </h1>
            </td>
          </tr>

${content}

          <tr>
            <td style="padding:10px 10px 0 10px;">
              <hr style="border:0; border-top:1px solid ${c.line}; margin:10px 0;">
            </td>
          </tr>
          <tr>
            <td align="center" valign="top" style="padding:5px 10px;">
              <table align="center" cellpadding="0" cellspacing="0" role="presentation">
                <tr>
                  ${BRAND.social.map((s) => `<td align="center" valign="middle" width="48" style="padding:0 5px;">
                    <a href="${s.url}" target="_blank"><img src="${BRAND.iconFolder}${s.icon}" width="48" height="48" alt="${s.name}" style="display:block; border:0; width:48px; height:auto;"></a>
                  </td>`).join('\n                  ')}
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:10px;">
              <div style="font-size:11px; line-height:1.25; text-align:center; color:${c.text};">
                <br>
                {{SenderInfo}}
                <br><br>
                You received this email because you subscribed to our list. You can
                <a href="{{UnsubscribeURL}}" style="color:#313638;">unsubscribe</a> at any time.
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:10px;" align="center">
              <p style="margin:0; font-size:11px; line-height:1.25; text-align:center; color:${c.text};">
                <a href="{{RewardsURL}}" style="${footerLink}">Powered by EmailOctopus</a>
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
