@echo off
rem Opens billing in Chrome so bills print without asking. Print goes to the default Windows printer.
rem For your live website, keep the address below. For the local server use http://localhost:4000/bills.html
set URL=https://nexora-8yhe.onrender.com/owner/bills.html
start "" chrome --kiosk-printing --user-data-dir="%LOCALAPPDATA%\TargetBillsChrome" "%URL%"
