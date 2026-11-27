/**
 * Tower Gambler — réception des statistiques de playtest.
 *
 * À coller dans Google Sheets : Extensions > Apps Script, remplacer tout le contenu
 * de Code.gs par ce fichier, enregistrer, puis Déployer > Nouveau déploiement >
 * type « Application Web », exécuter en tant que « Moi », accès « Tout le monde ».
 * Copier l'URL de l'application Web (elle finit par /exec) et la donner à Claude.
 *
 * Chaque partie terminée ajoute une ligne dans l'onglet « Parties ». Les colonnes sont
 * créées automatiquement à partir des données reçues.
 */
const SHEET_NAME = 'Parties';
const MAX_ROWS_PER_REQUEST = 50;

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const data = JSON.parse(e.postData.contents);
    const rows = Array.isArray(data.rows) ? data.rows.slice(0, MAX_ROWS_PER_REQUEST) : [];
    if (rows.length === 0) return ContentService.createTextOutput('empty');

    const book = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = book.getSheetByName(SHEET_NAME) || book.insertSheet(SHEET_NAME);

    // Header: existing columns, plus any new key received.
    let header =
      sheet.getLastColumn() > 0
        ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String)
        : [];
    rows.forEach(function (row) {
      Object.keys(row).forEach(function (key) {
        if (header.indexOf(key) === -1) header.push(key);
      });
    });
    sheet.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
    sheet.setFrozenRows(1);

    const values = rows.map(function (row) {
      return header.map(function (key) {
        const v = row[key];
        return v === undefined || v === null ? '' : v;
      });
    });
    sheet.getRange(sheet.getLastRow() + 1, 1, values.length, header.length).setValues(values);
    return ContentService.createTextOutput('ok');
  } finally {
    lock.releaseLock();
  }
}

/** Ouvrir l'URL /exec dans un navigateur affiche ce message : le déploiement marche. */
function doGet() {
  return ContentService.createTextOutput('Tower Gambler : réception des statistiques active.');
}
