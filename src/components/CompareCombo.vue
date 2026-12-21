<script setup>
import { computed, ref } from 'vue';
import { createStockSearch } from '../lib/explorer.js';
import StockCombo from './StockCombo.vue';

const { catalog, labels } = JSON.parse(document.getElementById('compare-data').textContent);
const query = ref('');
const search = createStockSearch(catalog);
const results = computed(() => search(query.value));

function choose(code) {
  if (!code) {
    return;
  }

  const item = catalog.find((entry) => entry.code === code);
  document.dispatchEvent(new CustomEvent('compare:add', { detail: item.id }));
}
</script>

<template>
  <StockCombo
    v-model:query="query"
    stock=""
    :stocks="results"
    :labels="{ ...labels, empty: labels.noMatches }"
    @update:stock="choose"
  />
</template>
