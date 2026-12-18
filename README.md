# Raw material PPV

A web app that calculates this month's raw material purchase price variance (PPV) against standard cost and shows it as a dashboard. Works on desktop and iPhone.

## How each material is calculated

1. **Planned qty** comes from the material plan, with the dates it will be used (use from → use to).
2. **Carried over-buy** from last month is used first, at its own PO price (this creates PPV).
3. **Opening stock** is used next, at standard price (PPV 0). In the first month all stock is at standard.
4. **Confirmed POs** cover the rest. A PO counts for a plan line when its **incoming date** is between *(use from date − 2 months)* and *(use to date − 1 day)*. Earlier use periods are filled first.
   `PPV = (PO price in THB − std price) × qty used`
5. **Open qty** (not yet bought) is valued at standard (PPV 0).
6. **Over-buy**: PO qty in the window above what is needed is shown in the over-buy report and carried into next month at its PO price.

`PPV % = PPV ÷ (planned qty × std price)`. Positive is unfavorable (paid more than standard).

USD prices are converted with the one USD→THB rate you enter for the month. PO quantities and prices are converted to the standard cost's UoM using the UoM conversion table.

## Material cost per kg of tire (STR, RADIAL, BIAS)

Two steps, same as the VTR cost monitor:
1. **Per tire type:** cost per kg = Σ (material's share of 1 kg of that tire × material price).
2. **Weighted:** Σ (tire type cost per kg × volume mix %).

Standard uses the standard cost; actual uses this month's average confirmed PO price where there is one, otherwise standard. The dashboard shows both per tire type and weighted, plus which materials move the cost per kg (weighted share × price difference).

**VTR cost workbook import:** upload the workbook that has the `Price Input`, `Composition` and `Cost Monitor` sheets (on the Standard cost card, the Composition card or *Upload whole workbook*). Pick the month column to use as standard (it suggests the latest month where every key material has a price); the import takes:
- that column of `Price Input` → standard cost (THB/kg, effective the 1st of that month)
- `Composition` → share of each material per tire type
- the volume mix (STR / RADIAL / BIAS) from `Cost Monitor`

Prices far from the material's other months (below 20% or above 5× the usual) are listed before importing and on the Standard cost card. The volume mix can be changed per month on the Inputs page.

## Input files

Upload CSV or Excel files on the **Inputs** page, one per card, or one workbook with sheets named `Plan`, `POs`, `StdCost`, `Stock`, `Composition`, `UoM`. **Download template** gives that workbook with example rows. Columns are matched by name (common alternatives such as "Delivery date" or "Vendor" also work); extra columns are ignored.

| Input | Columns (* = required) | Kept for |
|---|---|---|
| A. Material plan | Material code*, Description, Planned qty*, UoM*, Use from date*, Use to date* | the month |
| B. Confirmed POs | PO no*, PO line, Material code*, Supplier, PO qty*, UoM*, Unit price*, Currency (THB/USD), Incoming date*, Status | the month |
| C. Standard cost | Material code*, Std price*, Price per (1 or 1000), UoM*, Currency, Effective from date* | all months (new rows are added) |
| D. Opening stock | Material code*, Stock qty*, UoM*, Stock date | the month |
| E. Tire composition | Material code*, STR %*, RADIAL %*, BIAS %* (0.26 or 26) | all months (replaced on upload) |
| F. UoM conversion | Material code (blank = all), From UoM*, To UoM*, Factor* (1 From = Factor × To) | all months |

Dates can be `YYYY-MM-DD` or `DD/MM/YYYY`. PO lines whose status contains Cancelled, Draft, Rejected or Pending are skipped. A blank status counts as confirmed.

## Try it

Open `index.html` in a browser and press **Try sample data**. Without Firebase, data is saved only in that browser.

## Set up sync between desktop and iPhone

### 1. Firebase (free plan is enough)
1. Go to <https://console.firebase.google.com>, **Add project** (Google Analytics not needed).
2. **Build → Authentication → Get started → Sign-in method → Google → Enable**.
3. **Build → Firestore Database → Create database** (production mode, a nearby region such as `asia-southeast1`).
4. In Firestore **Rules**, replace the text with the contents of `firestore.rules` and **Publish**. This lets each signed-in person read and write only their own data.
5. **Project settings (gear) → Your apps → Web (`</>`)**, register an app, and copy the `firebaseConfig` object.

### 2. Connect the app
Open `config.js` and replace `window.RMPV_FIREBASE = null;` with your config, for example:

```js
window.RMPV_FIREBASE = {
  apiKey: "AIza...",
  authDomain: "your-project.firebaseapp.com",
  projectId: "your-project",
  storageBucket: "your-project.appspot.com",
  messagingSenderId: "1234567890",
  appId: "1:1234567890:web:abcdef"
};
```

The Firebase web config is not a password; it only identifies the project. Your data is protected by Google sign-in and the Firestore rules.

### 3. Host on GitHub Pages
1. Create a GitHub repository and upload all the files in this folder (`index.html`, `app.js`, `engine.js`, `storage.js`, `sample.js`, `config.js`).
2. **Settings → Pages → Deploy from a branch → `main` / `(root)` → Save**.
3. In Firebase, **Authentication → Settings → Authorized domains → Add domain** → `<your-github-username>.github.io`.
4. Open `https://<your-github-username>.github.io/<repository>/` and sign in with Google.

### 4. iPhone
Open the site in Safari, sign in, then **Share → Add to Home Screen**. It opens like an app.

## Files

| File | What it does |
|---|---|
| `index.html` | Page layout and styles |
| `app.js` | Uploads, dashboard, history, Excel export |
| `engine.js` | The calculation (no UI), tested by `test/engine.test.js` |
| `storage.js` | Saves to Firebase when configured, otherwise to this browser |
| `sample.js` | Made-up sample data and template rows |
| `config.js` | Your Firebase connection |
| `firestore.rules` | Firestore security rules to paste into Firebase |

Run the calculation tests with `node test/engine.test.js`.

## Limits of this first version
- One Firestore document per month holds that month's plan, POs and stock. That is fine for a few thousand lines a month; if your exports get much larger, we will split it.
- If you change an earlier month, the following month picks up the new carry-over the next time you open it.
- Volume (quantity) variance is not calculated; only the over-buy report.
