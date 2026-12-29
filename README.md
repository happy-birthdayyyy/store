# NEXORA store + owner panel

## Run it on your computer
1. Install Node.js (18 or newer) from https://nodejs.org
2. Windows: double-click `start-windows.bat`. Mac/Linux: run `./start-mac-linux.sh`
3. Store: http://localhost:3000   Owner panel: http://localhost:4000
4. Owner password: `target142`

No `npm install` is needed.

## Put it online
Upload this folder to a Node host (Render, Railway, a VPS). Start command: `node server.js`.
When the host sets `PORT`, both sites run on it: store at `/`, owner panel at `/owner/`.

Before going live:
- Change the password (Owner panel > Settings). `target142` is short and easy to guess.
- Use HTTPS (hosts like Render do this for you).
- Give the `data/` folder persistent storage (`DATA_DIR` setting), or orders are lost on redeploy.
- Payments are by UPI QR. The customer enters the transaction ID; you check your payment app,
  then Approve or Reject in the owner panel. Change the QR under Settings.
- Add your products and banners, and check the prices, warranty and returns text with your real ones.

## Your data
Everything is in `data/db.json`. Copy it to back up. Delete it to reset to an empty store
(this also resets the password).

## Owner panel extras
- Products > Import CSV (get the column layout from "CSV template"). Up to 500 rows; a matching name updates that product.
- Up to 6 photos per product. The first is the main one.
- Banners tab: top slider, middle-of-page offers and the strip at the very top.
- Uploaded photos are saved in `data/uploads`. Back up the whole `data` folder.

## Backup
Owner panel > Products > Download backup saves products with photos, banners and settings.
After a reset, use Restore backup. Orders and the owner password are not included.
- Backup tab: download products (with photos) and orders, and restore them on a new or restarted server.
  Anything changed or ordered after your last download is not in the file.
- Full backup: one file with products and photos, orders, banners, settings and QR. The owner password is not included.

## Tracking and reviews
- Orders > Update tracking: move the stage (Packed, Shipped, Out for delivery, Delivered), add the current location,
  date and time, expected delivery date, courier and tracking number.
- Settings > Usual delivery time sets the estimate shown to shoppers.
- Customers can review only products from their delivered orders. Hide or delete reviews in the Reviews tab.
- All of this is included in backups.

## Billing (TARGET bills)

Open `/owner/bills.html` (locally `http://localhost:4000/bills.html`), or "Billing" in the owner panel.

1. First time: create the billing account. To bring old billing data, use Settings → Backup → download in the old app, then restore it here.
2. Sign in to the owner panel in the same browser. The button at the bottom right should say "Store orders: connected".
3. Keep the billing page open. Each new order is saved in Bill History, downloaded as PDF and printed.

For printing without the print box, edit the address in `start-billing-windows.bat` if needed, set your printer as the Windows default, and start billing with that file.
It uses its own Chrome profile: sign in to the owner panel and create or restore the billing data inside that window.

Bills are stored in that browser, not on the server. The store's full backup does not include them; use TARGET bills' own backup.
