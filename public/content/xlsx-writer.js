// Tạo file Excel (.xlsx) không cần thư viện: một file ZIP "stored" (không nén) chứa
// các phần SpreadsheetML tối thiểu. Được inject vào MAIN world của tab Shopee trước
// content.js; cũng chạy nguyên trạng trong node:vm khi test (tests/xlsx-writer.test.mjs).
(function (root) {
  'use strict';

  // ---- CRC-32 (ZIP) ---------------------------------------------------------
  var CRC_TABLE = (function () {
    var table = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    var c = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  // ---- Helpers ----------------------------------------------------------------
  /** 0 → A, 25 → Z, 26 → AA */
  function tenCot(index0) {
    var s = '';
    var n = index0 + 1;
    while (n > 0) {
      var r = (n - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  /** Escape for XML text/attributes and drop characters XML 1.0 forbids (control chars, lone surrogates). */
  function xmlText(value) {
    var out = '';
    for (var ch of String(value)) {
      var cp = ch.codePointAt(0);
      var hopLe = cp === 0x9 || cp === 0xa || cp === 0xd ||
        (cp >= 0x20 && cp <= 0xd7ff) || (cp >= 0xe000 && cp <= 0xfffd) || (cp >= 0x10000 && cp <= 0x10ffff);
      if (!hopLe) continue;
      if (ch === '&') out += '&amp;';
      else if (ch === '<') out += '&lt;';
      else if (ch === '>') out += '&gt;';
      else if (ch === '"') out += '&quot;';
      else if (ch === "'") out += '&apos;';
      else out += ch;
    }
    return out;
  }

  /** Excel date serial (days since 1899-12-30) of an epoch-ms instant, shown in local time. */
  function excelSerial(ms, tzOffsetMinutes) {
    return (ms - tzOffsetMinutes * 60000) / 86400000 + 25569;
  }

  var encoder = new TextEncoder();

  // ---- ZIP (method 0 = stored) ----------------------------------------------
  var DOS_DATE_1980_01_01 = 0x21;

  function taoZip(files) {
    var parts = [];
    var central = [];
    var offset = 0;
    files.forEach(function (file) {
      var name = encoder.encode(file.name);
      var data = file.data;
      var crc = crc32(data);

      var local = new Uint8Array(30 + name.length);
      var dv = new DataView(local.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true); // version needed
      dv.setUint16(12, DOS_DATE_1980_01_01, true);
      dv.setUint32(14, crc, true);
      dv.setUint32(18, data.length, true);
      dv.setUint32(22, data.length, true);
      dv.setUint16(26, name.length, true);
      local.set(name, 30);

      var header = new Uint8Array(46 + name.length);
      dv = new DataView(header.buffer);
      dv.setUint32(0, 0x02014b50, true);
      dv.setUint16(4, 20, true); // version made by
      dv.setUint16(6, 20, true); // version needed
      dv.setUint16(14, DOS_DATE_1980_01_01, true);
      dv.setUint32(16, crc, true);
      dv.setUint32(20, data.length, true);
      dv.setUint32(24, data.length, true);
      dv.setUint16(28, name.length, true);
      dv.setUint32(42, offset, true);
      header.set(name, 46);

      parts.push(local, data);
      central.push(header);
      offset += local.length + data.length;
    });

    var centralSize = central.reduce(function (sum, h) { return sum + h.length; }, 0);
    var end = new Uint8Array(22);
    var dv = new DataView(end.buffer);
    dv.setUint32(0, 0x06054b50, true);
    dv.setUint16(8, files.length, true);
    dv.setUint16(10, files.length, true);
    dv.setUint32(12, centralSize, true);
    dv.setUint32(16, offset, true);

    var all = parts.concat(central, [end]);
    var out = new Uint8Array(offset + centralSize + end.length);
    var pos = 0;
    all.forEach(function (chunk) { out.set(chunk, pos); pos += chunk.length; });
    return out;
  }

  // ---- SpreadsheetML ----------------------------------------------------------
  var XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  var NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  var NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  var NS_PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';

  // cellXfs: 0 = default, 1 = bold header, 2 = date, 3 = #,##0
  var STYLE = { mac_dinh: 0, tieu_de: 1, ngay: 2, so: 3 };

  var CONTENT_TYPES = XML_HEAD +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '</Types>';

  var ROOT_RELS = XML_HEAD +
    '<Relationships xmlns="' + NS_PKG_REL + '">' +
    '<Relationship Id="rId1" Type="' + NS_REL + '/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  var WORKBOOK_RELS = XML_HEAD +
    '<Relationships xmlns="' + NS_PKG_REL + '">' +
    '<Relationship Id="rId1" Type="' + NS_REL + '/worksheet" Target="worksheets/sheet1.xml"/>' +
    '<Relationship Id="rId2" Type="' + NS_REL + '/styles" Target="styles.xml"/>' +
    '</Relationships>';

  var STYLES = XML_HEAD +
    '<styleSheet xmlns="' + NS_MAIN + '">' +
    '<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy hh:mm"/></numFmts>' +
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="4">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '</cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
    '</styleSheet>';

  function oChu(ref, text, style) {
    return '<c r="' + ref + '" t="inlineStr" s="' + style + '"><is><t xml:space="preserve">' + xmlText(text) + '</t></is></c>';
  }

  function oSo(ref, value, style) {
    return '<c r="' + ref + '" s="' + style + '"><v>' + value + '</v></c>';
  }

  function oDuLieu(ref, value, column, options) {
    if (value === null || value === undefined) return '';
    if (typeof value === 'string') return oChu(ref, value, STYLE.mac_dinh);
    if (typeof value !== 'number' || !isFinite(value)) return '';
    if (column.kieu === 'date') {
      var tz = typeof options.tzOffsetMinutes === 'number' ? options.tzOffsetMinutes : new Date(value).getTimezoneOffset();
      return oSo(ref, excelSerial(value, tz), STYLE.ngay);
    }
    if (column.kieu === 'money' || column.kieu === 'number') return oSo(ref, value, STYLE.so);
    return oSo(ref, value, STYLE.mac_dinh);
  }

  /**
   * @param {Array<{tieuDe: string, kieu: 'text'|'number'|'money'|'date', rong: number}>} columns
   * @param {Array<Array<string|number|null>>} rows  date cells are epoch ms; null = empty cell
   * @param {{tenSheet: string, tzOffsetMinutes?: number}} options
   * @returns {Uint8Array} the .xlsx file
   */
  function taoXlsx(columns, rows, options) {
    var lastCol = tenCot(columns.length - 1);
    var range = 'A1:' + lastCol + (rows.length + 1);

    var sheetRows = [];
    sheetRows.push('<row r="1">' + columns.map(function (col, i) {
      return oChu(tenCot(i) + '1', col.tieuDe, STYLE.tieu_de);
    }).join('') + '</row>');
    rows.forEach(function (row, r) {
      var rowNum = r + 2;
      var cells = '';
      for (var i = 0; i < columns.length; i++) cells += oDuLieu(tenCot(i) + rowNum, row[i], columns[i], options);
      sheetRows.push('<row r="' + rowNum + '">' + cells + '</row>');
    });

    var sheet = XML_HEAD +
      '<worksheet xmlns="' + NS_MAIN + '" xmlns:r="' + NS_REL + '">' +
      '<dimension ref="' + range + '"/>' +
      '<sheetViews><sheetView workbookViewId="0">' +
      '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
      '<selection pane="bottomLeft" activeCell="A2" sqref="A2"/>' +
      '</sheetView></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="15"/>' +
      '<cols>' + columns.map(function (col, i) {
        return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + col.rong + '" customWidth="1"/>';
      }).join('') + '</cols>' +
      '<sheetData>' + sheetRows.join('') + '</sheetData>' +
      '<autoFilter ref="' + range + '"/>' +
      '</worksheet>';

    var tenSheet = xmlText(options.tenSheet);
    var absRange = '$A$1:$' + lastCol + '$' + (rows.length + 1);
    var workbook = XML_HEAD +
      '<workbook xmlns="' + NS_MAIN + '" xmlns:r="' + NS_REL + '">' +
      '<sheets><sheet name="' + tenSheet + '" sheetId="1" r:id="rId1"/></sheets>' +
      '<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">' +
      xmlText("'" + String(options.tenSheet).replace(/'/g, "''") + "'!" + absRange) +
      '</definedName></definedNames>' +
      '</workbook>';

    return taoZip([
      { name: '[Content_Types].xml', data: encoder.encode(CONTENT_TYPES) },
      { name: '_rels/.rels', data: encoder.encode(ROOT_RELS) },
      { name: 'xl/workbook.xml', data: encoder.encode(workbook) },
      { name: 'xl/_rels/workbook.xml.rels', data: encoder.encode(WORKBOOK_RELS) },
      { name: 'xl/styles.xml', data: encoder.encode(STYLES) },
      { name: 'xl/worksheets/sheet1.xml', data: encoder.encode(sheet) },
    ]);
  }

  root.__shopeeStatsXlsx = {
    taoXlsx: taoXlsx,
    crc32: crc32,
    tenCot: tenCot,
    xmlText: xmlText,
    excelSerial: excelSerial,
  };
})(window);
