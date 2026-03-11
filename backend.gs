
/**
 * GOOGLE APPS SCRIPT BACKEND (V2 - Dinamic Sheet Naming)
 */

const SPREADSHEET_ID = SpreadsheetApp.getActiveSpreadsheet().getId();

function doGet(e) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const requestedPeriod = e.parameter.period || "";
  
  let sheet;
  if (requestedPeriod) {
    // Cari sheet berdasarkan periode
    sheet = ss.getSheetByName(requestedPeriod.substring(0, 31));
    // Jika periode spesifik diminta tapi sheet tidak ada, kembalikan records kosong
    if (!sheet) {
      return ContentService.createTextOutput(JSON.stringify({ 
        storeName: "", 
        period: requestedPeriod, 
        records: [] 
      })).setMimeType(ContentService.MimeType.JSON);
    }
  } else {
    // Jika tidak ada parameter period, ambil sheet pertama
    sheet = ss.getSheets()[0];
  }

  const data = sheet.getDataRange().getValues();
  
  // Jika sheet kosong atau hanya ada header metadata
  if (data.length < 2) {
    return ContentService.createTextOutput(JSON.stringify({ records: [] }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  const metadata = {
    storeName: data[0][0] || "",
    period: data[0][1] || ""
  };

  const records = [];
  // Baris 1: Metadata, Baris 2: Header Tabel, Baris 3+: Data
  for (let i = 2; i < data.length; i++) {
    const row = data[i];
    if (!row[0] && !row[1] && !row[16]) continue; // Skip baris kosong

    records.push({
      id: row[16] || Math.random().toString(36).substr(2, 9),
      brand: row[0] || "",
      target: parseFloat(row[1]) || 0,
      sales: {
        kamis: { shift1: parseFloat(row[2]) || 0, shift2: parseFloat(row[3]) || 0 },
        jumat: { shift1: parseFloat(row[4]) || 0, shift2: parseFloat(row[5]) || 0 },
        sabtu: { shift1: parseFloat(row[6]) || 0, shift2: parseFloat(row[7]) || 0 },
        minggu: { shift1: parseFloat(row[8]) || 0, shift2: parseFloat(row[9]) || 0 },
        senin: { shift1: parseFloat(row[10]) || 0, shift2: parseFloat(row[11]) || 0 },
        selasa: { shift1: parseFloat(row[12]) || 0, shift2: parseFloat(row[13]) || 0 },
        rabu: { shift1: parseFloat(row[14]) || 0, shift2: parseFloat(row[15]) || 0 }
      }
    });
  }

  return ContentService.createTextOutput(JSON.stringify({ ...metadata, records }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  const payload = JSON.parse(e.postData.contents);
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  
  // Tentukan nama sheet berdasarkan periode (max 31 char untuk Google Sheets)
  let rawSheetName = payload.period || "General";
  const sheetName = rawSheetName.toString().substring(0, 31);
  
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  
  // Bersihkan data lama di sheet tersebut
  sheet.clear();
  
  // 1. Simpan Metadata (Baris 1)
  sheet.getRange(1, 1).setValue(payload.storeName);
  sheet.getRange(1, 2).setValue(payload.period);
  
  // 2. Simpan Header (Baris 2)
  const headers = [
    "Brand", "Target AKM", 
    "Kamis S1", "Kamis S2", 
    "Jumat S1", "Jumat S2", 
    "Sabtu S1", "Sabtu S2", 
    "Minggu S1", "Minggu S2", 
    "Senin S1", "Senin S2", 
    "Selasa S1", "Selasa S2", 
    "Rabu S1", "Rabu S2",
    "InternalID"
  ];
  sheet.appendRow(headers);
  
  // 3. Simpan Data Records (Mulai Baris 3)
  if (payload.records && payload.records.length > 0) {
    const rowsToAppend = payload.records.map(rec => [
      rec.brand,
      rec.target,
      rec.sales.kamis.shift1, rec.sales.kamis.shift2,
      rec.sales.jumat.shift1, rec.sales.jumat.shift2,
      rec.sales.sabtu.shift1, rec.sales.sabtu.shift2,
      rec.sales.minggu.shift1, rec.sales.minggu.shift2,
      rec.sales.senin.shift1, rec.sales.senin.shift2,
      rec.sales.selasa.shift1, rec.sales.selasa.shift2,
      rec.sales.rabu.shift1, rec.sales.rabu.shift2,
      rec.id
    ]);
    
    sheet.getRange(3, 1, rowsToAppend.length, headers.length).setValues(rowsToAppend);
  }
  
  // Styling
  sheet.getRange(2, 1, 1, headers.length)
    .setBackground("#008080")
    .setFontColor("#FFFFFF")
    .setFontWeight("bold");
    
  sheet.setFrozenRows(2);
  sheet.setFrozenColumns(1);
  
  return ContentService.createTextOutput("Success").setMimeType(ContentService.MimeType.TEXT);
}
