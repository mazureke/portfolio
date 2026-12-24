// "About these numbers" on backstage: sent only with the owner-only report, so a signed-out page doesn't carry it.
module.exports = [
  [
    "without bots",
    "Leaves out browsers that say they're automated, like crawlers, test scripts and AI agents browsing for someone. Since December 24, 2026, it also leaves out visits from data centres (rented servers) that never scroll, tap or type. Other visits with no scroll or tap still count, since some real people just read."
  ],
  [
    "periods",
    "Alberta Time. A period that ends today runs up to now (today's point is dashed until the day ends) and is compared with the period before it up to the same time of day: month to date with last month up to the same date, year to date with last year. Yesterday, last month and custom ranges that end before today are whole days. All time starts when counting began and has nothing to compare with. Visits are kept a year, so a custom range goes back a year at most."
  ],
  [
    "sources",
    "Where each visit came from. A dandydesign.ca/go/ link wins; otherwise the site or app they clicked from. When someone comes back with no new clue, the visit goes under the source they last came from (within 90 days), as \"came back later\". \"Older email or vault link\" means they used a link that opens the vault but has no tag, like the ones in letters sent before December 20, 2026. \"Unknown\" means the browser gave no clue: they typed your address, used a bookmark, or clicked in a message or an app that hides it, and Claude is one that usually does. It's split into people who came back, visits with no scroll or click (bots, or people who left at once), and the rest. Remembering sources and who came back began December 24, 2026."
  ],
  [
    "AI lookups",
    "How often an AI tool opened one of your pages to answer someone's question, by the name the tool gives. These aren't visits: the person saw the answer, not your site. If they then click through, that's a visit. It can't show answers the tool gave without opening your page, and your own Claude chats count when Claude opens your site. Tools collecting pages for training or search aren't counted."
  ],
  [
    "avg time",
    "Counts only while the tab is in front and someone scrolled, tapped or typed in the last 30 seconds."
  ],
  [
    "countries and devices",
    "Country comes from the visitor's internet connection, so a VPN can show the wrong one. Device comes from the browser."
  ],
  [
    "newsletter",
    "From Kit. Kit's days follow your Kit account's time zone. A letter's site visits count visits from its links that Kit tagged with the letter's subject."
  ]
];
