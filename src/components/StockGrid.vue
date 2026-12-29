<script setup>
import { computed, onMounted, onUnmounted, reactive, ref, shallowRef, watchEffect } from 'vue';
import { getCoreRowModel, getPaginationRowModel, getSortedRowModel, useVueTable } from '@tanstack/vue-table';
import { PopoverRoot, PopoverTrigger, PopoverContent, PopoverPortal } from 'reka-ui';
import {
  cellText,
  changeClass,
  createStockSearch,
  filterRows,
  knownFirst,
  rowsToCsv,
  summarizeRows,
} from '../lib/explorer.js';
import { MAX_COMPARE_ITEMS } from '../lib/compare.js';
import { formatNumber, tightenSeparators } from '../lib/format.js';
import { icon } from '../lib/icons.js';
import { SECTORS, sectorLook } from '../lib/sectors.js';
import { openRow, useGrid } from '../lib/use-grid.js';
import CompareBar from './CompareBar.vue';
import GridIntro from './GridIntro.vue';
import GridPager from './GridPager.vue';
import SegFilter from './SegFilter.vue';
import SortButton from './SortButton.vue';
import SortPicker from './SortPicker.vue';
import Sparkline from './Sparkline.vue';
import StatStrip from './StatStrip.vue';
import StockCell from './StockCell.vue';
import StockCombo from './StockCombo.vue';

const { stocks, labels } = defineProps({ stocks: Array, labels: Object });
const defaults = { q: '', stock: '', sector: 'all', board: 'all', status: 'active' };
const filters = reactive({ ...defaults });
// On a slow phone, a reader can type before Vue starts, which then empties the box.
const typed = import.meta.env.SSR ? '' : (document.querySelector('#q')?.value ?? '');
const mounted = ref(false);

const choices = {
  sector: knownFirst(
    SECTORS.map((sector) => sector.name),
    stocks.map((stock) => stock.sector),
  ),
  board: knownFirst(
    ['Utama', 'Pengembangan', 'Akselerasi', 'Pemantauan Khusus'],
    stocks.map((stock) => stock.board),
  ),
  status: Object.keys(labels.statusLabels),
};
const BOARDS = [{ value: 'all', label: labels.allBoards }, ...choices.board.map((value) => ({ value, label: value }))];
const STATUSES = [
  ...choices.status.map((value) => ({ value, label: labels.statusLabels[value] })),
  { value: 'all', label: labels.all },
];

const STORAGE_KEY = 'explorer-columns';
const columns = labels.columns.map(([id, header, kind]) => ({
  id,
  header,
  meta: { kind },
  accessorFn: (stock) => stock[id] ?? undefined,
  enableSorting: kind !== 'chart',
  sortingFn: kind === 'text' ? 'text' : 'basic',
  sortDescFirst: kind !== 'text',
  sortUndefined: 'last',
}));

// The first HTML has every column that can show by itself; until the page knows its width, the styles hide the ones that
// do not fit.
const width = ref(Infinity);
// Only the columns that the reader switched on or off, so that the others keep following the width.
const ownColumns = ref({});
// A phone shows cards instead of columns, so there the width does not matter.
const fitsScreen = (from) => from === true || (from !== false && (width.value < 720 || width.value >= from));
// The first column shows the name too, so the name has no column of its own; it is there to sort by.
const columnVisibility = computed(() =>
  Object.fromEntries(
    labels.columns.map(([id, , , from]) => [
      id,
      id === 'code' || (id !== 'name' && (ownColumns.value[id] ?? fitsScreen(from))),
    ]),
  ),
);
const widthClasses = Object.fromEntries(
  labels.columns.filter(([, , , from]) => Number.isFinite(from)).map(([id, , , from]) => [id, `from-${from}`]),
);

const search = createStockSearch(stocks);
const results = computed(() => search(filters.q));
const suggestions = computed(() => filterRows(results.value, filters));
const isPicked = (stock) => !filters.stock || stock.code === filters.stock;
const filtered = computed(() => suggestions.value.filter(isPicked));
const table = useVueTable({
  get data() {
    return filtered.value;
  },
  columns,
  getRowId: (stock) => stock.code,
  initialState: { pagination: { pageIndex: 0, pageSize: 50 } },
  state: {
    get columnVisibility() {
      return columnVisibility.value;
    },
  },
  enableMultiSort: false,
  getCoreRowModel: getCoreRowModel(),
  getSortedRowModel: getSortedRowModel(),
  getPaginationRowModel: getPaginationRowModel(),
});

