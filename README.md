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
- Replace the sample products, prices, warranty and returns text with your real ones.

## Your data
Everything is in `data/db.json`. Copy it to back up. Delete it to reset to the sample store
(this also resets the password).
