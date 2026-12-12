# Privacy Policy for Shopee Thống Kê Chi Tiêu

**Last updated: December 12, 2026**

## Overview
This extension is an unofficial tool not affiliated with, endorsed by, or sponsored by Shopee. It helps users view their own spending statistics on Shopee.vn.

## Data Collection
This extension **does not collect, store, or transmit any personal data** to external servers.

## Data Processing
- All order statistics are processed **locally** on your device
- Data is only read from Shopee.vn when you explicitly click "Bắt Đầu Thống Kê" or "Xuất Excel"
- Statistics are stored locally using Chrome's storage API for persistence
- **Excel export**: when you click "Xuất Excel", the extension also reads each order's ID, shop name,
  product names and variants, and builds an Excel file **on your device** inside the Shopee tab, which
  your browser downloads. These details go only into that file: they are not stored by the extension
  and are never sent anywhere
- No data is shared with the extension developer or any third parties

## Permissions Used
- **activeTab**: To inject scripts into Shopee.vn tabs only when you click the extension
- **scripting**: To run statistics collection on Shopee pages
- **storage**: To save statistics locally for offline viewing
- **host_permissions (shopee.vn)**: To access your order data from the Shopee API on your behalf

## Data Storage
- Statistics are stored **only in your browser** using `chrome.storage.local`
- No data is sent to any external or third-party servers
- You can clear all data by clicking "Bắt Đầu Lại" in the extension or by uninstalling it

## Third-Party Services
This extension does not use any third-party services, analytics, or tracking tools.

## User Data Handling
- **Data collected**: Order history data (order totals, item prices and counts, delivery dates) from
  your Shopee account; for the Excel export only, also order IDs, shop names, product names and variants
- **How it's used**: To calculate and display spending statistics locally, and to build the Excel file
  you asked for on your device
- **Data retention**: Statistics stored locally until you reset or uninstall the extension; export
  details are not retained (only the downloaded file, which you control, contains them)
- **Data sharing**: None - no data leaves your browser

## Contact
For questions or concerns, please open an issue on GitHub:
https://github.com/dinhplus/shopee-stats-extension

## Changes to This Policy
We may update this privacy policy from time to time. Updates will be posted on this page with an updated date.
