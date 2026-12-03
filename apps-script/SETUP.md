# Intake form backend setup

When someone submits **Tell me about your challenge** on the website, this Google Apps Script:

1. **Logs the lead** as a new row in a Google Sheet. The sheet is the system of record, so it's written first.
2. **Emails you** the details at `fede@atuelai.com`. Hitting Reply goes straight to the lead.
3. **Saves the lead to Google Contacts** under a **Website Leads** label, skipping anyone already in your contacts.

```
Website form ──POST──▶ Apps Script web app ──▶ Google Sheet  (new row)
                                           ├─▶ Gmail         (notification to fede@atuelai.com)
                                           └─▶ Google Contacts (Website Leads label)
```

Each step runs on its own. If one fails, the others still happen, and the failure is written in the sheet's **Processing notes** column.

It costs nothing and runs under your own Google account.

## One-time setup (about 10 minutes)

Sign in as the Google Workspace account itself, **`fed@delsurtech.com`**. `fede@atuelai.com` is an alias of that account, so you can't sign in with it. The script runs as this account: leads go into its Contacts, and the sheet lives in its Drive. Notifications are still addressed to the `fede@atuelai.com` alias, which delivers to the same inbox.

If you're signed into several Google accounts in the same browser, use an incognito window signed in only as `fed@delsurtech.com`. Apps Script dialogs often fail to open with multiple accounts signed in.

1. **Create the sheet.** Make a new Google Sheet named `Website Leads`.
2. **Open Apps Script.** In the sheet, go to **Extensions → Apps Script**.
3. **Paste the code.** Replace everything in `Code.gs` with the contents of [`Code.gs`](Code.gs) from this folder, then save.
4. **Turn on the People API.** Contacts won't save without this. There are two ways to do it:
   - **From the sidebar:** click the **+** icon next to **Services**, choose **People API**, and click **Add**. Clicking the word "Services" itself does nothing.
   - **From the manifest, if that dialog won't open:** click **Project Settings** (gear icon) and tick **Show "appsscript.json" manifest file in editor**. Go back to the **Editor**, open `appsscript.json`, replace its contents with [`appsscript.json`](appsscript.json) from this folder, and save. **People** then appears under Services.
5. **Run setup.** In the function dropdown at the top, choose `setup` and click **Run**. Approve the permissions prompt. Google will warn that the app isn't verified, because it's your own script: click **Advanced → Go to (project name)**. This creates the `Leads` tab with headers and the **Website Leads** contact label.
6. **Test it.** Choose `testSubmission` and click **Run**. You should get a test row in the sheet, a test email, and a "Test Lead" contact. Delete the test row and contact afterward.
7. **Deploy as a web app.** Click **Deploy → New deployment**, set the type to **Web app**, and use these settings:
   - Execute as: **Me**
   - Who has access: **Anyone**

   Click **Deploy** and copy the **Web app URL**. It ends in `/exec`.
8. **Connect the website.** In `src/page.html`, set `formEndpoint` in the `SITE` settings to that URL, run `python3 build.py`, and commit. You can also just send the URL to Claude.

## Updating the script later

After editing `Code.gs`, deploy the change with **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**. This keeps the same URL, so the website doesn't need to change. Creating a *new* deployment gives you a new URL instead.

## Options

Change these in the `CONFIG` block at the top of `Code.gs`:

| Setting | What it does |
| --- | --- |
| `notifyEmail` | Where lead notifications go |
| `contactGroupName` | The Google Contacts label for leads |
| `sendConfirmation` | `true` also emails the lead a short thank-you with your booking link |

## Spam and safety

- A hidden **honeypot** field catches most bots. Submissions that fill it in are quietly dropped.
- The script checks the input on its own side, caps field lengths, and blocks spreadsheet formula injection.
- Repeat submissions from the same email within 60 seconds are ignored.
- The web app URL is public by design, but it can only add leads. It can't read your sheet, email, or contacts.
- Gmail limits Apps Script to about 100 emails a day on a personal account (more on Google Workspace). That's far above normal lead volume.
