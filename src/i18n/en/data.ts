// Collected data: the table of rows and its downloads (an automation's Data
// tab, a General conversation's table), and the "i" note beside Collect data.
// Conventions: see common.ts.
export const data = {
  // The "i" beside Collect data: one note for Compose, one for General and
  // the side panel.
  'data.info.automation': 'Turn this on if the automation should save what it finds into a table, such as posts, listings or prices. The first run learns the page and asks you to confirm the columns. Later runs reuse what it learned instead of asking the model each time. The data stays on this device and can be exported to CSV or Excel.',
  'data.info.general': 'While this is on, what you ask for is saved into a table, such as posts, listings or prices. The agent finds the repeating items on the page and asks you to confirm the columns. The data stays on this device and can be exported to CSV or Excel.',

  // Above the table: "24 rows. 2 new in the last run, today 09:00."
  'data.rows_one': '{n} row.',
  'data.rows_other': '{n} rows.',
  'data.newLastRun_one': '{n} new in the last run, {when}.',
  'data.newLastRun_other': '{n} new in the last run, {when}.',
  // {when} inside that sentence, for today and yesterday; older dates show as "16 Dec 09:12".
  'data.todayAt': 'today {time}',
  'data.yesterdayAt': 'yesterday {time}',
  'data.show': 'Show',
  'data.allRows': 'All rows',
  'data.newRows': 'New in the last run',
  'data.csv': 'Download CSV',
  'data.excel': 'Download Excel',
  'data.zip': 'Images (ZIP)',
  'data.preparing': 'Preparing…',
  // The sheet's name inside the Excel file, and the word added to the ZIP's file name.
  'data.sheet': 'Data',
  'data.imagesFile': 'images',

  // The table.
  'data.empty': 'Nothing collected yet. The next run fills this table.',
  'data.collected': 'Collected',
  'data.new': 'new',
  'data.none': 'None',
  'data.video': 'Video',
  'data.image': 'Image',
  'data.openVideo': 'Open the video',
  'data.openImage': 'Open the image',
  'data.open': 'Open',
  'data.showing': 'Showing the newest {shown} of {total}. The downloads include every row.',

  // Under the table.
  'data.note': 'Images are small previews with a link to the original. Videos are kept as a still and a link. The data stays on this device.',
  'data.delete': 'Delete collected data',
  'data.confirmDelete_one': 'Delete the {n} collected row and its previews? The automation keeps its columns and collects again on its next run.',
  'data.confirmDelete_other': 'Delete all {n} collected rows and their previews? The automation keeps its columns and collects again on its next run.',
} as const;
