<script setup>
import { computed, reactive, ref, shallowRef, watch, watchEffect } from 'vue';
import { getCoreRowModel, getPaginationRowModel, getSortedRowModel, useVueTable } from '@tanstack/vue-table';
import { PopoverRoot, PopoverTrigger, PopoverContent, PopoverPortal } from 'reka-ui';
import { cellText, createStockSearch, filterRows, rowsToCsv } from '../lib/explorer.js';
import { MAX_COMPARE_ITEMS } from '../lib/compare.js';
import { icon } from '../lib/icons.js';
import CompareBar from './CompareBar.vue';
import GridPager from './GridPager.vue';
import GridSelect from './GridSelect.vue';
import SectorCombo from './SectorCombo.vue';
import SortButton from './SortButton.vue';
import Sparkline from './Sparkline.vue';
import StockCombo from './StockCombo.vue';

const { stocks, labels } = defineProps({ stocks: Array, labels: Object });
const params = new URLSearchParams(location.search);
const defaults = { q: '', stock: '', sector: 'all', board: 'all', status: 'active' };
const filters = reactive({ ...defaults, q: params.get('q') ?? '' });
if (!filters.q && stocks.some((stock) => stock.code === params.get('stock'))) {
  filters.stock = params.get('stock');
}

const options = {};
for (const key of ['sector', 'board', 'status']) {
  const choices =
    key === 'status'
      ? Object.keys(labels.statusLabels)
      : [...new Set(stocks.map((stock) => stock[key]).filter(Boolean))].sort();
  options[key] = ['all', ...choices].map((value) => ({
    value,
    label: value === 'all' ? labels.all : (labels.statusLabels[value] ?? value),
  }));

  if (choices.includes(params.get(key)) || params.get(key) === 'all') {
    filters[key] = params.get(key);
  }
}

const storageKey = 'explorer-columns';
const columns = labels.columns.map(([id, header, kind]) => ({
  id,
  header,
  meta: { kind },
  accessorFn: (stock) => stock[id] ?? undefined,
  enableHiding: id !== 'code',
  enableSorting: kind !== 'chart',
  sortingFn: kind === 'text' ? 'text' : 'basic',
  sortDescFirst: kind !== 'text',
  sortUndefined: 'last',
}));

function initialVisibility() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(storageKey));
  } catch {
    // Storage may be disabled.
  }

  const valid = Array.isArray(saved) && columns.some((column) => saved.includes(column.id));
  return Object.fromEntries(
    labels.columns.map(([id, , , visible]) => [id, id === 'code' || (valid ? saved.includes(id) : visible)]),
  );
}

const search = createStockSearch(stocks);
const results = computed(() => search(filters.q));
const suggestions = computed(() => filterRows(results.value, filters));
const filtered = computed(() =>
  filters.stock ? suggestions.value.filter((stock) => stock.code === filters.stock) : suggestions.value,
);
const sort = columns.find((col) => col.enableSorting && col.id === params.get('sort'));
const table = useVueTable({
  get data() {
    return filtered.value;
  },
  columns,
  getRowId: (stock) => stock.code,
  initialState: {
    sorting: sort ? [{ id: sort.id, desc: params.get('dir') === 'desc' }] : [],
    columnVisibility: initialVisibility(),
    pagination: { pageIndex: 0, pageSize: 50 },
  },
  enableMultiSort: false,
  getCoreRowModel: getCoreRowModel(),
  getSortedRowModel: getSortedRowModel(),
  getPaginationRowModel: getPaginationRowModel(),
});

const visible = computed(() => table.getVisibleLeafColumns());
const cells = computed(() => visible.value.map(({ id, columnDef }) => ({ id, kind: columnDef.meta.kind })));
const rows = computed(() => table.getRowModel().rows);
const trends = shallowRef(null);
const period = ref(params.get('period') === '1y' ? '1y' : '3m');
const selectedCodes = ref(new Set());
const compareHref = computed(() => `${labels.compareHref}?items=${[...selectedCodes.value].join(',')}`);
const columnIdsByGroup = {
  company: ['code', 'name', 'sub_sector', 'status', 'sector', 'board', 'last_date'],
  market: ['close', 'trend', 'change', 'volume', 'value', 'market_value', 'return_1y'],
  fundamentals: ['pe_ratio', 'pb_ratio', 'roe', 'eps_ttm'],
};
const columnGroups = Object.entries(columnIdsByGroup).map(([id, ids]) => ({
  id,
  label: labels.columnGroups[id],
  columns: table.getAllLeafColumns().filter((column) => ids.includes(column.id)),
}));

watch(
  () => table.getColumn('trend').getIsVisible(),
  async (shown) => {
    if (!shown || trends.value) {
      return;
    }

    try {
      const response = await fetch('/sparklines.json');
      if (response.ok) {
        trends.value = await response.json();
      }
    } catch {
      // Offline users can still browse the embedded stock summaries.
    }
  },
  { immediate: true },
);

watch(visible, (cols) => {
  try {
    localStorage.setItem(storageKey, JSON.stringify(cols.map((col) => col.id)));
  } catch {
    // Keep the selection in memory when storage is disabled.
  }
});

watchEffect(() => {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(filters)) {
    if (value === defaults[key]) {
      url.searchParams.delete(key);
    } else {
      url.searchParams.set(key, value);
    }
  }

  const [current] = table.getState().sorting;
  if (current) {
    url.searchParams.set('sort', current.id);
    url.searchParams.set('dir', current.desc ? 'desc' : 'asc');
  } else {
    url.searchParams.delete('sort');
    url.searchParams.delete('dir');
  }

  if (period.value === '1y') {
    url.searchParams.set('period', period.value);
  } else {
    url.searchParams.delete('period');
  }

  history.replaceState(history.state, '', url);
});

