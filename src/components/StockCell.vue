<script setup>
import { computed } from 'vue';
import { cellText, changeClass } from '../lib/explorer.js';
import { icon } from '../lib/icons.js';
import { sectorLook } from '../lib/sectors.js';
import Sparkline from './Sparkline.vue';

const props = defineProps({
  stock: { type: Object, required: true },
  // The closes of the last year, for the card on a phone.
  trend: { type: Array, default: undefined },
  labels: { type: Object, required: true },
});

const WATCH_BOARD = 'Pemantauan Khusus';
// The figures of the card on a phone, where the columns are hidden.
const CARD_COLUMNS = ['close', 'market_value', 'pe_ratio'];

const look = computed(() => sectorLook(props.stock.sector));
const tag = computed(() => {
  if (props.stock.status === 'delisted') {
    return props.labels.statusLabels.delisted;
  }

  return props.stock.board === WATCH_BOARD ? WATCH_BOARD : undefined;
});
const describe = (sector) => [props.stock.name, sector].filter(Boolean).join(' · ');
const figures = computed(() =>
  props.labels.columns
    .filter(([id]) => CARD_COLUMNS.includes(id))
    .map(([id, label, kind]) => ({ id, label, text: cellText(props.stock[id], kind, props.labels.locale) })),
);
</script>

<template>
  <div class="item-cell">
    <span
      :class="['icon-tile', `type-${look.tone}`]"
      :title="stock.sector ?? undefined"
      v-html="icon(look.icon, { size: 14 })"
    ></span>
    <div class="item-text">
      <div class="item-line">
        <a :href="labels.hrefBase + stock.code + '/'">{{ stock.code }}</a>
        <span v-if="tag" class="item-tags" :title="tag"><span class="tag tag-stale">{{ tag }}</span></span>
      </div>
      <div class="item-sub" :title="describe(stock.sector)">{{ describe(look.shortName ?? stock.sector) }}</div>
    </div>
  </div>
  <div class="card-main">
    <b :class="changeClass(stock.return_1y)">{{ cellText(stock.return_1y, 'return', labels.locale) }}</b>
    <Sparkline
      :series="trend"
      :label="`${stock.code} · ${labels.trend} ${labels.periods['1y']}`"
      :width="64"
      :height="18"
    />
  </div>
  <div class="card-line">
    <span v-for="figure in figures" :key="figure.id">{{ figure.label }} <b>{{ figure.text }}</b></span>
  </div>
</template>

<style scoped>
/* A code is short, so on a card its tag fits next to it. */
@media (max-width: 719px) {
  .item-line {
    display: flex;
    flex-wrap: nowrap;
  }
  .item-line a {
    flex: none;
  }
  .item-tags {
    align-self: center;
    margin-top: 0;
  }
}
</style>
