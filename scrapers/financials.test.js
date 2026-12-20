import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import { parseReport, pickAttachments, rowsFromList, shouldSkipZip } from './financials.js';

const fixture = (name) => fs.readFile(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

test('parseReport reads scaled figures of the current period', async () => {
  const report = parseReport([{ name: 'a.html', text: await fixture('financials-report.html') }]);

  assert.equal(report.periodEnd, '2025-12-31');
  assert.equal(report.currency, 'IDR');
  assert.equal(report.revenue, '98912652000000');
  assert.equal(report.netProfit, '57537287000000');
  assert.equal(report.totalAssets, '1586828536000000');
  assert.equal(report.totalLiabilities, '1294508286000000');
  assert.equal(report.totalEquity, '281687555000000');
  assert.equal(report.eps, '467');
});

test('parseReport rescales EPS emitted with scale="0" in scaled millions/billions statements', () => {
  const tlkmHtml = `
    <ix:nonFraction name="idx-dei:CurrentPeriodEndDate" contextRef="CurrentYearInstant">December 31, 2025</ix:nonFraction>
    <ix:nonFraction name="idx-dei:DescriptionOfPresentationCurrency" contextRef="CurrentYearInstant">Rupiah / IDR</ix:nonFraction>
    <ix:nonFraction name="idx-cor:Assets" contextRef="CurrentYearInstant" unitRef="IDR" scale="9">287,759</ix:nonFraction>
    <ix:nonFraction name="idx-cor:SalesAndRevenue" contextRef="CurrentYearDuration" unitRef="IDR" scale="9">146,742</ix:nonFraction>
    <ix:nonFraction name="idx-cor:BasicEarningsLossPerShareFromContinuingOperations" contextRef="CurrentYearDuration" unitRef="IDRPerShares" xsi:nil="true"> </ix:nonFraction>
    <ix:nonFraction name="idx-cor:BasicEarningsLossPerShareFromContinuingOperations" contextRef="CurrentYearDuration" unitRef="IDRPerShares" scale="0">0.00000017983</ix:nonFraction>
  `;
  const tlkm = parseReport([{ name: 'a.html', text: tlkmHtml }]);

  assert.equal(tlkm.revenue, '146742000000000');
  assert.equal(tlkm.totalAssets, '287759000000000');
  assert.equal(tlkm.eps, '179.83');

  const bbriHtml = `
    <ix:nonFraction name="idx-cor:Assets" contextRef="CurrentYearInstant" unitRef="IDR" scale="6">2,123,446,818</ix:nonFraction>
    <ix:nonFraction name="idx-cor:BasicEarningsLossPerShareFromContinuingOperations" contextRef="CurrentYearDuration" unitRef="IDRPerShares" scale="0">0.000271</ix:nonFraction>
  `;
  const bbri = parseReport([{ name: 'b.html', text: bbriHtml }]);

  assert.equal(bbri.eps, '271');
});

test('shouldSkipZip skips rows with the same year, period, published date, and stored assets', () => {
  const stored = [
    ['2025-12-31', 'FY', 'IDR', '100', '50', '500', '200', '300', '10', '2026-01-27', 'https://example.test/a.zip'],
    ['2025-09-30', 'Q3', 'IDR', '', '', '', '', '', '', '2025-10-20', 'https://example.test/b.pdf'],
  ];

  assert.equal(shouldSkipZip(stored, 2025, 'FY', '2026-01-27'), true);
  assert.equal(shouldSkipZip(stored, 2025, 'FY', '2026-02-01'), false);
  assert.equal(shouldSkipZip(stored, 2025, 'Q3', '2025-10-20'), false);
});

test('pickAttachments finds the XBRL zip and a document', async () => {
  const list = JSON.parse(await fixture('financials-list-bbca.json'));
  const { zip, document } = pickAttachments(list.Results[0]);

  assert.equal(zip.File_Name, 'inlineXBRL.zip');
  assert.equal(document.File_Type, '.pdf');
});

test('rowsFromList keeps a row with empty figures when the zip cannot be read', async () => {
  const list = JSON.parse(await fixture('financials-list-bbca.json'));
  const rows = await rowsFromList(list, '2025', 'FY', async () => {
    throw new Error('blocked');
  });

  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].slice(0, 9), ['2025-12-31', 'FY', '', '', '', '', '', '', '']);
  assert.equal(rows[0][9], '2026-01-27');
  assert.match(rows[0][10], /^https:\/\/www\.idx\.id\/Portals\//);
});