function exportCsv() {
  const keys = visible.value.map((col) => col.id).filter((key) => key !== 'trend');
  const stocks = table.getPrePaginationRowModel().rows.map((row) => row.original);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([rowsToCsv(stocks, keys)], { type: 'text/csv' }));
  link.download = 'stocks.csv';
  link.click();
  URL.revokeObjectURL(link.href);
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

function color(key, value) {
  if ((key === 'change' || key === 'return_1y') && value) {
    return value > 0 ? 'var(--up)' : 'var(--down)';
  }
}
</script>

<template>
  <section class="grid-explorer" :aria-label="labels.search">
    <div class="toolbar flex flex-wrap items-center gap-2">
      <div class="search">
        <StockCombo v-model:query="filters.q" v-model:stock="filters.stock" :stocks="suggestions" :labels="labels" />
      </div>
      <SectorCombo
        v-model="filters.sector"
        :options="options.sector"
        :label="labels.sector"
        :clear-label="labels.clearSector"
        :empty-label="labels.noSectors"
        :placeholder="labels.searchSector"
      />
      <GridSelect
        v-for="key in ['board', 'status']"
        :key="key"
        :id="key"
        :label="labels[key]"
        :options="options[key]"
        v-model="filters[key]"
      />
      <div class="actions flex items-center gap-2">
        <PopoverRoot>
          <PopoverTrigger id="columns-btn" class="btn"
            ><span v-html="icon('columns-3', { size: 15 })"></span>{{ labels.chooseColumns }}</PopoverTrigger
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
                    <input
                      type="checkbox"
                      :disabled="!column.getCanHide()"
                      :checked="column.getIsVisible()"
                      @change="column.toggleVisibility()"
                    />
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
          :disabled="!filtered.length"
          @click="exportCsv"
        >
          <span v-html="icon('download', { size: 15 })"></span>{{ labels.exportCsv }}
        </button>
      </div>
    </div>

    <div class="table-scroll">
      <table class="tbl" id="table">
        <thead>
          <tr>
            <th
              v-for="col in visible"
              :key="col.id"
              scope="col"
              :class="{ num: col.columnDef.meta.kind !== 'text' }"
              :aria-sort="col.getIsSorted() ? (col.getIsSorted() === 'asc' ? 'ascending' : 'descending') : undefined"
            >
              <div
                v-if="col.id === 'trend'"
                class="flex items-center justify-center gap-1"
                role="group"
                :aria-label="labels.range"
              >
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
              <SortButton v-else :column="col">{{ col.columnDef.header }}</SortButton>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="{ original: stock } in rows" :key="stock.code">
            <td
              v-for="{ id, kind } in cells"
              :key="id"
              :class="[id, { 'num mono': kind !== 'text' }]"
              :style="{ color: color(id, stock[id]) }"
            >
              <div v-if="id === 'code'" class="flex items-center">
                <input
                  class="compare-checkbox"
                  type="checkbox"
                  :checked="selectedCodes.has(stock.code)"
                  :disabled="!selectedCodes.has(stock.code) && selectedCodes.size >= MAX_COMPARE_ITEMS"
                  :aria-label="labels.selectStock.replace('{code}', stock.code)"
                  @change="toggleCompare(stock.code)"
                />
                <a class="mono" :href="labels.hrefBase + stock.code + '/'">{{ stock.code }}</a>
              </div>
              <Sparkline
                v-else-if="id === 'trend'"
                :series="trends?.[stock.code]?.[period]"
                :label="stock.code + ' · ' + labels.periods[period]"
              />
              <template v-else-if="id === 'status'">{{ labels.statusLabels[stock.status] ?? stock.status }}</template>
              <span v-else :title="kind === 'text' ? stock[id] : undefined">{{
                cellText(stock[id], kind, labels.locale)
              }}</span>
            </td>
          </tr>
          <tr v-if="!rows.length">
            <td :colspan="visible.length" class="empty">
              {{ labels.empty }}
              <button class="btn" @click="Object.assign(filters, defaults)">{{ labels.reset }}</button>
            </td>
          </tr>
        </tbody>
      </table>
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
    <GridPager :table="table" :count="labels.rowsShown.replace('{count}', filtered.length)" :labels="labels" />
  </section>
</template>

<style scoped>
.tbl td > span {
  display: block;
  max-width: clamp(10rem, 15vw, 18rem);
  overflow: hidden;
  text-overflow: ellipsis;
}
.tbl td.sector span {
  max-width: clamp(8rem, 13vw, 14rem);
}
.tbl td.code,
.tbl th:first-child {
  position: sticky;
  left: 0;
  z-index: 1;
  border-right: 1px solid var(--rule);
}
.tbl td.code {
  background: var(--surface);
}
.tbl tr:hover td.code {
  background: var(--panel);
}
.tbl td .compare-checkbox {
  margin-right: 7px;
}
.tbl th:first-child :deep(.sort) {
  padding-left: 21px;
}
.tbl .range {
  padding: 4px 10px;
  border: none;
  border-radius: 5px;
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
@media (min-width: 1200px) and (max-width: 1320px) {
  .tbl td,
  .tbl th {
    padding-inline: 5px;
  }
}
@media (max-width: 719px) {
  .toolbar {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .search,
  .actions {
    grid-column: 1 / -1;
  }
  .toolbar > :nth-child(2) {
    grid-column: 1 / -1;
  }
  .toolbar :deep(.btn) {
    flex: 1;
  }
  .tbl td.name span {
    max-width: 6.5rem;
  }
}
</style>
