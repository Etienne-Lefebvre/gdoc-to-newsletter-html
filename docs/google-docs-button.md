# The Newsletter menu in Google Docs

This version adds a **Newsletter** menu to the Google Doc itself. Writers don't install anything, and the Doc doesn't need to be shared with a service account.

- [Set it up](#set-it-up): once, by whoever looks after the master template
- [Write a newsletter](#write-a-newsletter): each month, by the writer
- [If something goes wrong](#if-something-goes-wrong)

## Set it up

You need edit access to the master template Doc. This takes about five minutes.

1. Open the master template in Google Docs and choose **Extensions > Apps Script**. A code editor opens in a new tab.
2. Create these four files. Replace anything already in them with the contents of the matching file from [`google-docs/`](../google-docs/).

   | File in the editor | How to create it | Copy from |
   |---|---|---|
   | `Code.gs` | Already there | [`Code.gs`](../google-docs/Code.gs) |
   | `Parser.gs` | **+ > Script**, name it `Parser` | [`Parser.gs`](../google-docs/Parser.gs) |
   | `Email.gs` | **+ > Script**, name it `Email` | [`Email.gs`](../google-docs/Email.gs) |
   | `Panel.html` | **+ > HTML**, name it `Panel` | [`Panel.html`](../google-docs/Panel.html) |

   The editor adds `.gs` and `.html` itself. `Panel` must have a capital P.
3. Save, then go back to the Doc and reload the page. After a few seconds, **Newsletter** appears next to **Help**.
4. Choose **Newsletter > Create HTML** and allow access when Google asks. The script can only see the Doc it is in.
5. Replace the instructions at the top of the template with the steps in the next section.

Copies of the template include the menu, so this only needs doing once. Copies keep the version of the script they were made with: if you change the script later, change it in the master template, and new copies will have it.

### Change the branding

The logo, website, social links and colours are at the top of [`Email.gs`](../google-docs/Email.gs). The `{{...}}` items further down are EmailOctopus merge tags. Swap them if you use another email service.

## Write a newsletter

1. In the master template, choose **File > Make a copy** and name it, for example, "June 2026 Newsletter".
2. Replace everything in [brackets] with your own text. Leave the tags in capitals, such as `[EVENT]` and `[/EVENT]`, where they are.
3. To add something, click where you want it and choose **Newsletter > Insert**. To remove something, delete it from its opening tag to its closing tag.
4. For each picture, upload it to the EmailOctopus gallery, copy its address, and paste that on the `Image:` line. Pictures pasted into the Doc won't appear.
5. Accept or reject any suggested edits.
6. Choose **Newsletter > Create HTML**. If there is anything to fix, click **Fix these in the Doc**. Each problem has a **Show me** link that takes you to it.
7. Read through the preview, then click **Copy HTML**.
8. In EmailOctopus, paste into the Custom HTML editor. Send yourself a test before sending it to everyone.

The first time you use the menu in each new copy, Google asks for permission. Choose your account and allow it.

For everything the tags can do, see [the bracket-tag convention](convention.md). This version is more forgiving than that page describes: lowercase tags, small spelling mistakes and typed `-` bullets all work.

## If something goes wrong

| What you see | What to do |
|---|---|
| No **Newsletter** menu | Wait a few seconds after the Doc opens, or reload it. You need edit access to the Doc. |
| "No HTML file named Panel was found" | In the Apps Script editor, the file list must show `Panel.html`, with a capital P. If it is missing or shows `Panel.gs`, create it with **+ > HTML**, name it `Panel`, paste in [`Panel.html`](../google-docs/Panel.html) and save. |
| "Google hasn't verified this app" | Google shows this for scripts it hasn't reviewed. If the script came from your own organization's template, choose **Advanced** and continue. Otherwise, stop and ask whoever gave you the Doc. |
| "That didn't work" in the sidebar | This often happens when you are signed in to several Google accounts. Use a browser window with only one. |
| "I couldn't find any newsletter blocks" | If the Doc has several tabs, click the one with the newsletter first. |

## For developers

The tests use a stand-in for Google Docs and need Node, but no packages. Run them from the top of the repo:

```bash
node --test google-docs/tests/newsletter.test.js
```

One of them checks that the May 2026 example produces the same HTML as [`may-2026-rendered.html`](../examples/may-2026-rendered.html). If you change the email's design on purpose, that test will fail until you update the file.