const visible = computed(() => table.getVisibleLeafColumns());
const cells = computed(() =>
  visible.value.map((column) => ({
    id: column.id,
    kind: column.columnDef.meta.kind,
    classes: columnClasses(column),
    isChange: ['change', 'return'].includes(column.columnDef.meta.kind),
  })),
);
const sortOptions = [
  { id: '', label: labels.sortDefault },
  ...columns.filter((col) => col.enableSorting).map((col) => ({ id: col.id, label: col.header })),
];
const sectors = computed(() => {
  const rows = filterRows(results.value, { ...filters, sector: 'all' }).filter(isPicked);
  const all = { name: 'all', icon: 'table-2' };

  return [all, ...choices.sector.map((name) => ({ ...sectorLook(name), name }))].map((sector) => {
    const isAll = sector === all;
    const { count, returnCount, median } = summarizeRows(
      isAll ? rows : rows.filter((row) => row.sector === sector.name),
    );
    const name = isAll ? labels.allSectors : sector.name;

    return {
      ...sector,
      key: sector.name,
      name: sector.shortName ?? name,
      title: name,
      count: formatNumber(count, labels.locale),
      figure: cellText(median, 'return', labels.locale),
      figureClass: changeClass(median),
      figureNote: labels.sectorMedian,
      figureTitle: labels.sectorMedianTitle.replace('{count}', formatNumber(returnCount, labels.locale)),
    };
  });
});
const countLabel = computed(() =>
  filtered.value.length === 1
    ? labels.rowsShownOne
    : labels.rowsShown.replace('{count}', formatNumber(filtered.value.length, labels.locale)),
);
const root = ref(null);
const { showTop } = useGrid(root, () => [{ ...filters }, table.getState().sorting]);
const rows = computed(() => table.getRowModel().rows);
const trends = shallowRef(null);
const period = ref('3m');
const selectedCodes = ref(new Set());
const compareHref = computed(() => `${labels.compareHref}?items=${[...selectedCodes.value].join(',')}`);
const columnIdsByGroup = {
  company: ['sub_sector', 'status', 'sector', 'board', 'last_date'],
  market: ['close', 'trend', 'change', 'volume', 'value', 'market_value', 'return_1y'],
  fundamentals: ['pe_ratio', 'pb_ratio', 'roe', 'eps_ttm'],
};
const columnGroups = Object.entries(columnIdsByGroup).map(([id, ids]) => ({
  id,
  label: labels.columnGroups[id],
  columns: table.getAllLeafColumns().filter((column) => ids.includes(column.id)),
}));

let isLoadingTrends = false;

// The cards of a phone show the trend too, so it loads even when its column is hidden.
async function loadTrends() {
  if (trends.value || isLoadingTrends) {
    return;
  }

  isLoadingTrends = true;

  try {
    const response = await fetch('/sparklines.json');
    if (response.ok) {
      trends.value = await response.json();
    }
  } catch {
    // Offline users can still browse the embedded stock summaries.
  }

  isLoadingTrends = false;
}

function toggleColumn(column) {
  ownColumns.value = { ...ownColumns.value, [column.id]: !column.getIsVisible() };

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ownColumns.value));
  } catch {
    // Keep the choice in memory when storage is disabled.
  }

  // Another try after a failed request.
  loadTrends();
}

function readOwnColumns() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));

    // Until December 2026 this was the list of every column that showed, which also held the ones nobody chose.
    if (saved && !Array.isArray(saved)) {
      ownColumns.value = saved;
    }
  } catch {
    // Storage may be disabled.
  }
}

function followWidth() {
  width.value = innerWidth;
}

function restoreUrl() {
  const params = new URLSearchParams(location.search);

  filters.q = typed || (params.get('q') ?? '');

  if (!filters.q && stocks.some((stock) => stock.code === params.get('stock'))) {
    filters.stock = params.get('stock');
  }

  for (const [key, values] of Object.entries(choices)) {
    if (values.includes(params.get(key)) || params.get(key) === 'all') {
      filters[key] = params.get(key);
    }
  }

  if (columns.some((column) => column.enableSorting && column.id === params.get('sort'))) {
    table.setSorting([{ id: params.get('sort'), desc: params.get('dir') === 'desc' }]);
  }

  if (params.get('period') === '1y') {
    period.value = '1y';
  }
}

