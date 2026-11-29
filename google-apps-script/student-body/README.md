# Student Body updater (Google Apps Script)

A form for changing the CARE Student Body on the website. The Student Body is
President, Treasurer, Vice President and General Secretary, and it changes every year.

```
Upload form (Apps Script web app, passcode)
   │  names + photos + year
   ▼
Google Drive:  CARE Website / Student Body /
                 ├── CARE Student Body   ← Google Sheet: one row per leader, with a photo link
                 ├── 2025-2026/          ← photos, e.g. "01 President - Maryam Zaidi (20261129-1015).jpg"
                 └── 2026-2027/ ...
   │
   ▼
JSON feed  (same web app URL + ?format=json)
   │
   ▼
carepk.org/about.html#student-body  ← reads the feed in the browser and shows the latest year
```

- **Updating the website needs no rebuild or redeploy.** The page fetches the live list.
  Changes show within a few minutes (the feed is cached for up to 10 minutes; a form
  submission or a Sheet edit clears the cache straight away).
- **The Sheet is the record.** Every submission adds rows. Rows that a later submission
  replaced are kept and marked `Replaced`, so you keep the history of every year.
  The Sheet is a Google Sheet. Use *File > Download > Microsoft Excel (.xlsx)* if you need an Excel copy.
- **The photos stay in Drive.** Each one is shared as "Anyone with the link can view" so the website can show it.

Files: `Code.gs` (server), `Form.html` (the upload page), `appsscript.json` (settings).

---

## One-time setup (about 10 minutes)

Do this signed in as the **CARE Google Workspace account** that should own the folder,
the Sheet and the photos, such as the admin account. Don't use a personal account.

1. Go to <https://script.google.com> and click **New project**. Name it `CARE Student Body`.
2. **Code.gs:** replace the default code with the contents of `Code.gs` from this folder.
3. **Form.html:** click **+ > HTML**, name it `Form` (the editor adds `.html`), and paste in `Form.html`.
4. **appsscript.json:** open *Project Settings* (gear icon), tick **Show "appsscript.json" manifest file
   in editor**, then go back to the editor and replace its contents with `appsscript.json`.
5. *(Optional)* To keep everything in a **Shared Drive** or an existing folder instead of
   My Drive > CARE Website > Student Body: under *Project Settings > Script Properties*, add
   `FOLDER_ID` = the folder's ID (the long part of its URL after `/folders/`).
6. In the editor, choose **setup** in the function dropdown and click **Run**. Approve the
   permissions (Drive, Sheets, send email as you). If you see "Google hasn't verified this app",
   click *Advanced > Go to CARE Student Body*. This is your own script.
7. Open **Execution log**. It prints:
   - the Drive folder link and the Sheet link. The Sheet already holds **2025-2026**:
     Maryam Zaidi (President), Hamid Abrar (Treasurer), Ghansham (Vice President),
     Nida Rizwan (General Secretary), with no photos yet.
   - the **upload passcode**. Give it only to the people who should update the Student Body.
8. **Deploy > New deployment**, choose type **Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Click **Deploy** and copy the **Web app URL** (ends in `/exec`).
9. **Connect the website:** in `static-site/assets/data/student-body.json`, set
   ```json
   "feedUrl": "https://script.google.com/macros/s/XXXX/exec?format=json",
   ```
   then run `python3 _generator/build.py` and deploy the site **once**. After that the
   website follows the Sheet by itself.
10. Open the Web app URL (without `?format=json`). That's the form. Upload the 2025-2026 photos:
    keep the year as 2025-2026, the names are already filled in, choose the four photos, tick the
    consent box, enter the passcode, and submit.

> **If Workspace blocks it:** "Who has access: Anyone" and "Anyone with the link" photo sharing
> both need external sharing allowed for this account. A Workspace admin can turn it on in
> *Admin console > Apps > Google Workspace > Drive and Docs > Sharing settings*. If photo sharing
> is blocked, the form still saves everything, and the success message and email say which photos
> the website can't show.

---

## Every year: a new Student Body

1. Open the form (the Web app URL).
2. Change **Year** to the new year, for example `2026-2027`.
3. Enter the four names, choose four photos, tick the consent box, enter the passcode, and submit.

The website switches to the newest year on its own. The previous year's rows and photos stay in
the Sheet and in Drive.

## Fixing something

| To... | Do this |
|---|---|
| Fix a typo in a name | Edit the **Name** cell in the Sheet (only the `Live` row). Or submit the form again for the same year. |
| Replace one photo | Submit the form for the same year with just that photo chosen. The other photos are kept. |
| Take someone off the website | Set their row's **Status** to `Hidden`. |
| Take a whole year off (e.g. a year typed by mistake) | Set all its `Live` rows to `Hidden`. The website shows the next newest year. |
| Change the passcode | *Project Settings > Script Properties > UPLOAD_PASSCODE*. |
| Rename or reorder the roles | Edit `ROLES` at the top of `Code.gs`, then **Deploy > Manage deployments > Edit > Version: New version**. |
| Get notified somewhere else | Set `NOTIFY_EMAIL` in `Code.gs` (the script owner always gets an email). Redeploy as above. |

**After changing `Code.gs` or `Form.html`, publish a new version** (*Deploy > Manage deployments >
pencil icon > Version: New version > Deploy*). The URL stays the same.

## Keeping the static copy current (optional)

`about.html` also carries a copy of the list from `student-body.json`. Search engines and
visitors without JavaScript see that copy, and so does everyone if the feed is ever down. To bring
it up to date after a new year is uploaded:

```bash
cd static-site
python3 _generator/sync_student_body.py   # pulls the live feed into student-body.json
python3 _generator/build.py
```

Then commit and deploy as usual.

## Sheet columns

| Column | Meaning |
|---|---|
| Year | `2025-2026` style. The website shows the newest year that has `Live` rows. |
| Order | Position on the website (1 = first). |
| Role | Shown under the name. |
| Name | Shown on the website. |
| Photo Link | Drive link to the photo. You can paste any Drive file link here by hand. The file must be shared "Anyone with the link". |
| Status | `Live` (on the website), `Replaced` (an older submission, kept for the record), `Hidden` (taken down). |
| Submitted At / By | When and by whom (the name typed in the form). |
| Notes | Consent confirmation, "Kept previous photo", sharing warnings. |
