<script setup>
import { computed, reactive, ref, shallowRef, watch, watchEffect } from 'vue';
import { getCoreRowModel, getPaginationRowModel, getSortedRowModel, useVueTable } from '@tanstack/vue-table';
import { PopoverRoot, PopoverTrigger, PopoverContent, PopoverPortal } from 'reka-ui';
import { cellText, createStockSearch, filterRows, rowsToCsv } from '../lib/explorer.js';
import { icon } from '../lib/icons.js';
import SectorCombo from './SectorCombo.vue';
import StockCombo from './StockCombo.vue';
import GridSelect from './GridSelect.vue';
import Sparkline from './Sparkline.vue';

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
const sizes = ['10', '25', '50', '100'].map((value) => ({ value, label: value }));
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

const pagination = computed(() => table.getState().pagination);
const visible = computed(() => table.getVisibleLeafColumns());
const cells = computed(() => visible.value.map(({ id, columnDef }) => ({ id, kind: columnDef.meta.kind })));
const rows = computed(() => table.getRowModel().rows);
const trends = shallowRef(null);
const period = ref(params.get('period') === '1y' ? '1y' : '3m');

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
              <label v-for="column in table.getAllLeafColumns()" :key="column.id" class="flex items-center gap-2">
                <input
                  type="checkbox"
                  :disabled="!column.getCanHide()"
                  :checked="column.getIsVisible()"
                  @change="column.toggleVisibility()"
                />
                {{ column.columnDef.header }}
              </label>
            </PopoverContent>
          </PopoverPortal>
        </PopoverRoot>
        <button class="btn" id="export" :disabled="!filtered.length" @click="exportCsv">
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
              <button v-else class="sort" @click="col.toggleSorting()">
                {{ col.columnDef.header
                }}<span aria-hidden="true">{{
                  col.getIsSorted() === 'desc' ? ' ↓' : col.getIsSorted() ? ' ↑' : ' ↕'
                }}</span>
              </button>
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
              <a v-if="id === 'code'" class="mono" :href="labels.hrefBase + stock.code + '/'">{{ stock.code }}</a>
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
    <div class="pager flex flex-wrap items-center gap-2">
      <span id="count" aria-live="polite" class="muted">{{
        labels.rowsShown.replace('{count}', filtered.length)
      }}</span>
      <GridSelect
        id="size"
        :label="labels.pageSize"
        :options="sizes"
        :model-value="String(pagination.pageSize)"
        @update:model-value="table.setPageSize(Number($event))"
      />
      <div class="flex items-center gap-1">
        <button
          class="btn"
          :aria-label="labels.first"
          :disabled="!table.getCanPreviousPage()"
          @click="table.firstPage()"
        >
          «
        </button>
        <button
          class="btn"
          :aria-label="labels.prev"
          :disabled="!table.getCanPreviousPage()"
          @click="table.previousPage()"
        >
          ‹
        </button>
        <span class="mono">{{ table.getPageCount() ? pagination.pageIndex + 1 : 0 }} / {{ table.getPageCount() }}</span>
        <button class="btn" :aria-label="labels.next" :disabled="!table.getCanNextPage()" @click="table.nextPage()">
          ›
        </button>
        <button class="btn" :aria-label="labels.last" :disabled="!table.getCanNextPage()" @click="table.lastPage()">
          »
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.grid-explorer {
  font-size: var(--fs-sm);
}
.toolbar,
.pager {
  margin: 12px 0;
}
.search {
  min-width: 0;
  flex: 1 1 240px;
}
.grid-explorer :deep(.btn),
.table-scroll {
  border-radius: 7px;
}
.actions span {
  display: flex;
}
:global(.columns-pop) {
  z-index: 100;
  overflow-y: auto;
  max-height: min(460px, var(--reka-popover-content-available-height));
  background: var(--surface);
  color: var(--ink);
  border: 1px solid var(--rule);
  border-radius: 10px;
  padding: 5px;
  font-size: var(--fs-sm);
  box-shadow: var(--shadow-pop);
}
.columns-pop label {
  padding: 6px 10px;
  cursor: pointer;
  border-radius: 5px;
}
.columns-pop input {
  accent-color: var(--accent);
}
.columns-pop label:hover,
.tbl tbody tr:hover {
  background: var(--panel);
}
.tbl {
  border-collapse: separate;
  border-spacing: 0;
}
.tbl td,
.tbl th {
  padding: 0 9px;
  vertical-align: middle;
  white-space: nowrap;
}
.tbl td {
  height: 32px;
}
.tbl th {
  height: 36px;
}
.tbl td > span {
  display: block;
  max-width: 16rem;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tbl td.sector span {
  max-width: 12rem;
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
.tbl td.empty {
  height: 100px;
  text-align: center;
}
.tbl .sort,
.tbl .range {
  background: transparent;
  color: inherit;
  border: none;
  cursor: pointer;
  font: inherit;
  padding: 0;
}
.sort {
  height: 34px;
  text-transform: inherit;
  letter-spacing: inherit;
}
.sort span {
  color: var(--faint);
}
th[aria-sort] .sort,
th[aria-sort] .sort span,
.sort:hover,
.range:hover {
  color: var(--accent);
}
.tbl .range {
  padding: 4px 10px;
  border-radius: 5px;
}
.range[aria-pressed='true'] {
  background: var(--surface);
  box-shadow: 0 0 0 1px var(--rule-strong);
  color: var(--accent);
}
#count {
  margin-right: auto;
}
.pager .mono {
  margin: 0 8px;
}
.pager .btn {
  width: 32px;
  font-size: 18px;
  padding: 0;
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
  .tbl td,
  .tbl th {
    padding-inline: 6px;
  }
  .tbl td.name span {
    max-width: 6.5rem;
  }
  .pager {
    justify-content: center;
  }
}
</style>