function saveUrl() {
  const url = new URL(location.href);
  const [sort] = table.getState().sorting;
  const values = {
    ...Object.fromEntries(Object.entries(filters).map(([key, value]) => [key, value === defaults[key] ? '' : value])),
    sort: sort?.id,
    dir: sort && (sort.desc ? 'desc' : 'asc'),
    period: period.value === '1y' ? '1y' : '',
  };

  for (const [key, value] of Object.entries(values)) {
    if (value) {
      url.searchParams.set(key, value);
    } else {
      url.searchParams.delete(key);
    }
  }

  history.replaceState(history.state, '', url);
}

onMounted(() => {
  restoreUrl();
  readOwnColumns();
  followWidth();
  mounted.value = true;
  window.addEventListener('resize', followWidth);
  watchEffect(saveUrl);
  loadTrends();
});
onUnmounted(() => {
  window.removeEventListener('resize', followWidth);
});

function exportCsv() {
  const keys = visible.value
    .map((col) => col.id)
    .filter((key) => !['code', 'trend'].includes(key))
    .flatMap((key) => (key === 'eps_ttm' ? [key, 'eps_currency'] : [key]));
  const stocks = table.getPrePaginationRowModel().rows.map((row) => row.original);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([rowsToCsv(stocks, ['code', 'name', ...keys])], { type: 'text/csv' }));
  link.download = 'stocks.csv';
  link.click();
  // Safari reads the file only after its own question to the reader.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

function toggleCompare(code) {
  const next = new Set(selectedCodes.value);

  if (next.has(code)) {
    next.delete(code);
  } else if (next.size < MAX_COMPARE_ITEMS) {
    next.add(code);
  }

  selectedCodes.value = next;
}

function clearCompare() {
  selectedCodes.value = new Set();
}

// A link can sort by a column that does not show; then the select of the phone tells which one it is.
const isSortHidden = computed(() => {
  const [sort] = table.getState().sorting;

  return Boolean(sort) && !visible.value.some((column) => ariaSort(column));
});

// The first column sorts by its code and by its name.
function ariaSort(column) {
  const [sort] = table.getState().sorting;
  const ids = column.id === 'code' ? ['code', 'name'] : [column.id];

  return ids.includes(sort?.id) ? (sort.desc ? 'descending' : 'ascending') : undefined;
}

function columnClasses(column) {
  const { kind } = column.columnDef.meta;

  return [
    !mounted.value && widthClasses[column.id],
    {
      'c-main': column.id === 'code',
      num: !['text', 'chart'].includes(kind),
      'is-sorted': Boolean(ariaSort(column)),
    },
  ];
}

const isCompareDisabled = (code) => !selectedCodes.value.has(code) && selectedCodes.value.size >= MAX_COMPARE_ITEMS;
</script>

