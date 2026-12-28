# gdoc-to-newsletter-html

Write your newsletter in a Google Doc, choose **Newsletter > Create HTML**, and paste the result into your email service.

![The preview window: a list of problems to fix on the left, the newsletter on the right, and buttons to fix them in the Doc or copy the HTML](docs/newsletter-preview-window.png)
*The preview window. This is the May 2026 newsletter with a few mistakes added on purpose.*

Built for the [Strong Towns Ottawa](https://strongtownsottawa.ca/) monthly newsletter. It can be adapted for any group that writes its newsletter together in Google Docs, sends it with a service that accepts pasted HTML (EmailOctopus, Mailchimp, Beehiiv and others), and doesn't want its writers to deal with HTML.

- **Writers install nothing.** One person adds the menu to the template, and every copy includes it.
- **It catches mistakes.** Missing tags, leftover template text and broken pictures are listed in plain language, with a link to each one in the Doc.
- **It inserts ready-made blocks**, so nobody has to memorize the tags.
- **The HTML is made for email**, with a layout that also works on phones.

## How it works

```mermaid
flowchart LR
  A["Copy the<br/>master template"] --> B["Write in<br/>Google Docs"]
  B --> C["Choose<br/>Create HTML"]
  C --> D{"Anything<br/>to fix?"}
  D -- Yes --> E["Show me takes<br/>you to it"]
  E --> C
  D -- No --> F["Copy HTML"]
  F --> G["Paste into your<br/>email service"]
```

Writers mark each part of the newsletter with simple tags such as `[EVENT]` and `[/EVENT]`. The tool reads the tags, arranges the layout and applies the design.

## What you get

*Left: the Google Doc. Right: the finished newsletter.*

![Side by side: the Google Doc with its tags on the left, and the finished newsletter on the right](docs/doc-vs-rendered-comparison-2.png)

To see a complete newsletter, download [`examples/may-2026-rendered.html`](examples/may-2026-rendered.html) and open it in your browser. It was made from [this text](examples/may-2026-example.txt).

## Get started

1. Copy a Doc to your Drive:
   - [Blank master template](https://docs.google.com/document/d/1hkdR-f7m8gfsSBGPvon6etNiEmhJiww8s8Eq_JOaMYU/copy)
   - [Filled-in May 2026 example](https://docs.google.com/document/d/1oLFY4HDMMO4-xOY2UJVgFOhVjV2pQeS-B6ZfnjL1iQo/copy)
2. If your copy has no **Newsletter** menu, [add it](docs/google-docs-button.md#set-it-up). It takes about five minutes, and only once.
3. [Write your newsletter](docs/google-docs-button.md#write-a-newsletter).

If the links don't work, the text of both Docs is in [`examples/`](examples/).

The [setup guide](docs/google-docs-button.md) also covers sharing the Doc with other writers and what to do if something goes wrong.

## The tags

[`docs/convention.md`](docs/convention.md) has the full reference. In short:

| Tag | Use |
|---|---|
| `[META]` | Newsletter title + preheader text |
| `[SECTION]` | Navy section banner (e.g. "OUR HIGHLIGHTS") |
| `[LEAD]` | Italic intro paragraph |
| `[HIGHLIGHT]` | Full-width story (image + body + N buttons) |
| `[SPOTLIGHT]` | Community group spotlight (same shape as HIGHLIGHT) |
| `[EVENT]` | Upcoming event (50/50 layout, auto-pairs adjacent events) |
| `[RECAP]` | Event recap (50/50 by default, `Layout: full` overrides) |
| `[NEWS]` | Bulleted news list |
| `[CITY-HALL]` | Committee/council meeting list |
| `[IMAGE-ONLY]` | Standalone centered image |

Each block has `[OPENING]` and `[/CLOSING]` tags with `Key: value` fields inside. Example:

```
[EVENT]
Title: May Monthly Meeting
Date: May 14, 6:15 PM - 7:45 PM
Location: St. Peter's Lutheran Church, 400 Sparks St
Image: https://your-image-host.com/event.jpg
Button: RSVP | https://luma.com/abc123

Free-form description goes here in the body.
[/EVENT]
```

## Customizing for your organization

| To change | Google Docs menu | Python script |
|---|---|---|
| Logo, website, social links, colours | `BRAND` and `COLORS` at the top of [`Email.gs`](google-docs/Email.gs) | [`newsletter.html.j2`](templates/newsletter.html.j2) |
| Merge tags for your email service | The `{{...}}` items in `Email.gs` | The `{{...}}` items in `newsletter.html.j2` |
| Block types | `BLOCK_TYPES` in [`Parser.gs`](google-docs/Parser.gs), the design in `Email.gs`, and the Insert menu in [`Code.gs`](google-docs/Code.gs) | `BLOCK_LAYOUT_DEFAULTS` in [`parser.py`](parser.py), and a macro in `newsletter.html.j2` |

The merge tags are filled in by EmailOctopus when it sends: `{{UnsubscribeURL}}`, `{{SenderInfo}}`, `{{WebVersionURL}}` and `{{RewardsURL}}`. Other services use different names. The menu's messages also mention EmailOctopus, in `Parser.gs` and [`Panel.html`](google-docs/Panel.html).

## The Python script

The original version runs from a terminal. It suits you if you want to automate the process or build on it in Python. It uses the same tags and design, but it doesn't check for mistakes in the same way: for example, a missing closing tag drops that block without a warning.

1. **Install it:**
   ```bash
   git clone https://github.com/Etienne-Lefebvre/gdoc-to-newsletter-html.git
   cd gdoc-to-newsletter-html
   python -m pip install -r requirements.txt
   ```
2. **Set up Google Cloud access**, once, by following [`docs/google-doc-setup.md`](docs/google-doc-setup.md). You'll end up with a service account key and a Doc shared with that account.
3. **Run it:**
   ```bash
   python parser.py \
     --doc-id <YOUR_DOC_ID> \
     --credentials path/to/service-account.json \
     --output newsletter.html \
     --copy-to-clipboard \
     --open-preview
   ```
   This writes `newsletter.html`, copies it to your clipboard (Windows only) and opens it in your browser.
4. **Paste it** into your email service's custom HTML editor.

<details>
<summary>Diagram of the Python version</summary>

```mermaid
flowchart TB
  subgraph S [One-time setup]
    direction TB
    S1[Create GCP project<br/>+ enable Google Docs API] --> S2[Create service account<br/>+ download JSON key]
    S2 --> S3[Create master<br/>template Doc in Drive]
  end

  subgraph M [Each month]
    direction TB
    M1[Collaborators write content<br/>in a copy of the master template] --> M2[Share Doc with the<br/>service account email]
    M2 --> M3[Run parser.py against the Doc ID]
    M3 --> M4[Eyeball the auto-opened<br/>browser preview]
    M4 --> M5[Paste clipboard contents into<br/>ESP's Custom HTML editor]
    M5 --> M6[Hit send]
  end

  subgraph P [What parser.py does internally]
    direction TB
    P1[Fetch Doc via Google Docs API] --> P2[Walk paragraphs,<br/>identify bracket-tag blocks]
    P2 --> P3[Resolve layout<br/>half/full + orphan promotion]
    P3 --> P4[Render via Jinja2 macros<br/>into email-safe HTML]
    P4 --> P5[Write file +<br/>copy to clipboard +<br/>open preview]
  end

  S -.->|once| M
  M3 -.->|expands to| P
```

</details>

## Why the pipeline stops at HTML (instead of auto-creating a campaign)

EmailOctopus's API only supports reading campaigns, not creating them. See [`docs/emailoctopus-limitation.md`](docs/emailoctopus-limitation.md) for the investigation and why the manual paste step is acceptable. Other ESPs (Mailchimp, Beehiiv, ConvertKit) have full campaign-creation APIs if you want to fork and extend.

## License

[MIT](LICENSE).