<template>
  <section ref="root" class="grid-explorer" :aria-label="labels.search">
    <GridIntro :facts="labels.facts" :download-href="labels.downloadHref" :download-label="labels.downloadAll">
      <StockCombo
        has-shortcut
        v-model:query="filters.q"
        v-model:stock="filters.stock"
        :stocks="suggestions"
        :labels="labels"
      />
    </GridIntro>
    <StatStrip v-model="filters.sector" :items="sectors" :label="labels.sector" />
    <div class="grid-body">
      <div class="toolbar">
        <span id="count" class="result-count" aria-live="polite">{{ countLabel }}</span>
        <SegFilter v-model="filters.board" :options="BOARDS" :label="labels.board" />
        <SegFilter v-model="filters.status" :options="STATUSES" :label="labels.status" />
        <SortPicker :class="{ 'is-needed': isSortHidden }" :table="table" :options="sortOptions" :labels="labels" />
        <div class="toolbar-actions">
          <PopoverRoot>
            <PopoverTrigger id="columns-btn" class="btn btn-columns"
              ><span v-html="icon('columns-3', { size: 14 })"></span>{{ labels.chooseColumns }}</PopoverTrigger
            >
            <PopoverPortal>
              <PopoverContent
                class="columns-pop"
                align="end"
                :side-offset="6"
                :collision-padding="10"
                :aria-label="labels.chooseColumns"
              >
                <div class="columns-grid">
                  <section v-for="group in columnGroups" :key="group.id" class="column-group">
                    <h3>{{ group.label }}</h3>
                    <label v-for="column in group.columns" :key="column.id" class="flex items-center gap-2">
                      <input type="checkbox" :checked="column.getIsVisible()" @change="toggleColumn(column)" />
                      {{ column.columnDef.header }}
                    </label>
                  </section>
                </div>
              </PopoverContent>
            </PopoverPortal>
          </PopoverRoot>
          <button
            class="btn"
            id="export"
            data-pagepulse-click="Download data"
            :title="labels.csvTitle"
            :aria-label="labels.csvTitle"
            :disabled="!filtered.length"
            @click="exportCsv"
          >
            <span v-html="icon('download', { size: 14 })"></span><span class="btn-label">CSV</span>
          </button>
        </div>
      </div>

      <div class="table-scroll">
        <table class="tbl" id="table">
          <thead>
            <tr>
              <th class="c-compare" scope="col">
                <span class="visually-hidden">{{ labels.compareHeader }}</span>
              </th>
              <th
                v-for="col in visible"
                :key="col.id"
                scope="col"
                :class="columnClasses(col)"
                :aria-sort="ariaSort(col)"
              >
                <div v-if="col.id === 'trend'" class="flex items-center gap-1" role="group" :aria-label="labels.range">
                  <button
                    v-for="(label, key) in labels.periods"
                    :key="key"
                    class="range"
                    :aria-pressed="period === key"
                    @click="period = key"
                  >
                    {{ label }}
                  </button>
                </div>
                <div v-else-if="col.id === 'code'" class="sort-pair-group">
                  <SortButton v-for="id in ['code', 'name']" :key="id" :column="table.getColumn(id)">{{
                    table.getColumn(id).columnDef.header
                  }}</SortButton>
                </div>
                <SortButton v-else :column="col">{{ col.columnDef.header }}</SortButton>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="{ original: stock } in rows"
              :key="stock.code"
              :data-href="labels.hrefBase + stock.code + '/'"
              @click="openRow($event, labels.hrefBase + stock.code + '/')"
            >
              <td class="c-compare">
                <label class="compare-hit">
                  <input
                    class="compare-checkbox"
                    type="checkbox"
                    :checked="selectedCodes.has(stock.code)"
                    :disabled="isCompareDisabled(stock.code)"
                    :aria-label="labels.selectStock.replace('{code}', stock.code)"
                    @change="toggleCompare(stock.code)"
                  />
                </label>
              </td>
              <td
                v-for="{ id, kind, classes, isChange } in cells"
                :key="id"
                :class="[classes, isChange && changeClass(stock[id])]"
              >
                <StockCell v-if="id === 'code'" :stock="stock" :trend="trends?.[stock.code]?.['1y']" :labels="labels" />
                <Sparkline
                  v-else-if="id === 'trend'"
                  :series="trends?.[stock.code]?.[period]"
                  :label="stock.code + ' · ' + labels.periods[period]"
                />
                <template v-else-if="id === 'status'">{{ labels.statusLabels[stock.status] ?? stock.status }}</template>
                <span v-else-if="kind === 'text'" class="cell-text" :title="stock[id]">{{
                  cellText(stock[id], kind, labels.locale)
                }}</span>
                <span
                  v-else
                  v-html="tightenSeparators(cellText(stock[id], kind, labels.locale, stock.eps_currency))"
                ></span>
              </td>
            </tr>
            <tr v-if="!rows.length">
              <td :colspan="visible.length + 1" class="empty">
                {{ labels.empty }}
                <button class="btn" @click="Object.assign(filters, defaults)">{{ labels.reset }}</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    <CompareBar
      :count="selectedCodes.size"
      :href="compareHref"
      :label="labels.compareSelected"
      :clear-label="labels.clearSelection"
      :status="labels.selectionCount.replace('{count}', selectedCodes.size)"
      data-pagepulse-click="Compare stocks"
      @clear="clearCompare"
    />
    <GridPager :table="table" :count="countLabel" :labels="labels" @turn="showTop" />
  </section>
</template>

<style scoped>
.is-needed {
  display: flex;
}
/* Only for the first HTML; later the script knows the width. The widths are the ones of the home page. */
@media (max-width: 839px) {
  .from-840 {
    display: none;
  }
}
@media (max-width: 1359px) {
  .from-1360 {
    display: none;
  }
}
.cell-text {
  display: block;
  max-width: clamp(8rem, 13vw, 14rem);
  overflow: hidden;
  text-overflow: ellipsis;
}
.tbl .range {
  height: 24px;
  padding: 0 var(--s-3);
  border: none;
  border-radius: var(--r-1);
  background: transparent;
  color: inherit;
  cursor: pointer;
  font: inherit;
}
.tbl .range:hover {
  color: var(--accent);
}
.tbl .range[aria-pressed='true'] {
  background: var(--surface);
  box-shadow: 0 0 0 1px var(--rule-strong);
  color: var(--accent);
}
</style>
